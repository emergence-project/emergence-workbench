/** ACP의 JSON-RPC 한 줄씩 (agentAcp.ts에서 나눔): 요청과 답을 번호로 잇고, 알림과 요청을 넘긴다 */
import type { ChildProcess } from 'node:child_process'
import { eachLine } from '../codexbox/lines.mjs'
import { t } from './i18n.js'

type Json = Record<string, unknown>
const isRec = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
const rec = (v: unknown): Json => (isRec(v) ? v : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** 세션을 여는 요청(initialize · session/new …)에 답이 없는 채 에이전트가 이만큼 아무 말도 없으면 멈춘 것으로 본다. 오래 도는 session/prompt에는 두지 않는다 */
export const QUIET_MS = 120_000
export class AcpQuiet extends Error {}

/** 에이전트의 표준 입출력. 앱이 직접 띄운 프로세스(procWire)이거나 백그라운드 실행기(acpKeeper.ts)다. answered = 앞의 앱이 이미 답한 요청 */
export interface AcpWire {
  write(line: string): void
  on(h: { line(l: string, answered?: boolean): void; err(s: string): void; exit(code: number | null, signal: NodeJS.Signals | null): void; error(e: Error): void }): void
  /** 에이전트가 끝나면 풀린다 */
  gone: Promise<unknown>
}

function procWire(proc: ChildProcess): AcpWire {
  return {
    write: (l) => { if (proc.stdin?.writable) proc.stdin.write(`${l}\n`) },
    on: (h) => {
      eachLine(proc.stdout!, (line) => h.line(line))
      proc.stderr?.on('data', (d: Buffer) => h.err(d.toString()))
      proc.on('error', (e) => h.error(e))
      // 끄는 중인 에이전트에게 답을 쓰면 EPIPE가 난다: 듣는 곳이 없으면 서버가 죽는다. 끝난 까닭은 exit가 알린다
      proc.stdin?.on('error', () => undefined)
      proc.on('exit', (code, signal) => h.exit(code, signal))
    },
    gone: new Promise((ok) => { proc.once('exit', ok); proc.once('error', ok) }),
  }
}

export class AcpConnection {
  /** 다음 요청의 번호. 다시 붙은 앱은 적어 둔 번호부터 센다 */
  seq = 1
  /** 다시 붙음: 에이전트가 이미 받은 요청(j:번호). 다시 보내지 않고 답만 기다린다 */
  took?: ReadonlySet<string>
  /** 앞의 앱이 이미 답한 요청 */
  onAnswered?: (method: string, params: Json) => void
  /** 기다리기 전에 온 답 (다시 붙을 때만 모은다) */
  private readonly early = new Map<number, Json>()
  /** 마지막으로 에이전트의 말을 받은 때 */
  private heard = 0
  private readonly waiting = new Map<number, { ok(v: unknown): void; fail(e: Error): void }>()
  private err = ''
  private over?: Error

  private readonly wire: AcpWire
  constructor(
    from: ChildProcess | AcpWire,
    private readonly onNotify: (method: string, params: Json) => void,
    private readonly onRequest: (method: string, params: Json) => Promise<unknown>,
  ) {
    this.wire = 'gone' in from ? from : procWire(from)
    this.wire.on({
      line: (l, answered) => this.line(l, answered),
      err: (s) => { this.err = (this.err + s).slice(-2000) },
      error: (e) => this.end(e),
      // 비정상 종료 알림(agentCrash.ts)에 코드와 stderr 마지막 줄을 함께 싣는다
      exit: (code, signal) => { const err = this.err.trim().split('\n').slice(-5).join('\n'); this.end(new Error(`${t(`에이전트가 끝났습니다 (${code ?? signal})`, `The agent exited (${code ?? signal})`)}${err ? `. stderr: ${err}` : ''}`)) },
    })
  }

  get gone(): Promise<unknown> { return this.wire.gone }

  private end(e: Error): void {
    this.over ??= e
    for (const w of this.waiting.values()) w.fail(this.over)
    this.waiting.clear()
  }

  private write(m: Json): void {
    if (!this.over) this.wire.write(JSON.stringify({ jsonrpc: '2.0', ...m }))
  }

  private line(line: string, answered = false): void {
    let m: unknown
    try { m = JSON.parse(line) } catch { return }
    if (!isRec(m)) return
    const id = m.id
    const method = str(m.method)
    if (method || id !== undefined) this.heard = Date.now() // 프로토콜의 말만 센다 (기록 줄은 답이 아니다)
    if (method && (typeof id === 'number' || typeof id === 'string')) {
      if (answered) { this.onAnswered?.(method, rec(m.params)); return }
      this.onRequest(method, rec(m.params)).then(
        (result) => this.write({ id, result: result ?? null }),
        (e: Error) => this.write({ id, error: { code: -32603, message: e.message } }),
      )
      return
    }
    if (method) { this.onNotify(method, rec(m.params)); return }
    if (typeof id !== 'number') return
    const w = this.waiting.get(id)
    if (!w) { if (this.took) this.early.set(id, m); return }
    this.waiting.delete(id)
    this.settle(w, m)
  }

  private settle(w: { ok(v: unknown): void; fail(e: Error): void }, m: Json): void {
    if (m.error !== undefined) w.fail(new Error(str(rec(m.error).message) || 'ACP error', { cause: m.error }))
    else w.ok(m.result)
  }

  /** quietMs = 이만큼 아무 말도 없으면 AcpQuiet로 실패한다 (없으면 끝까지 기다린다). own = 번호를 따로 매기는 요청 (끼어들기) */
  request(method: string, params: Json, quietMs?: number, own?: number): Promise<unknown> {
    if (this.over) return Promise.reject(this.over)
    const id = own ?? this.seq++
    let timer: NodeJS.Timeout | undefined
    return new Promise((ok, fail) => {
      const from = Date.now()
      const watch = (ms: number, limit: number) => {
        timer = setTimeout(() => {
          const left = limit - (Date.now() - Math.max(from, this.heard))
          if (left > 0) { watch(left, limit); return }
          this.waiting.delete(id)
          fail(new AcpQuiet(t(`${Math.round(limit / 1000)}초 안에 답하지 않았습니다`, `No answer within ${Math.round(limit / 1000)} s`)))
        }, ms)
      }
      if (quietMs) watch(quietMs, quietMs)
      const got = this.early.get(id)
      if (got) { this.early.delete(id); this.settle({ ok, fail }, got); return }
      this.waiting.set(id, { ok, fail })
      if (!this.took?.has(`j:${id}`)) this.write({ id, method, params })
    }).finally(() => clearTimeout(timer))
  }

  notify(method: string, params: Json): void { this.write({ method, params }) }
}
