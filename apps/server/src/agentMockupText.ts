// 시안 카드의 답을 에이전트에게 주는 글 (agentMockupAsk.ts에서 나눔): MCP 도구(mcpChats.ts)와 서버가 함께 쓴다. MCP 쪽이 서버의 대화 코드를 불러오지 않게 따로 둔다
import type { MockupState } from '@rw/core/contract/agentChats'

export const MOCKUP_TOOL = 'mockup_ask'

/** 고른 것을 에이전트에게 주는 글 (도구의 답과, 도구가 기다리지 않을 때 보내는 말이 같은 글을 쓴다) */
export function mockupAnswerText(s: MockupState): string {
  if (s.state === 'gone') return 'The mockup card closed without an answer (the turn was stopped, or a newer card replaced it). Do not build it; wait for the user.'
  if (s.state === 'wait') return 'The user has not answered the mockup card yet.'
  if (s.state === 'closing') return 'The app is restarting. The mockup card stays open; the user\'s answer will come to you as a message after the restart. Do not build yet and do not ask again.'
  if (s.state === 'sent') return 'The user answered the mockup card; the answer came to you as a separate message. Follow that message.'
  const said = s.note ? ` The user said: ${s.note}` : ''
  if (!s.go) return `The user did not go ahead with the mockup.${said || ' Ask what to change.'} Revise the mockup and open a new card with ${MOCKUP_TOOL}; do not build yet.`
  return `The user chose ${s.option ? `option ${s.option}` : 'to go ahead'} on the mockup card.${said} Build it now.`
}

