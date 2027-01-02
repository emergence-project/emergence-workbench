/**
 * 앱 밖 에이전트가 중앙에 말하기 (명세 195 PR 3, MCP central_say).
 * - 중앙이 쉬면 바로, 일하는 중이면 그 차례가 끝난 뒤에 넘긴다. 넘기기 직전에 스위치를 다시 보고, 꺼졌으면 버린다.
 * - 중앙이 답하기 전에는 다음 말을 받지 않고, 한 시간에 스무 번까지 받는다.
 * - 넘긴 때부터 사용자가 중앙에 말할 때까지 by에 그 이름을 둔다: 그동안 중앙의 바꾸는 도구는 멈추거나 카드가 된다 (outsideStop.ts · outsideCard.ts).
 */
import type { OutsideCompany } from '@rw/core/contract/outside'
import type { OutsideSaid } from '@rw/core/contract/outsideCard'
import type { Chat } from '@rw/core/contract/agentChats'
import { ProposeCardChats } from './agentProposeCard.js'
import { sandboxReady } from './agentIsolation.js'
import { LIVE, now, type SendBody, type Stored } from './agentChatsBase.js'
import { pendingWait } from './agentJobs.js'
import { CC_COMMAND } from './agentPrompts.js'
import { outsidePrompt } from './agentRelay.js'
import { centralBrief } from './centralBrief.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 한 시간에 받는 말의 수 */
export const SAYS_MAX = 20
const HOUR = 3_600_000

interface Say { company: OutsideCompany; name: string; text: string }
/** 중앙 대화에 적어 두는 것 (agentChatsStored.ts Stored) */
export interface OutsideMarks {
  outside?: {
    /** 받은 때들 (한 시간 안) */
    at: string[]
    /** 중앙의 지금 차례가 끝나기를 기다리는 말 */
    wait?: Say
    /** 넘긴 말에 중앙이 아직 답하는 중 */
    open?: true
    /** 사용자가 중앙에 말하기 전: 말을 전한 에이전트의 이름 */
    by?: string
  }
}

export class OutsideSayChats extends ProposeCardChats {
  /** 지금 중앙이 앱 밖 에이전트의 말로 일하는가: 그 에이전트의 이름 */
  outsideNow(): string | undefined { return this.central()?.outside?.by }

  outsideSay(b: Say): OutsideSaid {
    const c = this.central(), o = c?.outside, since = Date.now() - HOUR
    if (c && (o?.wait || (o?.open && LIVE.has(c.state)))) throw new WorkbenchError(409, t('중앙이 앞의 말에 아직 답하지 않았습니다. chat_read로 답을 본 뒤 다시 말하세요', 'Central has not answered the earlier message yet. Read its answer with chat_read before you send another'))
    const at = (o?.at ?? []).filter((x) => Date.parse(x) > since)
    if (at.length >= SAYS_MAX) throw new WorkbenchError(429, t(`중앙에는 한 시간에 ${SAYS_MAX}번까지 말합니다. 나중에 다시 하세요`, `Central takes at most ${SAYS_MAX} messages an hour from outside agents. Try again later`))
    at.push(now())
    if (!c) return this.openOutside(b, at)
    c.outside = { ...o, at }
    if (this.give(c, b)) return { chat: c.id, state: 'given' }
    c.outside.wait = b
    this.touch(c)
    return { chat: c.id, state: 'waiting' }
  }

  /** 중앙이 없으면 연다 (central_help가 중앙을 여는 것과 같다) */
  private openOutside(b: Say, at: string[]): OutsideSaid {
    const c = this.openCentral({ text: b.text }, undefined, outsidePrompt(b.name, b.text)), first = c.items.find((it) => it.kind === 'user')
    if (first?.kind === 'user') { first.relayed = true; first.outside = b.name }
    c.outside = { at, by: b.name, open: true }
    this.w().auto = true
    this.touch(c)
    return { chat: c.id, state: 'given' }
  }

  /** 쉬는 중앙에 넘긴다. 일하는 중이거나 사용자의 말이 줄 서 있으면 넘기지 않는다 */
  private give(c: Stored, b: Say): boolean {
    if (this.closing || LIVE.has(c.state) || pendingWait(c) || c.pending?.length) return false
    const was = c.outside, brief = c.sessionId ? '' : `${centralBrief(sandboxReady().ready, this.groupRoom())}\n\n`
    // 먼저 적는다: 넘긴 말로 시작한 차례가 도구를 쓸 때는 이미 막혀 있어야 한다
    c.outside = { at: was?.at ?? [], by: b.name, open: true }
    try { this.send(c.id, { text: b.text, relayed: true, outside: b.name }, `${brief}${this.digest(c)}\n\n${outsidePrompt(b.name, b.text)}`) } catch (e) { c.outside = was; throw e }
    this.w().auto = true
    return true
  }

  /** 기다리던 말을 넘긴다. 그사이 스위치가 꺼졌으면 버린다 */
  private giveWaiting(): void {
    const c = this.central(), b = c?.outside?.wait
    if (!c?.outside || !b) return
    if (!this.dropOutside()) try { this.give(c, b) } catch (e) {
      delete c.outside.wait
      c.items.push({ kind: 'error', at: now(), text: t(`앱 밖 에이전트(${b.name})의 말을 중앙에 넘기지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `Could not hand the message of the outside agent (${b.name}) to Central: ${e instanceof Error ? e.message : String(e)}`) })
      this.touch(c)
    }
  }

  /** 접속이나 말하기를 끈 회사의 기다리는 말을 버린다 (사용자가 끈 바로 그때와, 넘기기 직전). 버렸으면 true */
  dropOutside(): boolean {
    const c = this.central(), b = c?.outside?.wait
    if (!c?.outside || !b || this.deps.maySay?.(b.company)) return false
    delete c.outside.wait
    this.touch(c)
    return true
  }

  protected override touch(c: Stored): void {
    if (c.outside?.open && !LIVE.has(c.state)) delete c.outside.open
    super.touch(c)
    if (c.outside?.wait && !LIVE.has(c.state)) queueMicrotask(() => this.giveWaiting())
  }

  /** 사용자가 중앙에 말하면 풀린다. 명령(/compact 등)과 앱 · 다른 대화가 전한 말은 세지 않는다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const r = super.send(id, m, prompt), c = this.chats.get(id)
    if (!c?.outside?.by || !m.typed || m.app || m.relayed || CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage') return r
    delete c.outside.by
    this.touch(c)
    return this.get(id)
  }

  override resumeRestarted(): number {
    const n = super.resumeRestarted(), c = this.central()
    if (c?.outside?.open && !LIVE.has(c.state)) delete c.outside.open
    this.giveWaiting()
    return n
  }

  /** 새로 시작하면 사용자가 말한 것이다. 받은 수와 기다리는 말만 새 중앙으로 옮긴다 */
  override freshStart(from: string, text: string): Chat {
    const old = this.central()?.outside, made = super.freshStart(from, text), c = this.chats.get(made.id)
    if (!c || !old) return made
    c.outside = { at: old.at, ...(old.wait && { wait: old.wait }) }
    this.touch(c)
    return this.get(c.id)
  }
}
