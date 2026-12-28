// 에이전트가 남긴 메모 · 질문에 사용자가 단 글을 그 기록을 쓴 대화로 (12/28 피드백 「답변이나 질문을 해당 대화에서 이어서」).
// 쓴 대화는 기록의 정보 줄 chat에 있다(MCP record_add가 적는다). 대화를 고르고 보내는 길은 수정 검토의 「의견 보내기」(agentSuggestChat.ts)와 같다:
// 입력란으로 보낸 것처럼 가고, 일하는 중이면 끊지 않고 이어서 읽는다. 권한은 그 대화의 것 그대로다.
// 답은 에이전트가 record_answer로 적고, 적지 않았으면 차례가 끝날 때 앱이 마지막 글을 적는다 (agentChatsRun.ts writeOriginAnswers).
import type { CommentEntry, CommentFile } from '@rw/core/contract/comments'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { AgentChats } from './agentChats.js'
import { t } from './i18n.js'

/** 기록을 쓴 대화가 이 컴퓨터에 있으면 그 대화. 지웠거나 다른 컴퓨터의 것이거나 적히지 않은 예전 기록이면 undefined */
export function originChat(chats: AgentChats | undefined, c: Pick<CommentEntry, 'by' | 'chat'>): ChatRow | undefined {
  return c.by && c.chat ? chats?.list().find((x) => x.id === c.chat) : undefined
}

/** record_answer를 카드 없이 쓸 수 있는 대화인가: 읽기만 · 계획 먼저 · 묻기인 대화는 마지막 글을 앱이 옮긴다 */
const answersItself = (chat: Pick<ChatRow, 'write' | 'mode'>) => chat.write !== 'read' && chat.mode !== 'plan' && chat.mode !== 'ask'

/** 대화에 보일 글(shown)과 에이전트에게 넘길 글(prompt). 넘기는 글은 도구 안내처럼 영어다 */
export function originMessage(chat: Pick<ChatRow, 'write' | 'mode'>, rid: string, f: Pick<CommentFile, 'target' | 'title'>, c: CommentEntry, text: string): { shown: string; prompt: string } {
  const memo = c.kind === '메모'
  const earlier = c.answers.slice(0, -1)
  const prompt = [
    `The user wrote under a ${memo ? 'memo' : 'question'} that you left in the records from this conversation.`,
    `Record ${c.id} on ${f.target} (${f.title}) in project ${rid}.`,
    ...(c.quote ? [`It points at this text:\n${c.quote}`] : []),
    `Your ${memo ? 'memo' : 'question'}:\n${c.body}`,
    ...(earlier.length ? [`Earlier messages under it:\n${earlier.map((a) => `${a.by}: ${a.body}`).join('\n\n')}`] : []),
    `The user's message:\n${text}`,
    `${memo ? 'Answer it' : 'Act on it'}, and do what it asks within what you may do in this conversation. ${answersItself(chat)
      ? `Then write the result under the record with record_answer (project ${rid}, target ${f.target}, id ${c.id}): the conclusion first, a few lines. Keep longer explanations here.`
      : 'The app copies your last message of this turn under the record: write the conclusion first, in a few lines, and keep longer explanations in earlier messages.'} If you do not know, say so.`,
  ].join('\n\n')
  const what = memo ? t('메모에 단 글', 'Written under your memo') : t('질문에 대한 답', 'Answer to your question')
  return { shown: `${what} (${f.title}): ${text}`.slice(0, 20000), prompt }
}
