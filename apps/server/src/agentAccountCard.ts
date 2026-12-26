/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26): account_propose는 카드만 연다. 사용자만 화면에서 답한다 (routes/agentCentral.ts).
 * - 에이전트가 그런 계정을 바로 고르는 것은 전처럼 거절한다 (routes/claudeAccounts.ts pickOk). 바꾸는 길은 사용자가 입력란에서 고를 때와 같은 settings 하나다.
 * - 카드의 계정 · 금액 · 돈이 드는 이유는 서버가 정한다. 에이전트의 글은 why 하나이고, 줄을 잇고 잘라서 둔다.
 * - 답할 때 계정을 다시 본다: 없어졌거나, 로그아웃되었거나, 대화의 계정이 달라졌으면 바꾸지 않고 까닭을 알린다. 카드는 열린 채 둔다.
 * - 멈춘 대화(한도를 기다리는 대화 등)는 거절로 깨우지 않는다. 거절은 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts answered).
 */
import crypto from 'node:crypto'
import type { Chat } from '@rw/core/contract/agentChats'
import { ACCOUNT_WHY_MAX, type AccountAnswerBody, type AccountAskBody, type AccountAsked, type AccountCard } from '@rw/core/contract/accountCard'
import type { ClaudeAccountRow } from '@rw/core/contract/claudeAccounts'
import { LIVE, now, wireOf, type Stored } from './agentChatsBase.js'
import { EnvAskChats } from './agentEnvAsk.js'
import type { Answered } from './agentInfoCard.js'
import { clip } from './agentPolicy.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): AccountCard[] => c.packed ? [] : c.items.filter((x): x is AccountCard => x.kind === 'account')
/** 한 줄로 잇는다. 보이지 않는 글자(방향 바꾸기 등)는 뺀다 */
const plainLine = (s: string) => s.replace(/\p{C}+/gu, ' ').replace(/\s+/g, ' ').trim()

/** 에이전트에게 전하는 답 */
function accountNote(it: AccountCard): string {
  if (it.answer === 'switched') return `[Automatic message from the app] The user approved the account card: this conversation now runs on the account "${it.to.name}", which can cost money as it is used. Continue the work that waited for it.`
  return `The user refused to change this conversation to the account "${it.to.name}".${it.note ? ` The user's reason: "${it.note}".` : ''} Do not propose it again unless the user asks.`
}

export abstract class AccountCardChats extends EnvAskChats {
  private rowsFor(c: Stored): ClaudeAccountRow[] | undefined {
    const key = this.accountKey(c)
    return key && this.deps.accounts?.[key.kind]?.state().accounts
  }

  /** account_propose: 카드를 연다. 계정은 바꾸지 않는다. 열려 있던 카드는 새 카드가 대신한다 */
  accountAsk(id: string, b: AccountAskBody): AccountAsked {
    if (b.chat !== undefined && b.chat !== id) throw new WorkbenchError(403, t('다른 대화의 계정은 중앙 대화만 제안합니다', 'Only the central conversation can propose an account for another conversation. Leave out chat to propose it for this one'))
    const c = this.must(id), rows = this.rowsFor(c), cur = this.accountKey(c)
    if (!rows || !cur || c.machine || c.archived || c.handedTo || c.asked || c.retired || c.debate) throw new WorkbenchError(409, t('이 대화에는 계정을 제안할 수 없습니다', 'An account cannot be proposed for this conversation'))
    const want = b.account.toLowerCase(), byId = rows.filter((a) => a.id === b.account), hits = byId.length ? byId : rows.filter((a) => a.name.toLowerCase() === want)
    const to = hits[0]
    if (!to || hits.length > 1) return { say: `Not proposed: ${to ? 'more than one account has this name; use the id' : 'there is no such account'}. Accounts of this agent: ${rows.map((a) => `${a.name} (${a.id}${a.login ? '' : ', signed out'})`).join(', ')}.` }
    if (to.id === cur.id) return { say: `Not proposed: this conversation already runs on "${to.name}".` }
    if (!to.login) return { say: `Not proposed: "${to.name}" is signed out. Only the user can sign in, in Settings › Agents.` }
    const cost = this.costlyPick(id, to.id)
    if (!cost) return { say: `Not proposed: "${to.name}" does not cost extra money, so it needs no card. The user can pick it on the model button of the input box; Central can move a conversation that waits for a usage limit with chat_move.` }
    const why = clip(plainLine(b.why), ACCOUNT_WHY_MAX)
    if (!why) return { say: 'Not proposed: why has no readable text. Say in one or two sentences why the account is needed.' }
    const open = cardsOf(c).filter((x) => !x.answer)
    for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
    const card: AccountCard = {
      kind: 'account', at: now(), id: crypto.randomBytes(6).toString('hex'), why,
      from: { id: cur.id, name: rows.find((a) => a.id === cur.id)?.name ?? cur.id }, to: { id: to.id, name: to.name, cost, ...(to.spend && { usd: to.spend.usd }) },
    }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, say: `Proposed: a card asks the user to change "${c.title}" to "${to.name}"${open.length ? ', in place of the earlier card' : ''}. Nothing changed yet. Only the user answers, and the answer goes to that conversation as a message. The account can change only between turns, so end the turn when nothing else is left. Do not wait or poll.` }
  }

  /** 중앙의 도구: 적은 대화, 없으면 지금의 중앙 대화 */
  accountAskCentral(b: AccountAskBody): AccountAsked {
    const { chat, ...rest } = b, id = chat ?? this.central()?.id
    if (!id) throw new WorkbenchError(404, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.accountAsk(id, rest)
  }

  /** 열린 카드의 금액과 이유는 볼 때의 값으로 보인다: 카드는 며칠 뒤에도 남아 있다 */
  override get(id: string): Chat {
    const c = this.must(id), open = cardsOf(c).filter((x) => !x.answer), rows = open.length ? this.rowsFor(c) : undefined
    for (const it of open) {
      const a = rows?.find((x) => x.id === it.to.id)
      if (a) it.to = { id: a.id, name: a.name, cost: this.costlyPick(id, a.id) ?? it.to.cost, ...(a.spend && { usd: a.spend.usd }) }
    }
    return super.get(id)
  }

  /** 사용자가 카드에 답한다 (화면의 길만) */
  accountAnswer(id: string, b: AccountAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다. 꺼낸 뒤 답하세요', 'This conversation is archived. Restore it, then answer'))
    const was = { account: c.account, accountBy: c.accountBy, movedFrom: c.movedFrom, sessionId: c.sessionId }
    let prompt: string
    if (b.answer === 'switch') {
      this.stillFits(c, it)
      it.answer = 'switched'
      // 한도나 멈춤으로 끊긴 차례면 무엇을 하던 중이었는지도 함께 전한다
      prompt = c.state === 'idle' ? accountNote(it) : this.againPrompt(c, accountNote(it), this.cutOf(c))
    } else {
      it.answer = 'refused'
      if (b.note) it.note = b.note
      prompt = `[Automatic message from the app] ${accountNote(it)}`
    }
    it.answeredAt = now()
    if (it.answer === 'refused' && !LIVE.has(c.state) && c.state !== 'idle') { this.touch(c); return wireOf(c) }
    it.told = true
    // 바꾸거나 말을 보내지 못하면 답하지 않은 카드와 앞의 계정으로 되돌린다: 다시 누를 수 있다
    try {
      if (it.answer === 'switched') this.settings(id, { account: it.to.id })
      return this.send(id, { text: it.answer === 'switched' ? t(`계정을 바꿈 · ${it.to.name}`, `Account changed · ${it.to.name}`) : `${t('계정 바꾸기를 거절함', 'Account change refused')} · ${it.to.name}${it.note ? ` · ${it.note}` : ''}`, app: true, typed: true }, prompt)
    } catch (e) {
      delete it.answer; delete it.answeredAt; delete it.note; delete it.told
      Object.assign(c, was)
      this.touch(c)
      throw e
    }
  }

  /** 카드를 연 뒤에도 그대로인가. 아니면 까닭을 던진다 */
  private stillFits(c: Stored, it: AccountCard): void {
    const no = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
    const a = this.rowsFor(c)?.find((x) => x.id === it.to.id)
    if (!a) throw no(`「${it.to.name}」 계정이 없어져 바꾸지 않았습니다`, `Not changed: the account "${it.to.name}" no longer exists`)
    if (!a.login) throw no(`「${a.name}」 계정이 로그아웃되어 바꾸지 않았습니다. 다시 로그인한 뒤 누르세요`, `Not changed: "${a.name}" is signed out. Sign in again, then press the button`)
    if (this.accountKey(c)?.id !== it.from.id) throw no(`카드를 연 뒤 이 대화의 계정이 「${it.from.name}」에서 바뀌어 바꾸지 않았습니다. 이 카드는 거절하고, 필요하면 입력란에서 계정을 고르세요`, `Not changed: this conversation no longer runs on "${it.from.name}". Refuse this card, and pick the account in the input box if you want it`)
    if (LIVE.has(c.state)) throw no('일하는 중에는 계정을 바꾸지 않습니다. 이 차례가 끝난 뒤 누르세요', 'Not while it is working. Press the button after this turn ends')
  }

  protected override answered(c: Stored): Answered[] { return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => accountNote(card) }))] }
}
