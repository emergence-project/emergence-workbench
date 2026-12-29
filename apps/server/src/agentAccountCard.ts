/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26): account_propose는 카드만 연다. 사용자만 화면에서 답한다 (routes/agentCentral.ts).
 * - 에이전트가 그런 계정을 바로 고르는 것은 전처럼 거절한다 (routes/claudeAccounts.ts pickOk). 바꾸는 길은 사용자가 입력란에서 고를 때와 같은 settings 하나다.
 * - 카드의 계정 · 금액 · 돈이 드는 이유는 서버가 정한다. 에이전트의 글은 why 하나이고, 줄을 잇고 잘라서 둔다.
 * - 답할 때 계정을 다시 본다: 없어졌거나, 로그아웃되었거나, 대화의 계정이 달라졌으면 바꾸지 않고 까닭을 알린다. 카드는 열린 채 둔다.
 * - 사용자는 카드에서 제안과 다른 계정을 고를 수 있다 (12/26). 고를 수 있는 것은 입력란과 같다: 그 에이전트의 로그인한 계정.
 * - 일하는 중에 누르면 카드에 적어 두고(later) 차례가 끝나면 바꾼다. 그 전에는 거둘 수 있다. 그때 못 바꾸거나, 그 전에 보관하거나 앱이 다시 켜지면 까닭(fail)을 적어 카드를 다시 연다.
 * - 멈춘 대화(한도를 기다리는 대화 등)는 거절로 깨우지 않는다. 거절은 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts answered).
 */
import crypto from 'node:crypto'
import type { Chat } from '@rw/core/contract/agentChats'
import { ACCOUNT_WHY_MAX, type AccountAnswerBody, type AccountAskBody, type AccountAsked, type AccountCard } from '@rw/core/contract/accountCard'
import type { ClaudeAccountRow } from '@rw/core/contract/claudeAccounts'
import { LIVE, now, reopenAccountCards, wireOf, type Session, type Stored } from './agentChatsBase.js'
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
  if (it.answer === 'switched') return `${it.picked ? `The user answered the account card with another account: this conversation now runs on "${it.picked.name}", not the proposed "${it.to.name}".` : `The user approved the account card: this conversation now runs on the account "${it.to.name}", which can cost money as it is used.`} Continue the work that waited for it.`
  return `The user refused to change this conversation to the account "${it.to.name}".${it.note ? ` The user's reason: "${it.note}".` : ''} Do not propose it again unless the user asks.`
}

/** 카드에 적는 계정: 요금제는 이름과 다를 때만 */
const shown = (a: ClaudeAccountRow) => ({ id: a.id, name: a.name, ...(a.plan && a.plan !== a.name && { plan: a.plan }) })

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
    if (cardsOf(c).some((x) => !x.answer && x.later)) return { say: 'Not proposed: the user already approved an account card, and the account changes when this turn ends. End the turn.' }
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
    const from = rows.find((a) => a.id === cur.id)
    const card: AccountCard = {
      kind: 'account', at: now(), id: crypto.randomBytes(6).toString('hex'), why,
      from: from ? shown(from) : { id: cur.id, name: cur.id }, to: { ...shown(to), cost, ...(to.spend && { usd: to.spend.usd }) },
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
      if (a) it.to = { ...shown(a), cost: this.costlyPick(id, a.id) ?? it.to.cost, ...(a.spend && { usd: a.spend.usd }) }
    }
    return super.get(id)
  }

  /** 사용자가 카드에 답한다 (화면의 길만) */
  accountAnswer(id: string, b: AccountAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다. 꺼낸 뒤 답하세요', 'This conversation is archived. Restore it, then answer'))
    if (b.answer === 'cancel') {
      if (!it.later) throw new WorkbenchError(409, t('거둘 것이 없습니다. 이미 바뀌었는지 보세요', 'Nothing to cancel. Check whether the account already changed'))
      delete it.later
      this.touch(c)
      return wireOf(c)
    }
    delete it.fail
    if (b.answer === 'switch') {
      const to = this.stillFits(c, it, b.account ?? it.to.id)
      if (!this.settled(c)) { it.later = shown(to); this.touch(c); return wireOf(c) }
      return this.switchTo(c, it, to)
    }
    it.answer = 'refused'; it.answeredAt = now()
    delete it.later
    if (b.note) it.note = b.note
    if (!LIVE.has(c.state) && c.state !== 'idle') { this.touch(c); return wireOf(c) }
    it.told = true
    try {
      return this.send(id, { text: `${t('계정 바꾸기를 거절함', 'Account change refused')} · ${it.to.name}${it.note ? ` · ${it.note}` : ''}`, app: true, typed: true }, `[Automatic message from the app] ${accountNote(it)}`)
    } catch (e) {
      delete it.answer; delete it.answeredAt; delete it.note; delete it.told
      this.touch(c)
      throw e
    }
  }

  /** 계정을 바꾸고 이어서 일하게 한다. quiet = 말을 보내지 않는다(사용자가 멈춘 대화): 다음 말 앞에 붙여 전한다 */
  private switchTo(c: Stored, it: AccountCard, to: ClaudeAccountRow, quiet = false): Chat {
    const was = { account: c.account, accountBy: c.accountBy, movedFrom: c.movedFrom, sessionId: c.sessionId }, later = it.later
    delete it.later
    it.answer = 'switched'; it.answeredAt = now()
    if (to.id !== it.to.id) it.picked = shown(to)
    // 한도나 멈춤으로 끊긴 차례면 무엇을 하던 중이었는지도 함께 전한다
    const note = `[Automatic message from the app] ${accountNote(it)}`, prompt = c.state === 'idle' ? note : this.againPrompt(c, note, this.cutOf(c))
    // 바꾸거나 말을 보내지 못하면 답하지 않은 카드와 앞의 계정으로 되돌린다: 다시 누를 수 있다
    try {
      this.settings(c.id, { account: to.id })
      if (quiet) return wireOf(c)
      it.told = true
      return this.send(c.id, { text: t(`계정을 바꿈 · ${to.name}`, `Account changed · ${to.name}`), app: true, typed: true }, prompt)
    } catch (e) {
      delete it.answer; delete it.answeredAt; delete it.told; delete it.picked
      if (later) it.later = later
      Object.assign(c, was)
      this.touch(c)
      throw e
    }
  }

  /** 차례가 끝났다: 일하는 중에 누른 카드가 있으면 이제 바꾼다. 다음 차례가 바로 이어졌거나 뒤에서 명령이 돌면 그것이 끝난 뒤에 */
  private runLater(c: Stored): void {
    const it = cardsOf(c).find((x) => !x.answer && x.later)
    if (!it || this.closing || this.chats.get(c.id) !== c || c.archived || c.handedTo || !this.settled(c)) return
    try { this.switchTo(c, it, this.stillFits(c, it, it.later!.id), this.stoppedByUser(c.id)) } catch (e) {
      delete it.later
      it.fail = e instanceof Error ? e.message : String(e)
      this.touch(c)
    }
  }
  protected override finish(c: Stored, state: 'idle' | 'stopped' | 'error'): void { super.finish(c, state); queueMicrotask(() => this.runLater(c)) }
  /** 아직 읽지 않은 말이 있으면 같은 세션에서 이어 돈다: 그 말이 끝난 뒤에 바꾼다 */
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void {
    super.turnEnd(c, s, state)
    queueMicrotask(() => { if (!s.inbox.size && !s.unread?.().length) this.runLater(c) })
  }
  override archive(id: string, archived: boolean): Chat {
    const c = this.must(id)
    if (archived && !LIVE.has(c.state)) reopenAccountCards(c, t('대화를 보관해 계정을 바꾸지 않았습니다. 바꾸려면 다시 누르세요', 'Not changed: the conversation was archived. Press the button again to change the account'))
    return super.archive(id, archived)
  }

  /** 카드를 연 뒤에도 그대로인가. 아니면 까닭을 던진다 */
  private stillFits(c: Stored, it: AccountCard, id: string): ClaudeAccountRow {
    const no = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
    const a = this.rowsFor(c)?.find((x) => x.id === id), name = it.later?.id === id ? it.later.name : id === it.to.id ? it.to.name : undefined
    if (!a) throw name ? no(`「${name}」 계정이 없어져 바꾸지 않았습니다`, `Not changed: the account "${name}" no longer exists`) : no('고른 계정이 없어져 바꾸지 않았습니다', 'Not changed: the account you picked no longer exists')
    if (!a.login) throw no(`「${a.name}」 계정이 로그아웃되어 바꾸지 않았습니다. 다시 로그인한 뒤 누르세요`, `Not changed: "${a.name}" is signed out. Sign in again, then press the button`)
    if (this.accountKey(c)?.id !== it.from.id) throw no(`카드를 연 뒤 이 대화의 계정이 「${it.from.name}」에서 바뀌어 바꾸지 않았습니다. 이 카드는 거절하고, 필요하면 입력란에서 계정을 고르세요`, `Not changed: this conversation no longer runs on "${it.from.name}". Refuse this card, and pick the account in the input box if you want it`)
    if (a.id === it.from.id) throw no(`이 대화는 이미 「${a.name}」 계정으로 돕니다`, `This conversation already runs on "${a.name}"`)
    return a
  }

  protected override answered(c: Stored): Answered[] { return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => accountNote(card) }))] }
}
