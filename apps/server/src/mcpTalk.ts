/** 대화끼리 말하는 도구 (명세 111, 서버 agentTalk.ts): 프로젝트 대화의 chat_message, 그 프로젝트 주 대화의 chat_open */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { KidOpened, RequestClosed, TALK_TURNS, TALK_WAIT_MIN, Talked } from '@rw/core/contract/agentTalk'
import { ALARM_MAX_MIN, ALARM_MIN_MIN, AlarmSet } from '@rw/core/contract/agentAlarm'
import { ConfirmAsked } from '@rw/core/contract/agentConfirm'
import { FilesCommitted } from '@rw/core/contract/agentChats'
import { InfoAsked, InfoPatch } from '@rw/core/contract/projectInfoCard'
import { SCREEN_PAGES_MAX, ScreenAskBody, ScreenPageAsk, ScreenQuizAsk, ScreenShown } from '@rw/core/contract/screenCard'
import { TASK_CARD_ASKS_MAX, TaskAsked, TaskCardAsk, TaskDraft } from '@rw/core/contract/taskCard'
import { CanonAsked, CanonWhy } from '@rw/core/contract/canon'
import { TopicAsked, TopicChange } from '@rw/core/contract/topicCard'
import { StudyAskBody, StudyAsked, StudyDraft, StudyDraftChapter, StudyNoteAskBody, StudyNoteAsked } from '@rw/core/contract/studyCard'
import type { Text } from './mcp.js'
import { PICK_INPUT } from './openPick.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const LIMIT = `Not sent: the conversations used the ${TALK_TURNS} turns they may take on one user message. The app asks the user; if the user allows more, the app does this itself. Do not retry. Continue without it, or end your turn and say what is left.`
const GONE = { archived: 'it is archived', missing: 'there is no such conversation on this computer', unopened: 'the user has not opened that main conversation yet' } as const

/** chat_message의 답 */
export function talkedText(b: Talked): string {
  if (b.result === 'limit') return LIMIT
  if (b.result === 'gone') return `Not sent: no conversation to receive it ("${b.to}": ${GONE[b.why ?? 'missing']}). It is not woken or restored. Continue without it.`
  if (b.result === 'late') return `Stored for the user in "${b.to}", but it does not wake that conversation: the request was already closed.`
  return b.ask ? `Sent to "${b.to}" as request ${b.ask}. Its answer wakes this conversation; without one in ${TALK_WAIT_MIN} minutes the app tells you so. Do not wait or poll: carry on, or end your turn.` : `Sent to "${b.to}".`
}

/** 중앙이 하위 대화 없이 요청(central_help)을 닫는다 (12/18 피드백): 요청한 대화에 한 줄, 깨우지 않는다 */
export function registerRequestClose(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>): void {
  server.registerTool('request_close', {
    title: 'Close a request',
    description: 'Close a request another conversation sent you with central_help when no sub-conversation takes it: result done = you settled it yourself, declined = it will not be done. The app leaves one line with your text in that conversation without waking it; its agent reads it in its next turn. Use chat_send instead when that conversation must go on right now with your answer. Not needed for work you handed over with request: chat_close reports that.',
    inputSchema: { id: z.string().describe('Id of the conversation that asked'), result: z.enum(['done', 'declined']), text: z.string().max(2000).describe('One line the user also reads: the result, or why not') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post('/api/agent-central/request-close', a)
    if (!r.ok) return r.error
    const b = RequestClosed.parse(r.body)
    return text(b.left ? `Closed: one line left in "${b.title}"` : `Closed. "${b.title}" is archived or deleted, so no line was left`)
  })
}

/** 확인 예약 (12/23 피드백 「백그라운드 작업」, agentAlarm.ts): 중앙이 아닌 앱 안 모든 대화 */
export function registerWakeTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  server.registerTool('wake_later', {
    title: 'Wake me later',
    description: 'Have the app wake this conversation after the time you expect a long calculation (or another outside wait) to need, instead of keeping a command waiting for it. Start the calculation in its own session first (setsid, not nohup), so that it does not end with this conversation\'s process, and write its output to a log file. Then call this and end your turn: waiting costs nothing, and the app sends you the check text at that time, also after an app restart. One per conversation: a new call replaces the one before. The user sees it under 백그라운드 in the work status and can remove it. Not for commands that finish within minutes (run_in_background) or for CI (app_checks).',
    inputSchema: {
      minutes: z.number().int().min(ALARM_MIN_MIN).max(ALARM_MAX_MIN).describe('Minutes from now: your estimate of the time it still needs, a little generous'),
      check: z.string().min(1).max(1000).describe('What to check then, complete in itself: process id, log or result file, and what to do when it is done'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/alarm`, a)
    if (!r.ok) return r.error
    const b = AlarmSet.parse(r.body)
    return text(`Set: the app wakes this conversation at ${new Date(b.at).toString().slice(0, 21)} (local time)${b.replaced ? ', replacing the earlier one' : ''}. Do not wait or poll. Go on with other work, or tell the user the expected time in one line and end your turn.`)
  })
}

/** 격리된 Codex 대화의 커밋 (명세 138, codexCommit.ts): 그 격리는 .git을 읽기만 하게 둔다 */
function registerCommitTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  server.registerTool('file_commit', {
    title: 'Commit files',
    description: 'Commit the files you name, as they are now, to the current branch of this conversation\'s work folder. Use it instead of git commit: your sandbox keeps .git read only. Only the named files go in (a deleted file too), not folders, and not files another conversation is editing; nothing is pushed. Hooks of the repository do not run, so run its checks yourself first. Not for workbench/, which the app commits.',
    inputSchema: {
      files: z.array(z.string().min(1).max(1000)).min(1).max(200).describe('Paths from the top of the work folder'),
      message: z.string().min(1).max(4000).describe('Commit message'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/commit`, a)
    if (!r.ok) return r.error
    const got = FilesCommitted.parse(r.body)
    return text(`Committed ${got.commit}. Hooks did not run and nothing was pushed.${got.others ? ` The app has no record that this conversation edited these files (changes made by shell commands are not recorded). If they are not yours, tell the user: ${got.others.join(', ')}` : ''}`)
  })
}

/** 확정을 묻는 카드 (명세 95, agentConfirmCard.ts): 프로젝트의 주 대화와 하위 대화. 카드만 연다 */
function registerConfirmTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  server.registerTool('confirm_ask', {
    title: 'Ask to confirm a branch',
    description: 'Ask the user to confirm one finished branch of this project\'s repository. It only opens a card in this conversation; nothing is pushed until the user answers. The user picks: confirm (the app pushes the branch, opens the pull request and merges it with a merge commit once the checks are green), pull request only, no, or a note to you. With only "push" the card asks just to push the branch (for example a backup): the user picks push, no, or a note, and the app opens no pull request and merges nothing (title and items then stay in the app). Either way the branch needs at least one commit that the default branch lacks. The repository is this project\'s and the target is its default branch on GitHub. Commit everything first: a commit made after the card opens stops it. Title and items become the pull request text, so write them for a reader of the repository and put no private content in them. Do not wait or poll: end your turn, the app wakes this conversation with the result. Calling it again for the same branch replaces the unanswered card.',
    inputSchema: {
      branch: z.string().max(200).describe('Local branch that holds the commits; not the default branch'),
      title: z.string().max(200).describe('Pull request title, one line'),
      items: z.array(z.object({
        text: z.string().max(500).describe('One sentence: what changes'),
        commits: z.array(z.string()).min(1).max(50).describe('Hashes of the commits that make this change (7 to 40 characters)'),
      })).min(1).max(30).describe('What the branch changes. Cover every commit: the card shows commits without a description separately'),
      only: z.literal('push').optional().describe('"push" = only push the branch, without a pull request or merge. Leave out for finished work that should reach the default branch'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/confirm`, a)
    if (!r.ok) return r.error
    const b = ConfirmAsked.parse(r.body)
    return text(`Card opened${b.replaced ? ', replacing the earlier one for this branch' : ''}: ${a.only ? `push only, ${b.branch}` : `${b.branch} → ${b.base}`} in ${b.repo}${b.public ? ' (public: the user must type a sentence)' : ''}. Nothing is pushed yet.${b.loose ? ` ${b.loose} commits have no description; the card shows them as such.` : ''} Tell the user in one line and end your turn.`)
  })
}

/** 이미 있는 주제의 이름과 설명을 바꾸자고 묻는 카드 (12/25 피드백 18:59, agentTopicCard.ts). 카드만 연다 */
function registerTopicTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  server.registerTool('topic_propose', {
    title: 'Propose a topic change',
    description: 'Propose a new name or description for one existing topic of this project, for example when its notes no longer match the description. It only opens a card in this conversation that shows the text before and after; nothing changes until the user presses Change on the card. The user can also edit your values first, or refuse. This is the only way for you to change an existing topic: do not edit workbench/research.yaml for it. The preview, star and done mark of a topic cannot be proposed, and a topic cannot be deleted. Read the topic ids and values now with project_status first. End your turn after the call: the answer comes with the user\'s next message. A new call for the same topic replaces its unanswered card, so send every field you want changed; cards of other topics stay.',
    inputSchema: {
      topic: z.string().max(200).describe('Id of the topic'),
      changes: TopicChange.describe('Only the fields to change, with their whole new value. title: one line, up to 80 characters. description: up to 1000 characters; $…$ is math; empty removes it'),
      why: z.string().max(300).describe('One sentence the user reads on the card: why change it now. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/topic`, a)
    if (!r.ok) return r.error
    const b = TopicAsked.parse(r.body)
    return text(`Card opened${b.replaced ? ', replacing the earlier unanswered one for this topic' : ''} for the topic "${b.title}": ${b.fields.join(', ')}. Nothing is changed yet. Tell the user in one line and end your turn.`)
  })
}

/** 작업 노트를 정본으로 옮기자고 묻는 카드 (명세 156 PR 3, agentCanonCard.ts). 카드만 연다 */
function registerCanonTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const why = CanonWhy.shape
  server.registerTool('canon_propose', {
    title: 'Propose a canonical note',
    description: 'Propose to move one task note to the canon: a topic note the user has reviewed and that later work relies on. Propose it when the note settles one result or explains one thing, will not change soon, has no open gap, and can be read without the task. It only opens a card in this conversation and above the note; nothing moves until the user presses Move on the card. Before the call, look with note_list and note_read for a canonical note with the same content, and name it in same if there is one: the user can then ask you to merge instead. A LaTeX note cannot be proposed. One call is one note. End your turn after the last call: the answers come with the user\'s next message. A new call for the same note replaces its unanswered card.',
    inputSchema: {
      file: z.string().max(1000).describe('Path of the task note, as note_list gives it'),
      topic: z.string().max(200).optional().describe('Id of the topic where it fits best (project_status lists them). The user can pick another. Leave it out when none fits'),
      why: z.object({
        stable: why.stable.describe('Why it will not change soon: what is settled'),
        complete: why.complete.describe('Why there is no gap: what was checked and how. Say it here when something is still unchecked'),
        alone: why.alone.describe('Why it can be read without the task: which terms and conditions it explains or links'),
      }).strict().describe('One short sentence each, which the user reads on the card. In the language of the conversation'),
      same: z.object({ file: z.string().max(1000).describe('Path of the canonical note'), why: z.string().max(300).describe('One sentence: what overlaps and what is new') }).strict().optional().describe('A canonical note with the same content, if there is one'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/canon`, a)
    if (!r.ok) return r.error
    const b = CanonAsked.parse(r.body)
    return text(`Card opened${b.replaced ? ', replacing the earlier unanswered one for this note' : ''} for "${b.title}". Nothing is moved yet. Tell the user in one line and end your turn.`)
  })
}

/**
 * 새 작업을 카드로 제안한다 (12/26 피드백 19:15, agentTaskCard.ts): 프로젝트의 주 대화만. 카드만 연다.
 * 쓰는 법은 여기에 둔다: 주 대화의 처음 안내(agentMainChat.ts)는 이미 열린 주 대화에 닿지 않는다
 */
function registerTaskTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const f = TaskDraft.shape
  server.registerTool('task_propose', {
    title: 'Propose a task',
    description: `Propose one new task of this project on a card, when the user asks you to add tasks or agrees to a next step. One call opens one card for one task; for several tasks call it once per task, in the order you suggest. It creates nothing: the user presses Create, edits it first, or refuses, and creating starts no work and opens no conversation.
Before the first call, read task_list. If a similar task exists, open no card for that one: name the existing task with a link and its state, and ask the user whether to continue it or make a new one.
A task is good when a conversation that has not seen this one can start from it. Look these up in the project (notes, records, finished tasks, handover files) before you write: why it is worth doing and what the result decides (why); what was already done and found (sofar); what to start from (refs); when to finish or give up (end); what to leave alone and any limit on time or size (limits); what to leave behind (output). Write only what you know. Leave out a field that does not matter for this task: a short task needs only title, task and why. Never invent a value to fill a field. When something you do not know would change the work, put it in asks for that field, at most ${TASK_CARD_ASKS_MAX} questions; the user answers on the card, and an unanswered question stays in the task as "not known yet".
End your turn after the last call: the answers come with the user's next message. A new call with the same title replaces its unanswered card; other cards stay.`,
    inputSchema: {
      title: f.title.describe('One line, up to 80 characters: what this task settles or makes. In the language of the conversation'),
      task: f.task.describe('What to do, as free Markdown: paragraphs, lists and $…$ math show on the card as they are. Use ### or smaller for headings'),
      why: f.why.describe('One or two sentences: what the result decides. Required unless asks has a question for why'),
      end: f.end.describe('When it is finished, or when to give up'),
      refs: f.refs.describe('What to start from. Each item is a file path from the top of the repository, [[concept note name]] or [@bib key]; these show as chips, and one that does not exist is refused. Other short text is kept as text'),
      sofar: f.sofar.describe('What was already done and found'),
      limits: f.limits.describe('What not to do, and limits on time or size'),
      output: f.output.describe('What to leave behind: a figure, a table, a changed note'),
      asks: z.array(TaskCardAsk).optional().describe('Questions to the user, at most one per field. field: the field the answer belongs to; q: one sentence in the language of the conversation'),
      slug: z.string().max(100).optional().describe('English words for the file name (a-z, 0-9, hyphens). Give it when the title is not in English'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ asks, slug, ...draft }) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/task`, { draft, ...(asks && { asks }), ...(slug && { slug }) })
    if (!r.ok) return r.error
    const b = TaskAsked.parse(r.body)
    return text(`Card opened${b.replaced ? ', replacing the earlier unanswered one with this title' : ''}: "${b.title}". ${b.open} task card${b.open === 1 ? ' waits' : 's wait'} for the user. No task exists yet. After the last card, tell the user in one line and end your turn.`)
  })
}

/** 프로젝트 정보를 바꾸자고 묻는 카드 (12/23 피드백 09:12, agentInfoCard.ts): 프로젝트의 주 대화와 하위 대화. 카드만 연다 */
function registerInfoTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  registerTopicTool(server, post, chat)
  registerCanonTool(server, post, chat)
  server.registerTool('project_info_propose', {
    title: 'Propose project info',
    description: 'Propose a change to this project\'s info, for example when its goal, scope or stage no longer matches the description. It only opens a card in this conversation that shows the changed fields; nothing changes until the user presses Change on the card. The user can also edit your values first, refuse, or send a comment. This is the only way for you to change project info: do not edit workbench/research.yaml for it. The start date and "Show in the rail" cannot be proposed. Read the values now with project_status first. End your turn after the call: the answer comes with the user\'s next message. A new call replaces the unanswered card, so send every field you want changed.',
    inputSchema: {
      changes: InfoPatch.describe('Only the fields to change, with their whole new value. title: up to 80 characters. question: the description, the basic intro of the project, up to 1000 characters; lines that start with "- " are a list, $…$ is math, [note name](path in the repository) links a note. summary: the short description on the project card, one plain line of up to 80 characters. kind: research or work. fields: all fields, not only the new ones. state: active, paused or done (done archives the main conversation). image: figure:<figure id> or the path of a picture file (svg, png, jpg) in this repository, or empty to remove it. color: null is automatic. folders: every top-level folder outside the standard ones (folders: of research.yaml), one "folder — description" line each'),
      why: z.string().max(300).describe('One sentence the user reads on the card: why change it now. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/info`, a)
    if (!r.ok) return r.error
    const b = InfoAsked.parse(r.body)
    return text(`Card opened${b.replaced ? ', replacing the earlier unanswered one' : ''} for "${b.title}": ${b.fields.join(', ')}. Nothing is changed yet. Tell the user in one line and end your turn.`)
  })
}

/** 부품으로 조립한 카드 (명세 176, agentScreenCard.ts): 설명 · 자료 넘겨 보기. 배치는 앱이 한다 */
function registerScreenTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const p = ScreenPageAsk.shape, quiz = ScreenQuizAsk.shape
  server.registerTool('screen_show', {
    title: 'Show as a screen',
    description: 'Show one card in your answer that the user pages through: an explanation in steps, existing outputs, pictures and slides one after another, or questions to answer. Use it when the user asks to see, present or go through something, and whenever they ask for a quiz, practice questions or a test of what they learned. You choose only the content; the app does the layout. It makes no file. Make questions only when the user asks for them. Do not repeat the card\'s content in your answer, and never write a question\'s answer anywhere but quiz: the app shows answer, why and from only after the user has answered. The user can page ahead, so no page may give away the answer of another. For a file to present elsewhere, or a layout these parts cannot make, write HTML and use output_add instead.',
    inputSchema: {
      title: ScreenAskBody.shape.title.describe('Title of the card, in the language of the conversation'),
      pages: z.array(z.object({
        title: p.title.describe('What this page says, one line'),
        show: p.show.describe('One existing output, picture or PDF, drawn above the text: its path from the top of the repository. Add #3 for the third slide or PDF page'),
        text: p.text.describe('Markdown with tables and $…$ math. Keep it to what fits on one page'),
        quiz: z.object({
          q: quiz.q.describe('The question. Ask for understanding, not for wording'),
          choices: quiz.choices.describe('Two to five choices. Omit for a short written answer'),
          answer: quiz.answer.describe('With choices: the number of the right one, such as "2". Without: a model answer'),
          why: quiz.why.describe('Why it is right, and why the likely wrong answer is wrong'),
        }).strict().optional().describe('One question on this page. from is required with it'),
        from: p.from.describe('Sources: file path, [[concept note name]] or [@bib key]'),
      }).strict()).min(1).max(SCREEN_PAGES_MAX),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/screen`, a)
    if (!r.ok) return r.error
    const b = ScreenShown.parse(r.body)
    return text(`The card "${b.title}" (${b.pages} page${b.pages === 1 ? '' : 's'}) is in the conversation. Finish with one or two sentences.${a.pages.some((x) => x.quiz) ? ' You do not see what the user answers, or whether they have. Never write a question\'s right answer in chat, even if they ask you to explain the question, until they attach it with their answer. Until then help with the terms and a hint, and stop there. The button 「대화에 첨부」 (Attach to chat) appears on a question only after they answer it: mention it when they want to talk over an answer they gave.' : ''}`)
  })
}

/** 공부 주제의 초안이나 목차 조율안을 낸다 (명세 181 PR 2, agentStudyCard.ts). 공부 화면에 보일 뿐이고 저장하지 않는다 */
function registerStudyTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const f = StudyDraft.shape, c = StudyDraftChapter.shape
  server.registerTool('study_propose', {
    title: 'Propose a study topic',
    description: 'Propose a new study topic (one exam, one course, or one concept the user wants to learn), or a change to an existing one, as a draft on the study page. It saves nothing until the user accepts it there. Use it when the user asks to make something a study topic or to change its description or outline. If you have study_chapter, read it first: without arguments it lists the topics, with plan the numbered chapters. A new call replaces the unanswered draft, so send the whole draft. End your turn after the call.',
    inputSchema: {
      topic: StudyAskBody.shape.topic.describe('Id of an existing topic to change. Leave it out for a new topic'),
      new_topic: StudyAskBody.shape.fresh.describe('true to propose a separate new topic from a conversation that adjusts an existing one. The existing topic stays as it is'),
      title: f.title.describe('Name of the topic. Required for a new topic'),
      summary: f.summary.describe('One line: what it covers'),
      due: f.due.describe('The day to finish (YYYY-MM-DD) and its name, such as the exam day. Only when the user gave one'),
      about: f.about.describe('Lists of short lines: goal, scope, out (left out on purpose), why (what started it), level (what the user knows), how (how the user studies), agent (how to help). Only what the user said or what follows from it'),
      refs: f.refs.describe('References to add: key of a library paper, or text and url. use: 주교재 (main textbook), 목차의 근거 (source of the outline), 문제 (problems) or 보충 (extra)'),
      chapters: z.array(z.object({
        was: c.was.describe('Number of the existing chapter this is. It keeps its progress and notes, and the fields you leave out'),
        title: c.title.describe('Required for a new chapter'),
        group: c.group.describe('Subject or part it belongs to'),
        goals: c.goals.describe('What the user can do after it, one to three'),
      }).strict()).optional().describe('The whole outline in order. An existing chapter you leave out is removed with its progress'),
      why: StudyAskBody.shape.why.describe('One sentence the user reads next to the link to the draft: what it does. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ topic, new_topic: fresh, why, ...draft }) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/study`, { draft, why, ...(topic && { topic }), ...(fresh && { fresh }) })
    if (!r.ok) return r.error
    const b = StudyAsked.parse(r.body)
    return text(`The draft for "${b.title}" is on the study page${b.replaced ? ', replacing the earlier one' : ''}. Nothing is saved yet. Tell the user in one or two lines and end your turn.`)
  })
}

/** 사용자가 지식에 넣자고 한 개념의 노트를 공부 안에 마련한다 (명세 175 PR 4, agentStudyCard.ts). 지식에는 쓰지 않는다 */
function registerStudyNoteTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const f = StudyNoteAskBody.shape
  server.registerTool('study_note_ready', {
    title: 'Ready a study note for Knowledge',
    description: 'When the user asks to put a concept they studied into the knowledge library: get a study note for that one concept ready for them to read. It opens the study note of that concept, or a copy when Knowledge already has the concept, or creates an empty one in the chapter. Nothing enters Knowledge: the user reads the note beside this conversation, asks for changes, and puts it in with the button under the note. Use it only when the user asks, one call per concept. Then fill or improve the note with concept_edit (baseHash = the returned hash): write only that concept, from what the user wrote in their study notes, and leave those notes as they are. Afterwards say in one or two lines what you wrote and what you were unsure of, and end your turn.',
    inputSchema: {
      topic: f.topic.describe('Topic id, from study_chapter'),
      chapter: f.chapter.describe('Number of the chapter it belongs to, from study_chapter. Needed when no chapter lists the concept yet'),
      title: f.title.describe('Name of the concept: the title of its concept note'),
      why: f.why.describe('One sentence the user sees with the link to the note: which note it comes from. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (b) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/study-note`, b)
    if (!r.ok) return r.error
    const a = StudyNoteAsked.parse(r.body)
    const what = a.made === 'copy' ? `Knowledge already has "${a.title}", so this is a study copy with the same text: add to it, and the user will see what changes` : a.made === 'note' ? 'the study note already had text: read it first with concept_read' : 'a new, empty study note'
    return text(`Study note ${a.id} (hash ${a.hash}) is ready: ${what}. Edit it with concept_edit. The link to it is in the conversation. Only the user puts it in Knowledge.`)
  })
}

export function registerTalkTools(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string, main: boolean, commits = false, library = false): void {
  if (commits) registerCommitTool(server, post, chat)
  // 라이브러리 대화가 부르면 서버가 늘 거절하는 카드 둘 (agentConfirmCard.ts · agentInfoCard.ts)
  if (!library) { registerConfirmTool(server, post, chat); registerInfoTool(server, post, chat) }
  registerScreenTool(server, post, chat)
  registerStudyTool(server, post, chat)
  if (library) registerStudyNoteTool(server, post, chat)
  const base = `/api/agent-chats/${encodeURIComponent(chat)}`
  const annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
  server.registerTool('chat_message', {
    title: 'Message another conversation',
    description: `Message another conversation of this project (ids from chat_list). kind ask = you need an answer (a question, work, "check whether this is right"): it wakes that conversation and its answer wakes this one. kind tell = a result or fact it should know: it does not wake it and takes no answer. To answer a request you received, pass its id as replyTo; only the first answer wakes the asker. Never send greetings, thanks or "received". Link to another conversation's claim instead of copying it. One user message pays for ${TALK_TURNS} turns between conversations (an ask takes two), so ask only what you cannot settle here.`,
    inputSchema: {
      kind: z.enum(['ask', 'tell']), to: z.string().describe('Conversation id from chat_list, or the asker\'s id when answering'),
      text: z.string().max(8000).describe('The message, complete in itself: that conversation does not see this one'),
      replyTo: z.string().optional().describe('Id of the request you answer (a-…)'),
    },
    annotations,
  }, async (a) => { const r = await post(`${base}/talk`, a); return r.ok ? text(talkedText(Talked.parse(r.body))) : r.error })
  if (!main) return
  if (!library) registerTaskTool(server, post, chat)
  server.registerTool('chat_open', {
    title: 'Open sub-conversation',
    description: 'Open a new conversation in this project and hand it one piece of work. This is the project\'s main conversation: only it can open conversations, and those it opens cannot open more. Use it for work that stands on its own; do short work here. It sends its result here as a notice when done; a notice does not wake this conversation, so when this turn\'s work must go on with the result, send it an ask with chat_message right after opening. Do not rewrite its task: link to it. To hand over an existing format 2 task that no conversation holds (or whose conversation is archived), pass its taskId: the new conversation holds the task and reads the goal, done condition, plan and references from the task file, so do not copy them. It also gets the user\'s comments that were not delivered.',
    inputSchema: {
      title: z.string().max(60).optional().describe('Short title the user sees in the conversation list. Required without taskId; with taskId the task title is used when you omit it'),
      task: z.string().max(20000).optional().describe('What to do: the user\'s own words, then the context it needs. With taskId: only what you add to the task file; omit it when there is nothing to add'),
      taskId: z.string().optional().describe('Id of an existing task to hand over (task_list)'),
      work: z.string().max(20).optional().describe('Id of the item in your work list (work_note, e.g. w3) this hands over: the app links the conversation to it and shows its real state there'),
      record: z.object({ target: z.string(), id: z.string() }).optional().describe('Only when the app gave you the user\'s answer to a record in this turn: that record. The new conversation answers under it and gets what the user writes there later'),
      ...PICK_INPUT,
    },
    annotations,
  }, async (a) => {
    const r = await post(`${base}/kids`, a)
    if (!r.ok) return r.error
    const b = KidOpened.parse(r.body)
    return text(b.result === 'limit' ? LIMIT : `Opened ${b.id} "${b.title}".`)
  })
}
