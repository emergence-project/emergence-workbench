// 에이전트 대화에서만 여는 MCP 도구 (mcp.ts에서 나눔): 앱 고치기 대화의 올리기 · 합치기 · 검사 · 피드백 기록,
// 앱 안 대화의 중앙 도움 요청, 중앙 대화의 하위 대화 열기 · 보내기 · 닫기, 그리고 피드백 도구 (중앙 · 피드백 대화 · 앱 밖 에이전트, 12/1)
import os from 'node:os'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { FEEDBACK_MISSES, PROJECT_DESCRIPTION_MAX } from '@rw/core'
import { FEEDBACK_PICKABLE_KINDS, FEEDBACK_VERDICTS } from '@rw/core/contract/feedback'
import type { Text } from './mcp.js'
import { registerTerminalRead } from './mcpTerminal.js'
import { mergedNote } from './appVersion.js'
import { registerArchiveTool, registerRoomTools } from './mcpRoom.js'
import { groupRoomNow, installedPlugins, type ServerPlugin } from './plugins/index.js'
import { registerReviewTools } from './mcpReview.js'
import { registerPrClose } from './mcpPrClose.js'
import { registerSpecAsk } from './mcpSpecAsk.js'
import { mockupAnswerText } from './agentMockupText.js'
import { allChats, CHAT_FIND, outsideCarded, registerCentralReadTools, registerGhRead, registerChatReadTool, registerOutsideChatTools, registerProjectChatTools } from './mcpCentralRead.js'
import { registerRequestClose, registerTalkTools, registerWakeTool } from './mcpTalk.js'
import { registerCentralTidyTools } from './mcpCentralTidy.js'
import { registerSettingPropose } from './mcpSettings.js'
import { registerSettingsRead } from './mcpSettingsNow.js'
import { AppSynced, CentralHelped } from '@rw/core/contract/agentChats'
import { HELP_FAILED, helpReply, REQUEST } from './centralHelp.js'
import { cleanTitle, TITLE_RULE, TITLE_TOOL } from './agentChatTitle.js'
import { mergedText, submittedText } from './appSubmitText.js'
import { PICK_INPUT } from './openPick.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const MockupStateShape = z.object({ state: z.enum(['wait', 'answered', 'sent', 'gone', 'closing']), go: z.boolean().optional(), choice: z.number().optional(), option: z.string().optional(), note: z.string().optional() })
const Kid = z.object({ kid: z.object({ id: z.string(), title: z.string(), state: z.string(), pr: z.object({ number: z.number() }).optional() }) })

/** chat_open의 답 뒤에 붙는 알림 (12/27): 겹치는 일이 있을 때와, 찾지 못했지만 다 보지도 못했을 때의 머리말이 다르다 */
export const nearText = ({ near, unseen }: { near?: string | undefined; unseen?: string | undefined }): string => (near ? `\n\n[Not blocked, for your information: other work on the same files. Tell the sub-conversation if it matters]\n${near}`
  : unseen ? `\n\n[Not blocked, for your information: no other work on the same files was found, but the check was not complete]\n${unseen}` : '')
/** chat_open의 답 뒤에 붙는 합친 PR (12/27): 막지 않았고, 새 대화도 같은 목록을 받는다 */
export const mergedPrText = (merged?: string): string => (merged ? `\n\n[Not blocked, for your information: pull requests merged in the last 3 days changed the same files. The sub-conversation gets this list and reads those changes first. Tell the user which ones; do not ask]\n${merged}` : '')

/** 이 대화가 무엇인지(opts)에 따라 도구를 더한다. post · call은 mcp.ts가 앱 서버로 보낸다 */
export function registerChatTools(server: McpServer, o: {
  /** groupRoom = 단체방 · 토론 도구를 낸다(없으면 이 컴퓨터의 설정), plugins = 켜진 플러그인 (12/2: 꺼진 실험은 도구 · 설명 어디에도 보이지 않게) */
  opts: { appChat?: string; chat?: string; central?: boolean; naming?: boolean; main?: boolean; commits?: boolean; library?: boolean; outside?: boolean; groupRoom?: boolean; plugins?: readonly ServerPlugin[] }
  post: (url: string, payload: unknown) => Promise<Reply>
  get?: (url: string) => Promise<Reply>
  call: (url: string, shape?: (body: never) => unknown) => Promise<Text>
  ro: { readonly readOnlyHint: true; readonly openWorldHint: false }
}): void {
  const { opts, post, get, call, ro } = o
  const room = opts.groupRoom ?? groupRoomNow()
  const proposals = (opts.plugins ?? installedPlugins()).some((p) => p.manifest.id === 'proposals')
  // 앱 고치기 대화에서만 (2단계 10/21): 에이전트는 명령을 돌리지 않고, 커밋 · PR · CI는 앱이 한다
  if (opts.appChat) {
    const chat = encodeURIComponent(opts.appChat)
    server.registerTool('app_submit', {
      title: 'Commit and open PR',
      description: 'Commit every change in the work folder, push the branch and open the pull request (or add to it if already open). Before pushing, the app runs (except in a sandboxed conversation, where you run them yourself first) pnpm type-check and the ports-guide, about, structure-ratchet and screen-wording checks (scripts/ci/check-ports.mjs, check-about.mjs, check-ratchet.mjs, check-wording.mjs) in the work folder; if one fails it undoes its commit, pushes nothing and returns the errors, so fix them and call app_submit again. When you changed a screen but no about section, the reply names the about sections that usually change with that screen file: read them and update the one whose description no longer matches. After the pull request number is known, the app writes the about sections you changed to apps/web/src/about/prs/<number>.json and pushes once more (do not add the number to a section\'s prs yourself). Title: one Korean line the user reads in the update history. Body: follow the PR template (Before / After / How / Checks).',
      inputSchema: { title: z.string().describe('One-line Korean PR title'), body: z.string().describe('PR body following the template'), draft: z.boolean().optional().describe('true when the user asked for a draft: opens the pull request as a draft, or turns the open one into a draft, and the app then does not merge it while it is a draft. Leave it out otherwise: the state of an open pull request then stays. This tool never takes a pull request out of draft; the user does that on GitHub (Ready for review)') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (a) => {
      const r = await post(`/api/agent-chats/${chat}/app/submit`, a)
      if (!r.ok) return r.error
      return text(submittedText(r.body))
    })
    server.registerTool('app_merge', {
      title: 'Merge own PR',
      description: 'Squash-merge this conversation\'s own pull request into main. The app merges only when every check on the last commit passed and the branch does not conflict with main; otherwise it says what to do (wait with app_checks, fix and app_submit again, or merge origin/main). Feedback conversations do not call this: the app merges their pull requests by the merge setting. Except a pull request that touches a high-risk area (the list is in apps/server/src/highRisk.ts and the rw-pr skill): the app never merges it by itself, and this call (from any conversation) then opens a card only the user answers and merges only the commit allowed there; call it only after the independent review and the user\'s approval. One exception, which the app checks by itself: no card opens when the pull request is work of a spec that the user approved with the "Approve" button in the app, every high-risk file is on a 「고위험:」 line in 「건드릴 영역」 of that spec, a deep review by a different model saw all of the last commit and found nothing severe, and the checks passed. Permission checks, the isolation wall, the merge gate and CI always open the card. Merged is not running: the reply says whether the running app already has the commit (usually not yet; the app picks up the new version and restarts later, see app_version).',
      inputSchema: {},
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async () => {
      const r = await post(`/api/agent-chats/${chat}/app/merge`, {})
      if (!r.ok) return r.error
      const b = z.object({ number: z.number(), sha: z.string(), inApp: z.boolean().optional(), running: z.string().optional() }).parse(r.body)
      // inApp이 없으면 다른 앱을 고친 대화다 (도는 앱과 상관없다)
      return text(b.inApp === undefined ? `Merged PR #${b.number} by squash (${b.sha.slice(0, 7)}).` : mergedNote(b))
    })
    server.registerTool('app_checks', {
      title: 'PR checks',
      description: 'The CI result of this conversation\'s pull request: each check and its state, done / ok, and the end of the failed log when a check failed. Pass wait (minutes, up to 10, or up to 30 for an app whose brief says so) to wait here until the checks finish instead of calling again; do not sleep in a shell to wait.',
      inputSchema: { wait: z.number().min(0).max(30).optional().describe('Minutes to wait for the checks to finish (default 0 = answer now)') },
      annotations: ro,
    }, async ({ wait }) => call(`/api/agent-chats/${chat}/app/checks${wait ? `?wait=${wait}` : ''}`))
    server.registerTool('app_sync', {
      title: 'Bring main and packages',
      description: 'Bring the latest main of the app repository into this clone, merge it into your branch and install the packages that main\'s lockfile names. Commit your changes first: with uncommitted changes it brings origin/main but does not merge. When your earlier pull request is merged and you have no new commits, it starts your branch again from main. Do not run git merge, or git checkout to another commit, yourself: your shell cannot write some files that main changes (.claude/, .agents/skills/), and git checkout then leaves their old text without failing. If a checkout left such old text, this tool sets it right; protected files that you or the user changed stay, and it names them. On a conflict it leaves the merge open with conflict markers and names the files: resolve them, run git add and git commit, then call app_sync again for the packages. It never installs packages you added to package.json; adding a dependency is the user\'s decision.',
      inputSchema: {},
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async () => {
      const r = await post(`/api/agent-chats/${chat}/app/sync`, {})
      if (!r.ok) return r.error
      const b = AppSynced.parse(r.body)
      return text(`origin/main is up to date. ${mergedText(b.merge)} Your folder has main up to ${b.base.slice(0, 7)}. Packages: ${b.installed ? 'installed' : 'already in place'}.${b.changed.length ? ` Your branch changes ${b.changed.join(', ')}: packages it adds are not installed here.` : ''}`)
    })
    if (get) registerGhRead(server, get, 'app')
    registerPrClose(server, post, opts.appChat)
    registerSpecAsk(server, post, opts.appChat)
    // 시안 카드 (11/30 사용자 결정 「시안 승인은 사용자만」, agentMockupAsk.ts): 카드를 열고 사용자가 답할 때까지 짧게 거듭 묻는다
    server.registerTool('mockup_ask', {
      title: 'Ask the user to choose a mockup',
      description: 'Before building a screen change, show the user your mockups and wait for their go-ahead. Make the mockups first in mockups/ of this folder (<name>.png, plus <name>.html if you made one), then call this with their names: the app opens a mockup card above the user\'s input with the pictures, one button per option (A로 진행, B로 진행 …; with one option or none, a single 진행) and "No, change it like this…". Only the user answers it: the central conversation cannot. This call waits until the user answers and returns which option they chose and what they said. When they chose, build that one. When they asked for changes, revise the mockups and call this again; do not build yet. If the card closes without an answer (stopped), do not build.',
      inputSchema: {
        mockups: z.array(z.string()).min(1).max(6).describe('Mockup names or paths in mockups/ (e.g. ["chat-relay-a", "chat-relay-b"] or "mockups/chat-relay-a.png")'),
        options: z.array(z.string().max(40)).max(6).optional().describe('Option labels the user picks from (e.g. ["A", "B"]). Leave out to use A, B … per mockup, or a single 진행 for one mockup'),
        q: z.string().max(300).optional().describe('The question on the card (default: which mockup to build)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async (a) => {
      const r = await post(`/api/agent-chats/${chat}/mockup`, a)
      if (!r.ok) return r.error
      const ask = encodeURIComponent(z.object({ ask: z.string() }).parse(r.body).ask)
      for (;;) {
        const w = await get?.(`/api/agent-chats/${chat}/mockup/${ask}?wait=50`)
        if (!w) return text('Opened the mockup card. Wait for the user\'s answer; it arrives as a message.')
        if (!w.ok) return w.error
        const s = MockupStateShape.parse(w.body)
        if (s.state !== 'wait') return text(mockupAnswerText(s))
      }
    })
    server.registerTool('feedback_answer', {
      title: 'Record feedback handling',
      description: 'Only when this conversation handles app feedback (one item, or several bundled: pass key for each): the app writes its handling record (status.yaml) for you; never edit the feedback files. state + note write a new handling (note first line: one fixed answer phrase from the feedback handling rules §3). When redoing a revision request the app moves the previous handling to revised and adds miss / lesson there. after = screen picture name (scripts/shots/screens.mjs) that shows the fix, taken by this PR\'s CI: the app saves it with the picture left with the feedback as 전/후 (only 후 when none was left); without state it goes on the current handling. replies = answers to unanswered comments (to = the comment\'s at); send replies without state to answer only. mockups = names of mockups in this folder\'s mockups/ (<name>.png and <name>.html, with or without extension): the app copies them into the feedback folder and shows them as thumbnails on the handling (or on a reply via replies[].mockups) so the user can page through them, open the html and choose 진행 / 논의 there; send mockups without state to add them to the current handling.' + SPEC_RULES + '  dropMockups = names of mockups already attached to this item\'s answers (current handling, revised or replies) that will not be used, to take them off when the user asks; it never touches pictures, the user\'s text, verdicts or comments. verdict = the user\'s own verdict on the current handling when they said it in this conversation (진행 · 승인 · 반려 · 중단 · 논의, with verdictNote = their words): the app records it as if they chose it on the feedback screen, before the new handling; send it with the new state, or alone right when they say it. An item left by the central conversation that the user has not confirmed yet (it comes to you only through 논의, or a comment after 중단): verdict 진행 is refused, because only the user confirms it, on the feedback screen (tell them to press 진행 there); answer the 논의 only with state 확인 필요 (동의 for a suggestion) and ask, every other state is refused; a call that is refused writes nothing.',
      inputSchema: {
        key: z.string().optional().describe('Which feedback item, when this conversation handles several (required then)'),
        state: z.enum(['반영', '거절', '확인 필요', '답변', '동의', '나중에', '보류']).optional().describe('Handling state'),
        note: z.string().optional().describe('The answer the user reads; first line is the fixed phrase (수정 완료 (#PR) · 확인 필요 · 답변: 있음/없음/일부 · 의견에 동의 (크기) · 나중에 · 거절). With state 반영, put the number of the pull request that fixed this feedback in 수정 완료 (#PR): when more than one number can be recorded (the pull requests of this conversation and the number already recorded for the item), an answer without it is refused'),
        understood: z.string().optional().describe('The request as understood'),
        cause: z.string().optional().describe('Cause'),
        clean: z.string().optional().describe('The feedback text, grammatically corrected'),
        ask: z.string().optional().describe('One sentence the user must decide'),
        waits_pr: z.number().int().positive().optional().describe('Another conversation\'s open pull request the rest of this item waits for (with state and note, without ask). While it is open the item is nobody\'s turn; when it is merged or closed the app wakes the conversation that handled this item'),
        miss: z.enum(FEEDBACK_MISSES).optional().describe('When redoing a revision request: why the previous handling was sent back'),
        lesson: z.string().optional().describe('When redoing: one line on what to do differently next time'),
        after: z.string().optional().describe('Screen picture name from scripts/shots/screens.mjs, after CI is green'),
        pr: z.number().int().positive().optional().describe('Only with 반영 and without after, when a pull request of another conversation already fixed this: its number (default: this conversation\'s own pull request). It must be merged into main; the app checks and otherwise refuses with the reason. Once that pull request is in the running app, app (✓) marks are taken'),
        mockups: z.array(z.string()).optional().describe('Mockup names in mockups/ of this folder to attach to the handling (e.g. ["nav-tabs"])'),
        replies: z.array(z.object({ to: z.string(), note: z.string(), mockups: z.array(z.string()).optional() })).optional().describe('Answers to unanswered comments, each with optional mockups'), dropMockups: z.array(z.string()).optional().describe('Names of attached mockups to take off this item\'s answers (e.g. ["agent-side-views"]), only when the user asks'),
        verdict: z.enum(FEEDBACK_VERDICTS).optional().describe('The user\'s verdict said in this conversation (never your own judgement)'),
        verdictNote: z.string().optional().describe('The user\'s words with that verdict (needed for 논의)'),
        ...specArgs,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async (a) => {
      const r = await post(`/api/agent-chats/${chat}/feedback/answer`, a)
      if (!r.ok) return r.error
      const b = z.object({ state: z.string().optional(), verdict: z.string().optional(), pictures: z.array(z.string()).optional(), later: z.number().optional(), dropped: z.number().optional(), replies: z.number() }).parse(r.body)
      return text(`Recorded${b.verdict ? ` the user's ${b.verdict}` : ''}${b.state ? ` ${b.state}` : ''}${b.pictures ? ` with pictures ${b.pictures.join(', ')}` : ''}${b.replies ? `, ${b.replies} replies` : ''}. The feedback screen shows it now.${droppedNote(b.dropped)}${b.dropped ? ' Send done_when alone (no state) with the full list and pr: true on the lines that pass in the PR.' : ''}${b.later ? ` 「앱에 들어온 뒤 확인」: PR #${b.later} is merged but the running app does not contain it yet. app (✓) is refused until the app updates, so do not send it now or retry. Tell the user this and end your turn; check in the app and send app after the update.` : ''}`)
    })
    // 12/2 (12/1 21:57 피드백 「허락 카드」 ①): 앱 고치기 · 피드백 대화도 다른 대화를 셸(curl) 없이 읽는다. 연구 프로젝트 대화는 같은 프로젝트만 (아래 registerProjectChatTools)
    if (get) {
    server.registerTool('chat_list', {
        title: 'Every conversation',
        description: 'Every conversation on this computer and synced from other computers (app, feedback, central and project conversations), newest first, one line each: id, project (_app = an app conversation, _central = central), title, state, pull request, how long ago; a long list is cut and its last line says how to see the rest. Read one with chat_read. Use these instead of calling the app API with curl.',
        inputSchema: { archived: z.boolean().optional().describe('Include archived ones'), ...CHAT_FIND },
        annotations: ro,
      }, async (find) => allChats(get, find))
      registerChatReadTool(server, get, ro)
    }
  }

  // 중앙이 아닌 앱 안 대화 (11/19 사용자 "대화중에 다른 영역 · 앱 버그가 발생하면 중앙에 중재를 요청"): 고칠 수 없는 곳의 일을 중앙에게 넘긴다
  if (opts.chat && !opts.central) {
    const chat = opts.chat
    server.registerTool('central_help', {
      title: 'Ask the central conversation',
      description: 'Ask the central conversation to mediate when the work needs something this conversation cannot do: a change in a project it may not change or in a concept note (those are read-only here), or a bug in the app itself. Say what should change, where and why, in a few lines. Call it once per request. If there is no central conversation, the app opens one with your request. The reply says whether the central conversation got it, whether it is idle (woken in a few seconds), working or waiting for the user, and what is ahead of your request. The central conversation opens the conversation that owns the work or asks the user; when an answer is enough, it answers in this conversation. Also use it, once, when a message from the central conversation asks this conversation for a result and this is not one of its sub-conversations. Do not send the same request again and do not wait for an answer: keep doing the rest of your own work.',
      inputSchema: { text: z.string().max(4000).describe('What should change, where and why') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async ({ text: s }) => {
      const r = await post('/api/agent-central/help', { chat, text: s })
      // 12/1 사용자 결정 (나): 받은 중앙의 상태를 함께 돌려준다 (centralHelp.ts). 못 보냈으면 같은 요청을 되풀이하지 않게 한 줄 더
      return r.ok ? text(helpReply(CentralHelped.parse(r.body))) : { ...r.error, content: [...r.error.content, { type: 'text', text: HELP_FAILED }] }
    })
    // 같은 프로젝트의 지난 대화 읽기 (명세 87 PR 2). 앱 고치기 · 피드백 대화는 위에서 모든 대화를 읽는다
    if (!opts.appChat) { if (get) registerProjectChatTools(server, get, ro, chat); registerTalkTools(server, post, chat, !!opts.main, opts.commits, opts.library) }
    registerWakeTool(server, post, chat)
  }

  // 터미널 읽기 (12/14 피드백 19:34 2단계 안 A, 12/24 피드백 09:35 ① 중앙도): mcpTerminal.ts
  if ((opts.chat || opts.appChat || opts.central) && get) registerTerminalRead(server, get, ro, opts.central ? undefined : (opts.appChat ?? opts.chat))

  // 대화 제목 (12/2, agentChatTitle.ts): 아직 첫 줄 제목인 대화에만. 첫 답을 마칠 때 한 번 짓는다 (안내는 TITLE_BRIEF)
  if (opts.chat && !opts.central && opts.naming) {
    const chat = encodeURIComponent(opts.chat)
    server.registerTool('chat_title', {
      title: 'Name this conversation',
      description: `Name this conversation once, when you finish your first answer: ${TITLE_RULE}. The app shows it in the conversation list instead of the first line of the user's message. It names a conversation only once and never replaces a title the user set; do not call it again.`,
      inputSchema: { title: z.string().min(1).max(60).describe('The title, about 20 Korean characters') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async ({ title }) => {
      const r = await post(`/api/agent-chats/${chat}/title`, { title })
      if (!r.ok) return r.error
      const got = z.object({ chat: z.object({ title: z.string() }).passthrough() }).parse(r.body).chat.title
      return text(got === cleanTitle(title) ? `Named this conversation 「${got}」. Do not mention it in your answer.` : `The title stays 「${got}」 (the user set it, or it was already named). Do not call ${TITLE_TOOL} again.`)
    })
  }

  registerFeedbackTools(server, o)

  // 피드백 카드 (12/1 중앙, 12/2 사용자 「대화에서 명시적으로 요청한 것은 에이전트 제안이 아니라 대화에서 바로 피드백 카드로」): 앱 안 모든 대화.
  // 카드는 그 대화에 열리고 사용자가 올리기를 눌러야 적힌다 (agentFeedbackCard.ts). 앱 밖 입구는 카드를 볼 곳이 없어 주지 않는다
  if (opts.central || opts.appChat || opts.chat) {
    const chat = opts.central ? undefined : opts.appChat ?? opts.chat
    // 12/1 사용자 결정 「올리기 전에 그 대화에서 카드로 묻기」: 이 도구는 피드백 파일에 쓰지 않는다. 중앙 대화에 카드를 열고, 사용자가 카드에서
    // 올리기 · 수정하기 · 올리지 않기로 답한다 (agentFeedbackCard.ts). 올린 항목에는 서버가 「남긴 이: 중앙 대화」와 사용자의 확인을 함께 적는다
    server.registerTool('feedback_add', {
      title: 'Ask to leave app feedback',
      description: `Propose one app feedback item, only when the user asks you to (for example "피드백으로 남겨"). ${proposals ? 'Use this, not feedback_report, for what the user asks: feedback_report is only for problems you find yourself. ' : ''}This does not file anything: the app shows the user a card in this conversation with the kind, the screen part and the text, and the user answers it (file it · edit it and file · do not file). Only the user's press files it; you cannot answer the card, and you must not file it any other way (no API call, no shell, no sub-conversation${proposals ? ', no feedback_report' : ''}). kind is one the user picks on the feedback screen: 수정 (fix it), 질문 (answer only), 제안 (judge, do not build); the old kinds 버그 · 기능 are refused. target = the screen part in the app's own names, outermost first, joined by " › " (e.g. "에이전트 › 대화 입력란"). text = the user's own words, one item per call. Once the user files it, it is an ordinary new item for a feedback agent (the app records which conversation left it); your next turn tells you what the user chose.`,
      inputSchema: {
        kind: z.enum(FEEDBACK_PICKABLE_KINDS).describe('수정 · 질문 · 제안 (the old kinds 버그 · 기능 are refused)'),
        target: z.string().min(1).describe('Screen part, outermost first, joined by " › "'),
        text: z.string().min(1).describe('The user\'s own words'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => {
      const r = await post('/api/agent-central/feedback/add', { ...a, ...(chat && { chat }) })
      if (!r.ok) return r.error
      const e = z.object({ card: z.string() }).parse(r.body)
      return text(`Card ${e.card} is open in this conversation for the user (${a.kind} · ${a.target}). Nothing is filed yet: only the user's answer on the card files it. Do not ask again in text, do not open the same card again, and do not file it another way. To fix its wording before the user answers, use feedback_revise. Tell the user in one short line that the card waits for their answer.`)
    })
    // 12/14 피드백 14:37: 답 전의 자기 카드를 고치거나 거둔다. 새 카드를 또 띄우지 않게
    server.registerTool('feedback_revise', {
      title: 'Revise or withdraw a feedback card',
      description: 'Change the kind, screen part or text of a feedback card you opened in this conversation, or withdraw it, while the user has not answered it yet. Use this instead of opening a second card when the first one is wrong. It files nothing; only the user files. An answered card cannot change.',
      inputSchema: {
        card: z.string().min(1).describe('The card id feedback_add returned'),
        withdraw: z.boolean().optional().describe('true = withdraw the card (nothing is filed)'),
        kind: z.enum(FEEDBACK_PICKABLE_KINDS).optional(),
        target: z.string().min(1).optional(),
        text: z.string().min(1).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => {
      const r = await post('/api/agent-central/feedback/revise', { ...a, ...(chat && { chat }) })
      if (!r.ok) return r.error
      return text(a.withdraw ? `Card ${a.card} is withdrawn. Nothing was filed.` : `Card ${a.card} now shows the new wording. It still waits for the user's answer.`)
    })
  }

  // 중앙 대화에서만 (11/16 "중앙 에이전트"): 하위 대화 열기 · 이어 보내기 · 닫기 · 목록
  if (opts.central) {
    const APP_HELD = 'not enough free memory or CPU for another app conversation, so the app holds it and opens it by itself when there is room or one ends. Do not open it again.'
    const kidLine = (k: { id: string; title: string; state: string; pr?: { number: number } }) => `${k.id} · "${k.title}" · ${k.state}${k.pr ? ` · PR #${k.pr.number}` : ''}`
    const kidCall = async (url: string, body: unknown, verb: string): Promise<Text> => {
      const r = await post(url, body)
      return r.ok ? outsideCarded(r.body) ?? text(`${verb}: ${kidLine(Kid.parse(r.body).kid)}`) : r.error
    }
    server.registerTool('chat_list', {
      title: 'Sub-conversations',
      description: 'Your sub-conversations, and apps = the other apps whose repositories are on this computer (open an app conversation for one with chat_open app). Each: id, project (_app = an app conversation, app = which other app if not this one), title, state, wait (ask = a permission card; plan / mockup = a card only the user answers), pull request, report (with reported: true its own report section from the last turn, whole: what changed, where, decision, what is left; otherwise its last agent text, cut) and, for closed ones, the summary. Check it before opening a new one. all: true lists every conversation instead (yours and the others, on this computer and synced from other computers), one line each (a long list is cut; its last line says how to see the rest); read one with chat_read.',
      inputSchema: {
        all: z.boolean().optional().describe('Every conversation, not only yours (one line each)'),
        archived: z.boolean().optional().describe('With all: include archived ones'),
        query: CHAT_FIND.query.describe('With all: only conversations whose title, id or project has every word'),
        offset: CHAT_FIND.offset.describe('With all: skip this many, for the next ones after a cut list'),
      },
      annotations: ro,
    }, async ({ all, ...find }) => (all && get ? allChats(get, find) : call('/api/agent-central', (b: { kids: unknown[]; apps?: unknown[] }) => (b.apps?.length ? { kids: b.kids, apps: b.apps } : b.kids))))
    // 12/25 피드백 13:21 「에이전트 › 중앙」: #1313 · #1317이 「중앙만」이라 해 놓고 앱 고치기 대화의 블록에 넣어, 중앙은 두 카드를 열지 못했다.
    // 카드는 늘 중앙 대화에 열리므로(agentFeedbackCardChats.ts projectCardAsk · sendCardAsk) 중앙에만 준다
    // 프로젝트 제안 카드 (12/14 피드백 14:38, agentProjectCard.ts): 아무것도 만들지 않고 카드를 연다. 사용자가 「만들기」를 눌러야 만든다
    server.registerTool('project_propose', {
      title: 'Propose a new project',
      description: 'Propose a new project to the user on a card in this conversation, instead of telling them where to click and what to type. The card shows the title, the folder it will be made in and the goal; the user answers it (make it · edit and make · do not make). Only the user\'s press makes it, the same way as Register project › Start new on Home (a folder named after the title, a git repository and workbench/). After it is made the app opens a conversation in that project with your proposal, and your next turn tells you what the user chose. No done condition: research projects are not given one (user 12/15).',
      inputSchema: {
        title: z.string().trim().min(1).max(120).describe('Project title the user sees'),
        parent: z.string().optional().describe('Absolute folder to make it in (~ allowed). Leave out for the usual folder of this computer\'s projects'),
        goal: z.string().max(PROJECT_DESCRIPTION_MAX).optional().describe('The project goal, in the user\'s language (the project description)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => {
      const r = await post('/api/agent-central/project/add', a)
      if (!r.ok) return r.error
      const e = z.object({ card: z.string() }).parse(r.body)
      return text(`Card ${e.card} is open for the user ("${a.title}"). Nothing is made yet. Do not ask again in text and do not make the project another way. Tell the user in one short line that the card waits for their answer.`)
    })
    // 프로젝트로 보내기 카드 (12/15 사용자 결정, agentSendCard.ts): 아무것도 보내지 않고 카드를 연다. 사용자가 「보내기」를 눌러야 보낸다
    server.registerTool('project_send', {
      title: 'Hand something over to a project',
      description: 'When something in this conversation belongs to another registered project, offer to hand it over on a card instead of recording it here yourself. The card shows the project and the text; only the user\'s press sends it. Sending opens a new conversation in that project with the text as its first instruction, and that conversation records it (memo, to-do, decision) if it should be kept. Your next turn tells you what the user chose.',
      inputSchema: {
        project: z.string().trim().min(1).describe('Id of the registered project to send to'),
        text: z.string().trim().min(1).max(4000).describe('What to hand over, written so the project conversation can act on it without this conversation'),
        why: z.string().max(200).optional().describe('One line on why it belongs to that project, in the user\'s language'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => {
      const r = await post('/api/agent-central/send/add', a)
      if (!r.ok) return r.error
      const e = z.object({ card: z.string() }).parse(r.body)
      return text(`Card ${e.card} is open for the user. Nothing is sent yet. Do not record it here and do not send it another way. Tell the user in one short line that the card waits for their answer.`)
    })
    registerSettingPropose(server, post)
    server.registerTool('chat_open', {
      title: 'Open sub-conversation',
      description: 'Hand work to a new sub-conversation. role app = fix or build in the app repository (own work folder and pull request; pass app = an id from chat_list apps, e.g. qcad, to fix that other app instead of this one; opened while memory and CPU are free, otherwise held and opened by the app when there is room; urgent: true opens one at once for an app bug or a stuck app). role project = write or edit in one research project (pass project; edits go to the user\'s edit review). role feedback = handle app feedback (pass feedback = one key: one sub-conversation per feedback item; refused if another computer or the cloud routine claimed it). task = the user\'s words verbatim plus the context needed. For role app pass files = the repository files you expect it to change: the app refuses when an open conversation changes them (chat_send to it, or ask the user and only then call again with overlapOk: true), and adds the About sections and ledger entries for them to its first message. Pull requests merged in the last 3 days that changed them do not block: the answer and the first message name them, so do not ask the user about those. Other work on those files (stopped without a pull request, or outside the app) does not block: the answer names it. When the user names an agent, model or effort for it, pass agent, model, effort (role app and project only). It starts working right away.',
      inputSchema: {
        role: z.enum(['app', 'project', 'feedback']), request: z.string().optional().describe(REQUEST),
        title: z.string().max(60).describe(`The title the user sees in the conversation list: ${TITLE_RULE}`),
        task: z.string().describe('What to do: the user\'s own words verbatim, then needed context'),
        project: z.string().optional().describe('Project id for role project (from project_list)'), feedback: z.string().optional().describe('One feedback key for role feedback'),
        urgent: z.boolean().optional().describe('role app only, and only when the app itself is broken or stuck (an app bug, the app not responding): opens at once whatever the memory and queue, one at a time'),
        app: z.string().optional().describe('role app only: fix another app whose repository is on this computer (an id from chat_list apps, e.g. qcad). Leave out for this app'),
        files: z.array(z.string()).max(40).optional().describe('role app only: repository paths you expect it to change (e.g. apps/web/src/CentralChat.tsx), for the overlap check and its About sections'),
        overlapOk: z.boolean().optional().describe('role app only: open even though the app refused because an open conversation changes the same files. Only after the user said so'),
        work: z.string().max(20).optional().describe('Id of the item in your work list (work_note, e.g. w3) this hands over: the app links the conversation to it and shows its real state there'),
        ...PICK_INPUT, // role feedback에는 서버가 거절한다
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async (a) => {
      const r = await post('/api/agent-central/open', a)
      if (!r.ok) return r.error
      const card = outsideCarded(r.body); if (card) return card
      const b = z.object({ kid: z.object({ id: z.string(), title: z.string(), state: z.string(), pr: z.object({ number: z.number() }).optional() }).optional(), held: z.number().optional(), merged: z.string().optional(), near: z.string().optional(), unseen: z.string().optional() }).parse(r.body)
      return text(`${b.kid ? `Opened: ${kidLine(b.kid)}` : `Held (#${b.held ?? 0}): ${APP_HELD}`}${mergedPrText(b.merged)}${nearText(b)}`)
    })
    server.registerTool('chat_send', {
      title: 'Send to a conversation',
      description: 'Send a message to any conversation on this computer that is not archived, yours or not (change direction, add what the user said, ask for a report). Send only when it is needed. A working one reads it in its current turn; a stopped or idle one goes on with it. It arrives marked as relayed by you (「중앙이 전함」), not as the user\'s own words, and never counts as the user\'s answer to a card or approval of a merge. One you did not open does not become your sub-conversation and does not wake you when its turn ends: ask in the message for a result when you need one.',
      inputSchema: { id: z.string().describe('Conversation id (chat_list; all: true for ones you did not open)'), text: z.string(), request: z.string().optional().describe(REQUEST) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async (a) => kidCall('/api/agent-central/send', a, 'Sent'))
    server.registerTool('memo_write', {
      title: 'Central memo',
      description: 'Rewrite the central memo: lasting facts and rules the user set ("from now on X is Y"), read at the start of every central conversation and shown to the user in Settings › Agents. Send the whole memo (it replaces the old one): short lines, at most 4000 characters, no task progress.',
      inputSchema: { text: z.string().max(4000).describe('The whole memo') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => { const r = await post('/api/agent-central/memo', a); return r.ok ? text('Memo saved') : r.error })
    server.registerTool('chat_answer', {
      title: 'Answer for the user',
      description: 'Answer a permission request a sub-conversation or a feedback conversation waits on (chat_list or the wake-up shows ask id), from what the user asked. Only non-critical permission cards: the app refuses critical ones (merging, restarting the app, deleting or overwriting, sending outside, changing research or concept notes, money or accounts) and every plan card and mockup card (wait plan or mockup): only the user answers those, so tell the user with "지금 확인할 것". The card shows that you answered.',
      inputSchema: {
        id: z.string().describe('Sub-conversation or feedback conversation id'),
        ask: z.string().describe('Ask id from chat_list or the wake-up'),
        answer: z.enum(['allow', 'deny']),
        note: z.string().optional().describe('For deny: what to do instead'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async (a) => kidCall('/api/agent-central/answer', a, 'Answered'))
    server.registerTool('chat_close', {
      title: 'Close sub-conversation',
      description: 'Close a sub-conversation whose work ended (pull request merged, edits reviewed, question answered): it is archived with your summary. Refused while it is still working.',
      inputSchema: { id: z.string(), summary: z.string().max(2000).describe('Three lines: what was done, where the result is, what is left') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (a) => kidCall('/api/agent-central/close', a, 'Closed'))
    // 단체방 · 토론 도구(room_ask · room_invite · room_remove · debate_open)는 켜져 있을 때만 (12/2 새 설치는 꺼짐)
    if (room) registerRoomTools(server, post)
    registerArchiveTool(server, post); registerReviewTools(server, post); registerRequestClose(server, post); registerPrClose(server, post)
    // 12/1: 대화 내용 · 저장소 상태를 셸(curl · git 반복문) 없이 읽는다. 중앙에게만 (다른 대화가 다른 프로젝트의 대화를 읽지 않게)
    if (get) { registerCentralReadTools(server, get, ro); registerSettingsRead(server, get, ro) }
    // 12/1: 합쳐진 작업 사본 치우기 · main 받기는 서버가 확인하고 대신 한다 (중앙의 셸에서는 git 쓰기를 뺐다)
    registerCentralTidyTools(server, post)
  }
}

/** 연결 안내의 피드백 줄: 피드백 도구가 있는 앱 밖 입구(pnpm mcp)에만 (12/1) */
export const FEEDBACK_INSTRUCTION = 'App feedback, when the user asks: feedback_list → feedback_read with take: true → handle by the feedback handling rules (about, section feedback/feedback-rules) → feedback_answer.'

/** 앱 밖 에이전트가 피드백을 맡는 이름: pnpm agent:feedback --me의 기본값과 같게 (FEEDBACK_AGENT, 없으면 agent-<컴퓨터 이름>) */
export const feedbackAgentName = (env: NodeJS.ProcessEnv = process.env, host = os.hostname()): string =>
  (env.FEEDBACK_AGENT?.trim() || `agent-${host}`).replace(/[^\w.@-]+/g, '-').slice(0, 60)

/**
 * 보고서를 작업 명세로 (12/2 PR1b, docs/feedback/agent.md 9절): feedback_answer 두 입구가 함께 받는 명세 칸과 그 규칙.
 * 앱이 status.yaml에 적고, 피드백 화면의 보고서가 완료 조건 · 범위 · 작업 정보로 보인다
 */
export const SPEC_RULES = ' A new handling is a work spec the user approves: write understood (one sentence: what changes), done_when (checkable sentences, one fact each), scope (change / keep, one item per line), target (screen route, data-ui name, files) and verify (how to check). Short plain sentences, one fact per sentence. Do not start building while the handling has an open ask. A comment with edit is the user\'s edit of the report: put it into the next version (state + the edited fields) and answer that comment in replies. Mark a done_when line pr: true when it passes in the PR. Never send app with state: a new handling is not in the app yet (refused). Mark app (true = now) only with spec fields alone (no state), after you checked the line in the app: the app takes it only when it can check that this handling\'s PR is merged and in the running app, otherwise it refuses and says why. Spec fields without state replace only those fields of the current version, each field whole: send the full done_when list (keep the pr and app values of lines you do not change). A new handling (state) always starts a new version and drops the pr and app marks of done_when lines it carries over. Mark a line user: true only when you cannot check it yourself (for example the installed Mac app window): the user checks it in the app, and closing the item is that check. Never use user for work that is left or that you could check. Keep the user marks when you resend done_when.'
/** 새 처리가 통과 표시를 뗐다는 말 (12/28): 말없이 떨어지면 7/8이 0/8이 된 것을 에이전트가 모른다 */
const droppedNote = (n: number | undefined) => n ? ` ${n} done_when line${n > 1 ? 's' : ''} lost the pr or app mark in this new version.` : ''
const specArgs = {
  done_when: z.array(z.object({ text: z.string(), pr: z.boolean().optional(), app: z.union([z.literal(true), z.string()]).optional(), user: z.boolean().optional() })).optional().describe('Done-when conditions, one checkable sentence each; pr: true = passes in the PR; app: true = checked in the app version that contains the PR (the app writes the time); user: true = only the user can check it'),
  scope: z.object({ change: z.array(z.string()), keep: z.array(z.string()) }).optional().describe('What this changes and what it keeps, one item per line'),
  target: z.string().optional().describe('Where: screen route, data-ui name and files'),
  verify: z.string().optional().describe('How to check it: tests, screen pictures, browser checks'),
}

/**
 * 피드백 도구 (12/1 사용자 결정 「자주 쓰는 피드백 일은 셸 명령 대신 MCP 도구로」: 짧은 정해진 출력, 사용법을 읽지 않음, 명령마다 묻지 않음).
 * - 중앙: feedback_list · feedback_read (처리는 하위 대화에 맡긴다. 처리 기록 도구는 주지 않는다)
 * - 앱 고치기 대화(피드백 대화 포함): feedback_list · feedback_read (처리 기록은 위의 대화용 feedback_answer). feedback_list는 12/8 #926: 피드백 대화가
 *   제 항목과 함께 처리할 항목 · 이미 다른 곳이 맡은 항목을 셸 없이 본다 (맡지는 않는다: 앱이 맡긴 항목만 처리한다)
 * - 앱 밖 에이전트(pnpm mcp, outside로 밝힌 입구만): feedback_list · feedback_read(take로 맡기) · feedback_answer(key와 맡는 이름으로, 적기 전에 다시 맡는다) ·
 *   feedback_release(맡음 풀기, 12/8 #926: pnpm agent:feedback --release와 같다)
 * 프로젝트 대화에는 주지 않는다. 맡기는 pnpm agent:feedback --me와 같은 handoff.yaml (agentFeedbackTick.ts takeFeedback)
 */
function registerFeedbackTools(server: McpServer, o: Parameters<typeof registerChatTools>[1]): void {
  const { opts, post, call, ro } = o
  // 앱 밖 입구는 pnpm mcp(startStdio)가 밝힌 것만: id가 빠졌다고 앱 밖으로 보지 않는다 (ACP 입구는 central을 넘기지 않는다, 12/1 검토)
  const outside = !!opts.outside && !opts.appChat && !opts.chat && !opts.central
  if (!outside && !opts.central && !opts.appChat) return
  if (outside && o.get) registerOutsideChatTools(server, o.get, post, ro)
  const me = feedbackAgentName()
  const meArg = z.string().regex(/^[\w.@-]{1,60}$/).optional().describe(`Name you take items under in handoff.yaml (default ${me}, the same default as pnpm agent:feedback --me)`)
  if (opts.central) {
    server.registerTool('feedback_list', {
      title: 'Feedback for the agent',
      description: 'App feedback items that are the agent\'s turn now (new items, revise requests, unanswered comments): key, kind, screen part (target), text, reasons, taken (another computer or the cloud routine claimed it: skip), by (the name that took it in this turn), chat (a conversation here already handles it). Use it when the user asks to handle new feedback, then open one feedback sub-conversation per item with chat_open (feedback = its key). The app keeps one conversation per feedback item: an item that already has one (chat) gets new turns there, also when that conversation rests waiting for the user.',
      inputSchema: {},
      annotations: ro,
      // group(묶어 맡기기 번호)는 앱의 자동 맡기기 몫이라 중앙에게 주지 않는다 (12/1 피드백: 중앙 안내의 「한 건에 대화 하나」와 어긋났다)
    }, async () => call('/api/agent-central/feedback', (b: { items: { group?: number }[] }) => b.items.map(({ group: _g, ...r }) => r)))
  } else if (outside) {
    server.registerTool('feedback_list', {
      title: 'Feedback for the agent',
      description: 'App feedback items that are the agent\'s turn now (new items, revise requests, proceed or discuss, unanswered comments): key, kind, screen part (target), text (shortened), reasons, by (the name that took it in this turn; skip items another name took), chat (a conversation in the app already handles it: skip). Then feedback_read with take: true on the item you will handle, handle it by the feedback handling rules (about, section feedback/feedback-rules), and record it with feedback_answer. Do not edit the feedback files and do not also run pnpm agent:feedback.',
      inputSchema: {},
      annotations: ro,
    }, async () => call('/api/agent-central/feedback', (b: { items: { group?: number; taken?: boolean }[] }) => b.items.map(({ group: _g, taken: _t, ...r }) => r)))
  } else {
    // 앱 고치기 · 피드백 대화 (12/8 #926): 목록만 본다. 맡기와 처리 기록은 앱이 맡긴 제 항목의 것이다
    server.registerTool('feedback_list', {
      title: 'Feedback for the agent',
      description: 'App feedback items that are the agent\'s turn now (new items, revise requests, proceed or discuss, unanswered comments): key, kind, screen part (target), text (shortened), reasons, taken (another computer or an outside agent claimed it), by (the name that took it in this turn), chat (a conversation in the app already handles it). Read only: use it to see related items or whether an item is already handled. Handle only the item(s) the app gave this conversation; do not take others (ask the user, who can hand them off).',
      inputSchema: {},
      annotations: ro,
    }, async () => call('/api/agent-central/feedback', (b: { items: { group?: number }[] }) => b.items.map(({ group: _g, ...r }) => r)))
  }
  // 11/30 피드백 「중앙 대화 › 도구」: feedback_list는 글을 줄여 보인다
  const item = (key: string) => call(`/api/feedback/item?key=${encodeURIComponent(key)}`, (b: { entry: unknown }) => b.entry)
  const readDescription = 'One app feedback item in full, by its key (feedback_list and wake-ups shorten the text): the user\'s text, kind, screen part, picture path, the handling record (state, note, ask, revised), the user\'s verdict and comments, and items merged into it. Read it before you decide or tell the user about an item.'
  const keyArg = z.string().describe('Feedback key as feedback_list shows it (date time target, e.g. "2026-11-30 02:19 계정")')
  if (!outside) {
    server.registerTool('feedback_read', { title: 'Read one feedback item', description: readDescription, inputSchema: { key: keyArg }, annotations: ro }, async ({ key }) => item(key))
    return
  }
  // 앱 밖 에이전트: 읽기와 함께 맡는다 (take). 맡기는 handoff.yaml에 적는 일이라 읽기 전용 표시를 붙이지 않는다
  server.registerTool('feedback_read', {
    title: 'Read (and take) one feedback item',
    description: `${readDescription} take: true also takes the item under your name before you work on it (handoff.yaml, like pnpm agent:feedback --me): refused when it is not the agent's turn, another name took it in this turn, or a conversation in the app handles it. A take lapses after 3 hours.`,
    inputSchema: { key: keyArg, take: z.boolean().optional().describe('Take the item before you work on it'), me: meArg },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ key, take, me: name }) => {
    if (!take) return item(key)
    const r = await post('/api/agent-feedback/take', { key, me: name ?? me })
    if (!r.ok) return r.error
    const b = z.object({ by: z.string(), until: z.string().optional(), shared: z.boolean() }).parse(r.body)
    const read = await item(key)
    if (read.isError) return read
    return text(`Taken as ${b.by}${b.until ? ` until ${b.until}` : ''}${b.shared ? ' (pushed to the personal repository)' : ''}.\n${read.content[0]!.text}`)
  })
  server.registerTool('feedback_release', {
    title: 'Release taken feedback',
    description: 'Release the items you took under your name in handoff.yaml (like pnpm agent:feedback --release), when you end without handling them, so the app or another agent can take them right away instead of waiting 3 hours. key = release that item only; without key every item taken under your name is released. Items another name or an app conversation took are not touched. A computer name (the name app conversations take items under) is refused.',
    inputSchema: { key: keyArg.optional(), me: meArg },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ key, me: name }) => {
    const r = await post('/api/agent-feedback/release', { ...(key && { key }), me: name ?? me })
    if (!r.ok) return r.error
    const b = z.object({ released: z.number(), shared: z.boolean() }).parse(r.body)
    return text(b.released ? `Released ${b.released} item${b.released > 1 ? 's' : ''} taken as ${name ?? me}${b.shared ? ' (pushed to the personal repository)' : ''}.` : `Nothing is taken as ${name ?? me}${key ? ` for ${key}` : ''}.`)
  })
  server.registerTool('feedback_answer', {
    title: 'Record feedback handling',
    description: 'Write the handling record of one app feedback item (the app writes status.yaml for you; never edit the feedback files). The app takes the item under your name again right before writing and writes nothing when another name or an app conversation took it, or when it is not the agent\'s turn. state + note write a new handling: follow the feedback handling rules §3 (수정 → 반영 · 확인 필요 with ask · 거절; 질문 → 답변; 제안 → 동의 · 나중에 · 거절; 보류 with ask for an item on hold); the note\'s first line is one fixed answer phrase (수정 완료 (#PR) · 확인 필요 · 답변: 있음/없음/일부 · 의견에 동의 (크기) · 나중에 · 거절). When redoing a revision request the app moves the previous handling to revised; add miss and lesson. pr = the pull request of the fix (written as commit "#n" with 반영). replies = answers to unanswered comments (to = the comment\'s at); send replies without state to answer only. An item left by the central conversation that the user has not confirmed yet is answered only with 확인 필요 (동의 for a suggestion) and ask. Verdicts, mockups and after pictures are not written here: the user gives verdicts on the feedback screen.' + SPEC_RULES + ' This tool works only while it is the agent\'s turn, with one exception: a new app (✓) mark. Send it as done_when alone (no state) after the handling\'s PR (commit "#n") is merged, the running app contains it and you checked the line in the app; the app takes it only when it finds that PR in the running app\'s commits. After 반영 (the user\'s turn) only that call is taken: the whole done_when list with text, order, pr marks and existing ✓ unchanged, adding only new app marks.',
    inputSchema: {
      key: keyArg,
      state: z.enum(['반영', '거절', '확인 필요', '답변', '동의', '나중에', '보류']).optional().describe('Handling state'),
      note: z.string().optional().describe('The answer the user reads; first line is the fixed phrase'),
      understood: z.string().optional().describe('The request as understood'),
      cause: z.string().optional().describe('Cause'),
      clean: z.string().optional().describe('The feedback text, grammatically corrected'),
      ask: z.string().optional().describe('One sentence the user must decide'),
      waits_pr: z.number().int().positive().optional().describe('Another conversation\'s open pull request the rest of this item waits for (with state and note, without ask). While it is open the item is nobody\'s turn; when it is merged or closed the app wakes the conversation that handled this item'),
      miss: z.enum(FEEDBACK_MISSES).optional().describe('When redoing a revision request: why the previous handling was sent back'),
      lesson: z.string().optional().describe('When redoing: one line on what to do differently next time'),
      pr: z.number().int().positive().optional().describe('Pull request number of the fix (with 반영)'),
      replies: z.array(z.object({ to: z.string(), note: z.string() })).optional().describe('Answers to unanswered comments'),
      ...specArgs,
      me: meArg,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ me: name, ...a }) => {
    const r = await post('/api/agent-feedback/answer', { ...a, me: name ?? me })
    if (!r.ok) return r.error
    const b = z.object({ state: z.string().optional(), dropped: z.number().optional(), replies: z.number() }).parse(r.body)
    return text(`Recorded${b.state ? ` ${b.state}` : ''}${b.replies ? `, ${b.replies} replies` : ''} on ${a.key}. The feedback screen shows it now.${droppedNote(b.dropped)}${b.dropped ? ' Next time send done_when with state, with pr: true on the lines that pass in the PR.' : ''}`)
  })
}
