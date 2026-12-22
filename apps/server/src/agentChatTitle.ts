/**
 * 대화 제목 짓기 (2026-12-02 피드백 「에이전트 › 대화 목록」, 사용자 「진행」): 사용자가 입력란에서 연 대화는 처음에 첫 말의 첫 줄이 제목이고,
 * 첫 답을 마칠 때 그 대화의 에이전트가 앱 MCP 도구 chat_title로 한 번 짓는다. 모델을 따로 부르지 않는다.
 * - 규칙: 「무엇 · 어떤 일」 명사구, 20자 안팎. 물음표 · 「~해줘」 같은 말끝 없음. 프로젝트 이름 · 날짜는 넣지 않는다.
 * - 사용자가 바꾼 제목은 덮지 않고, 일이 바뀌어도 다시 짓지 않는다(한 번). 앱 · 중앙이 제목을 주고 연 대화(기록 · 하위 대화)는 짓지 않는다:
 *   중앙이 chat_open에 주는 제목이 같은 규칙을 따른다 (mcpChats.ts의 chat_open 설명).
 * - 피드백 대화(12/23): 처음 제목은 「피드백 · 」 뒤에 원문을 자른 것이라 똑같이 한 번 짓고, 앞머리 「피드백 · 」은 남긴다.
 * 누가 정한 제목인지는 대화 파일의 titleBy (line = 첫 줄이나 피드백 원문 · agent = 에이전트가 지음 · user = 사용자가 바꿈, 없으면 앱 · 중앙이 준 제목이나 12/2 전 대화).
 */

/** 앱 MCP 도구 이름 (mcpChats.ts) */
export const TITLE_TOOL = 'chat_title'
/** 지은 제목의 상한 (규칙은 20자 안팎. 넘치면 자른다) */
export const TITLE_MAX = 30

export type TitleBy = 'line' | 'agent' | 'user'
/** 대화 파일에 더하는 칸 (agentChatsBase.ts Stored) */
export interface TitleFields {
  /** 누가 정한 제목인가: line = 첫 말의 첫 줄 · agent = 에이전트가 한 번 지음 · user = 사용자가 바꿈. 없으면 앱 · 중앙이 준 제목 */
  titleBy?: TitleBy
}

/** 제목 규칙 한 줄 (에이전트 안내 · 도구 설명 · 중앙의 chat_open 설명이 함께 쓴다) */
export const TITLE_RULE = 'a short noun phrase in the language the user writes in, naming what the work is about and what kind of work it is, about 20 characters (at most 30): no question mark, no request ending such as ~해줘 or ~할까, no project name, no date. Example: 「맥미니와 맥북의 피드백 숫자가 달라.」 → 「맥 간 피드백 수 불일치」'

/** 첫 차례 안내에 붙이는 한 줄 (아직 첫 줄 제목인 대화만) */
export const TITLE_BRIEF = `This conversation is still titled by the first words of the user's message or feedback. When you finish your first answer, call the workbench MCP tool ${TITLE_TOOL} once with a title: ${TITLE_RULE}. Call it only once; do not rename it later, even if the work changes, and do not mention the title in your answer.`
/** 피드백 대화에 더하는 한 줄: 앞머리는 앱이 남긴다 (12/23 피드백 「대화 헤더」) */
export const TITLE_BRIEF_FEEDBACK = 'This is a feedback conversation: name what the feedback item asks for, not the handling of it. The app keeps the prefix 「피드백 · 」 (Feedback · ) before your title, so do not write it. When the tool answers that the title stays and shows the prefix with your title, your title was saved.'

/** 에이전트가 보낸 제목을 다듬는다: 빈칸 하나로, 감싼 따옴표 · 끝의 물음표 · 마침표를 빼고 TITLE_MAX자까지 */
export function cleanTitle(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim()
  for (;;) {
    const m = /^(["'“‘「『《〈(\[])(.*)(["'”’」』》〉)\]])$/.exec(s)
    if (!m) break
    s = m[2]!.trim()
  }
  s = s.replace(/[\s?!.。？！…~]+$/u, '').trim()
  return [...s].slice(0, TITLE_MAX).join('').trim()
}

/** 에이전트가 지을 차례인가: 첫 줄 제목이고 사용자가 아직 바꾸지 않았다 */
export const needsTitle = (c: { titleBy?: TitleBy }): boolean => c.titleBy === 'line'

/** 피드백 대화의 제목 앞머리 (feedbackGroups.ts가 붙인다): 에이전트가 제목을 지어도 남긴다 */
const FEEDBACK_HEAD = /^(?:피드백|Feedback) · /

/** 에이전트가 지은 제목을 적는다. 피드백 대화면 앞머리를 남긴다. 지을 차례가 아니거나 다듬은 제목이 비면 그대로 두고 false */
export function nameByAgent(c: { title: string; titleBy?: TitleBy; feedback?: string }, raw: string): boolean {
  const head = (c.feedback && FEEDBACK_HEAD.exec(c.title)?.[0]) || ''
  const next = head ? cleanTitle(raw).replace(FEEDBACK_HEAD, '') : cleanTitle(raw)
  if (!needsTitle(c) || !next) return false
  c.title = head + next
  c.titleBy = 'agent'
  return true
}
