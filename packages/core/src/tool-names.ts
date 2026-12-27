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
  app_version: ['앱 버전 보기', 'View app version'],
  changes_since: ['바뀐 것 보기', 'View changes'],
  chat_list: ['대화 목록 보기', 'List conversations'],
  chat_read: ['대화 읽기', 'Read conversation'],
  dev_status: ['개발 현황 보기', 'View development status'],
  feedback_read: ['피드백 읽기', 'Read feedback'],
  feedback_report_results: ['제안 검수 결과 보기', 'View proposal results'],
  feedback_reports: ['에이전트 제안 보기', 'View agent proposals'],
  feedback_turns: ['피드백 차례 보기', 'List feedback turns'],
  gh_read: ['GitHub 읽기', 'Read GitHub'],
  history_read: ['앱 이력 읽기', 'Read app history'],
  library_check: ['라이브러리 점검하기', 'Check library'],
  list_edit_reviews: ['수정 검토 목록 보기', 'List edit reviews'],
  list_notes: ['노트 목록 보기', 'List notes'],
  list_outputs: ['작업물 목록 보기', 'List outputs'],
  list_projects: ['프로젝트 목록 보기', 'List projects'],
  list_records: ['기록 목록 보기', 'List records'],
  list_tasks: ['작업 목록 보기', 'List tasks'],
  overview: ['전체 현황 보기', 'View overview'],
  problem_brief: ['흐름 요약 읽기', 'Read flow brief'],
  problem_exceptions: ['흐름 예외 보기', 'List flow exceptions'],
  problem_read: ['흐름 읽기', 'Read flow'],
  problems: ['흐름 목록 보기', 'List flows'],
  project_status: ['프로젝트 현황 보기', 'View project status'],
  read_concept: ['개념노트 읽기', 'Read concept note'],
  read_note: ['노트 읽기', 'Read note'],
  read_paper_text: ['논문 읽기', 'Read paper'],
  read_records: ['기록 읽기', 'Read records'],
  read_task: ['작업 읽기', 'Read task'],
  repos_status: ['저장소 상태 보기', 'View repository status'],
  rules: ['규칙 읽기', 'Read rules'],
  search_library: ['라이브러리 찾기', 'Search library'],
  search_text: ['노트 글 찾기', 'Search note text'],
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

  account_propose: ['계정 제안하기', 'Propose account'],
  add_journal: ['일지 적기', 'Add to journal'],
  add_output: ['작업물 넘기기', 'Hand over output'],
  add_record: ['기록 남기기', 'Add record'],
  add_task: ['작업 만들기', 'Add task'],
  answer_record: ['기록에 답하기', 'Answer record'],
  app_merge: ['PR 합치기', 'Merge PR'],
  pr_close: ['PR 닫기', 'Close PR'],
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
  chat_title: ['대화 이름 짓기', 'Name conversation'],
  chat_unarchive: ['대화 보관 풀기', 'Unarchive conversation'],
  checkpoint_task: ['작업 진행 적기', 'Note task progress'],
  commit_files: ['파일 커밋하기', 'Commit files'],
  confirm_ask: ['브랜치 확인 묻기', 'Ask to confirm branch'],
  convert_task: ['작업 형식 바꾸기', 'Convert task format'],
  debate_open: ['토론 열기', 'Open debate'],
  decision_add: ['결정 적기', 'Record decision'],
  edit_concept: ['개념노트 고치기', 'Edit concept note'],
  edit_note: ['노트 고치기', 'Edit note'],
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
  new_concept: ['새 개념노트 만들기', 'Create concept note'],
  new_note: ['새 노트 만들기', 'Create note'],
  new_topic: ['새 주제 만들기', 'Create topic'],
  note_topics: ['노트 주제 정하기', 'Set note topics'],
  pr_hold: ['PR 합치기 멈추기 · 풀기', 'Hold or release PR'],
  project_info_propose: ['프로젝트 정보 제안하기', 'Propose project info'],
  project_propose: ['새 프로젝트 제안하기', 'Propose project'],
  project_send: ['프로젝트에 전하기', 'Send to project'],
  record_review: ['증명 검토 적기', 'Record proof review'],
  record_run: ['계산 기록하기', 'Record run'],
  report_task: ['작업 보고하기', 'Report task'],
  repos_pull: ['작업 폴더에 main 받기', 'Pull main'],
  repos_tidy: ['작업 사본 정리하기', 'Tidy work copies'],
  request_close: ['요청 닫기', 'Close request'],
  room_ask: ['방 참가자에게 묻기', 'Ask room member'],
  room_invite: ['방에 부르기', 'Invite to room'],
  room_remove: ['방에서 내보내기', 'Remove from room'],
  topic_propose: ['주제 제안하기', 'Propose topic'],
  verification_check: ['Lean 검사하기', 'Check Lean code'],
  verification_meaning: ['뜻 검토 적기', 'Record meaning check'],
  wake_later: ['나중에 깨우기', 'Wake later'],
  work_note: ['작업 목록 고치기', 'Update work list'],
}

/** 앱 MCP 도구의 앞말을 뗀 코드 이름 (허락 카드는 앞말이 붙은 채로 온다) */
export const toolCode = (tool: string): string => tool.replace(/^mcp__workbench__/, '')

const own = (names: Names, code: string) => (Object.hasOwn(names, code) ? names[code] : undefined)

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
