/**
 * 검토나 토론을 제안하는 카드 (명세 168 Q1 「사용자가 부르고, 에이전트는 제안만」): review_propose는 카드만 연다. 사용자가 화면에서 누를 때 비로소 부른다 (routes/agentCentral.ts).
 * - 검토는 입력란의 검토와 같은 review, 토론은 /토론과 같은 openDebate로 연다.
 * - 대화마다 답을 기다리는 카드는 하나다: 새 제안이 열려 있던 카드를 대신한다.
 * - 답한 뒤에는 같은 일로 다시 제안하지 못한다(sameWork).
 * - 「하지 않기」는 에이전트를 깨우지 않는다. 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts answered).
 */
import crypto from 'node:crypto'
import { AgentId, CENTRAL_RID, type AgentKind, type Chat, type Reviewer } from '@rw/core/contract/agentChats'
import { PROPOSE_Q_MAX, PROPOSE_WHY_MAX, type ProposeAnswerBody, type ProposeAskBody, type ProposeAsked, type ProposeCard } from '@rw/core/contract/proposeCard'
import { roomName } from '@rw/core'
import { now, wireOf, type SendBody, type Stored } from './agentChatsBase.js'
import { DebateChats, LABELS } from './agentDebate.js'
import type { Answered } from './agentInfoCard.js'
import { clip } from './agentPolicy.js'
import { AGY_ID } from './agyGuard.js'
import { reviewersFor } from './agentReviewers.js'
import { inGitBox } from './gitBox.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): ProposeCard[] => c.packed ? [] : c.items.filter((x): x is ProposeCard => x.kind === 'propose')
/** 한 줄로 잇는다. 보이지 않는 글자(방향 바꾸기 등)는 뺀다 */
const plainLine = (s: string) => s.replace(/\p{C}+/gu, ' ').replace(/\s+/g, ' ').trim()
const same = (a = '', b = '') => a.toLowerCase().replace(/[\s\p{P}]+/gu, '') === b.toLowerCase().replace(/[\s\p{P}]+/gu, '')
const NAMES: Record<string, AgentKind> = { claude: 'claude-code' }

const refusedNote = (it: ProposeCard) => `The user chose not to run the ${it.what} you proposed${it.q ? ` ("${it.q}")` : ''}. Do not propose it again for the same work.`

/**
 * 앞에서 답한 카드와 같은 일인가. 사용자의 새 말은 입력란에서 쓴 것만 센다(spoke): 앱이나 다른 대화가 전한 말로는 다시 묻지 않는다.
 * - 거절한 뒤에는 고친 곳이 새로 있어야 한다. 고친 곳이 없던 대화면 사용자의 새 말이 있어야 한다. 검토를 거절한 일을 토론으로 바꾸어 묻는 것도 같다
 * - 토론은 앞에서 답한 물음을 다시 묻지 않고, 사용자의 새 말이 있어야 한다
 * - 시작한 검토는 새로 고친 곳이나 사용자의 새 말이 있으면 다시 제안한다
 */
function sameWork(c: Stored, b: Pick<ProposeCard, 'what' | 'q'>): ProposeCard | undefined {
  const done = cardsOf(c).filter((x) => x.answer === 'refused' || x.answer === 'started'), last = done.at(-1), kind = done.filter((x) => x.what === b.what).at(-1)
  const edited = (x: ProposeCard) => c.items.slice(c.items.indexOf(x) + 1).some((i) => i.kind === 'edit'), edits = c.items.some((i) => i.kind === 'edit')
  if (b.what === 'debate') {
    const asked = done.find((x) => x.what === 'debate' && same(x.q, b.q))
    if (asked) return asked
    if (kind && !kind.spoke) return kind
  }
  if (last?.answer === 'refused' && last.what !== b.what && !edited(last) && !last.spoke) return last
  if (b.what === 'debate' || !kind) return undefined
  return edited(kind) || (kind.spoke && (kind.answer === 'started' || !edits)) ? undefined : kind
}

export class ProposeCardChats extends DebateChats {
  /** review_propose: 카드를 연다. 아무도 부르지 않는다 */
  proposeAsk(id: string, b: ProposeAskBody): ProposeAsked {
    const c = this.must(id)
    if (c.archived || c.handedTo || c.asked || c.retired || c.debate) throw new WorkbenchError(409, t('이 대화에서는 검토나 토론을 제안할 수 없습니다', 'A review or a debate cannot be proposed from this conversation'))
    if (b.what === 'debate' && !this.groupRoom()) return { say: 'Not proposed: debates are off in this app. Propose a review instead if one would help.' }
    const why = clip(plainLine(b.why), PROPOSE_WHY_MAX), q = b.what === 'debate' ? clip(plainLine(b.question ?? ''), PROPOSE_Q_MAX) : ''
    if (!why) return { say: 'Not proposed: why has no readable text. Say in one sentence why another agent should look.' }
    if (b.what === 'debate' && !q) return { say: 'Not proposed: a debate needs question, the one question the participants answer.' }
    const again = sameWork(c, { what: b.what, q })
    if (again) return { say: `Not proposed: the user already answered a ${b.what} card for this work (${again.answer === 'started' ? 'it was started' : 'they chose not to'}). Go on without it.` }
    let by: AgentKind[]
    try { by = b.what === 'review' ? this.reviewersOf(c, b.by) : this.debatersOf(b.by) } catch (e) { return { say: `Not proposed: ${e instanceof Error ? e.message : String(e)}` } }
    const open = cardsOf(c).filter((x) => !x.answer)
    for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
    const card: ProposeCard = { kind: 'propose', at: now(), id: crypto.randomBytes(6).toString('hex'), what: b.what, why, by, ...(q && { q }) }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, say: `Proposed: a card asks the user to run a ${b.what} with ${by.map(roomName).join(', ')}${open.length ? ', in place of the earlier card' : ''}. Nobody was called yet. Only the user starts it, and the user decides what to pass back to you. Do not wait or poll: finish your turn.` }
  }

  /** 중앙의 도구: 지금의 중앙 대화 */
  proposeAskCentral(b: ProposeAskBody): ProposeAsked {
    const id = this.central()?.id
    if (!id) throw new WorkbenchError(404, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.proposeAsk(id, b)
  }

  private kindsOf(names: readonly string[]): AgentKind[] {
    const known = this.deps.customIds?.() ?? []
    return [...new Set(names.map((n) => {
      const x = n.replace(/^@/, ''), low = x.toLowerCase(), a = known.find((k) => k.toLowerCase() === low || roomName(k).toLowerCase() === low) ?? NAMES[low] ?? AgentId.safeParse(low).data
      if (!a || (a.startsWith('x-') && !known.some((k) => k === a))) throw new Error(`there is no agent "${n}". Agents: Claude, Codex, Gemini${known.map((k) => `, ${roomName(k)}`).join('')}`)
      if (a === 'gemini' && !this.geminiOk()) throw new Error('Gemini CLI takes new work only with a Gemini API key, and there is none on this computer. Name another agent')
      return a
    }))]
  }
  private geminiOk(): boolean { return this.deps.geminiForNew?.() ?? true }
  /** 검토자: 적은 이름, 없으면 설정의 자동 검토 목록, 그것도 없으면 쓸 수 있는 첫 검토자 */
  private reviewersOf(c: Stored, names?: readonly string[]): Reviewer[] {
    const able = (by: readonly Reviewer[]) => reviewersFor(by, c.agent ?? 'claude-code', this.deps, inGitBox(this.cwdOf(c))).ask.map((a) => a.by)
    if (names?.length) return able(this.kindsOf(names))
    const set = this.deps.settings?.().reviewBy
    if (set?.length) try { return able(set) } catch { /* 고른 검토자를 쓸 수 없으면 아래에서 */ }
    return able(['codex', 'claude-code', AGY_ID, ...(this.geminiOk() ? ['gemini' as const] : [])]).slice(0, 1)
  }
  /** 참가자: 적은 이름, 없으면 이름 없이 연 토론과 같다 (openDebate) */
  private debatersOf(names?: readonly string[]): AgentKind[] {
    const by = names?.length ? this.kindsOf(names) : this.debaters()
    if (by.length < 2 || by.length > LABELS.length) throw new Error(`a debate needs two to ${LABELS.length} participants. Name them in by`)
    return by
  }

  /** 사용자가 카드에 답한다 (화면의 길만). 시작하지 못하면 까닭을 던지고 카드는 열린 채 둔다 */
  proposeAnswer(id: string, b: ProposeAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다. 꺼낸 뒤 답하세요', 'This conversation is archived. Restore it, then answer'))
    if (b.answer === 'start') {
      if (it.what === 'review') this.review(id, false, it.by)
      else this.openDebate(it.q ?? '', 'user', it.by, {}, c.rid === CENTRAL_RID ? undefined : { chat: c })
    }
    it.answer = b.answer === 'start' ? 'started' : 'refused'
    it.answeredAt = now()
    this.touch(c)
    return wireOf(c)
  }

  /** 사용자가 입력란에서 말하면 앞에서 답한 카드에 적는다 (sameWork). 다른 대화 · 앱이 전한 말은 세지 않는다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const done = m.typed && !m.app && !m.relayed ? cardsOf(this.must(id)).filter((x) => x.answer && !x.spoke) : []
    const r = super.send(id, m, prompt)
    for (const x of done) x.spoke = true
    return r
  }

  protected override answered(c: Stored): Answered[] { return [...super.answered(c), ...cardsOf(c).filter((x) => x.answer === 'refused').map((card) => ({ card, note: () => refusedNote(card) }))] }
}
