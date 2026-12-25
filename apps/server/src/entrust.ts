/**
 * 맡긴 명세 (명세 137 PR 2): 사용자가 차례대로 고른 명세의 조각을 하나씩 맡겨 합칠 때까지 지키고, 끝나면 한 장으로 보고한다.
 * - 1분마다 tick 하나가 돈다. 하고 있는 조각이 있으면 그것을 보고(follow), 없으면 다음 조각을 연다(next). 나란히 돌리지 않는다.
 * - 상태는 설정 폴더의 entrusted-specs.json 하나다. 앱이 다시 켜져도 run이 있으면 이어 가고, 「모두 멈추기」나 끝난 뒤에는 run이 없어 아무것도 하지 않는다.
 * - 합치기 · 허락의 규칙은 그대로다: 여기서는 허락 카드에 답하지 않고, 고위험 조각은 독립 검토까지 하고 합치기를 남긴다.
 * - 대화를 여닫고 말하는 것은 agentEntrust.ts, 다음 조각 고르기는 entrustPick.ts, GitHub · 시계 · 주소는 routes/entrust.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import * as C from '@rw/core/contract/entrust'
import type { EntrustLeft, EntrustRow, EntrustState } from '@rw/core/contract/entrust'
import type { AppDoc } from '@rw/core/contract/appDocs'
import type { SpecDoc, SpecOverlaps } from '@rw/core'
import { entrustRows, unitKey } from './entrustPick.js'
import { firstText, fixPrompt, goPrompt, leavePrompt, mergePrompt } from './entrustText.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const MIN = 60_000, HOUR = 60 * MIN
/** 보고에 적지 않는 짧은 멈춤 */
const BRIEF = 5 * MIN
/** 끝없이 돌지 않게 하는 값은 여기 한 곳에 둔다. 한도에 다시 걸리는 수는 agentNextChats.ts STUCK_MAX */
export const LIMITS = {
  /** 새 커밋이나 CI 결과 없이 잇달아 말해 주는 수 */
  nudges: 3,
  /** 조각 하나의 일한 시간. 한도 · 카드 · CI를 기다린 시간은 세지 않는다 */
  work: 4 * HOUR,
  /** CI나 확인 예약을 기다리는 시간 */
  rest: 2 * HOUR,
  /** 사용자만 답하는 카드를 기다리는 시간 */
  card: 10 * MIN,
  /** 정리하라고 한 뒤 기다리는 시간 */
  wrap: 30 * MIN,
  /** 고위험 조각의 독립 검토 (지적을 고친 뒤, 앱이 다시 켜져 결과를 잃은 뒤) */
  reviews: 2,
  /** 잇달아 막힌 조각이 이만큼이면 모두 멈춘다 */
  fails: 2,
  /** 조각을 열지 못했을 때 다시 해 보는 수 */
  opens: 3,
  /** 돈이 들지 않는 계정인지 새로 읽는 동안 기다리는 시간 */
  ask: 10 * MIN,
} as const
/** 이 시각이 지나면 새 조각을 열지 않는다 (이 컴퓨터의 시각). null이면 끝나는 때 없이 돈다: 켜고 끄는 곳은 여기 하나다 */
export const STOP_HOUR: number | null = 8

/** 조각을 맡은 대화의 지금. rest = CI나 확인 예약을 기다림, stuck = 한도에 거듭 걸려 저절로 잇지 않음, user = 사용자가 멈췄거나, 보관했거나, 다른 컴퓨터의 대화가 됨 (away) */
export interface UnitLook {
  chat: string
  state: 'live' | 'limit' | 'card' | 'rest' | 'idle' | 'stuck' | 'user' | 'gone'
  away?: 'archived' | 'machine'
  /** 도는 차례나 카드가 사용자가 직접 친 말로 연 것이다: 앱이 정리시키거나 멈추지 않는다 */
  byUser?: true
  merged?: { number: number; sha: string }
  pr?: number
  ci?: 'pending' | 'passed' | 'failed'
  /** 작업 폴더의 마지막 커밋 */
  head?: string
  /** 고위험 PR의 합치기를 묻는 카드 */
  mergeCard?: boolean
  /** 카드의 글이나 대화의 마지막 글 한 줄 */
  last?: string
}
export interface EntrustChats {
  /** 새 대화로 조각을 맡긴다 (takeSpec). run = 이번 실행의 표시로 그 대화에 적는다. 이미 맡은 대화가 있으면 opened = false */
  open(u: { spec: string; unit: string }, text: string, account: string, run: string): Promise<{ chat: string; opened: boolean }>
  /** 이번 실행이 이 조각을 맡기며 만든 대화. 사용자가 맡긴 대화는 주지 않는다 */
  mine(u: { spec: string; unit: string }, run: string): string | undefined
  /** 돈이 들 수 있거나 확인하지 못했으면 그 이유. chat의 계정, chat이 없으면 독립 검토가 도는 계정. asking = 새로 읽으면 풀릴 수 있다 */
  paid(chat?: string): { why: string; asking?: true } | undefined
  /** 도는 동안 계정의 사용량 · 추가 사용량을 새로 읽는다 (기다리지 않는다) */
  refresh(): void
  look(chat: string): Promise<UnitLook>
  /** line = 화면의 한 줄, prompt = 에이전트가 받는 글 */
  say(chat: string, line: string, prompt: string): void
  risk(chat: string): Promise<'yes' | 'no' | 'unread'>
  review(chat: string): Promise<void>
  /** 마지막 검토. 앱이 다시 켜지면 모른다 */
  reviewed(chat: string): { running: boolean; found: string[]; error?: string } | undefined
  /** 저절로 이어 가기와 확인 예약을 지운다. turn = 도는 차례도 멈춘다, user = 사용자가 멈춘 것으로 (앱이 다시 켜져도 잇지 않는다) */
  quiet(chat: string, stop?: 'turn' | 'user'): void
  /** 새 조각을 열 계정. 쓸 수 있는 것이 없으면 이유 */
  account(): { id: string } | { why: string }
  usage(): { id: string; name: string; used: number }[]
}
export interface EntrustIO {
  file: string
  chats: () => EntrustChats | undefined
  /** main을 받고 앱 문서를 읽는다. GitHub를 읽지 못하면 던진다 */
  fresh(): Promise<{ docs: AppDoc[]; overlaps: (spec: SpecDoc) => SpecOverlaps }>
  /** 화면에 보일 것: 받아 둔 것으로 */
  docs(): Promise<{ docs: AppDoc[]; overlaps: (spec: SpecDoc) => SpecOverlaps }>
  /** main의 마지막 검사 */
  mainCi(): Promise<'ok' | 'fail' | 'unknown'>
  now?: () => number
  /** 시험: STOP_HOUR 대신 */
  stopHour?: number | null
}

// ---------- 상태 파일 ----------
const num = z.number(), text = z.string()
const Doing = C.EntrustUnit.extend({
  chat: text, pr: num.nullable(),
  /** 일한 시간과 마지막으로 본 때 */
  worked: num, seen: num,
  /** 말해 준 수와, 그때의 커밋 · CI */
  nudge: z.object({ n: num, key: text }),
  /** 기다리기 시작한 때 (카드 · CI · 검토) */
  since: z.object({ state: text, at: num }).optional(),
  leaving: z.object({ why: text, at: num }).optional(),
  /** 계정을 새로 읽기를 기다리기 시작한 때 */
  asked: num.optional(),
  review: z.object({ n: num, head: text, told: z.literal(true).optional() }).optional(),
})
const Run = C.EntrustRun.extend({
  doing: Doing.optional(),
  /** 여는 중: 여는 사이에 앱이 꺼졌으면 그 대화를 찾아 잇는다 */
  opening: C.EntrustUnit.extend({ fails: num }).optional(),
  /** 잇달아 막힌 조각 */
  fails: num,
  /** 명세마다 처음에 있던 판단의 번호 */
  before: z.record(text, z.array(text)),
  /** 명세마다 시작할 때(도는 중에 넣었으면 넣을 때) 적혀 있던 조각: 뒤에 더해지거나 이름이 바뀐 조각은 열지 않는다 */
  units: z.record(text, z.array(z.object({ unit: text, name: text.nullable() }))),
})
const Kept = z.object({ list: z.array(text), run: Run.optional(), report: C.EntrustReport.optional() })
type Doing = z.infer<typeof Doing>
type Run = z.infer<typeof Run>
type Kept = z.infer<typeof Kept>

const iso = (at: number) => new Date(at).toISOString()
/** 다음에 그 시각이 되는 때 (이 컴퓨터의 시각) */
export function nextHour(at: number, hour: number): number {
  const d = new Date(at)
  d.setHours(hour, 0, 0, 0)
  if (d.getTime() <= at) d.setDate(d.getDate() + 1)
  return d.getTime()
}

export class Entrust {
  private s: Kept
  private was = ''
  constructor(private readonly io: EntrustIO) { this.s = this.read() }

  private read(): Kept {
    let raw: string, v: unknown
    try { raw = fs.readFileSync(this.io.file, 'utf8') } catch { return { list: [] } }
    try { v = JSON.parse(raw) } catch { /* 아래에서 읽지 못한 것으로 */ }
    const r = Kept.safeParse(v)
    if (r.success) { this.was = JSON.stringify(r.data); return r.data }
    // 꼴이 다르면 꺼진 채로 두고, 파일은 옆에 남기고, 보고에 읽지 못했다고 적는다
    const kept = `${this.io.file}.unread`, at = iso(this.now())
    try { fs.copyFileSync(this.io.file, kept) } catch { /* 보고는 남긴다 */ }
    const list = Kept.pick({ list: true }).safeParse(v)
    return { list: list.success ? list.data.list : [], report: { from: at, to: at, merged: [], left: [], judged: [], pauses: [], usage: [], why: t(`상태 파일을 읽지 못함. 도는 중이었다면 멈췄고, 파일은 ${path.basename(kept)}로 남김`, `The state file could not be read. If it was running, it stopped. The file is kept as ${path.basename(kept)}`), read: false } }
  }
  private save(): void {
    const next = JSON.stringify(this.s)
    if (next === this.was) return
    fs.mkdirSync(path.dirname(this.io.file), { recursive: true })
    writeAtomic(this.io.file, `${JSON.stringify(this.s, null, 2)}\n`)
    this.was = next
  }
  private now(): number { return (this.io.now ?? Date.now)() }

  private rows(f: { docs: AppDoc[]; overlaps: (spec: SpecDoc) => SpecOverlaps }): EntrustRow[] {
    const run = this.s.run, past = new Map<string, 'merged' | 'left'>()
    for (const x of run?.merged ?? []) past.set(unitKey(x.spec, x.unit), 'merged')
    for (const x of run?.left ?? []) past.set(unitKey(x.spec, x.unit), 'left')
    return entrustRows(this.s.list, { ...f, past, ...(run && { known: this.known(run) }), leftPrs: new Set((run?.left ?? []).flatMap((x) => (x.pr === null ? [] : [x.pr]))) })
  }

  private known(run: Run): Map<string, Set<string>> { return new Map(Object.entries(run.units).map(([spec, us]) => [spec, new Set(us.map((u) => unitKey(u.unit, u.name ?? '')))])) }
  private get stopHour(): number | null { return this.io.stopHour === undefined ? STOP_HOUR : this.io.stopHour }

  // ---------- 화면 ----------
  async state(): Promise<EntrustState> {
    const f = this.s.list.length || this.s.run ? await this.io.docs() : undefined, list = f && this.s.list.length ? this.rows(f) : [], run = this.s.run, stopHour = this.stopHour
    if (!run) return { list, run: null, report: this.s.report ?? null, stopHour }
    const { from, until, merged, left, pauses, usage, doing } = run
    return {
      list, report: this.s.report ?? null, stopHour,
      run: { from, ...(until && { until }), merged, left, judged: judgedSince(run.before, f?.docs ?? []), pauses, usage, now: doing ? { spec: doing.spec, unit: doing.unit, name: doing.name, chat: doing.chat, pr: doing.pr } : null, hold: pauses.find((p) => !p.to)?.why ?? null },
    }
  }
  /** 아직 읽지 않은 보고가 끝난 때 (내 차례) */
  get unread(): string | undefined { return this.s.report && !this.s.report.read ? this.s.report.to : undefined }

  /** 고른 명세를 차례대로. 새로 넣는 명세는 맡길 조각이 있어야 한다. 도는 중이면 다음 조각부터 따른다 */
  async set(list: readonly string[]): Promise<EntrustState> {
    if (new Set(list).size !== list.length) throw new WorkbenchError(400, t('같은 명세가 두 번 있습니다', 'The same spec is listed twice'))
    const added = list.filter((p) => !this.s.list.includes(p))
    if (added.length) {
      const f = await this.io.docs()
      // 이 명세만 두고 본다: 앞의 명세나 하고 있는 일을 기다리는 것은 넣을 수 있다
      for (const r of entrustRows(added, { docs: f.docs, past: new Map(), overlaps: () => ({ mine: [], rows: [] }) })) {
        if (r.next || r.state === 'wait') continue
        throw new WorkbenchError(409, r.state === 'done' ? t('이 명세에는 남은 조각이 없습니다', 'This spec has no parts left') : r.why ?? '')
      }
      if (this.s.run) Object.assign(this.s.run.units, unitsOf(f.docs, added))
    }
    this.s.list = [...list]
    this.save()
    return this.state()
  }

  async start(): Promise<EntrustState> {
    if (this.s.run) throw new WorkbenchError(409, t('이미 돌고 있습니다', 'It is already running'))
    if (!this.s.list.length) throw new WorkbenchError(409, t('맡긴 명세가 없습니다', 'No specs are entrusted'))
    const chats = this.io.chats()
    if (!chats) throw new WorkbenchError(404, t('이 컴퓨터에서는 명세를 맡길 수 없습니다', 'Specs cannot be entrusted on this computer'))
    const { docs } = await this.io.docs()
    if (this.s.run) return this.state()
    chats.refresh()
    const at = this.now(), hour = this.stopHour
    this.s.run = { from: iso(at), ...(hour !== null && { until: iso(nextHour(at, hour)) }), units: unitsOf(docs, this.s.list), merged: [], left: [], judged: [], pauses: [], usage: chats.usage().map((u) => ({ id: u.id, name: u.name, from: u.used, to: u.used })), fails: 0, before: {} }
    this.save()
    return this.state()
  }
  /** 모두 멈추기: 집기와, 이번에 연 대화들의 이어 가기 · 확인 예약 · 도는 차례를 끈다. 켜 두는 것이 없으므로 앱이 다시 켜져도 꺼진 채다 */
  async stop(): Promise<EntrustState> {
    if (!this.s.run) throw new WorkbenchError(409, t('돌고 있지 않습니다', 'It is not running'))
    await this.end(t('사용자가 모두 멈춤', 'You stopped everything'), true)
    this.save()
    return this.state()
  }
  async readReport(): Promise<EntrustState> {
    if (this.s.report) this.s.report.read = true
    this.save()
    return this.state()
  }

  // ---------- 1분마다 ----------
  private busy?: Promise<void> | undefined
  tick(): Promise<void> { return (this.busy ??= this.step().finally(() => { this.busy = undefined })) }
  private async step(): Promise<void> {
    const run = this.s.run, chats = this.io.chats()
    if (!run || !chats) return
    try {
      chats.refresh()
      for (const u of chats.usage()) { const had = run.usage.find((x) => x.id === u.id); if (had) had.to = u.used; else run.usage.push({ id: u.id, name: u.name, from: u.used, to: u.used }) }
      if (run.doing) await this.follow(run, run.doing, chats)
      // 기다리는 사이에 사용자가 멈췄으면 새로 열지 않는다
      if (this.s.run === run && !run.doing) await this.next(run, chats)
    } finally { if (this.s.run === run || !this.s.run) this.save() }
  }

  /** 멈춘 때와 이은 때를 적는다. why가 없으면 이어 간다 */
  private pause(run: Run, why: string | null): void {
    const open = run.pauses.find((p) => !p.to)
    if (open?.why === why || (!open && !why)) return
    if (open) {
      open.to = iso(this.now())
      // 잠깐 다시 해 본 것은 적지 않는다
      if (this.now() - Date.parse(open.from) < BRIEF) run.pauses = run.pauses.filter((p) => p !== open)
    }
    if (why) run.pauses = [...run.pauses, { from: iso(this.now()), why }].slice(-100)
  }

  private async follow(run: Run, d: Doing, chats: EntrustChats): Promise<void> {
    const at = this.now(), l = await chats.look(d.chat)
    if (this.s.run !== run) return
    d.chat = l.chat; d.pr = l.pr ?? d.pr
    if (l.state === 'live' && !l.byUser) d.worked += Math.min(Math.max(0, at - d.seen), 5 * MIN)
    d.seen = at
    this.pause(run, l.state === 'limit' ? t('계정의 사용량 한도', 'The usage limit of an account') : null)
    const waited = (state: string) => at - (d.since?.state === state ? d.since : (d.since = { state, at })).at
    if (l.state !== 'idle' && d.since?.state !== l.state && !l.mergeCard) delete d.since

    if (l.merged) {
      chats.quiet(d.chat)
      run.merged.push({ spec: d.spec, unit: d.unit, name: d.name, chat: d.chat, pr: l.merged.number, sha: l.merged.sha, at: iso(at) })
      run.fails = 0; delete run.doing
      return
    }
    const last = l.last ? ` · ${l.last}` : ''
    if (l.state === 'gone') return this.leave(run, d, 'user', t('대화를 지움', 'The conversation was deleted'))
    if (l.state === 'user') return this.leave(run, d, 'user', l.away === 'archived' ? t('대화가 보관됨', 'The conversation was archived') : l.away === 'machine' ? t('다른 컴퓨터가 이 대화를 이어 함', 'Another computer continues this conversation') : t('사용자가 대화를 멈춤', 'You stopped the conversation'))
    if (d.leaving) {
      if ((l.state === 'live' || l.state === 'rest') && at - d.leaving.at < LIMITS.wrap) return
      this.halt(d, l, chats)
      return this.leave(run, d, 'stuck', d.leaving.why)
    }
    const barred = await this.barred(run, d)
    if (this.s.run !== run) return
    if (barred) return this.wrapUp(run, d, l, chats, barred)
    if (l.state === 'limit') {
      // 이어 가기는 그대로 두고 보고부터 낸다
      if (run.until && at >= Date.parse(run.until)) this.leave(run, d, 'user', t(`사용량 한도를 기다리는 중에 ${hourOf(run.until)}시가 됨. 풀리면 이 대화만 이어 감`, `It was still waiting for a usage limit at ${hourOf(run.until)}:00. Only this conversation continues when the limit resets`))
      return
    }
    if (l.state === 'stuck') return this.leave(run, d, 'stuck', t(`사용량 한도에 거듭 걸림${last}`, `It hit usage limits again and again${last}`))
    if (l.state === 'live') { if (d.worked >= LIMITS.work && !l.byUser) this.wrapUp(run, d, l, chats, t('일한 시간이 4시간을 넘음', 'It worked for more than 4 hours')); return }
    if (l.mergeCard) return this.risky(run, d, l, chats, waited)
    if (l.state === 'card') { if (waited('card') >= LIMITS.card) this.leave(run, d, 'stuck', t(`사용자의 답이 필요한 카드에서 멈춤${last}`, `Stopped at a card that needs your answer${last}`)); return }
    if (l.state === 'rest') { if (waited('rest') >= LIMITS.rest) this.wrapUp(run, d, l, chats, t('검사나 확인 예약을 2시간 넘게 기다림', 'It waited for checks for more than 2 hours')); return }
    if (l.ci === 'passed') {
      const risk = await chats.risk(d.chat)
      if (this.s.run !== run) return
      if (risk === 'unread') { if (waited('unread') >= LIMITS.rest) this.leave(run, d, 'merge', t('고위험 파일을 고쳤는지 읽지 못해 합치기는 사용자가 함', 'Whether it changes high-risk files could not be read, so you merge it')); return }
      if (risk === 'yes') return this.risky(run, d, l, chats, waited)
    }
    delete d.since
    this.nudge(run, d, l, chats, l.ci === 'passed' ? mergePrompt() : goPrompt(l.ci === 'failed'), last)
  }

  /** 하던 조각의 명세를 더 하면 안 되나: 승인이 풀렸거나, 승인한 뒤 바뀌었거나, 없어졌다. 고른 차례와 다른 명세는 보지 않는다. 읽지 못하면 다음에 다시 본다 */
  private async barred(run: Run, d: Doing): Promise<string | undefined> {
    const f = await this.io.docs().catch(() => undefined)
    const row = f && entrustRows([d.spec], { docs: f.docs, past: new Map(), overlaps: () => ({ mine: [], rows: [] }), known: this.known(run) })[0]
    return row?.state === 'stop' ? t(`명세를 더 할 수 없음: ${row.why}`, `The spec cannot go on: ${row.why}`) : undefined
  }
  /** 이어 가기와 확인 예약을 지우고 도는 차례를 멈춘다. 사용자가 연 차례와 답을 기다리는 카드는 그대로 둔다 */
  private halt(d: Doing, l: UnitLook, chats: EntrustChats): void {
    if (l.state !== 'card' && !l.byUser) chats.quiet(d.chat, l.state === 'live' ? 'turn' : undefined)
  }
  /** 앱이 그 계정으로 일을 시켜도 되나. 글 = 안 되는 이유, null = 새로 읽는 동안 기다린다 */
  private money(d: Doing, no: ReturnType<EntrustChats['paid']>): string | null | undefined {
    if (no?.asking && this.now() - (d.asked ??= this.now()) < LIMITS.ask) return null
    delete d.asked
    return no?.why
  }
  /** 대화에 앱의 말을 보낸다. 돈이 들 수 있는 계정이면 보내지 않고 조각을 남긴다. 보내지 못한 것도 이어 간 수에 센다 */
  private tell(run: Run, d: Doing, l: UnitLook, chats: EntrustChats, line: string, prompt: string): boolean {
    const no = this.money(d, chats.paid(d.chat))
    if (no === null) return false
    if (no) { this.halt(d, l, chats); this.leave(run, d, 'stuck', t(`돈이 들 수 있어 더 시키지 않음: ${no}`, `Not continued, because it could cost money: ${no}`)); return false }
    const key = `${l.head ?? ''}:${l.ci ?? ''}`
    if (d.nudge.key !== key) d.nudge = { n: 0, key }
    try { chats.say(d.chat, line, prompt); return true } catch (e) {
      if (++d.nudge.n >= LIMITS.nudges) this.leave(run, d, 'stuck', t(`대화에 말을 보내지 못함: ${message(e)}`, `A message could not be sent to the conversation: ${message(e)}`))
      return false
    }
  }

  /** 쉬고 있는 대화에 이어서 하라고 말한다. 새 커밋도 CI 결과도 없이 되풀이하면 남긴다 */
  private nudge(run: Run, d: Doing, l: UnitLook, chats: EntrustChats, prompt: string, last: string): void {
    if (d.nudge.key === `${l.head ?? ''}:${l.ci ?? ''}` && d.nudge.n >= LIMITS.nudges) { this.wrapUp(run, d, l, chats, t(`새 커밋이나 검사 결과 없이 ${LIMITS.nudges}번 이어 감${last}`, `Continued ${LIMITS.nudges} times without a new commit or check result${last}`)); return }
    if (this.tell(run, d, l, chats, t('맡긴 명세 · 이어서 해 주세요', 'Entrusted spec · please continue'), prompt)) d.nudge.n++
  }

  /** 고위험 조각: 독립 검토를 하고, 지적은 고치게 하고, 합치기는 사용자에게 남긴다 */
  private async risky(run: Run, d: Doing, l: UnitLook, chats: EntrustChats, waited: (state: string) => number): Promise<void> {
    const head = l.head ?? '', r = d.review, same = r?.head === head, got = same ? chats.reviewed(d.chat) : undefined
    const merge = (ko: string, en: string) => this.leave(run, d, 'merge', t(`고위험 파일을 고쳐 합치기는 사용자가 함 · ${ko}`, `It changes high-risk files, so you merge it · ${en}`))
    if (got?.running) { if (waited('review') >= LIMITS.rest) merge('독립 검토가 끝나지 않음', 'the independent review did not finish'); return }
    delete d.since
    if (r && got) {
      if (got.error) return merge(`독립 검토가 실패함: ${got.error}`, `the independent review failed: ${got.error}`)
      if (!got.found.length) return merge('독립 검토에서 지적 없음', 'the independent review found nothing')
      if (r.told || r.n >= LIMITS.reviews) return merge(`독립 검토에 남은 지적 ${got.found.length}개: ${got.found[0]}`, `the independent review still has ${got.found.length} findings: ${got.found[0]}`)
      // 고치기 전의 커밋을 묻는 카드를 닫고, 다음에 볼 때 말한다
      if (l.mergeCard && l.byUser) return merge(`독립 검토의 지적 ${got.found.length}개: ${got.found[0]}`, `the independent review has ${got.found.length} findings: ${got.found[0]}`)
      if (l.mergeCard) { chats.quiet(d.chat, 'turn'); return }
      if (this.tell(run, d, l, chats, t(`맡긴 명세 · 독립 검토의 지적 ${got.found.length}개를 봐 주세요`, `Entrusted spec · please look at ${got.found.length} review findings`), fixPrompt(got.found))) r.told = true
      return
    }
    // 같은 커밋인데 결과를 모르면 앱이 다시 켜진 것이다: 다시 검토하고, 그것도 센다
    if (r && r.n >= LIMITS.reviews) return same ? merge('앱이 다시 켜져 독립 검토의 결과를 모름', 'the app restarted and the result of the independent review is not known') : merge('지적을 고친 뒤의 마지막 커밋은 다시 검토하지 않음', 'the last commit after the fixes was not reviewed again')
    const no = this.money(d, chats.paid())
    if (no === null) return
    if (no) return merge(`독립 검토를 하지 못함: ${no}`, `the independent review could not run: ${no}`)
    d.review = { n: (r?.n ?? 0) + 1, head }
    try { await chats.review(d.chat) } catch (e) { if (this.s.run === run) merge(`독립 검토를 시작하지 못함: ${message(e)}`, `the independent review did not start: ${message(e)}`) }
  }

  /** 한 것 · 막힌 이유 · 다음에 할 것을 초안 PR에 적게 한 뒤 남긴다. 말할 수 없는 때(한도 · 카드 · 사용자의 차례)거나 돈이 들 수 있으면 바로 남긴다 */
  private wrapUp(run: Run, d: Doing, l: UnitLook, chats: EntrustChats, why: string): void {
    const no = l.state === 'limit' || l.state === 'card' || l.state === 'stuck' || l.byUser ? '' : this.money(d, chats.paid(d.chat))
    if (no === null) return
    if (no !== undefined) { this.halt(d, l, chats); this.leave(run, d, 'stuck', no ? `${why} · ${no}` : why); return }
    d.leaving = { why, at: this.now() }
    try { chats.say(d.chat, t(`맡긴 명세 · 여기서 정리합니다: ${why}`, `Entrusted spec · wrapping up here: ${why}`), leavePrompt(why)) } catch { /* 말하지 못하면 이유만 보고에 남는다 */ }
  }
  private leave(run: Run, d: Pick<Doing, 'spec' | 'unit' | 'name' | 'pr'> & { chat: string | null }, kind: EntrustLeft['kind'], why: string): void {
    run.left.push({ spec: d.spec, unit: d.unit, name: d.name, chat: d.chat, pr: d.pr, why, kind, at: iso(this.now()) })
    if (kind !== 'user') run.fails = kind === 'stuck' ? run.fails + 1 : 0
    delete run.doing; delete run.opening
  }

  private async next(run: Run, chats: EntrustChats): Promise<void> {
    if (run.fails >= LIMITS.fails) return this.end(t(`조각 ${run.fails}개가 잇달아 막혀 모두 멈춤`, `${run.fails} parts in a row got stuck, so everything stopped`))
    if (run.until && this.now() >= Date.parse(run.until)) return this.end(t(`${hourOf(run.until)}시가 지나 새 조각을 열지 않음`, `It is past ${hourOf(run.until)}:00, so no new part was opened`))
    let f: Awaited<ReturnType<EntrustIO['fresh']>>
    try { f = await this.io.fresh() } catch (e) { this.pause(run, t(`GitHub를 읽지 못함: ${message(e)}`, `GitHub could not be read: ${message(e)}`)); return }
    if (this.s.run !== run) return
    const rows = this.rows(f), pick = rows.find((r) => r.next)?.next, again = run.opening
    if (again) {
      // 여는 사이에 앱이 꺼졌다: 그때 만든 대화가 있으면 잇는다. 없으면 지금 고른 조각과 같을 때만 다시 연다
      const chat = chats.mine(again, run.from)
      if (chat) { this.take(run, again, chat); return }
      if (!pick || pick.spec !== again.spec || pick.unit !== again.unit) {
        delete run.opening
        const open = this.s.list.includes(again.spec) ? f.docs.find((x) => x.path === again.spec)?.course?.units.find((r) => r.state === 'open' && r.units.some((x) => `PR ${x}` === again.unit)) : undefined
        if (open) { const { spec, unit, name } = again; this.leave(run, { spec, unit, name, chat: null, pr: open.pr }, 'stuck', t('여는 중에 멈췄고, 이 조각의 PR이 이미 열려 있어 맡지 않음', 'Opening it was interrupted, and a pull request for this part is already open, so it was not taken')); return }
      }
    }
    if (!pick) {
      const wait = rows.find((r) => r.state === 'wait')
      if (wait) { this.pause(run, `${wait.title} · ${wait.why}`); return }
      return this.end(rows.every((r) => r.state === 'done') ? t('고른 명세를 모두 마침', 'All entrusted specs are finished') : t('남은 조각은 모두 사용자를 기다림', 'Every part that is left waits for you'))
    }
    const main = await this.io.mainCi().catch(() => 'unknown' as const)
    if (this.s.run !== run) return
    if (main !== 'ok') { this.pause(run, main === 'fail' ? t('main의 검사가 실패해 새 조각을 열지 않음', 'The checks on main failed, so no new part is opened') : t('main의 검사 결과를 읽지 못함', 'The check result of main could not be read')); return }
    const account = chats.account()
    if ('why' in account) { this.pause(run, account.why); return }
    const { spec, unit, name } = pick, fails = run.opening?.fails ?? 0
    run.opening = { spec, unit, name, fails }
    run.before[spec] ??= f.docs.find((x) => x.path === spec)?.course?.judgments.map((j) => j.id) ?? []
    this.save()
    try {
      const loose = rows.find((r) => r.path === spec)?.loose ?? [], got = await chats.open({ spec, unit }, firstText(spec, unit, loose), account.id, run.from)
      if (this.s.run !== run) { if (got.opened) chats.quiet(got.chat, 'user'); return }
      if (!got.opened) { this.pause(run, t('이미 다른 대화가 이 조각을 맡고 있음', 'Another conversation already has this part')); delete run.opening; return }
      this.take(run, { spec, unit, name }, got.chat)
    } catch (e) {
      if (this.s.run !== run) return
      // GitHub를 잠깐 읽지 못한 것은 이 조각의 탓이 아니다 (takeSpec의 503)
      if (e instanceof WorkbenchError && e.status === 503) this.pause(run, message(e))
      else if (fails + 1 >= LIMITS.opens) this.leave(run, { spec, unit, name, chat: null, pr: null }, 'stuck', t(`조각을 열지 못함: ${message(e)}`, `The part could not be opened: ${message(e)}`))
      else { run.opening = { spec, unit, name, fails: fails + 1 }; this.pause(run, t(`조각을 열지 못해 다시 해 봄: ${message(e)}`, `The part could not be opened, trying again: ${message(e)}`)) }
    }
  }

  private take(run: Run, { spec, unit, name }: C.EntrustUnit, chat: string): void {
    this.pause(run, null)
    run.doing = { spec, unit, name, chat, pr: null, worked: 0, seen: this.now(), nudge: { n: 0, key: '' } }
    delete run.opening
  }

  /** 끝내고 보고를 남긴다. 막혀 남긴 대화는 저절로 다시 돌지 않는다. all = 한도가 풀리기를 기다리던 대화까지 (모두 멈추기) */
  private async end(why: string, all = false): Promise<void> {
    const run = this.s.run, chats = this.io.chats()
    if (!run) return
    delete this.s.run // 먼저 끈다: 아래에서 던지거나 기다리는 사이에 다시 돌지 않게
    const d = run.doing
    if (d) {
      chats?.quiet(d.chat, 'user')
      this.leave(run, d, 'user', why)
    }
    for (const x of run.left) if (x.chat && (all || x.kind !== 'user')) chats?.quiet(x.chat)
    this.pause(run, null)
    const { from, until, merged, left, pauses, usage } = run
    this.s.report = { from, ...(until && { until }), merged, left, judged: [], pauses, usage, to: iso(this.now()), why, read: false }
    this.save()
    const docs = await this.io.docs().then((f) => f.docs, () => [])
    this.s.report.judged = judgedSince(run.before, docs)
  }
}
/** 맡은 명세마다 처음에 없던 판단: main과 열린 PR의 것 */
const judgedSince = (before: Run['before'], docs: readonly AppDoc[]): C.EntrustRun['judged'] => Object.entries(before).flatMap(([spec, had]) => {
  const course = docs.find((x) => x.path === spec)?.course
  return [...(course?.judgments ?? []), ...(course?.branches ?? []).flatMap((b) => b.judgments)].filter((j, i, all) => !had.includes(j.id) && all.findIndex((y) => y.id === j.id) === i).map((j) => ({ spec, id: j.id, text: j.text, decided: j.decided }))
})
const unitsOf = (docs: readonly AppDoc[], specs: readonly string[]): Run['units'] => Object.fromEntries(specs.map((spec) => [spec, (docs.find((x) => x.path === spec)?.course?.units ?? []).flatMap((r) => r.units.map((x) => ({ unit: `PR ${x}`, name: r.name })))]))
const hourOf = (at: string): number => new Date(at).getHours()
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 200)
