// MCP 연결 안내와 모든 도구가 지키는 것 (mcp.ts에서 나눔, 12/4 D1: 파일 줄 한도)
import { NOTES_READ_ONLY } from './agentNoteTools.js'
import { ASKED_BRIEF } from './agentAskedTools.js'
import { FEEDBACK_INSTRUCTION } from './mcpChats.js'
import { PROJECT_PROPOSALS_BRIEF } from './mcpProjectProposals.js'
import { installedPlugins, type ServerPlugin } from './plugins/index.js'
import { PROOFREAD_INSTRUCTION } from './mcpRuleDocs.js'

/** 모든 도구가 지키는 것. rules 도구가 맡긴 일 규칙과 함께 돌려준다 (도구 이름·설명은 영어, 2026-10-08) */
const safety = (manuscripts: string, results: string, reviewed: string) => [
  '- Work on workbench files through these tools, not by reading or editing the files: project_status instead of workbench/STATUS.md (a fraction of its size), note_edit / concept_edit for notes and concept notes (the user reviews each changed paragraph in the app), record_add / record_answer for records, task_add / task_report for tasks, journal_add for the journal. What no tool covers goes through the app server API (GET /api gives the main routes and GET /api?all=1 every route; send the hash you read as baseHash, and read again after a 409). Edit repository files directly only for what neither covers (code, data, decisions, rules) or when the app server is unreachable: follow docs/repo-format.md and run pnpm --dir <app folder> agent:check <repository> afterwards.',
  reviewed,
  ...shared(manuscripts, results),
].join('\n')
/** 확인한 노트의 고침은 제안으로 남는다 (명세 136 5) */
const REVIEWED = '- A note or concept note the user has reviewed (checked, even if edited since, or note status solved) or locked changes only when the user approves: your edits to it are kept as suggestions.'
/** 중앙 · 앱 개발 대화의 글은 바꾸지 않는다 (명세 136 C9). 그 대화에는 노트를 쓰는 도구가 없다 */
const REVIEWED_APP = '- A note or concept note the user has reviewed (concept note checked: ok, note status solved) needs the user\'s permission in the conversation. The first attempt is refused and shown to the user; ask, and only after they agree send again with approved: true.'
const shared = (manuscripts: string, results: string) => [
  `- Edit ${manuscripts} only when the user asks. Never edit concept notes with locked: true. Do not change bytes outside the part you edit.`,
  '- The files in each repository are the source of truth. workbench/STATUS.md is a summary the app writes; do not edit it.',
  '- The common research rules (when set up) and each research repository\'s own AGENTS.md / CLAUDE.md come first. A repository may add to the common rules or make them stricter (for example: plan first, or proposal and approval before structural changes).',
  `- Only the user approves ${results}. A session never approves its own result.`,
]
/**
 * 연구 대화(프로젝트 · 라이브러리)가 받는 안전 규칙 (명세 136 C3): 그 대화에 켜진 도구만 말한다.
 * 파일 고치기는 여는 줄(researchBrief.ts)을 따르라고만 적는다: rules 도구는 그 대화에 쓰기 도구가 열렸는지 모르고, 「막혔다」고 적으면 열린 대화의 여는 줄과 어긋난다 (2027-01-02 전체 검토).
 * notesOff · conceptsOff = 노트 · 개념노트를 쓰는 도구가 없음(agentNoteTools.ts), asked = 앱이 한 가지만 시켜 연 대화(agentAskedTools.ts)
 * library = 지식 라이브러리 대화: 앱에 든 지침만 제안한다(agentGuideCard.ts guideScope). 프로젝트의 지침 안내는 넣지 않는다
 */
export const researchSafety = (o: { notesOff?: boolean; conceptsOff?: boolean; asked?: boolean; library?: boolean } = {}): string => {
  const notes = !o.notesOff && !o.asked
  const writes = o.asked ? 'Only the tools for the job in the first message are here: you cannot write notes, records or tasks.'
    : `${!notes ? 'Use ' : `Use ${o.conceptsOff ? 'note_edit for notes' : 'note_edit / concept_edit for notes and concept notes'} (the user reviews each changed paragraph in the app), `}record_add / record_answer for records, task_report for tasks, journal_add for the journal.`
  return [
    `- Work on workbench files through these tools, not by reading or editing the files: project_status instead of workbench/STATUS.md (a fraction of its size). ${writes}${o.asked || o.library ? '' : ` ${GUIDE_BRIEF}`} Do not write what no tool covers under workbench/ in another way: tell the user. Change code and data outside workbench/ as your opening instructions say: with Write and Edit if they are open there, otherwise only with shell commands.`,
    REVIEWED,
    ...shared('manuscripts', 'research results'),
  ].join('\n')
}
/** 앱 밖 에이전트가 받는 안전 규칙: 어떤 연구에나 맞는 말로 적는다 (명세 136) */
export const SAFETY = safety('manuscripts', 'research results', REVIEWED)
/** 중앙 · 토론과 앱 개발 대화가 받는 안전 규칙: 받는 글을 바꾸지 않는다 (명세 136 C9) */
export const SAFETY_APP = safety('manuscripts (LaTeX manuscripts)', 'physics and mathematics', REVIEWED_APP)

/** 올리기 · PR · 합치기를 묻는 법 (명세 95, agentConfirmCard.ts): 프로젝트 대화만 */
export const CONFIRM_BRIEF = 'To push a branch of this project\'s repository, open a pull request or merge it: do not give the user terminal commands. Commit the work on a branch other than the default one and call confirm_ask; the user answers on the card and the app does the push, the pull request and the merge. To only push the branch (for example a backup), call it with only "push".'
/** 지침 파일을 바꾸는 길 (명세 126, agentGuideCard.ts): 프로젝트 대화만. 앱 밖 에이전트에게는 이 도구가 없어 전처럼 파일을 고친다 */
export const GUIDE_BRIEF = 'Change this project\'s guidance files (AGENTS.md, CLAUDE.md, workbench/rules/) and record a new decision of the user (workbench/decisions/) only with guide_propose: it opens a card, and the user\'s approval writes the change.'
/** 앱 문서의 글만 바꿀 때 (12/27, agentGuideCard.ts): 앱 고치기 대화만. 사용자는 바뀐 줄을 카드에서 보고 승인한다. 코드와 함께 바뀌는 글은 전처럼 그 PR에서 고친다 */
export const DOC_BRIEF = 'When the user asks to change only the text of an app document on main (for example a spec, a goal, a rule or a decision under .agents/): propose the new text with guide_propose. It opens a card with the changed lines, and the user\'s approval puts it on main. Edit the document in your folder instead when it is part of the code change of this conversation or you already changed it there.'
/** 지식 라이브러리 대화: 확정 카드를 열지 못하고(agentConfirmCard.ts), 고른 커밋을 올리는 다른 도구도 없다. 없는 길을 알리지 않고 사용자에게 말하게 한다 (12/26 피드백) */
export const LIBRARY_PUSH_BRIEF = 'This conversation has no tool to push commits of the library repository, open a pull request or merge it on GitHub; do not try git push. When you commit there, tell the user the branch and the commits that are only on this computer; the user decides how to put them on GitHub.'

/**
 * 연결할 때 에이전트에게 주는 안내: 어떤 일에 어떤 도구를 어떤 순서로 (10/15, 도구마다 설명을 따로 찾지 않게).
 * 도구를 더하거나 바꾸면 여기의 순서도 고친다 (mcp.test.ts가 여기 적은 이름이 모두 실제 도구인지 본다).
 * 설치된 플러그인(설정 › 기능)의 안내 줄이 가운데에 들어간다. INSTRUCTIONS는 설정을 읽기 전의 기본 설치일 때
 */
interface InstructionOpts {
  outside?: boolean
  /** 대화가 정해진 연결 (앱 안 대화 id · 중앙 · 앱 밖 입구): 대화마다 세는 플러그인 도구(에이전트 제안의 보고)의 안내는 그때만 */
  chat?: boolean
  /** 앱 안 대화 (12/4 D1): 받는 지침이 프롬프트 끝에 이미 있어 rules부터 시작하지 않는다 */
  inApp?: boolean
  /** 노트 · 개념노트를 쓰는 도구가 없다, 공부 계획이 없다 (명세 136: 받지 않은 도구를 말하지 않는다) */
  notesOff?: boolean
  conceptsOff?: boolean
  studyOff?: boolean
  /** 에이전트의 제안을 켠 프로젝트의 대화 (명세 164) */
  proposals?: boolean
  asked?: boolean
  confirms?: boolean
  library?: boolean
  /** 토론 대화: 프로젝트가 없어 지침을 제안하지 않는다 */
  debate?: boolean
  /** task_add가 꺼진 연결 (mcpTasks.ts: 대화 id가 정해진 연결): 꺼진 도구 대신 task_report의 next를 안내한다 */
  taskChat?: boolean
  /** 노트를 옮기고 제목을 바꾸는 도구 note_move · note_rename을 받는 대화 */
  moves?: boolean
  /** 앱 고치기 대화: 앱 문서를 카드로 제안한다 */
  appDocs?: boolean
  /** A conversation that changes an app (this one or another): it explains no research concept, so it is not told to look for the user's concept notes first */
  dev?: boolean
}
export const instructionsFor = (plugins: readonly ServerPlugin[], { outside, chat, inApp, notesOff, conceptsOff, studyOff, asked, confirms, library, debate, taskChat, moves, appDocs, proposals, dev }: InstructionOpts = {}): string => (asked ? [ASKED_BRIEF] : [
  'Read projects, notes, records (and answer questions), delegated tasks and concept notes of Emergence Workbench through its app server.',
  inApp
    ? 'Start: your standing guidance is already in your instructions. overview (every active project: the user\'s turn and your turn) → project_status for the project you work on (a short summary; fetch one section by name when needed) → changes_since for what changed since you last looked (other sessions, the other computer, the user). rules gives the safety rules, a longer rule (part) or another project\'s rules (project).'
    : 'Start: rules (pass project to include that repository\'s own rules) → overview (every active project: the user\'s turn and your turn) → project_status for the project you work on (a short summary; fetch one section by name when needed) → changes_since for what changed since you last looked (other sessions, the other computer, the user).',
  'Before changing a feature of the app, or when unsure how one works: about (with file, tool or section) gives the app\'s own description of it, the decisions behind it and its files.',
  'Use these tools instead of reading or writing files under workbench/: they keep the app\'s format, show your work to the user (records, problems, task tab, edit reviews) and return short outputs. Edit files directly only for what no tool covers.',
  'Outputs are short on purpose: read a longer rule (rules part) or STATUS section (project_status section) only when the work needs it.',
  'Answer the user\'s questions: record_list with unanswered: true → note_read for the context → record_answer (result first, a few lines).',
  'Ask the user to check something (for example a part of a note you wrote): record_add with kind 질문 and the quoted text; when the user has answered, record_list with replied: true shows it → act on it → record_answer closes it.',
  // 없는 도구의 순서는 적지 않는다 (명세 136 C3)
  `${notesOff ? NOTES_READ_ONLY : `Change a note: note_read (keep the hash) → note_edit with baseHash.${moves ? ' Move a note when the user asks: note_move, never by copying its text or moving its file. Change the title of a project note when the user asks: note_rename.' : ''} ${conceptsOff ? 'Read a concept note (another conversation changes it): library_search → concept_read.' : 'Concept note: rules with part: "concepts" (once) → library_search → concept_read → concept_edit.'} The state of the whole library: library_check.`}${studyOff ? '' : ' A chapter of a study plan: study_chapter.'}`,
  // Checked knowledge first (goal knowledge-retrieval, step 1): without this line, whether a conversation uses the user's concept notes depends on the habit of the model
  ...(dev ? [] : ['Before you explain a concept or rest a claim on one: library_search for the user\'s concept note on it. A note the user checked (checked: ok) comes before your own account. A note that is not checked, or changed after the check, is a draft: if you use it, say that it is unchecked.']),
  ...(notesOff ? [] : [conceptsOff ? PROOFREAD_INSTRUCTION.replace('note_edit / concept_edit', 'note_edit') : PROOFREAD_INSTRUCTION]),
  `Delegated tasks: rules with part: "tasks" (once) → task_list → task_read → task_report with kind proposal when end-condition is empty (then stop), or kind result when the work is done. While working, task_checkpoint at milestones (one line: what happened, where, next). ${taskChat ? 'Work that should follow goes in next of task_report: this conversation does not create separate task files.' : 'A to-do, handoff or proposal of new work: task_add.'}`,
  'Format 2 tasks (a repository with task-format: 2, or a task with format: 2): one task per conversation and it is the report. task_read (inside the app without id: this conversation\'s task, with the user\'s opinion in section 5 and the verdict on each claim) → task_attempt_start before you try something (why, what you expect, which earlier attempts it rests on) and task_attempt_end when it is over → task_run_add for each calculation, formal check or build → task_report without kind: summary, process, issues as Markdown sections, claims (one judgeable sentence each, with evidence), next, outputs; only the fields you send change. The user judges each claim, confirms the plan and closes the task; you never write those. If the title is Korean, pass slug.',
  'When you finish a piece of work: journal_add with one or two sentences on what you did and the files you touched.',
  ...(confirms ? [library ? LIBRARY_PUSH_BRIEF : CONFIRM_BRIEF] : []), // 명세 95
  ...(confirms && !library && !debate ? [GUIDE_BRIEF] : []), ...(appDocs ? [DOC_BRIEF] : []), // 명세 126
  ...(proposals && taskChat ? [PROJECT_PROPOSALS_BRIEF] : []),
  ...(outside ? [FEEDBACK_INSTRUCTION] : []), ...plugins.flatMap((p) => (p.mcp && (chat || !p.mcp.perChat) ? [p.mcp.instructions] : [])),
  'Find a note: note_list (status filter). Agent edits waiting for the user: edit_review_list.',
  'The user\'s turn (notes to review, task results to judge, agent edits) is for the user; never act on it for them.',
]).join('\n')
export const INSTRUCTIONS = instructionsFor(installedPlugins())
