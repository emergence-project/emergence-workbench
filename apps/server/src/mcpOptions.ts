/** MCP 서버를 여는 자리(대화 · 중앙 · 앱 밖)마다 다른 것 (mcp.ts에서 나눔: 파일 줄 한도) */
import type { ChatAsked } from '@rw/core/contract/agentChats'
import type { CommentEntry } from '@rw/core/contract/comments'
import type { ServerPlugin } from './plugins/index.js'

export interface McpOptions {
  baseUrl?: string
  key?: string
  fetch?: typeof fetch
  /** 도구 하나를 부를 때마다 이것으로 감싸 돌린다: 앱이 도는 도구를 세어 다시 켜기를 기다린다 (agentChatsView.ts duringTool) */
  during?: (run: () => unknown) => Promise<unknown>
  /** 앱 고치기 대화 안에서 열 때 그 대화 id (app_submit · app_merge · app_checks · feedback_answer를 더한다) */
  appChat?: string | undefined
  /** 이 앱이 아닌 다른 앱을 고치는 대화: 이 앱의 앱 문서를 제안하는 도구와 안내를 뺀다 (agentGuideCard.ts guideScope가 거절한다) */
  otherApp?: boolean
  /** 중앙 대화 안에서 열 때 (chat_list · chat_open · chat_send · chat_close를 더한다, 11/16) */
  central?: boolean | undefined
  /** 중앙이 아닌 앱 안 대화의 id (central_help를 더한다, 11/19) */
  chat?: string | undefined
  /** 토론 대화: 안전 규칙은 중앙과 같은 글을 받는다 (명세 136) */
  debate?: boolean
  /** 앱이 일 하나만 시켜 연 대화의 그 일 (명세 110) */
  asked?: ChatAsked['kind'] | undefined
  /** 옛 형식 작업을 옮기라고 연 대화 (task_convert를 더한다, 명세 113) */
  converts?: boolean
  /** 받는 지침을 프롬프트에 받은 대화 (없으면 앱 안 대화면 받았다고 본다) */
  guided?: boolean
  /** 그 대화가 아직 첫 줄 제목이다 (chat_title을 더한다, 12/2) */
  naming?: boolean
  /** 앱이 대신 커밋하는 대화 (격리된 Codex, file_commit을 더한다, 명세 138) */
  commits?: boolean
  /** 프로젝트의 주 대화 (chat_open을 더한다, 명세 111) */
  main?: boolean
  /** 노트와 개념노트를 쓰는 도구를 뺀다 · 개념노트를 쓰는 도구만 뺀다 (agentNoteTools.ts) */
  notesOff?: boolean
  conceptsOff?: boolean
  /** 지식 라이브러리의 대화: 프로젝트 대화만 여는 카드의 도구(confirm_ask · project_info_propose)를 빼고, guide_propose는 앱에 든 지침만 받는다 */
  library?: boolean
  /** 공부 계획이 없어 study_chapter를 뺀다 (agentFieldTools.ts) */
  studyOff?: boolean
  /** 에이전트의 제안을 켠 프로젝트의 대화 (proposal_list · proposal_add를 더한다, 명세 164 · mcpProjectProposals.ts) */
  proposals?: boolean
  outside?: boolean
  screen?: boolean
  account?: string
  /** 에이전트가 만드는 형식 (명세 163): output_add의 설명에 넣는 문장 (madeNote.ts). 앱에 닿지 않으면 없다 */
  made?: string | undefined
  plugins?: readonly ServerPlugin[]
  groupRoom?: boolean
  /** 앱을 쓰는 대화가 받는 양식: 사용자가 바꿨으면 내 글 (명세 157). 없으면 앱의 양식 */
  forms?: () => string
  /** record_add가 기록을 쓴 뒤 부른다: 앱이 이 대화가 쓴 기록으로 적어 둔다 (recordOrigin.ts) */
  wroteRecord?: (rid: string, target: string, entry: CommentEntry) => void
}
