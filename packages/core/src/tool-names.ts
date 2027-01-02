/**
 * 도구의 화면 이름 (2026-12-27 사용자 결정, 시안 A): 대화에는 코드 이름 대신 도구가 하는 일을 적는다.
 * 앱 MCP 도구를 더하면 여기에 이름도 더한다 (apps/server/src/toolNames.test.ts가 등록된 도구와 견준다).
 * 이름은 「대상 + 하는 일」이고, 화면에서 쓰는 말을 그대로 쓴다. 표에 없는 도구(다른 MCP 서버)는 코드 이름으로 보인다.
 */
type Names = Record<string, readonly [ko: string, en: string]>

/** 읽기만 하는 도구: 과정 요약에서 「읽기 n번」으로 센다 */
const READS: Names = {
  Read: ['파일 읽기', 'Read file'],
  NotebookRead: ['파일 읽기', 'Read file'],
  Grep: ['글 찾기', 'Search text'],
  Glob: ['파일 찾기', 'Find files'],
  LS: ['폴더 보기', 'List folder'],

  about: ['앱 소개 읽기', 'Read About'],
  app_checks: ['PR 검사 보기', 'View PR checks'],
  app_look: ['앱 화면 보기', 'View app screen'],
  app_version: ['앱 버전 보기', 'View app version'],
  changes_since: ['바뀐 것 보기', 'View changes'],
  chat_list: ['대화 목록 보기', 'List conversations'],
  chat_read: ['대화 읽기', 'Read conversation'],
  dev_status: ['개발 현황 보기', 'View development status'],
  feedback_read: ['피드백 읽기', 'Read feedback'],
  feedback_report_results: ['제안 검수 결과 보기', 'View proposal results'],
  feedback_reports: ['에이전트 제안 보기', 'View agent proposals'],
  feedback_list: ['피드백 차례 보기', 'List feedback turns'],
  github_read: ['GitHub 읽기', 'Read GitHub'],
  history_read: ['앱 이력 읽기', 'Read app history'],
  library_check: ['라이브러리 점검하기', 'Check library'],
  edit_review_list: ['수정 검토 목록 보기', 'List edit reviews'],
  note_list: ['노트 목록 보기', 'List notes'],
  output_list: ['작업물 목록 보기', 'List outputs'],
  day_memo_list: ['달력 메모 읽기', 'Read calendar memos'],
  project_list: ['프로젝트 목록 보기', 'List projects'],
  record_list: ['기록 목록 보기', 'List records'],
  task_list: ['작업 목록 보기', 'List tasks'],
  overview: ['전체 현황 보기', 'View overview'],
  proposal_list: ['지난 제안 보기', 'List past proposals'],
  problem_brief: ['흐름 요약 읽기', 'Read flow brief'],
  problem_exceptions: ['흐름 예외 보기', 'List flow exceptions'],
  problem_read: ['흐름 읽기', 'Read flow'],
  problems: ['흐름 목록 보기', 'List flows'],
  project_status: ['프로젝트 현황 보기', 'View project status'],
  concept_read: ['개념노트 읽기', 'Read concept note'],
  note_read: ['노트 읽기', 'Read note'],
  paper_read: ['논문 읽기', 'Read paper'],
  record_read: ['기록 읽기', 'Read records'],
  task_read: ['작업 읽기', 'Read task'],
  repo_status: ['저장소 상태 보기', 'View repository status'],
  rules: ['규칙 읽기', 'Read rules'],
  library_search: ['라이브러리 찾기', 'Search library'],
  note_search: ['노트 글 찾기', 'Search note text'],
  settings_read: ['지금 켜진 설정 읽기', 'Read current settings'],
  study_chapter: ['공부 장 읽기', 'Read study chapter'],
  terminal_read: ['터미널 읽기', 'Read terminal'],
  verification_find: ['검증된 명제 찾기', 'Find verified statements'],
  verification_material: ['검증 재료 읽기', 'Read verification material'],
  verification_result: ['Lean 검사 결과 보기', 'View Lean result'],
}

const ACTS: Names = {
  Bash: ['명령', 'Command'],
  Edit: ['파일 고치기', 'Edit file'],
  MultiEdit: ['파일 고치기', 'Edit file'],
  NotebookEdit: ['파일 고치기', 'Edit file'],
  Write: ['파일 쓰기', 'Write file'],
  WebFetch: ['웹 보기', 'View web page'],
  WebSearch: ['웹 찾기', 'Search web'],
  Task: ['하위 에이전트', 'Subagent'],
  Agent: ['하위 에이전트', 'Subagent'],
  TodoWrite: ['할 일 적기', 'Update to-dos'],
  ToolSearch: ['도구 찾기', 'Find tools'],
  Skill: ['스킬 쓰기', 'Use skill'],
  ExitPlanMode: ['계획 보이기', 'Show plan'],
  AskUserQuestion: ['질문하기', 'Ask question'],

  review_propose: ['검토 제안하기', 'Propose review'],
  account_propose: ['계정 제안하기', 'Propose account'],
  day_memo_add: ['달력 메모 적기', 'Add calendar memo'],
  day_memo_edit: ['달력 메모 고치기', 'Edit calendar memo'],
  proposal_add: ['프로젝트에 제안하기', 'Propose for project'],
  proposal_screen: ['프로젝트 제안 거르기', 'Screen project proposals'],
  journal_add: ['일지 적기', 'Add to journal'],
  output_add: ['작업물 넘기기', 'Hand over output'],
  record_add: ['기록 남기기', 'Add record'],
  task_add: ['작업 만들기', 'Add task'],
  record_answer: ['기록에 답하기', 'Answer record'],
  app_merge: ['PR 합치기', 'Merge PR'],
  pr_close: ['PR 닫기', 'Close PR'],
  pr_comment: ['PR 댓글', 'Comment on PR'],
  doc_pr_retry: ['앱 문서 PR 다시 시도', 'Retry app doc PR'],
  spec_ask: ['명세의 물음 적기', 'Ask in spec'],
  app_submit: ['PR 올리기', 'Submit PR'],
  app_sync: ['최신 main 받기', 'Sync with main'],
  central_help: ['중앙에 묻기', 'Ask Central'],
  chat_answer: ['대신 답하기', 'Answer for user'],
  chat_archive: ['대화 보관하기', 'Archive conversation'],
  chat_close: ['대화 끝내기', 'Close conversation'],
  chat_message: ['다른 대화에 말하기', 'Message conversation'],
  chat_move: ['대화의 계정 옮기기', 'Move conversation account'],
  chat_open: ['대화 열기', 'Open conversation'],
  chat_priority: ['대화 순서 바꾸기', 'Reorder conversations'],
  chat_review: ['PR 검토 맡기기', 'Start PR review'],
  chat_send: ['대화에 전하기', 'Send to conversation'],
  central_say: ['중앙에 말하기', 'Speak to Central'],
  chat_title: ['대화 이름 짓기', 'Name conversation'],
  chat_unarchive: ['대화 보관 풀기', 'Unarchive conversation'],
  task_checkpoint: ['작업 진행 적기', 'Note task progress'],
  file_commit: ['파일 커밋하기', 'Commit files'],
  confirm_ask: ['브랜치 확인 묻기', 'Ask to confirm branch'],
  task_convert: ['작업 형식 바꾸기', 'Convert task format'],
  debate_open: ['토론 열기', 'Open debate'],
  decision_add: ['결정 적기', 'Record decision'],
  concept_edit: ['개념노트 고치기', 'Edit concept note'],
  note_edit: ['노트 고치기', 'Edit note'],
  env_request: ['폴더 · 사이트 청하기', 'Request folder or site'],
  feedback_accept: ['받을 보고 묻기', 'Ask to accept reports'],
  feedback_add: ['피드백 남기기', 'Leave feedback'],
  feedback_answer: ['피드백 처리 적기', 'Record feedback handling'],
  feedback_release: ['피드백 맡기 풀기', 'Release feedback'],
  feedback_report: ['앱 문제 보고하기', 'Report app problem'],
  feedback_revise: ['피드백 카드 고치기', 'Revise feedback card'],
  feedback_screen: ['에이전트 제안 검수하기', 'Screen agent proposals'],
  guide_propose: ['지침 제안하기', 'Propose guidance'],
  memo_write: ['중앙 메모 적기', 'Write Central memo'],
  mockup_ask: ['시안 묻기', 'Ask about mockup'],
  concept_new: ['새 개념노트 만들기', 'Create concept note'],
  concept_link: ['개념노트 연결하기', 'Link concept notes'],
  note_new: ['새 노트 만들기', 'Create note'],
  note_move: ['노트 옮기기', 'Move note'],
  note_rename: ['노트 제목 바꾸기', 'Rename note'],
  topic_new: ['새 주제 만들기', 'Create topic'],
  note_topics: ['노트 주제 정하기', 'Set note topics'],
  note_info: ['노트 정보 채우기', 'Fill note info'],
  pr_hold: ['PR 합치기 멈추기 · 풀기', 'Hold or release PR'],
  project_info_propose: ['프로젝트 정보 제안하기', 'Propose project info'],
  project_propose: ['새 프로젝트 제안하기', 'Propose project'],
  project_send: ['프로젝트에 전하기', 'Send to project'],
  proof_review_add: ['증명 검토 적기', 'Record proof review'],
  task_run_add: ['계산 기록하기', 'Record run'],
  task_attempt_start: ['시도 시작 적기', 'Record attempt start'],
  task_attempt_end: ['시도 결과 적기', 'Record attempt result'],
  task_report: ['작업 보고하기', 'Report task'],
  repo_pull: ['작업 폴더에 main 받기', 'Pull main'],
  repo_tidy: ['작업 사본 정리하기', 'Tidy work copies'],
  request_close: ['요청 닫기', 'Close request'],
  room_ask: ['방 참가자에게 묻기', 'Ask room member'],
  room_invite: ['방에 부르기', 'Invite to room'],
  room_remove: ['방에서 내보내기', 'Remove from room'],
  setting_propose: ['설정 변경 제안하기', 'Propose settings change'],
  canon_propose: ['정본 후보 내기', 'Propose canonical note'],
  topic_propose: ['주제 제안하기', 'Propose topic'],
  task_propose: ['작업 제안하기', 'Propose task'],
  study_propose: ['공부 주제 제안하기', 'Propose study topic'],
  study_note_ready: ['지식에 넣을 노트 마련하기', 'Ready a study note for Knowledge'],
  study_problems_add: ['공부 문제 더하기', 'Add study problems'],
  screen_show: ['화면으로 보이기', 'Show as a screen'],
  verification_check: ['Lean 검사하기', 'Check Lean code'],
  verification_meaning: ['뜻 검토 적기', 'Record meaning check'],
  wake_later: ['나중에 깨우기', 'Wake later'],
  work_note: ['작업 목록 고치기', 'Update work list'],
}

/**
 * 2026-12-27 전의 코드 이름 → 지금 이름 (「대상_동작」으로 맞춤). 도구 목록에는 지금 이름만 나온다.
 * 옛 이름은 저장된 대화에 남아 있고, 옛 이름을 적어 둔 에이전트가 부를 수 있다. 그래서 화면 이름, 허락 판정, MCP 서버가 모두 이 표로 바꿔 읽는다.
 */
export const OLD_TOOL_NAMES: Readonly<Record<string, string>> = {
  read_note: 'note_read', list_notes: 'note_list', edit_note: 'note_edit', new_note: 'note_new', search_text: 'note_search',
  read_records: 'record_read', list_records: 'record_list', add_record: 'record_add', answer_record: 'record_answer',
  read_task: 'task_read', list_tasks: 'task_list', add_task: 'task_add', report_task: 'task_report', record_run: 'task_run_add', checkpoint_task: 'task_checkpoint', convert_task: 'task_convert',
  read_concept: 'concept_read', edit_concept: 'concept_edit', new_concept: 'concept_new', search_library: 'library_search', read_paper_text: 'paper_read',
  repos_status: 'repo_status', repos_pull: 'repo_pull', repos_tidy: 'repo_tidy', gh_read: 'github_read', feedback_turns: 'feedback_list',
  list_projects: 'project_list', list_outputs: 'output_list', add_output: 'output_add', list_edit_reviews: 'edit_review_list', new_topic: 'topic_new',
  add_journal: 'journal_add', commit_files: 'file_commit', record_review: 'proof_review_add',
}

const OURS = 'mcp__workbench__'

const own = <T>(names: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(names, code) ? names[code] : undefined)

/** 앞말 없는 코드 이름을 지금 이름으로. 옛 이름이 아니면 그대로 */
export const currentCode = (code: string): string => own(OLD_TOOL_NAMES, code) ?? code

/** 부른 도구 이름을 지금 이름으로. 앱 MCP의 앞말이 붙은 것만 바꾼다: 다른 서버의 같은 이름은 그 서버의 도구다 */
export const currentTool = (tool: string): string => (tool.startsWith(OURS) ? OURS + currentCode(tool.slice(OURS.length)) : tool)

/** 앱 MCP 도구의 앞말을 뗀 지금 코드 이름 (허락 카드는 앞말이 붙은 채로 온다) */
export const toolCode = (tool: string): string => currentCode(tool.startsWith(OURS) ? tool.slice(OURS.length) : tool)

/** 도구가 하는 일의 이름. 표에 없으면 없음 */
export function toolLabel(tool: string): { ko: string; en: string } | undefined {
  const code = toolCode(tool)
  const n = own(READS, code) ?? own(ACTS, code)
  return n && { ko: n[0], en: n[1] }
}

/** 읽기만 하는 도구인가. 화면이 세는 데만 쓴다: 허락 판정은 등록 표시를 읽는다 (apps/server/src/mcpToolKinds.ts) */
export const isReadTool = (tool: string): boolean => !!own(READS, toolCode(tool))

/** 이름을 정한 도구의 코드 이름 모두 (시험용) */
export const namedTools = (): string[] => [...Object.keys(READS), ...Object.keys(ACTS)]
