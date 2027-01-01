/**
 * ACP 대화(Codex · Gemini · Grok 등)의 이음 (명세 162): 백그라운드 실행기 아래의 에이전트에 다시 붙어 돌던 차례를 잇는다 (층은 agentKeeper.ts, 실행기는 agentAcp.ts).
 *
 * ACP에는 다시 붙는 말이 없다. 그래서 실행기의 상태를 저마다 적지 않고, 차례가 끝날 때까지 백그라운드 실행기가 그 차례의 줄을 버리지 않게 한다.
 * 다시 붙은 앱은 차례의 처음 줄부터 다시 읽어 상태(쓰던 글, 도구 호출, 읽지 않은 말)를 되살린다. 이미 대화에 적은 줄(Keep.n까지)의 사건은 내지 않는다.
 * 에이전트의 줄에 없는 것(지시와 요청의 번호, 끼어든 말, 거절한 까닭)만 대화 파일에 적는다. 요청은 적은 뒤에 보낸다: 꺼졌다 켜지면 백그라운드 실행기가 받은 요청인지 답하므로, 같은 지시가 두 번 가지 않는다.
 */
import crypto from 'node:crypto'
import type { AcpWire } from './acpConnection.js'
import type { SteerBook, SteerSent } from './acpSteer.js'
import type { KeepState, LineEnd, Shape } from './agentKeep.js'
import type { Keeper } from './agentKeeper.js'
import type { KeeperUse, RunEvent, Turn } from './agentRun.js'

/** 거절한 까닭: at번째 줄 뒤에 답했다. ends = 그 답이 차례를 끝낸다 */
interface Refused { at: number; why: string; ends: boolean }
/** 도는 차례: 지시, 앱이 붙인 안내까지 든 글, session/prompt의 번호, 시작한 때 */
export interface AcpTurn { x: Turn; prompt: string; id: number; started: number }
/** 대화 파일에 적는 것. seq = 다음 요청의 번호, from = 이 줄 뒤부터 다시 읽는다, waiting = 다음 차례를 기다리는 지시 */
export interface AcpKeep extends AcpBase { seq: number; steers: number; from: number; turn?: AcpTurn; sent: SteerSent[]; refused: Refused[]; waiting: Turn[] }
/** 세션을 열 때 정해진 것. boxed = 격리로 열었다, changed = 다음 지시 앞에 붙일 안내 */
export interface AcpBase { session: string; images: boolean; steering: boolean; boxed?: true; applied?: string; changed?: string }

/** 끼어들기의 번호는 지시의 번호와 섞이지 않게 여기서부터 센다: 지시의 번호는 다시 붙어도 같은 차례로 매겨져야 한다 */
const STEER_ID = 1_000_000

type Json = Record<string, unknown>
const json = (l: string): Json => { try { const v: unknown = JSON.parse(l); return v && typeof v === 'object' ? { ...v } : {} } catch { return {} } }

export class AcpKept implements SteerBook {
  readonly wire: AcpWire
  /** 다시 읽는 중: 그 사이의 새 말은 넣지 않고 줄에 둔다 */
  replay: boolean
  sent: SteerSent[] = []
  /** 다시 읽으며 그 줄 앞에 되살릴 것 */
  private oldSent: SteerSent[] = []
  private oldRefused: Refused[] = []
  private refused: Refused[] = []
  private turn?: AcpTurn
  private from: number
  private cur: number
  private steers = STEER_ID
  private told = false
  private frozen?: KeepState
  private pushed = 0
  private done = 0
  private wakes: (() => void)[] = []
  /** 다시 읽은 줄의 사건을 대화가 다 처리했다 */
  private readonly caught: Promise<void>
  private catchUp!: () => void
  private h?: Parameters<AcpWire['on']>[0]
  private readonly queue: ({ n: number; l: string } | { code: number | null; signal: NodeJS.Signals | null })[] = []
  private pumping = false
  private started = false
  private over!: () => void

  constructor(private readonly k: Keeper, private readonly use: KeeperUse, private readonly on: {
    push(e: RunEvent | LineEnd): void
    /** 지금 상태 가운데 실행기가 아는 것 */
    base(): AcpBase & { seq: number; unread: Turn[]; waiting: readonly Turn[] }
    refused(r: Refused): void
    steer(s: SteerSent): void
    /** 다시 읽기가 끝났다 */
    caught(): void
  }) {
    const was = use.attach?.state?.acp
    this.replay = !!use.attach
    this.from = this.cur = was ? was.turn ? was.from : use.attach!.from : 0
    if (was) { this.steers = was.steers; this.turn = was.turn; this.sent = was.sent.map((s) => ({ ...s })); for (const s of this.sent) s.x = this.sent.find((o) => o.id === s.first)?.x ?? s.x; this.oldSent = [...this.sent]; this.oldRefused = [...was.refused]; this.refused = [...was.refused] }
    this.caught = new Promise<void>((ok) => { this.catchUp = ok })
    const gone = new Promise<void>((ok) => { this.over = ok })
    this.wire = { write: (l) => k.input(l), on: (h) => { this.h = h }, gone }
  }

  /** 줄을 받기 시작한다 */
  start(): void {
    this.started = true
    if (this.replay) for (const x of this.k.hello.open) if (x.n <= this.from) this.h!.line(x.l)
    this.k.listen({ line: (n, l) => { this.queue.push({ n, l }); void this.pump() }, exit: (x) => { this.queue.push(x); void this.pump() } })
    if (this.k.hello.last <= this.from) this.caughtUp()
    void this.pump()
  }

  /** 줄을 하나씩 넘긴다. 답(요청에 대한)을 넘긴 뒤에는 그 답을 기다리던 일이 나아가게 한다: 다시 읽을 때도 사건이 같은 줄에 붙는다 */
  private async pump(): Promise<void> {
    if (this.pumping || !this.started) return
    this.pumping = true
    const open = new Set(this.k.hello.open.map((x) => x.n)), { last } = this.k.hello
    for (let x = this.queue.shift(); x; x = this.queue.shift()) {
      if ('code' in x) { this.h!.exit(x.code, x.signal); this.over(); continue }
      const { n, l } = x, m = json(l), asks = !!m.method && m.id !== undefined
      if (this.replay) this.restore(n)
      this.cur = n
      this.h!.line(l, !!this.use.attach && asks && n <= last && !open.has(n))
      if (!m.method && m.id !== undefined) await new Promise((r) => setImmediate(r))
      this.line()
      if (this.replay && n >= last) this.caughtUp()
    }
    this.pumping = false
  }

  /** n번째 줄보다 먼저 있었던 앱 쪽의 일 */
  private restore(n: number): void {
    while (this.oldRefused[0] && this.oldRefused[0].at < n) this.on.refused(this.oldRefused.shift()!)
    while (this.oldSent[0] && this.oldSent[0].at < n) this.on.steer(this.oldSent.shift()!)
  }
  private caughtUp(): void { this.restore(Infinity); this.replay = false; this.on.caught(); this.line(); void this.settled().then(this.catchUp) }

  /** 이 사건은 이미 대화에 적혔다 */
  get muted(): boolean { return this.replay && this.cur <= this.use.attach!.from }
  push(e: RunEvent | LineEnd): void { if (!this.muted) { this.pushed++; this.on.push(e) } }
  /** 지금 줄의 사건을 다 넘겼다 (첫 지시 뒤부터) */
  private line(): void { if (this.told) this.push({ type: 'line', n: this.cur }) }
  /** 대화가 사건 하나를 다 처리했다 */
  took(): void { this.done++; this.wakeAll() }
  private wakeAll(): void { for (const f of this.wakes.splice(0)) f() }
  /** 지금까지 넘긴 사건을 대화가 다 처리할 때까지 */
  private async settled(): Promise<void> { while (this.done < this.pushed) await new Promise<void>((r) => { this.wakes.push(r) }) }

  // ---- 차례
  /** 첫 지시 앞: 여는 동안의 사건(세션의 id)을 대화가 적을 때까지. 적기 전에 꺼지면 앱이 이 에이전트를 찾지 못해 같은 지시를 새 에이전트에 다시 보낸다 */
  ready(): Promise<void> { this.push({ type: 'line', n: this.cur }); return this.settled() }
  /** 지시를 보내기 앞: 적은 뒤에 보낸다 */
  begin(t: AcpTurn): void {
    this.turn = t; this.from = this.cur; this.sent = []; this.refused = []
    this.save()
  }
  /** 결과까지 냈다. 대화가 다 적은 뒤에 다음 차례로 간다: 앞 차례의 결과를 적기 전에 다음 차례의 상태가 적히지 않게 */
  async end(): Promise<void> {
    this.line()
    await this.settled()
    delete this.turn; this.from = this.cur; this.sent = []; this.refused = []
    this.save()
  }
  /** 답을 보내기 앞에 적는다: 다시 켜진 앱이 거절을 모르면 차례가 까닭 없이 취소된 것으로 본다 */
  refuse(why: string, ends: boolean): void { this.refused.push({ at: this.cur, why, ends }); this.save() }
  save(): void { if (this.told && !this.frozen) this.use.save() }

  // ---- 끼어들기 (SteerBook)
  note(x: Turn): number { const id = this.steers++, was = this.sent.find((s) => s.x === x); this.sent.push({ id, at: this.cur, x, ...(was && { first: was.first ?? was.id }) }); return id }

  // ---- 대화 쪽
  /** 대화에 알린다. 새로 열었으면 첫 지시를 정한 뒤에, 다시 붙었으면 줄을 읽기 전에 */
  tell(shape: Shape): void {
    if (this.told) return
    this.told = true
    const { k } = this
    if (!this.use.attach) k.restBase()
    this.use.opened({
      id: k.id, old: k.old, ...(this.use.attach && { caught: this.caught }), restBase: () => k.restBase(),
      // 도는 차례의 줄은 다시 읽어야 하므로 남긴다
      ack: (n) => k.ack(this.turn ? Math.min(n, this.from) : n),
      detach: (quit) => { this.frozen = this.state(); k.detach(quit) },
    }, shape, () => this.frozen ?? this.state(), this.from)
  }
  private state(): KeepState {
    const { unread, waiting, ...base } = this.on.base(), sent = new Set(this.sent.map((s) => s.x))
    const rest = waiting.filter((x) => !sent.has(x))
    // sent: 다시 붙지 못하면 「다음에 보냄」으로 되돌릴 것
    return { sent: [...unread, ...waiting].map((turn) => ({ uuid: crypto.randomUUID(), turn })), stamped: true, notes: [], acp: { ...base, steers: this.steers, from: this.from, ...(this.turn && { turn: this.turn }), sent: [...this.sent], refused: [...this.refused], waiting: rest } }
  }
  /** 에이전트와 백그라운드 실행기를 끈다. 앱이 떨어진 뒤면 에이전트에 닿지 않는다 */
  close(): void {
    this.k.close()
    this.done = this.pushed; this.wakeAll()
    this.queue.push({ code: null, signal: 'SIGTERM' }); void this.pump()
  }
}
