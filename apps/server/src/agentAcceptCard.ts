/**
 * 받기 카드 (12/27 피드백 「검수 대화 › 받기」: 「사용자가 허락하면 피드백을 올릴 수 있어야」). 검수 대화의 feedback_accept는 카드만 연다: 보고는 그대로다.
 * - 사용자가 카드에서 고른 보고만 받는다. 받는 일은 화면의 「승인 · 피드백으로」와 같은 길이다 (plugins/proposals/routes.ts가 accept로 넘긴다).
 * - 에이전트는 답하지 못한다 (라우트가 x-rw-agent를 거절한다).
 * - 하나도 받지 못하면 카드를 열어 둔 채 까닭을 알린다. 일부만 받으면 받은 것과 받지 못한 까닭을 카드에 적는다.
 * - 답은 대화를 깨우지 않고, 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts answered).
 */
import crypto from 'node:crypto'
import type { AcceptAnswerBody, AcceptAsked, AcceptCard, AcceptRow } from '@rw/core/contract/acceptCard'
import type { Chat } from '@rw/core/contract/agentChats'
import { AccountCardChats } from './agentAccountCard.js'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import type { Answered } from './agentInfoCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): AcceptCard[] => c.packed ? [] : c.items.filter((x): x is AcceptCard => x.kind === 'accept')

/** 에이전트에게 전하는 답 */
export function acceptNote(it: AcceptCard): string {
  const head = `Accept card ${it.id}`
  if (it.answer === 'dropped') return `${head}: the user chose not to accept these reports now. Do not open the card again unless the user asks.`
  const seen = new Set([...(it.done ?? []), ...(it.failed ?? [])].map((x) => x.id)), left = it.reports.filter((r) => !seen.has(r.id))
  return [
    `${head}: the user accepted ${it.done?.length ?? 0} of ${it.reports.length} reports; they are feedback items now.`,
    ...(it.done ?? []).map((x) => `- ${x.id} → feedback ${x.key}`),
    ...(it.failed ?? []).map((x) => `- ${x.id} was not accepted: ${x.why}`),
    ...(left.length ? [`- the user left out: ${left.map((r) => r.id).join(', ')}`] : []),
  ].join('\n')
}

export abstract class AcceptCardChats extends AccountCardChats {
  /** 지금 받는 중인 카드 (두 번 누름) */
  private acceptsBusy?: Set<string>

  /** feedback_accept: 카드를 연다. 열려 있던 카드는 새 카드가 대신한다 */
  acceptAsk(id: string, reports: AcceptRow[]): AcceptAsked {
    const c = this.must(id), open = cardsOf(c).filter((x) => !x.answer)
    if (open.some((x) => this.acceptsBusy?.has(x.id))) throw new WorkbenchError(409, t('사용자가 누른 카드의 보고를 받는 중입니다', 'The user already answered the open card and the app is accepting its reports. Wait for the result'))
    const ids = (rows: AcceptRow[]) => rows.map((r) => r.id).sort().join()
    const dup = open.find((x) => ids(x.reports) === ids(reports))
    if (dup) return { card: dup.id, count: dup.reports.length, replaced: false }
    for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
    const card: AcceptCard = { kind: 'accept', at: now(), id: crypto.randomBytes(6).toString('hex'), reports }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, count: reports.length, replaced: open.length > 0 }
  }

  /** 사용자가 카드에 답한다 (화면의 길만). accept = 고른 보고를 받는 일 */
  async acceptAnswer(id: string, b: AcceptAnswerBody, accept: (ids: string[]) => Promise<Required<Pick<AcceptCard, 'done' | 'failed'>>>): Promise<Chat> {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card), busy = (this.acceptsBusy ??= new Set())
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    if (busy.has(it.id)) throw new WorkbenchError(409, t('이미 받는 중입니다', 'The reports are already being accepted'))
    if (b.answer === 'drop') it.answer = 'dropped'
    else {
      const ids = [...new Set(b.ids)]
      if (ids.some((x) => !it.reports.some((r) => r.id === x))) throw new WorkbenchError(400, t('카드에 없는 보고입니다', 'A report is not on this card'))
      busy.add(it.id)
      try {
        const { done, failed } = await accept(ids)
        if (!done.length) throw new WorkbenchError(409, failed[0]?.why ?? t('받지 못했습니다', 'Nothing was accepted'))
        it.answer = 'accepted'
        it.done = done
        if (failed.length) it.failed = failed
      } finally { busy.delete(it.id) }
    }
    it.answeredAt = now()
    this.touch(c)
    return wireOf(c)
  }

  protected override answered(c: Stored): Answered[] { return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => acceptNote(card) }))] }
}
