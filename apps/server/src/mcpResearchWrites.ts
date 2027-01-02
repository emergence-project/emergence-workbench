/**
 * 등록된 앱 MCP 도구 가운데 연구를 고치는 것 (mcpToolKinds.ts에서 나눔, 12/5 「종류마다 필요한 도구만」).
 * 허락 판정의 표(mcpToolKinds.ts)와 도구 목록(mcp.ts)이 함께 읽는다. mcp.ts가 표를 부르면 표가 다시 서버를 만들어 끝없이 돌므로, 서버를 만들지 않는 이 파일에 둔다.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { currentCode } from '@rw/core'

/** 노트를 쓰는 도구와 개념노트를 쓰는 도구: 어느 대화에서 빼는지는 agentNoteTools.ts */
const CONCEPT_WRITES = ['concept_edit', 'concept_new', 'study_note_ready']
const NOTE_WRITES = ['note_edit', 'note_new', 'note_move', 'note_rename', ...CONCEPT_WRITES]
/** 이름으로 도구를 목록에서 뺀다 */
function hideTools(server: McpServer, names: readonly string[]): void {
  for (const x of registeredTools(server)) if (names.includes(x.name)) x.disable()
}

/**
 * 고치는 표시가 붙었지만 연구 파일을 고치지 않는 도구. 여기에 없는 고치는 도구는 모두 연구 쓰기다.
 * 빠뜨리면 그 도구가 읽기 전용 대화에서 막힐 뿐이다 (묻지 않고 고치는 쪽으로는 틀리지 않는다).
 * - changes_since: 변경사항의 기준 시각만 옮긴다
 * - app_submit · app_merge · feedback_answer: 앱 고치기 대화의 도구 (judgeApp이 따로 판정한다)
 * - mockup_ask: 앱 고치기 대화가 시안 카드를 열고 사용자의 답을 기다린다 (파일을 고치지 않는다, 11/30)
 * - feedback_revise: 카드를 연 대화가 답 전의 카드를 고치거나 거둔다 (12/14). 파일에 쓰지 않는다
 * - feedback_add: 중앙 대화가 사용자의 말로 앱 피드백 한 항목을 남기려 한다 (11/30). 12/1부터 파일에 쓰지 않고 중앙 대화에 카드를 연다: 사용자가 카드에서 올리기를 눌러야 적힌다 (agentFeedbackCard.ts)
 * - feedback_read: 중앙 · 앱 대화에서는 읽기만 하고, 앱 밖 에이전트(pnpm mcp)에게는 take로 피드백 하나를 맡는다(handoff.yaml, 12/1). 연구 파일을 고치지 않는다
 *   (앱 밖 입구의 고치는 표시가 표를 write로 바꿔도 앱 안 대화의 판정이 전과 같게)
 * - feedback_release: 앱 밖 에이전트가 handoff.yaml의 제 맡음을 푼다 (12/8 #926, pnpm agent:feedback --release와 같다). 연구 파일을 고치지 않는다
 * - feedback_report · feedback_screen: 에이전트 제안의 보고 · 검수 판정 (12/2, plugins/proposals). 피드백 폴더의 보고 · 검수 파일에만 덧붙인다: 연구 파일을 고치지 않는다
 * - feedback_accept: 검수 대화가 받기 카드를 열 뿐이다 (12/27, agentAcceptCard.ts). 사용자가 카드에서 받기를 눌러야 피드백이 된다
 * - repo_tidy · repo_pull: 중앙 대화의 정리 도구 (합쳐진 작업 사본 치우기 · main 받기, 12/1). 서버가 확인하고 대신 한다(centralTidy.ts): 연구 파일을 고치지 않는다
 * - chat_title: 대화가 제 제목을 한 번 짓는다 (12/2, agentChatTitle.ts). 대화 기록(앱 설정 폴더)만 고친다
 * - chat_message: 같은 프로젝트의 다른 대화에 말을 보낸다 (명세 111, agentTalk.ts). 프로젝트는 서버가 그 대화의 것으로 본다. 연구 파일을 고치지 않는다
 * - wake_later: 앱이 이 대화를 깨울 시각을 적는다 (12/23, agentAlarm.ts). 대화 기록만 고친다
 * - work_note: 대화가 제 작업 설명을 적는다 (명세 127 PR 2, agentWork.ts). 대화 기록만 고친다
 * - confirm_ask: 확정 카드를 열 뿐이다 (명세 95, agentConfirmCard.ts). 사용자가 답해야 앱이 올린다. 읽기 전용 대화는 서버가 거절한다
 * - project_info_propose: 프로젝트 정보 제안 카드를 열 뿐이다 (12/23, agentInfoCard.ts). 사용자가 카드에서 바꾸기를 눌러야 저장된다
 * - guide_propose: 지침을 바꿀 글을 카드로 낸다 (명세 126, agentGuideCard.ts). 파일은 사용자가 카드에서 승인해야 바뀐다
 * - topic_propose: 주제 제안 카드를 열 뿐이다 (12/26, agentTopicCard.ts). 사용자가 카드에서 바꾸기를 눌러야 저장된다
 * - canon_propose: 정본 후보 카드를 열 뿐이다 (명세 156, agentCanonCard.ts). 사용자가 카드에서 눌러야 노트가 옮겨진다
 * - task_propose: 작업 제안 카드를 열 뿐이다 (12/26, agentTaskCard.ts). 사용자가 카드에서 만들기를 눌러야 작업 파일이 생긴다
 * - setting_propose: 설정 제안 카드를 열 뿐이다 (명세 139, agentSettingCard.ts). 사용자가 카드에서 승인을 눌러야 저장된다
 * - study_propose: 공부 주제의 초안이나 목차 조율안을 카드로 열 뿐이다 (명세 181 PR 2, agentStudyCard.ts). 사용자가 눌러야 라이브러리에 적힌다
 * - screen_show: 대화에 카드 하나를 놓을 뿐이다 (명세 176, agentScreenCard.ts). 있는 자료를 가리키고 파일을 쓰지 않는다
 * - env_request: 폴더 · 사이트를 청하는 카드를 열 뿐이다 (명세 138, agentEnvAsk.ts). 사용자가 답해야 열린다
 * - account_propose: 돈이 드는 계정으로 바꾸자는 카드를 열 뿐이다 (명세 140, agentAccountCard.ts). 사용자가 화면에서 답해야 바뀐다
 * - review_propose: 검토나 토론을 제안하는 카드를 열 뿐이다 (명세 168, agentProposeCard.ts). 사용자가 눌러야 다른 에이전트를 부른다
 * - pr_close: 앱 저장소의 PR을 닫는다 (12/27, prClose.ts). 어느 권한에서나 판정이 카드로 묻는다 (agentPolicy.ts judgePr)
 * - pr_comment: 앱 저장소의 PR에 댓글을 단다 (1/2, prComment.ts). pr_close처럼 늘 카드로 묻는다 (agentPolicy.ts judgePr)
 * - doc_pr_retry: 앱 문서의 막힌 PR을 다시 시도한다 (12/28, appDocsWrite.ts retryPr). 글은 바꾸지 않는다
 * - spec_ask: 앱의 명세에서 사용자가 정할 물음을 개인 저장소에 적는다 (12/31, specTalks.ts). 연구 파일을 고치지 않는다
 * - day_memo_add · day_memo_edit: 어느 프로젝트에도 속하지 않는 달력 메모를 적고 고친다 (12/28 사용자 결정, mcpMemos.ts). 연구 파일을 고치지 않고, 고치기 전 글이 남아 사용자가 되돌린다
 * - proposal_add · proposal_screen: 프로젝트 제안과 거르기의 판정 (명세 164). workbench/proposals/의 제안 파일에만 적는다. 둘러보거나 거르는 대화는 읽기만 하므로 여기 둔다
 * - 나머지: 중앙 대화가 대화를 열고 맡기고 정리하는 도구 (judgeCentral), central_help는 중앙에 묻기
 */
export const NOT_RESEARCH_WRITES: ReadonlySet<string> = new Set([
  'changes_since', 'app_submit', 'app_sync', 'app_merge', 'feedback_answer', 'feedback_read', 'mockup_ask',
  'chat_open', 'chat_send', 'central_say', 'memo_write', 'chat_answer', 'chat_close', 'chat_archive', 'chat_unarchive', 'chat_priority', 'chat_move', 'chat_review',
  'room_ask', 'room_invite', 'room_remove', 'debate_open', 'pr_hold', 'decision_add', 'central_help', 'feedback_add', 'project_propose', 'project_send', 'feedback_revise',
  'repo_tidy', 'repo_pull', 'feedback_report', 'feedback_screen', 'feedback_accept', 'chat_title', 'feedback_release', 'chat_message', 'request_close',
  'wake_later', 'confirm_ask', 'project_info_propose', 'guide_propose', 'topic_propose', 'canon_propose', 'task_propose', 'setting_propose', 'study_propose', 'screen_show', 'work_note', 'env_request', 'account_propose', 'review_propose', 'pr_close', 'pr_comment', 'doc_pr_retry', 'spec_ask',
  'day_memo_add', 'day_memo_edit', 'proposal_add', 'proposal_screen',
])

export type ToolKind = 'read' | 'write' | 'unmarked'

/** 서버에 등록된 도구의 이름 · 성격과 끄는 법 (꺼진 도구도 든다). SDK가 이름으로 쥐는 칸을 읽는다: 공개 목록 API(tools/list)는 연결한 뒤에만 쓸 수 있다 */
export function registeredTools(server: McpServer): { name: string; kind: ToolKind; /** 끄지 않았나 (목록에 나오나) */ on: boolean; disable: () => void }[] {
  const registered: unknown = Reflect.get(server, '_registeredTools')
  if (!registered || typeof registered !== 'object') throw new Error('MCP SDK: registered tools are not readable')
  return Object.entries(registered).map(([name, tool]: [string, unknown]) => {
    const of = (o: unknown, key: string): unknown => (o && typeof o === 'object' ? Reflect.get(o, key) : undefined)
    const hint = of(of(tool, 'annotations'), 'readOnlyHint')
    const off = of(tool, 'disable')
    return {
      name, kind: hint === true ? 'read' : hint === false ? 'write' : 'unmarked', on: of(tool, 'enabled') !== false,
      disable: () => { if (typeof off !== 'function') throw new Error('MCP SDK: a tool cannot be disabled'); off.call(tool) },
    }
  })
}

/**
 * 옛 이름으로 부른 도구를 지금 이름의 도구로 돌린다 (12/27, packages/core/src/tool-names.ts). 목록에는 지금 이름만 나온다.
 * 도구를 모두 등록한 뒤에 부른다. 이름만 바꾸므로 꺼진 도구는 옛 이름으로도 꺼져 있고, 앱 안 대화의 허락 판정도 같은 표로 바꿔 읽는다(agentPolicy.ts judge).
 */
export function acceptOldNames(server: McpServer): void {
  const handlers: unknown = Reflect.get(server.server, '_requestHandlers')
  const call: unknown = handlers instanceof Map ? handlers.get('tools/call') : undefined
  if (typeof call !== 'function') throw new Error('MCP SDK: the tools/call handler is not readable')
  server.server.setRequestHandler(CallToolRequestSchema, (req, extra) => call({ ...req, params: { ...req.params, name: currentCode(req.params.name) } }, extra))
}

/** 연구를 고치지 않는 대화(앱 고치기 · 피드백 · 중앙)의 목록에서 연구 쓰기 도구를 뺀다. 판정(agentPolicy.ts)의 거절은 그대로 남는다 */
function hideResearchWrites(server: McpServer): void {
  for (const x of registeredTools(server)) if (x.kind !== 'read' && !NOT_RESEARCH_WRITES.has(x.name)) x.disable()
}

/** 대화에 맞지 않는 도구를 목록에서 뺀다 (mcp.ts) */
export function hideForChat(server: McpServer, o: { research: boolean; notes: boolean; concepts: boolean; study: boolean }): void {
  if (o.research) hideResearchWrites(server)
  if (o.notes || o.concepts) hideTools(server, o.notes ? NOTE_WRITES : CONCEPT_WRITES)
  if (o.study) hideTools(server, ['study_chapter', 'study_problems_add', 'study_note_ready'])
}
