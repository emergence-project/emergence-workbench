/**
 * 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」).
 *
 * 전에는 중앙의 feedback_add가 곧바로 피드백 파일에 적고, 피드백 화면이 「뜻과 맞나요?」로 한 번 더 물었다(#886의 문).
 * 이제 feedback_add는 파일에 아무것도 쓰지 않고 중앙 대화에 카드 하나(ChatItem kind: feedback)를 연다. 카드는 유형 · 위치 · 본문을 보이고
 * 사용자가 올리기 · 수정하기 · 올리지 않기로 답한다. 「올리기」를 누른 그때에만 피드백 파일에 적힌다.
 *
 * - 쓰는 길은 answerFeedbackCard 하나다. 부르는 라우트는 화면의 길(POST /api/agent-chats/:id/feedback-card)이고 MCP 입구의 표시가 붙은 요청은 거절한다
 *   (routes/agentCentral.ts). 중앙에게 이 카드에 답하는 도구는 없다.
 * - 올린 항목은 「남긴 이: 중앙 대화」(by: central)와 사용자의 확인(reviews.yaml의 진행)을 함께 적는다: 사용자가 피드백 화면에서 진행을 누른 것과
 *   같은 모양이라 차례 계산 · 피드백 파일 묶기 · 다른 컴퓨터(옛 버전)가 모두 「확인된 중앙 대화의 글 = 새 항목」으로 읽는다(규약 6절 0).
 *   확인을 적지 못하면 항목은 확인 전으로 남아 전처럼 피드백 화면이 묻는다(확인 없이 처리되는 쪽으로는 가지 않는다).
 * - 카드는 허락 카드(ask)가 아니라서 차례 끝 · 멈춤 · 다시 켜짐이 닫지 않는다. 답하기 전에는 대화 목록 · 알림 종에 사용자 차례로 보인다(rowOf의 asks와 question 한 줄: 새 계약 값을 줄에 싣지 않는다).
 */
import crypto from 'node:crypto'
import { roomName } from '@rw/core'
import { CENTRAL_RID, type AgentKind, type ChatItem,type FeedbackCardAnswerBody, type FeedbackCardText } from '@rw/core/contract/agentChats'
import { now, type Stored } from './agentChatsBase.js'
import { appendFeedback, feedbackKey, setFeedbackReview } from './feedback.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type FeedbackCard = Extract<ChatItem, { kind: 'feedback' }>

/** 한 대화에 답하지 않은 카드는 이만큼까지 (잘못 도는 에이전트가 카드를 쌓지 못하게) */
export const OPEN_CARDS_MAX = 5

const isCard = (it: ChatItem): it is FeedbackCard => it.kind === 'feedback'
/** 답하지 않은 피드백 카드 (오래된 것부터) */
export const openFeedbackCards = (items: readonly ChatItem[]): FeedbackCard[] => items.filter((it): it is FeedbackCard => isCard(it) && !it.answer)

const tidy = (b: FeedbackCardText): FeedbackCardText => ({ kind: b.kind, target: b.target.replace(/\s+/g, ' ').trim().slice(0, 200), text: b.text.replace(/\r\n/g, '\n').trim().slice(0, 4000) })
/**
 * 위치 끝이 「 #숫자」인 글은 받지 않는다 (12/1 검토): 항목 키는 「날짜 시각 위치」이고 같은 분 · 같은 위치의 둘째부터 「 #2」가 붙으므로,
 * 그런 위치의 첫 항목 키가 다른 항목의 둘째 키와 겹친다(카드가 가리키는 항목 · 확인이 엉뚱한 항목에 붙는다)
 */
const KEY_LIKE = /\s#\d+$/
function checkTarget(target: string): void {
  if (KEY_LIKE.test(target)) throw new WorkbenchError(400, t('위치는 「 #숫자」로 끝날 수 없습니다 (항목 번호와 겹칩니다)', 'The screen part cannot end with " #number" (it collides with item numbering)'))
}
const same = (a: FeedbackCardText, b: FeedbackCardText) => a.kind === b.kind && a.target === b.target && a.text === b.text

/**
 * 카드를 연다 (파일에는 쓰지 않는다). 같은 글의 답하지 않은 카드가 이미 있으면 그 카드를 돌려준다(같은 호출을 되풀이해도 카드가 늘지 않게).
 * 부르는 쪽이 저장한다. by = 제안한 방 참가자 (12/26, agentRoom.ts)
 */
export function openFeedbackCard(c: Stored, b: FeedbackCardText, by?: AgentKind): { card: FeedbackCard; opened: boolean } {
  const fb = tidy(b)
  if (!fb.text) throw new WorkbenchError(400, t('내용이 필요함', 'text is required'))
  if (!fb.target) throw new WorkbenchError(400, t('위치가 필요함', 'target is required'))
  checkTarget(fb.target)
  const open = openFeedbackCards(c.items)
  const dup = open.find((x) => same(x.fb, fb))
  if (dup) return { card: dup, opened: false }
  if (open.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 피드백 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} feedback cards still wait for the user's answer. Wait for the user; do not open more`))
  const card: FeedbackCard = { kind: 'feedback', at: now(), id: crypto.randomBytes(6).toString('hex'), fb, ...(by && { by }) }
  c.items.push(card)
  return { card, opened: true }
}

/**
 * 카드를 연 대화가 카드를 고치거나 거둔다 (12/14 피드백 14:37 「문구가 엉망이면 새 카드를 띄우고 나는 옛 카드를 따로 닫아야 한다」).
 * 사용자가 답하지 않은 카드만. 고치면 글을 바꾸고 revised 표시, 거두면 answer = withdrawn (파일에는 아무것도 쓰지 않는다). 부르는 쪽이 저장한다
 */
export function reviseFeedbackCard(c: Stored, b: { card: string; withdraw?: boolean | undefined; kind?: FeedbackCardText['kind'] | undefined; target?: string | undefined; text?: string | undefined }, at = new Date()): FeedbackCard {
  const card = c.items.find((it): it is FeedbackCard => isCard(it) && it.id === b.card)
  if (!card || card.answer) throw new WorkbenchError(409, t('사용자가 이미 답했거나 없는 피드백 카드입니다', 'The user already answered this feedback card, or it does not exist'))
  if (b.withdraw) {
    card.answer = 'withdrawn'
    card.answeredAt = at.toISOString()
    return card
  }
  const fb = tidy({ kind: b.kind ?? card.fb.kind, target: b.target ?? card.fb.target, text: b.text ?? card.fb.text })
  if (!fb.text || !fb.target) throw new WorkbenchError(400, t('위치와 내용이 필요함', 'target and text are required'))
  checkTarget(fb.target)
  if (!same(fb, card.fb)) { card.fb = fb; card.revised = true }
  return card
}

/**
 * 사용자가 카드에 답한다 (화면의 길만 부른다). file = 올리기: edit가 있으면 고친 글 그대로, 없으면 카드의 글 그대로 피드백 파일에 적고 확인(진행)을 함께 적는다.
 * drop = 올리지 않기: 파일에는 아무것도 없다. 이미 답한 카드는 409 (두 번 눌러도 항목이 둘이 되지 않는다). 부르는 쪽이 저장한다
 */
export function answerFeedbackCard(c: Stored, b: FeedbackCardAnswerBody, fb: { dir: string; version?: string } | undefined, at = new Date()): FeedbackCard {
  // 중앙이 아닌 대화의 카드(12/2)는 남긴 이 「대화」
  const card = c.items.find((it): it is FeedbackCard => isCard(it) && it.id === b.card)
  if (!card || card.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 피드백 카드입니다', 'This feedback card was already answered or does not exist'))
  if (b.answer === 'drop') {
    card.answer = 'dropped'
    card.answeredAt = at.toISOString()
    return card
  }
  if (!fb) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
  const text = b.edit ? tidy(b.edit) : card.fb
  if (!text.text || !text.target) throw new WorkbenchError(400, t('위치와 내용이 필요함', 'target and text are required'))
  checkTarget(text.target)
  // 적기 전에 답한 것으로 둔다: 적는 중에 같은 카드의 둘째 누름이 와도 위에서 409 (적기가 던지면 되돌린다)
  card.answer = 'filed'
  let entry: ReturnType<typeof appendFeedback>
  try { entry = appendFeedback(fb.dir, { ...text, ...(fb.version && { version: fb.version }) }, at, c.rid === CENTRAL_RID ? 'central' : 'chat') } catch (e) { delete card.answer; throw e }
  const key = `${feedbackKey(entry)}${entry.n > 1 ? ` #${entry.n}` : ''}`
  card.answeredAt = at.toISOString()
  card.key = key
  if (b.edit && !same(text, card.fb)) { card.fb = text; card.edited = true }
  // 사용자가 카드에서 확인했다: 피드백 화면의 진행과 같은 기록. 적지 못하면 확인 전으로 남아 피드백 화면이 묻는다
  try { setFeedbackReview(fb.dir, key, '진행', undefined, at) } catch { /* 확인 전 항목으로 남는다 */ }
  return card
}

const BOOT = Date.now()
/**
 * 중앙에게 알리는 카드 소식 (요약 앞에 붙는다): 답을 기다리는 카드는 늘, 답이 난 카드는 한 번씩.
 * told = 이미 알린 카드 id (부르는 쪽이 쥔다). since 전에 답한 카드(앱을 켜기 전의 것)는 다시 알리지 않는다. 없으면 빈 글
 */
export function feedbackCardNote(items: readonly ChatItem[], told: Set<string>, since = BOOT): string {
  const lines: string[] = []
  for (const it of items) {
    if (!isCard(it)) continue
    if (!it.answer) { lines.push(`- card ${it.id} "${it.fb.target}"${it.by ? ` (suggested by ${roomName(it.by)})` : ''}: the user has not answered yet; nothing is filed`); continue }
    if (told.has(it.id)) continue
    told.add(it.id)
    if (!it.answeredAt || Date.parse(it.answeredAt) < since) continue
    lines.push(it.answer === 'filed'
      ? `- card ${it.id} "${it.fb.target}": the user filed it${it.edited ? ' after editing the text' : ''} as feedback \`${it.key ?? ''}\` (${it.fb.kind}); it is now an ordinary new item for a feedback agent`
      : it.answer === 'withdrawn' ? `- card ${it.id} "${it.fb.target}": you withdrew it; nothing was filed`
        : `- card ${it.id} "${it.fb.target}": the user chose not to file it; do not file it again unless the user asks`)
  }
  return lines.length ? `\n[Feedback cards (only the user answers them, in this conversation)]\n${lines.join('\n')}` : ''
}
