/** 대화 하나를 목록의 줄과 화면에 보내는 꼴로 바꾸기, 기다리는 카드 (agentChatsBase.ts에서 나눔) */
import { visibleDraft } from './actionDraft.js'
import { wireItem } from './agentAskFull.js'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import type { Chat, ChatItem, ChatRow } from '@rw/core/contract/agentChats'
import { agentAsks } from '@rw/core'
import { t } from './i18n.js'
import { waitingOf, feedbackCardWaiting, WAITING_MAX } from './chatWaiting.js'
import { jobsWire } from './agentJobs.js'
import { checksOf } from './agentCi.js'
import { specHeld, toldAsks } from './agentWork.js'
import { lastError, needsLogin } from './agentLastError.js'
import { openCards, keptPlan, type AskItem } from './agentChatCards.js'
import { askedRow, LIVE, MAX_TEXT, now, type Stored } from './agentChatsStored.js'
import { asksRow } from './agentOriginAsks.js'

/**
 * 기다리는 카드 (목록 rowOf와 중앙의 하위 대화 줄 kidOf가 함께 쓴다): 허락 · 계획 카드는 기다리는 중에,
 * 멈춘 대화에서는 다시 켠 뒤 남은 카드(11/28)를, 남은 계획 카드는 다른 차례가 끝난 뒤에도(11/30).
 * 시안 카드는 차례가 돌든 끝났든 에이전트가 닫혔든 사용자가 답할 때까지 (답은 새 말로 간다, agentMockupAsk.ts)
 */
export function waitCard(c: Stored): AskItem | undefined {
  const { other, mockup } = openCards(c.items)
  const shown = other && (c.state === 'waiting' || !c.archived && (c.state === 'stopped' || !LIVE.has(c.state) && keptPlan(c.items, other)))
  return shown ? other : c.archived ? undefined : mockup
}

export const rowOf = (c: Stored): ChatRow => {
  let added = 0
  let removed = 0
  let since: string | undefined
  for (const it of c.items) {
    if (it.kind === 'user' && !it.queued) since = it.at
    if (it.kind === 'edit') { added += it.added; removed += it.removed }
  }
  const card = waitCard(c), spec = specHeld(c)
  const shownWait: ChatRow['wait'] = card && (card.mockup ? 'mockup' : card.plan !== undefined ? 'plan' : 'ask')
  // 답하지 않은 피드백 카드(12/1, agentFeedbackCard.ts)도 사용자 차례다: 차례가 돌지 않는 대화(끝남 · 멈춤 · 오류)에서, 보관하기 전까지.
  // 새 wait 값을 만들지 않고 「에이전트가 묻고 끝냄」(asks)과 question 한 줄로 알린다: 옛 버전 기기가 모르는 값에 깨지지 않고, 멈춘 대화의 「이어 하기」도 그대로다
  const card2 = !shownWait && !c.archived && !LIVE.has(c.state) ? feedbackCardWaiting(c.items, c.rid) : undefined
  // 클라우드에서 도는 대화는 초안 PR에 적힌 물음만 본다 (agentCloud.ts): 앱이 대화에 적은 글의 물음표는 물음이 아니다
  const cloudAsk = c.cloud?.state === 'working' && !c.archived ? c.cloud.news?.ask : undefined
  const asks = c.cloud?.state === 'working' ? !!cloudAsk : !!card2 || (c.state === 'idle' && !c.tasks && !c.archived && toldAsks(c)) || (c.state === 'idle' && !c.tasks && agentAsks(c.items, c.prWait))
  const login = c.state === 'error' && !c.archived && !c.handedTo && needsLogin(lastError(c.items) ?? '')
  const waiting = cloudAsk ? { kind: 'question' as const, text: cloudAsk.slice(0, WAITING_MAX) } : card2 ??(shownWait || asks ? waitingOf(c.items, { wait: shownWait, asks }) : undefined)
  return {
    id: c.id, rid: c.rid, title: c.title, agent: c.agent, scope: c.scope, write: c.write, state: c.state,
    mode: c.mode, model: c.model, effort: c.effort, ...(c.account && { account: c.account }), ...(c.accountBy && { accountBy: c.accountBy }), ...(c.modeBy && { modeBy: c.modeBy }), ...(c.modelBy && { modelBy: c.modelBy }), ...(c.auto && { auto: { ...c.auto } }), claims: [...c.claims], changed: [...c.changed], ...(c.isolated !== undefined && { isolated: c.isolated }), ...(c.unboxed && { unboxed: c.unboxed }), added, removed,
    ...(shownWait && { wait: shownWait }), ...(waiting && { waiting }), ...(waiting && asks && !shownWait && !card2 && !cloudAsk && { byText: true as const }), archived: !!c.archived, ...(c.archiveLater && { archiveLater: true }), ...(c.main && { main: true, unopened: c.unopened }), ...(c.asked && { asked: askedRow(c.asked) }), ...(c.retired && c.rid !== CENTRAL_RID && { oldMain: true }), ...(c.branch && { branch: c.branch }), ...(c.pr && { pr: { ...c.pr } }), ...(spec && { spec }), ...(c.feedback && { feedback: c.feedback }), ...(c.handed && { handed: c.handed }), ...(c.handedTo && { handedTo: c.handedTo.id }), ...(c.bundle && { bundle: [...c.bundle] }), ...(c.record && { record: { ...c.record } }), ...(c.comment && { comment: true }), ...(c.screen && { screen: true }), ...(c.needsEdit && { needsEdit: true }), ...(c.originAsks && { originAsks: asksRow(c) }), ...(c.parent && { parent: c.parent }), ...(c.entrust ? { openedBy: { kind: 'app' as const, spec: c.entrust.spec } } : c.openedBy && { openedBy: { ...c.openedBy } }), ...(c.summary && { summary: c.summary }), ...(LIVE.has(c.state) && since && { since }), ...(c.merged && { merged: c.merged }), ...(c.shipped && { shipped: true }), ...(c.live && { live: true }), ...(c.tasks && { tasks: c.tasks }), ...(asks && { asks: true }), ...(login && { fix: 'login' as const }), ...(c.compacting && { compacting: true }), ...(c.draft && { draft: visibleDraft(c.draft.slice(-MAX_TEXT)) }), ...(c.debate && { debate: { ...structuredClone(c.debate), brought: undefined } }), ...(c.cloud && { cloud: structuredClone(c.cloud) }), created: c.created, updated: c.updated,
  }
}
/** 「이 대화만」 허락한 폴더 · 사이트를 「늘 허락한 것」에 보이는 이름 */
export const ownLabels = (c: Pick<Stored, 'own'>): { label: string; place: string }[] => [
  ...(c.own?.folders ?? []).map((f) => ({ place: f.path, label: `${f.access === 'read' ? t('폴더 읽기', 'Read folder') : t('폴더 읽기와 수정', 'Read and edit folder')} · ${f.path}` })),
  ...(c.own?.sites ?? []).map((s) => ({ place: s, label: t(`사이트 · ${s}`, `Site · ${s}`) })),
]
/** 물러나 읽기만 하는 대화의 답하지 않은 계정 카드와 검토 · 토론 제안 카드를 닫는다 (agentAccountCard.ts · agentProposeCard.ts): 꺼낼 수 없어 답할 길이 없다. 저장은 부르는 쪽이 */
export function closeAccountCards(c: Stored): void {
  c.items = c.items.map((it) => (it.kind === 'account' || it.kind === 'propose' || it.kind === 'outside') && !it.answer ? { ...it, answer: 'withdrawn', answeredAt: now() } : it)
}
/** 차례가 끝나면 바꾸기로 한 계정 카드를 다시 연다 (앱이 다시 켜짐 · 보관): 한참 뒤의 차례 끝에 사용자 모르게 바뀌지 않게 한다 */
export function reopenAccountCards(c: Stored, why: string): void {
  if (!c.packed) for (const it of c.items) if (it.kind === 'account' && !it.answer && it.later) { delete it.later; it.fail = why }
}
export const wireOf = (c: Stored): Chat => {
  const jobs = jobsWire(c.jobs, c.items, !!c.live), checks = checksOf(c)
  // 저장하지 못하는 동안에만 보이는 줄: 대화 글에 넣지 않아 끊긴 명령 찾기 · 마지막 오류 읽기를 흐리지 않고, 저장되면 사라진다
  const unsaved: ChatItem[] = c.unsaved ? [{ kind: 'error', at: c.unsaved.at, text: t(`이 대화를 디스크에 저장하지 못했습니다. 대화는 이어지고, 앱이 저장을 다시 시도합니다. 저장되기 전에 앱이 꺼지면 그 뒤의 내용을 잃습니다 (${c.unsaved.why})`, `Could not save this conversation to disk. It goes on, and the app keeps trying to save it. If the app closes before that, what came after is lost (${c.unsaved.why})`) }] : []
  return { ...rowOf(c), ...(c.debate && { debate: structuredClone(c.debate) }), items: [...c.items.map((i) => wireItem(i, c.askMeta)), ...unsaved], always: [...(c.alwaysKeys ?? []).map((a) => a.label), ...ownLabels(c).map((x) => x.label)], todos: c.todos.map((x) => ({ ...x })), ...(c.trimmed && { trimmed: c.trimmed }), ...(c.cutCompacts && { cutCompacts: c.cutCompacts }),...(c.trimmed && c.olderFrom !== undefined && c.trimmed > c.olderFrom && { older: c.trimmed - c.olderFrom }), ...(jobs && { jobs }), ...(checks && { checks }) }
}

