/**
 * 프로젝트 · 라이브러리 대화를 열 때의 줄 (명세 136): 모든 연구에 맞는 최소한만. 지침까지 합쳐 5,000자를 넘지 않는다 (researchGuide.test.ts).
 * 도구를 쓰는 법은 그 도구의 설명이 정본이라 여기서는 언제 부르는지만 적는다. 뺀 문장이 남은 곳: .agents/notes/2026-12-25-research-guide-cut.md
 */
import { alwaysAskBrief, LIBRARY_RID } from '@rw/core'
import { isProjectChat } from './agentResearchWrite.js'
import type { Brief } from './agentPrompts.js'
import { sandboxBrief } from './agentSandbox.js'
import { lines as L, type BriefLine } from './briefLines.js'

/** 쓰기 도구가 열린 대화의 한 줄. 닫힌 곳은 막힌 답이 알린다: 안내가 5,000자를 넘지 않게 짧게 둔다 (researchGuide.test.ts) */
export const FILE_WRITES_BRIEF = 'Edit code and data with Write and Edit.'
/**
 * 맥의 격리 안에서 pip 24.2 이상은 인증서를 확인하지 못한다: 맥의 인증서 확인 서비스에 묻는데 격리가 그 서비스를 열지 않는다 (12/25 실제 Claude Code 격리에서 확인,
 * .agents/notes/2026-12-25-spec-136-project-writes.md). 첫 설치부터 되게 미리 알린다. 인증서 확인은 끄지 않는다.
 * 환경 변수로 늘 켜지 않는다: pip 24.1까지는 그 값을 보면 어떤 명령도 시작하지 못한다. 파이썬을 쓰는 프로젝트에만 준다 (Lake 문단처럼)
 */
export const PIP_CERT_BRIEF = 'pip 24.2+ fails its certificate check here: add --use-deprecated=legacy-certs or use uv. Never turn the check off.'

/** 허락 카드의 「n개 삭제」 버튼은 지울 것을 다 읽은 명령에만 뜬다. 셸이 앞 차례의 cd를 기억하므로 앱은 상대 경로가 어디인지 모른다 (할 일 99).
 * 격리가 걸린 대화는 셸을 묻지 않으므로 받지 않는다 (5,000자를 넘지 않게) */
export const DELETE_PATHS_BRIEF = 'Delete with absolute paths, or start the line with cd /absolute/path &&, so the card lists what goes.'

/** 이 컴퓨터가 격리를 띄우지 못할 때의 줄 (중앙 · 토론 · 앱 개발은 agentPrompts.ts SANDBOX_BRIEF) */
export const NO_LOCAL_BRIEF = 'Shell commands cannot reach this computer (localhost, any port), even if allowed. Read app data with the workbench MCP tools.'

/** 다른 대화와 함께 쓰는 조각. agentPrompts.ts가 넘긴다: 값을 거기서 불러오면 두 파일이 서로 물린다 (importCycles.test.ts) */
export interface SharedParts {
  claude: boolean
  /** 고치는 범위 */
  scope: string
  helpTool: string
  /** 「Write to the user in …」 */
  writeIn: string
  ownOutput: string
  /** 앱 제안이 켜져 있는가 */
  proposals: boolean
  context: string[]
  plan: BriefLine[]
  parent: BriefLine[]
  busy: BriefLine[]
}

export function researchLines(o: Brief, p: SharedParts): BriefLine[] {
  const boxed = p.claude && !!o.boxed
  // 격리가 걸린 프로젝트 대화는 폴더 안의 코드와 자료를 쓰기 도구로 고친다 (명세 136 바꿀 것 3, 판정은 agentResearchWrite.ts)
  const fileWrites = boxed && isProjectChat(o.rid) && process.env.RW_AGENT_SANDBOX !== '0'
  // 고른 프로젝트만 고치고, 그 밖의 프로젝트 · 개념노트 · 앱 버그는 중앙 대화에 넘긴다 (11/19 사용자 결정)
  // 주제나 노트로 좁힌 대화: 노트는 그 범위만, 코드와 자료는 이 프로젝트 저장소 어디나 (12/26 사용자). 판정은 전부터 그랬고(agentResearchWrite.ts는 범위를 보지 않는다) 이 줄이 막고 있었다
  const narrow = (o.scope.kind === 'topic' || o.scope.kind === 'note') && o.write !== 'read'
  const outside = `${narrow ? 'Edit notes only there, code and data anywhere in this repository. Other projects and concept notes are read-only' : `Everything outside it is read-only${o.rid === LIBRARY_RID ? '' : ', concept notes too'}`}: read there only when needed.${o.asked ? '' : ` For a change there, or a bug in the app, call ${p.helpTool} once and go on. If refused, tell the user.`}`
  return [
    ...L('scope', `You work in Emergence Workbench on the project "${o.title}" (id ${o.rid}). The current folder is its repository.`,
      `Scope: ${p.scope}. ${o.scope.kind === 'all' ? 'Read any project when the work needs it. Changing another project or a concept note asks the user each time; change only what the work needs there.' : outside}`,
      o.write === 'read'
        ? `This conversation is read-only: do not change notes, records or files.${boxed ? '' : ' Commands that change files are blocked; reading and running commands follow the user\'s permission switches (the app may ask).'}`
        : `${o.asked ? 'You cannot write notes or records here.' : 'Write notes and records only with the workbench MCP tools; the user reviews each change.'} ${fileWrites ? `${FILE_WRITES_BRIEF}${o.python && process.platform === 'darwin' ? ` ${PIP_CERT_BRIEF}` : ''}` : 'The file editing tools are blocked.'}${boxed ? '' : ` ${DELETE_PATHS_BRIEF}`}`),
    ...L('work', o.guide
      ? `Follow the standing guidance at the end.${p.claude ? '' : ' Start with project_status, and read more only when needed.'}`
      : `Start with the workbench MCP tools: rules (project ${o.rid}) and project_status; keep reads short and read more only when needed.`),
    // 그 프로젝트의 노트 · 논문 · 개념노트 이름 (명세 87 PR 1, projectContext.ts): 묻지 않아도 무엇이 있는지 안다
    ...L('notes', ...p.context),
    // 늘 묻는 것 (12/1, 설정 › 권한과 자동화 범위와 같은 자료): 막힐 시도로 토큰을 쓰지 않게 미리 알린다
    ...(o.write === 'read' || boxed ? [] : L('scope', alwaysAskBrief(true))),
    // 격리가 걸린 Claude 대화 (12/2, agentSandbox.ts): 묻지 않고 돈다 · 막히면 다시 하지 말 것 · 절대 금지를 한 줄로
    ...(boxed ? L('scope', sandboxBrief({ readOnly: o.write === 'read', lean: o.lean })) : p.claude && process.env.RW_AGENT_SANDBOX !== '0' ? L('scope', NO_LOCAL_BRIEF) : []),
    ...p.plan,
    ...L('work', `${p.claude ? 'Use TodoWrite' : 'Keep a plan'} for three or more steps.`,
      ...(p.claude ? [p.ownOutput] : []),
      // macOS에는 setsid 명령이 없어 perl로 부른다. 까닭은 WAKE_BRIEF와 도구 wake_later의 설명에
      ...(!o.asked || o.asked === 'run-check' ? ['Start a calculation over about 20 minutes in its own session (perl -MPOSIX -e \'POSIX::setsid(); exec @ARGV\' <command> > <log> 2>&1 &), note its process id, call wake_later and end your turn.'] : []),
      // 까닭은 agentPrompts.ts TERMINAL_BRIEF에
      ...(o.asked ? [] : ['Put a command the user must run alone in a ```bash block: they run it with 「터미널에서 실행」 and the app sends you the output when it ends, so do not ask for it. Read the rest of their terminal with terminal_read.']),
      ...(o.asked ? [] : ['In every turn that starts with a new message, call work_note once: the work, skip or unchanged.'])),
    ...p.parent,
    ...L('answer', ...[[...(o.asked ? [] : ['Other conversations of this project: chat_list, chat_message. Do not rewrite their tasks.']), ...(p.claude ? ['Check your subagents’ claims before you report them.'] : [])].join(' ')].filter(Boolean),
      // Claude 대화는 도구 안내(MCP)에서 언제 보고하는지와 어디서 시작하는지(project_status)를 이미 받는다. 다른 에이전트는 그 안내를 받는지 확인하지 않아 여기에 둔다
      ...(p.proposals && !p.claude && !o.asked ? ['If the app gets in your way, send a feedback_report if it meets the criteria in that tool, and go on.'] : []),
      ...(p.proposals && o.parent && !o.asked ? ['Send a 불편했던 점 of your report section too, unless feedback_report_results shows it.'] : [])),
    ...p.busy,
    // 화면을 글로 안내하지 말고 링크로 (12/14 피드백 14:44): 등록 창은 칸을 채운 채 열린다. 누르는 것은 사용자
    // 라이브러리는 프로젝트가 아니라서 #/r/_library/… 화면이 없다 (12/28 피드백): 라이브러리의 주소만 알린다
    ...L('answer', `Link app screens in Markdown: ${o.rid === LIBRARY_RID ? 'a concept note: #/library/t/<concept id>, the review of its edits: #/review?key=concept:<concept id> (URL-encode the id)' : `[기록](#/r/${o.rid}/records), [작업 목록](#/r/${o.rid}/tasks), a task: #/r/${o.rid}/k/<task id>, a concept note: #/r/${o.rid}/c/<concept id>`}. [새 프로젝트 등록](#/register?title=…&parent=…&goal=…) opens a filled-in form (URL-encode values; the user submits).`,
      // 도구의 설명은 부를 때에야 읽히므로 언제 쓰는지는 여기 둔다: 이 줄이 없으면 「문제로 내 줘」에 글로만 답했다 (명세 176 C5, 12/31 실제 대화)
      ...(o.asked ? [] : ['Put quiz questions (문제 내 줘) in a screen_show card, not text.']),
      `${p.writeIn}. Math: $…$ inline, $$…$$ on its own lines.`),
  ]
}
