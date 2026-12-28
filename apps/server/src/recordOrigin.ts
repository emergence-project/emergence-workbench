// 에이전트가 남긴 메모 · 질문에 사용자가 단 글을 그 기록을 쓴 대화로 (12/28 피드백 「답변이나 질문을 해당 대화에서 이어서」).
// 쓴 대화는 기록의 정보 줄 chat에 있다(MCP record_add가 적는다). 대화를 고르고 보내는 길은 수정 검토의 「의견 보내기」(agentSuggestChat.ts)와 같다:
// 입력란으로 보낸 것처럼 가되, 일하는 중이면 하던 차례에 섞지 않고 그 차례가 끝난 뒤 제 차례에 읽는다. 권한은 그 대화의 것 그대로다.
// 답은 에이전트가 record_answer로 적고, 적지 않았으면 그 글을 읽은 차례가 끝날 때 앱이 마지막 글을 적는다. 적을 답이 없으면 까닭을 앱 글로 남긴다 (agentOriginAsks.ts).
import { writtenAnswers } from '@rw/core'
import { APP_ANSWER_BY, USER_ANSWER_BY, type CommentEntry, type CommentFile } from '@rw/core/contract/comments'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { AgentChats } from './agentChats.js'
import type { Unsaid } from './agentOriginAsks.js'
import { agentAnswer, appendAnswer } from './ask.js'
import { readComments } from './comments.js'
import { t } from './i18n.js'

/** 기록에 달린 에이전트 답의 수: 보낸 뒤에 늘었으면 에이전트가 record_answer로 스스로 답한 것이다 */
export const agentAnswers = (c: Pick<CommentEntry, 'answers'>): number => writtenAnswers(c).filter((a) => a.by !== USER_ANSWER_BY).length

const WHY: Record<Unsaid, () => string> = {
  stopped: () => t('그 대화가 답을 쓰지 않고 멈췄습니다. 다시 물으려면 여기에 이어 적습니다.', 'That conversation stopped before it wrote an answer. Write here again to ask once more.'),
  error: () => t('그 대화가 오류로 끝나 답을 쓰지 못했습니다. 까닭은 대화에서 봅니다.', 'That conversation ended with an error before it wrote an answer. See the conversation for the reason.'),
  empty: () => t('그 대화가 답을 쓰지 않고 끝났습니다. 까닭은 대화에서 봅니다.', 'That conversation ended without writing an answer. See the conversation for the reason.'),
  mixed: () => t('그 대화가 이 글과 다른 글에 한꺼번에 답해, 어느 답인지 가릴 수 없어 옮기지 않았습니다. 답은 대화에서 봅니다.', 'That conversation answered this together with other messages, so the app could not tell which answer belongs here. See the answer in the conversation.'),
  removed: () => t('기다리던 이 글을 대화에서 뺐습니다. 다시 물으려면 여기에 이어 적습니다.', 'This message was taken out of the conversation before it was read. Write here again to ask once more.'),
}

/** 사용자가 단 글의 답이나 답을 적지 못한 까닭을 기록에 적고, 그 뒤의 에이전트 답 수를 돌려준다. 끝낸 기록의 상태는 바꾸지 않는다 */
export function writeOrigin(root: string, rec: { target: string; id: string }, by: string, seen: number, a: { text: string } | { why: Unsaid }): number {
  const c = readComments(root, rec.target).comments.find((x) => x.id === rec.id)
  if (!c) return seen // 기록을 지웠다
  const count = agentAnswers(c), done = c.state === '끝냄'
  if (count > seen) return count // 에이전트가 스스로 답했다
  if ('text' in a) {
    if (done) appendAnswer(root, rec.target, rec.id, by, a.text, new Date(), null)
    else agentAnswer(root, rec.target, rec.id, by, a.text)
    return count + 1
  }
  if (!done) appendAnswer(root, rec.target, rec.id, APP_ANSWER_BY, WHY[a.why](), new Date(), null)
  return count
}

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
