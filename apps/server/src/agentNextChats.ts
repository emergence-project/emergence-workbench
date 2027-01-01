/**
 * 한도에 걸리거나 정한 만큼 쓰면 다른 계정이 잇고, 없으면 기다렸다 이어 간다 (명세 137 PR 1).
 * - 대화가 구독 한도로 멈추면 그 대화의 백그라운드 일 한 줄(agentJobs.ts limit 칸)로 이어 갈 때를 적는다. 파일에 남아 앱이 다시 켜져도 한 번만 잇는다.
 *   쓸 수 있는 다음 계정(nextAccounts.ts의 차례)이 있으면 그 때는 지금이다: 잇는 길은 tickLimits 하나다.
 * - 다른 계정으로 옮기는 것은 중앙 대화가 정한다 (PR 2, 12/25 사용자): 앱은 옮길 수 있는 계정을 알리고(askMove), 중앙이 chat_move로 고르면(moveChat) 돈 · 자리를 다시 보고 옮긴다.
 *   중앙이 막혔으면(centralCan) 앱이 같은 규칙으로 바로 옮긴다 (12/26 사용자). 중앙이 멀쩡한데 옮기지 않으면 앱도 옮기지 않고 지금 계정을 기다린다.
 *   옮길지는 ring 한 곳에서 정하고 바로 옮기므로 둘이 함께 옮기지 않는다: 옮긴 뒤의 chat_move는 409다.
 *   앱이 직접 옮길 때는 목록의 계정으로만 간다. 목록에 없는 앞 계정으로 되돌리는 것은 중앙이 고를 때만이다.
 *   중앙 대화 자신도 앱이 옮긴다: 몇 번을 옮겼어도 설정의 「중앙이 쓸 계정」이 먼저, 그다음 목록의 차례.
 * - 같은 계정에는 하나를 먼저 보내 본다(Circuit Breaker). 잘 돌면 NEXT_GAP_MS마다 하나씩, 다시 걸리면 나머지는 새로 풀리는 때로 미룬다.
 * - 맡긴 일(앱이 맡긴 명세 · 피드백)은 계정에 정한 값(「여기까지 쓰기」)을 넘으면 하던 차례에서 정리하게 한 뒤 옮긴다. 사용자가 직접 연 대화와 직접 친 말로 연 차례는 한도에 걸렸을 때만.
 * - 진척(새 커밋 · 고친 파일) 없이 잇달아 STUCK_MAX번 다시 걸리면 닫고 사용자 차례로 남긴다. 풀리는 때를 모르면 말을 보내지 않고 남은 한도만 다시 본다.
 * - 저절로 이은 차례가 로그인 오류로 멈추면 그 계정을 막아 두고 다른 계정을 찾는다. 다른 에이전트가 넘겨받은 일이 그 밖의 오류로 멈추면 앞 에이전트에게 돌려준다.
 * - 잇지 않는 대화: 사용자가 멈춘 것 · 보관한 것 · 합친 것 · 카드의 답을 기다리는 것 · 그사이 새 말을 받은 것.
 *   콘솔 지출 한도 · 크레딧처럼 돈의 한도도 잇지 않는다 (agentLimitTime.ts waitsForReset). 돈이 들 수 있는 계정 · 종류를 모르는 계정으로는 지금 계정이라도 잇지 않는다. 추가 사용량을 모르면 한 번 새로 읽어 보고, 그래도 모르면 닫는다. 사용자가 보내는 말은 막지 않는다.
 * - 시계는 routes/agentChats.ts가 돌린다 (이 파일에는 타이머가 없다)
 */
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { NEXT_MAX, NEXT_UP_TO } from '@rw/core/contract/nextAccounts'
import { lastError, loginError } from './agentLastError.js'
import { LIVE, now, waitCard, wireOf, type SendBody, type Session, type Stored } from './agentChatsBase.js'
import { interruptedCommands, interruptedPrompt } from './agentInterrupted.js'
import { lineOf, pendingWait, putWait, type StoredJob, type WaitJob } from './agentJobs.js'
import { clockOf, resetTime, waitsForReset } from './agentLimitTime.js'
import { TakeChats } from './agentTake.js'
import { GO_FRESH_MS } from './agentLimits.js'
import { moveAccount } from './claudeAccounts.js'
import { t } from './i18n.js'
import { keyOfAccount, NextAccounts, type AccountKey } from './nextAccounts.js'
import { WorkbenchError } from './workbench.js'

const MIN = 60_000
/** 풀리는 때를 모르면 이만큼 뒤에 다시 본다 */
export const UNKNOWN_MS = 30 * MIN
/** 오류에 적힌 때가 이미 지났으면 이만큼 뒤에 (곧바로 다시 걸리지 않게) */
const PASSED_MS = 5 * MIN
/** 같은 계정에 다음 대화를 잇기까지 */
export const NEXT_GAP_MS = MIN
/** 잇는 글을 보내지 못했을 때 다시 해 보는 수 */
export const WAIT_FAILS = 5
/** 한도를 볼 일이 있을 때 계정의 사용량을 다시 묻는 간격 (토큰을 쓰지 않는다) */
const REFRESH_MS = 10 * MIN
/** 다음 계정의 추가 사용량을 다시 묻는 동안 기다리는 시간 */
const ASK_MS = 2 * MIN
/** 로그인이 풀린 계정에 다시 보내 보기까지 */
const LOGIN_MS = 6 * 60 * MIN
/** 진척 없이 잇달아 다시 걸리면 닫는 수 */
export const STUCK_MAX = 3
/** 다른 계정으로 옮길지 중앙에 묻는 수 (UNKNOWN_MS마다 하나). 그 뒤에는 지금 계정이 풀리기만 기다린다 */
export const MOVE_ASKS = 3

/** 로그인이 풀려 멈춘 오류인가: Claude Code의 로그인 오류와 앱이 바꾼 안내 글만. 도구나 다른 서비스의 401은 아니다 */
const LEFT_NONE = /남은 것\s*[*_]*\s*[:：]\s*[*_]*\s*없음|Left\s*[*_]*\s*[:：]\s*[*_]*\s*none/i
const isAgentDone = (items: readonly ChatItem[]): boolean => { const x = [...items].reverse().find((it) => it.kind === 'text' && !it.sub); return x?.kind === 'text' && LEFT_NONE.test(x.text) }

export abstract class NextChats extends TakeChats {
  private nextBook?: NextAccounts
  protected get next_(): NextAccounts { return (this.nextBook ??= this.deps.next ?? new NextAccounts(undefined, this.deps.accounts)) }

  /** 맡긴 일: 앱이 맡긴 명세나 피드백의 대화. 정한 값으로 옮기는 것은 이것뿐이다 */
  protected entrusted(c: Stored): boolean { return !!(c.taken || c.feedback) }
  /** 대화가 쓰는 계정. 계정 한도를 앱이 아는 에이전트(Claude · Codex)만 */
  protected accountKey(c: Stored): AccountKey | undefined {
    const kind = c.agent === 'claude-code' ? 'claude' : c.agent === 'codex' ? 'codex' : undefined
    return kind && { kind, id: c.account ?? DEFAULT_ACCOUNT }
  }
  /** 지금 계정을 몇 %까지 쓰나: 맡긴 일이고 이어서 할 계정을 정했으면 그 값(목록에 없는 계정은 처음 값), 아니면 끝까지 */
  protected upToOf(c: Stored, a: AccountKey): number { return this.entrusted(c) ? this.upToIn(a) : NEXT_MAX }
  /** 맡긴 일이 이 계정을 쓰는 만큼 */
  protected upToIn(a: AccountKey): number {
    const list = this.next_.list()
    return list.length ? list.find((x) => keyOfAccount(x) === keyOfAccount(a))?.upTo ?? NEXT_UP_TO : NEXT_MAX
  }
  /** 돌아갈 계정: 저절로 옮기기 전의 계정 (사용자가 그 뒤 계정을 바꾸지 않았으면). 중앙은 설정의 「중앙이 쓸 계정」 */
  private home(c: Stored): AccountKey[] {
    const cur = this.accountKey(c)
    if (cur && c.rid === CENTRAL_RID) return [{ kind: cur.kind, id: this.deps.accounts?.[cur.kind]?.forRole('central') ?? DEFAULT_ACCOUNT }]
    return cur && c.movedFrom?.to === cur.id ? [{ kind: cur.kind, id: c.movedFrom.id }] : []
  }
  /** 목록 말고 이 대화가 갈 수 있는 계정: 지금 계정과 옮기기 전의 계정 */
  protected around(c: Stored): AccountKey[] { const cur = this.accountKey(c); return cur ? [cur, ...this.home(c)] : [] }
  /** 이 대화를 이을 수 있는 계정의 차례: 지금 계정, 그다음 목록, 옮기기 전의 계정 (중앙은 정한 계정이 목록보다 먼저). 다른 에이전트의 계정은 agentHandOver.ts가 더한다 */
  protected candidates(c: Stored): (AccountKey & { upTo: number })[] {
    const cur = this.accountKey(c), list = this.next_.list()
    if (!cur) return []
    const home = this.home(c).map((h) => ({ ...h, upTo: this.upToOf(c, h) })), not = (xs: readonly AccountKey[]) => (a: AccountKey) => !xs.some((x) => keyOfAccount(x) === keyOfAccount(a))
    const central = c.rid === CENTRAL_RID, own = this.next_.whyOwn(cur) ? [] : [{ ...cur, upTo: this.upToOf(c, cur) }]
    const ok = (xs: readonly (AccountKey & { upTo: number })[]) => xs.filter((a) => keyOfAccount(a) !== keyOfAccount(cur) && a.kind === cur.kind && !this.next_.why(a, GO_FRESH_MS))
    if (!central) return [...own, ...ok([...list, ...home.filter(not(list))])]
    // 앱이 옮긴 중앙은 정한 계정이 지금 계정보다도 먼저다. 사용자가 이 대화에서 직접 고른 계정이면 그 계정이 먼저다
    const rest = ok(list.filter(not(home)))
    return c.movedFrom?.to === cur.id ? [...ok(home), ...own, ...rest] : [...own, ...ok(home), ...rest]
  }
  /** 이어 가기 줄에 함께 보일 까닭 (agentHandOver.ts: 남긴 일, 다른 에이전트로 넘기지 못하는 이유) */
  protected waitNote(_c: Stored): string | undefined { return undefined }
  protected choose(c: Stored, at: number): AccountKey | undefined { return this.candidates(c).find((a) => this.next_.room(a, a.upTo, at)) }
  private same(c: Stored, a: AccountKey): boolean { const cur = this.accountKey(c); return !!cur && keyOfAccount(cur) === keyOfAccount(a) }
  /** 지금 옮겨 갈 수 있는 다른 계정, 사용자가 정한 차례대로 */
  protected movable(c: Stored, at: number): (AccountKey & { upTo: number })[] { return this.candidates(c).filter((a) => !this.same(c, a) && this.next_.room(a, a.upTo, at)) }
  /** 중앙 대화가 쓰는 계정과, 중앙에 묻는 길 (agentCentral.ts) */
  protected centralKey(): AccountKey | undefined { return undefined }
  /** 중앙이 오류로 멈췄나: 로그인 오류거나, 옮기기를 부탁받은 뒤 (agentCentral.ts) */
  protected centralBroke(_asked: boolean): boolean { return false }
  /** 중앙이 이 대화를 옮길 수 있나. no = 계정이 한도에 걸림 · 로그인이 풀림 · 돈이 들 수 있어 깨우지 않음 · 오류로 멈춤. read = 추가 사용량을 새로 읽어야 안다 */
  private centralCan(j: WaitJob, at: number): 'yes' | 'no' | 'read' {
    const key = this.centralKey()
    if (!key || !this.next_.room(key, NEXT_MAX, at) || this.next_.signedOut(key) || this.centralBroke(!!j.limit.asks)) return 'no'
    if (!this.next_.whyOwn(key)) return 'yes'
    if (j.limit.central || !this.next_.unread(key)) return 'no'
    this.next_.askSoon([key])
    return 'read'
  }
  protected askMove(_c: Stored, _to: readonly (AccountKey & { upTo: number })[], _at: number): void { /* 중앙이 있는 층에서 */ }
  /** 이을 수 있는 계정이 처음 생기는 때 */
  protected freeAt(c: Stored, at: number): number {
    const all = this.candidates(c).map((a) => this.next_.freeAt(a, a.upTo) ?? at + UNKNOWN_MS).filter((x) => x > at)
    return all.length ? Math.min(...all) : at + UNKNOWN_MS
  }

  /** 저절로 이을 오류로 멈췄나: 구독 한도(limit)이거나, 앱이 이어 준 차례가 로그인이 풀려 멈춤(login), 넘겨받은 대화의 앱이 이어 준 차례가 그 밖의 오류로 멈춤(other) */
  private stopError(c: Stored): { kind: 'limit' | 'login' | 'other'; error: string } | undefined {
    const error = lastError(c.items)
    if (!this.accountKey(c) || !error || c.archived || c.merged || c.machine || c.rid === DEBATE_RID) return undefined
    if (waitsForReset(error)) return { kind: 'limit', error }
    if (!this.byApp(c)) return undefined
    return loginError(error) ? { kind: 'login', error } : c.handedFrom ? { kind: 'other', error } : undefined
  }

  /** 막힌 계정과 풀리는 때를 적고, 이어 갈 때를 정한다. 그 밖의 오류(other)는 계정 탓이 아니니 막지 않고, 앞 에이전트에게 돌려준다 (giveBack) */
  private planWait(c: Stored, { kind, error }: { kind: 'limit' | 'login' | 'other'; error: string }): void {
    const a = this.accountKey(c)!, at = Date.now()
    if (kind === 'other') {
      delete c.wrap
      if (this.stuckNow(c)) return
      c.giveBack = true
      if (this.candidates(c).length || this.next_.stale(this.around(c))) this.waitFor(c, at); else delete c.giveBack
      return
    }
    delete c.giveBack
    const known = kind === 'login' ? at + LOGIN_MS : Math.max(this.next_.refill(a, NEXT_MAX) ?? 0, resetTime(error, at) ?? 0)
    if (known) this.next_.markFull(a, known > at ? known : at + PASSED_MS); else this.next_.markBlind(a, at)
    delete c.wrap
    if (this.stuckNow(c)) return
    if (this.next_.stale(this.around(c)) || !this.refuse(c, at)) this.waitFor(c, at)
  }
  /** 갈 수 있는 계정이 없고 지금 계정도 돈이 들 수 있으면 이유를 보이고 닫는다 (true) */
  private refuse(c: Stored, at: number): boolean {
    const a = this.accountKey(c), why = a && !this.candidates(c).length ? this.next_.whyOwn(a) : undefined
    if (!why) return false
    if (!pendingWait(c)) this.setWait(c, at)
    const all = [why, this.waitNote(c), this.dropped(c)].filter(Boolean).join(' · ')
    this.closeWait(c, 'failed', t(`저절로 이어 가지 않음: ${all}`, `Not continued by itself: ${all}`))
    return true
  }

  /** 「이어서 할 계정」에 있지만 돈 · 로그인 때문에 후보에서 빠진 계정과 그 이유 */
  private dropped(c: Stored): string {
    const cur = this.accountKey(c)
    return this.next_.list().flatMap((a) => { const why = a.kind === cur?.kind && !this.same(c, a) && this.next_.why(a, GO_FRESH_MS); return why ? [t(`${this.next_.name(a)}로 옮기지 않음: ${why}`, `Not moved to ${this.next_.name(a)}: ${why}`)] : [] }).join(' · ')
  }
  /** 이어 갈 수 있는 계정이 있으면 지금, 없으면 생길 때로. 추가 사용량을 모르는 계정이 있으면 먼저 한 번 새로 읽는다 (asked = 이미 읽어 봤다) */
  protected waitFor(c: Stored, at: number, asked = false): void {
    if (this.choose(c, at)) { this.setWait(c, at); return }
    const free = this.freeAt(c, at), ask = !asked && at + ASK_MS < free && this.next_.stale(this.around(c)), summary = [this.waitNote(c), this.dropped(c)].filter(Boolean).join(' · ')
    if (ask) this.next_.askSoon(this.around(c))
    this.setWait(c, ask ? at + ASK_MS : free, { ...(summary && { summary }), asked: ask, look: ask || !this.candidates(c).some((a) => this.next_.freeAt(a, a.upTo)) })
  }

  /** 마지막 말이 앱이 이어 준 말인가 */
  private byApp(c: Stored): boolean { const it = [...c.items].reverse().find((x) => x.kind === 'user'); return it?.kind === 'user' && !!it.auto && !!it.resumed }
  /**
   * 앱이 이어 준 차례가 새 커밋도 고친 파일도 없이 다시 멈춘 것을 센다. STUCK_MAX번이면 이어 가기를 닫고 사용자 차례로 남긴다 (true).
   * 진척 = 차례가 끝날 때 찍는 작업 폴더(snap)가 바뀌었거나 고친 줄이 있음. 프로젝트 대화가 명령으로 바꾼 파일은 앱이 보지 못한다
   */
  protected stuckNow(c: Stored): boolean {
    const at = c.snap && `${c.snap.head}:${c.snap.tree}`, was = c.stuck
    const edited = c.items.slice(c.items.map((x) => x.kind).lastIndexOf('user') + 1).some((x) => x.kind === 'edit')
    const n = was && this.byApp(c) && !edited && was.at === at ? was.n + 1 : 0
    c.stuck = { n, ...(at && { at }) }
    if (n < STUCK_MAX) return false
    const why = t(`고친 것 없이 ${n}번 되풀이해 저절로 이어 가기를 멈췄습니다. 확인한 뒤 이어서 할 말을 보내 주세요`, `Stopped continuing by itself after ${n} tries with no change. Check it, then send a message to continue`)
    if (!pendingWait(c)) this.setWait(c, Date.now())
    this.closeWait(c, 'failed', why)
    c.items.push({ kind: 'error', at: now(), text: why })
    return true
  }

  /** look = 그때 이어 가는 것이 아니라 남은 한도를 다시 본다. asked = 추가 사용량을 새로 읽는 동안 */
  protected setWait(c: Stored, at: number, more: Partial<StoredJob> & { fails?: number; look?: boolean; asked?: boolean; central?: boolean; asks?: number; to?: string } = {}): void {
    const { fails, look, asked, central, asks = pendingWait(c)?.limit.asks, to, ...rest } = more, old = pendingWait(c), soon = at <= Date.now()
    const clock = clockOf(new Date(at))
    c.jobs = putWait(c.jobs, {
      id: old?.id ?? `limit-${Date.now().toString(36)}`, kind: 'other', state: 'running', started: old?.started ?? now(),
      title: soon ? t('곧 저절로 이어 감', 'Continues by itself soon') : look ? t(`${clock}에 남은 한도를 다시 봄`, `Checks the remaining limit again at ${clock}`) : t(`${clock}에 저절로 이어 감`, `Continues by itself at ${clock}`), ...rest,
      limit: { at: new Date(at).toISOString(), ...(fails && { fails }), ...(asked && { asked: true }), ...(central && { central: true }), ...(asks && { asks }), ...(to && { to }) },
    })
  }
  protected closeWait(c: Stored, state: 'done' | 'stopped' | 'failed', summary?: string): void {
    const j = pendingWait(c)
    if (j) c.jobs = putWait(c.jobs, { ...j, state, ended: now(), ...(summary && { summary }) })
  }

  protected override finish(c: Stored, state: 'idle' | 'stopped' | 'error'): void {
    const stop = state === 'error' && !this.closing ? this.stopError(c) : undefined
    if (stop) this.planWait(c, stop)
    else if (state !== 'idle') delete c.wrap
    super.finish(c, state)
    const j = pendingWait(c)
    if (j && Date.parse(j.limit.at) <= Date.now()) queueMicrotask(() => this.tickLimits())
  }

  /** 정리한 차례가 끝나면 바로 옮긴다 (중앙이 끝난 줄 알고 새 말을 보내기 전에) */
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void {
    super.turnEnd(c, s, state)
    if (c.wrap && state === 'idle') queueMicrotask(() => this.tickLimits())
  }

  /** 이어 갈 때가 된 대화를 잇고, 정한 값을 넘긴 맡긴 일을 정리하게 한다. routes/agentChats.ts가 부른다 */
  tickLimits(at = Date.now(), filled?: () => void): void {
    if (this.closing) return
    const waits = [...this.chats.values()].flatMap((c) => { const j = pendingWait(c); return j ? [{ c, j }] : [] }).sort((a, b) => a.j.limit.at.localeCompare(b.j.limit.at) || a.c.created.localeCompare(b.c.created))
    for (const { c, j } of waits) this.ring(c, j, at)
    const mine = this.next_.list().length ? [...this.chats.values()].filter((c) => this.entrusted(c) && !c.archived && !c.merged && (LIVE.has(c.state) || !!c.wrap)) : []
    for (const c of mine) this.watch(c, at)
    const soon = waits.filter(({ j }) => Date.parse(j.limit.at) - at < REFRESH_MS).map(({ c }) => c)
    if (!mine.length && !soon.length) return
    this.deps.accounts?.claude?.refreshLimits(this.deps.runner.usage, filled, REFRESH_MS)
    if (this.next_.list().some((a) => a.kind === 'codex') || [...mine, ...soon].some((c) => c.agent === 'codex')) this.deps.accounts?.codex?.refreshLimits(this.deps.others?.codex?.usage, filled, REFRESH_MS)
  }

  /** 계정마다 마지막에 이은 대화 (나머지는 이것이 도는지 본 뒤에) */
  private readonly woke = new Map<string, { chat: string; at: number }>()
  /** 이 계정에 하나 더 보내도 되나: 앞에 보낸 대화가 답하기 시작했거나 끝났고, NEXT_GAP_MS가 지났다 */
  private clear(a: AccountKey, at: number): boolean {
    const w = this.woke.get(keyOfAccount(a)), o = w && this.chats.get(w.chat)
    if (!w || !o) return true
    if (at - w.at < NEXT_GAP_MS) return false
    const last = o.items.at(-1)
    return !LIVE.has(o.state) || !!last && last.kind !== 'user'
  }

  private ring(c: Stored, j: WaitJob, at: number): void {
    if (c.archived || c.merged || c.machine || LIVE.has(c.state) || this.stoppedByUser(c.id)) { this.closeWait(c, 'stopped'); this.touch(c); return }
    if (Date.parse(j.limit.at) > at || waitCard(c)) return
    const first = this.choose(c, at), sent = first && !this.same(c, first) ? this.movable(c, at).find((a) => keyOfAccount(a) === j.limit.to) : undefined
    let to = sent ?? first
    if (!to) {
      const asked = !!j.limit.asked || !this.next_.stale(this.around(c))
      if (!asked || !this.refuse(c, at)) this.waitFor(c, at, asked)
      this.touch(c)
      return
    }
    const lost = j.limit.to && !sent ? this.lost(c, j.limit.to) : undefined
    if (!sent && !this.same(c, to) && c.rid !== CENTRAL_RID) {
      const can = this.centralCan(j, at)
      if (can === 'read') { this.setWait(c, at + ASK_MS, { central: true, look: true, ...(j.limit.to && { to: j.limit.to }) }); this.touch(c); return }
      if (can === 'yes') { this.askCentral(c, j, at, lost); return }
      // 중앙이 막혔다: 사용자가 목록에 적은 계정으로만 직접 옮기고, 없으면 기다린다
      to = this.movable(c, at).find((a) => this.next_.list().some((x) => keyOfAccount(x) === keyOfAccount(a)))
      if (!to) {
        const summary = [this.waitNote(c), this.dropped(c)].filter(Boolean).join(' · ')
        this.setWait(c, Math.min(this.freeAt(c, at), at + UNKNOWN_MS), { look: true, ...(summary && { summary }) })
        this.touch(c)
        return
      }
    }
    if (!this.clear(to, at) || !this.ready(c, to)) return
    const was = this.woke.get(keyOfAccount(to))
    this.woke.set(keyOfAccount(to), { chat: c.id, at })
    try { this.woke.set(keyOfAccount(to), { chat: this.goOn(c, to), at }) } catch (e) {
      // 보내지 못한 것은 계정을 써 본 것이 아니다
      if (was) this.woke.set(keyOfAccount(to), was); else this.woke.delete(keyOfAccount(to))
      const fails = (j.limit.fails ?? 0) + 1, why = lineOf(e instanceof Error ? e.message : String(e), 160) ?? ''
      if (fails >= WAIT_FAILS) this.closeWait(c, 'failed', t(`이어 가지 못해 닫음 (${fails}번 시도): ${why}`, `Could not continue, so this was closed (${fails} tries): ${why}`))
      else this.setWait(c, Date.parse(j.limit.at), { fails, ...(j.limit.to && { to: j.limit.to }), summary: t(`이어 가지 못해 다시 시도함 (${fails}/${WAIT_FAILS}): ${why}`, `Could not continue, trying again (${fails}/${WAIT_FAILS}): ${why}`) })
      this.touch(c)
    }
  }

  /** 중앙이 고른 계정으로 옮기지 못하는 이유 (돈 · 로그인). 자리만 없으면 없음 */
  private lost(c: Stored, to: string): string | undefined {
    const a = [...this.next_.list(), ...this.home(c)].find((x) => keyOfAccount(x) === to), why = a ? this.next_.why(a, GO_FRESH_MS) : t('목록에서 빠졌습니다', 'it is no longer in the list')
    return why && t(`고른 계정${a ? `(${this.next_.name(a)})` : ''}으로 옮기지 않음: ${why}`, `Not moved to the chosen account${a ? ` (${this.next_.name(a)})` : ''}: ${why}`)
  }
  /** 다른 계정으로 옮길 수 있다: 중앙에 알리고, 지금 계정이 풀리는 때(늦어도 UNKNOWN_MS 뒤)에 다시 본다 */
  private askCentral(c: Stored, j: WaitJob, at: number, lost?: string): void {
    // 중앙이 고른 계정이 그사이 쓸 수 없게 됐으면 되풀이해 묻지 않는다
    const asks = lost ? MOVE_ASKS : j.limit.asks ?? 0, tell = asks < MOVE_ASKS
    const mine = this.candidates(c).find((a) => this.same(c, a)), free = mine && this.next_.freeAt(mine, mine.upTo), later = free && free > at ? free : undefined
    const else_ = later ? t(` · 아니면 ${clockOf(new Date(later))}에 이어 감`, ` · otherwise continues at ${clockOf(new Date(later))}`) : ''
    if (tell) this.askMove(c, this.movable(c, at), at)
    this.setWait(c, Math.min(later ?? Infinity, at + UNKNOWN_MS), {
      look: true, asks: tell ? asks + 1 : asks,
      ...(tell ? { title: t(`중앙이 다른 계정으로 옮기기를 기다림${else_}`, `Waits for Central to move it to another account${else_}`) }
        : { summary: lost ?? t('중앙이 계정을 옮기지 않아 지금 계정을 기다림', 'Central did not move it, so it waits for this account') }),
    })
    this.touch(c)
  }
  /** 중앙이 한도를 기다리는 대화를 다른 계정으로 옮긴다 (chat_move). account가 없으면 사용자가 정한 차례의 첫 계정. 옮기는 것은 ring이 하고, 돈 · 자리 · 하나 먼저 보내기를 거기서 다시 본다 */
  moveChat(id: string, account?: string, at = Date.now()): { title: string; account: string } {
    const c = this.must(id), j = pendingWait(c)
    if (!j || LIVE.has(c.state)) throw new WorkbenchError(409, t('한도를 기다리는 대화가 아닙니다. 이미 이어 가고 있을 수 있습니다', 'This conversation is not waiting for a limit. It may already have continued'))
    const all = this.movable(c, at), to = account ? all.find((a) => keyOfAccount(a) === account || a.id === account) : all[0]
    const picked = account ? [...this.next_.list(), ...this.home(c)].find((a) => keyOfAccount(a) === account || a.id === account) : undefined, lost = !to && picked ? this.lost(c, keyOfAccount(picked)) : undefined
    if (lost) throw new WorkbenchError(409, lost)
    if (!to) throw new WorkbenchError(409, t('지금 옮길 수 있는 계정이 아닙니다. 지금 계정의 한도가 풀리면 앱이 이어 갑니다', 'It cannot move to that account now. The app continues it when the limit of its own account resets'))
    this.setWait(c, at, { to: keyOfAccount(to) })
    this.touch(c)
    queueMicrotask(() => this.tickLimits(at))
    return { title: c.title, account: this.next_.name(to) }
  }

  /** 한도로 멈추며 끊긴 명령이 있으면: 먼저 상태를 보라는 안내 */
  protected cutOf(c: Stored): string {
    if (c.state !== 'error') return ''
    let end = c.items.length
    while (end > 0 && (c.items[end - 1]!.kind === 'error' || c.items[end - 1]!.kind === 'result')) end--
    return interruptedPrompt(interruptedCommands(c.items.slice(0, end)), 'limit')
  }
  /** 지금 이 계정으로 이어도 되나 (아니면 이어 가기는 그대로 남아 다음에 다시 본다) */
  protected ready(_c: Stored, _to: AccountKey): boolean { return true }
  /** 같은 대화를 그 계정으로 잇는다 (다른 계정이면 세션을 옮겨서). 돌려주는 것 = 일을 잇는 대화 */
  protected goOn(c: Stored, to: AccountKey): string {
    const moved = to.id !== (c.account ?? DEFAULT_ACCOUNT), cut = this.cutOf(c)
    if (moved) moveAccount(c, to.id, this.deps.accounts)
    const text = moved
      ? t('사용량 한도 때문에 다른 계정으로 바꿨습니다. 멈춘 데서 이어서 해 주세요.', 'Switched to another account because of the usage limit. Please continue where you stopped.')
      : t('사용량 한도가 풀렸습니다. 멈춘 데서 이어서 해 주세요.', 'The usage limit has reset. Please continue where you stopped.')
    super.send(c.id, { text, app: true }, this.againPrompt(c, text, cut))
    this.closeWait(c, 'done')
    this.markApp(c)
    return c.id
  }

  /** 방금 보낸 줄은 앱의 말이다: 마지막 지시로 세지 않고, 되돌릴 자리도 두지 않는다 */
  protected markApp(c: Stored): void {
    const it = [...c.items].reverse().find((x) => x.kind === 'user')
    if (it?.kind === 'user') { it.auto = true; it.resumed = true; delete it.point }
    delete c.typedTurn
    this.touch(c)
  }

  /** 맡긴 일이 정한 값을 넘었나. 넘었으면 정리를 부탁하고, 정리한 차례가 끝났으면 다음 계정에 넘긴다 */
  private watch(c: Stored, at: number): void {
    const a = this.accountKey(c)
    if (!a) return
    if (c.wrap) {
      if (LIVE.has(c.state) || c.pending?.length || c.tasks || this.sessions.get(c.id)?.inbox.size || waitCard(c)) return
      delete c.wrap
      if (!isAgentDone(c.items)) { this.waitFor(c, at); this.touch(c); const j = pendingWait(c); if (j) this.ring(c, j, at) } else this.touch(c)
      return
    }
    const used = this.next_.used(a), upTo = this.upToOf(c, a)
    if (c.state !== 'running' || c.typedTurn || used === undefined || used < upTo) return
    try { super.send(c.id, { text: t(`이 계정을 ${upTo}%까지 써서 다른 계정으로 옮깁니다. 지금까지 한 것을 올리고 정리해 주세요.`, `This account reached ${upTo}%, so the work moves to another account. Please submit and wrap up what you have.`), app: true }, wrapPrompt()) } catch { return }
    c.wrap = now()
    this.markApp(c)
  }

  /** 새 말을 받은 대화는 저절로 잇지 않는다: 그 말이 이미 이었다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const fresh = !LIVE.has(this.must(id).state), out = super.send(id, m, prompt), c = this.must(id)
    // 도는 차례에 앱의 말이 끼어들어도 사용자가 연 차례는 그대로 사용자의 것이다
    if (m.typed && !m.app) c.typedTurn = true; else if (fresh) delete c.typedTurn
    if (m.typed && !m.app && c.entrust?.over) { delete c.entrust.over; this.write(c) }
    if (!pendingWait(c) || !LIVE.has(c.state)) return out
    this.closeWait(c, 'stopped')
    this.touch(c)
    return wireOf(c)
  }
  private dropWait(id: string): Chat {
    const c = this.must(id)
    if (pendingWait(c) || c.wrap) { this.closeWait(c, 'stopped'); delete c.wrap; this.touch(c) }
    return wireOf(c)
  }
  /** 백그라운드 줄의 ×: 저절로 잇는 것을 지운다 */
  override async stopJob(id: string, job: string): Promise<Chat> { return pendingWait(this.must(id))?.id === job ? this.dropWait(id) : super.stopJob(id, job) }
  override archive(id: string, archived: boolean): Chat { const out = super.archive(id, archived); return archived ? this.dropWait(id) : out }
  override stop(id: string, by?: 'user'): Chat { const out = super.stop(id, by); return by === 'user' ? this.dropWait(id) : out }
  override async rewind(id: string, point: string): ReturnType<TakeChats['rewind']> { const out = await super.rewind(id, point); return { ...out, chat: this.dropWait(id) } }

  /** 앱이 다시 켜졌다: 정리를 부탁한 말은 끊긴 차례와 함께 사라졌을 수 있어 다시 본다. 지난 이어 가기는 여기서 한 번 */
  override resumeRestarted(): number {
    for (const c of this.chats.values()) if (c.wrap && c.state !== 'idle') { delete c.wrap; this.write(c) }
    const n = super.resumeRestarted()
    this.tickLimits()
    return n
  }
}

const wrapPrompt = (): string => `[Automatic message from the app, not from the user: this account has reached the share the user set for it, so another account continues this work after this turn.] Stop starting new things and wrap up now:
1. Finish or undo a half-made edit, commit everything, and submit it with app_submit to this conversation's draft pull request. Do not merge.
2. End your turn with three short parts, in the user's language: 「한 것」 (done), 「남은 것」 (left), 「다음에 할 것」 (next step, with file names). Put the same in the pull request body.
If nothing is left, write 「남은 것: 없음」.`
