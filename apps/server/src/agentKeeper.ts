/**
 * 에이전트 백그라운드 실행기와 앱 사이의 층 (명세 162). 에이전트마다 백그라운드 실행기(apps/server/keeper/keeper.mjs) 하나를 앱과 따로 띄우고, 다시 켜진 앱이 거기에 다시 붙는다.
 * 네 에이전트가 함께 쓴다. 에이전트마다 다른 것(다시 붙을 때의 말)은 이음에만 있다: Claude는 agentKeeperClaude.ts.
 *
 * - 자리: 설정 폴더의 keepers/<번호>/ (주인만 읽는다). 소켓 s · 열쇠 key · 아직 처리하지 않은 출력 out.jsonl · 프로세스 번호 keeper.json.
 * - 열쇠는 이 폴더에만 둔다. 대화 파일에는 번호(id)만 적는다.
 * - 백그라운드 실행기를 childStop.ts의 ownChild에 넣지 않는다: 넣으면 앱이 끝날 때 함께 꺼진다.
 */
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AppOptions } from './app.js'

/** 백그라운드 실행기와 나누는 말의 번호 (keeper.mjs V). 1부터 이 번호까지 모두 알아듣는다: 앱이 새 버전으로 바뀌어도 돌던 계산을 끊지 않게 */
const PROTOCOL = 2
/** 맥은 104바이트가 넘는 소켓 경로를 열지 못한다 */
const SOCK_MAX = 100
/** 계산이 없는 에이전트를 앱 없이 두는 시간 · 앱을 끝낸 뒤 계산이 끝나고 기다리는 시간 · 앱이 없는 동안 보는 간격 · 앱이 없는 동안 쌓을 출력의 한도(넘으면 에이전트가 기다린다) */
export const KEEPER_TIMES = { awayMs: 24 * 60 * 60_000, leaveMs: 60_000, checkMs: 30_000, maxBytes: 200 << 20 }
/** 붙기의 답을 기다리는 시간 · 살아 있는데 붙지 못하면 다시 해 보는 간격 */
export const ATTACH_TIMES = { answerMs: 5000, retryMs: 30_000 }
/** 다시 해 보기를 기다리는 사이 꺼졌는지 보는 간격 */
const ALIVE_MS = 500

const SCRIPT = fileURLToPath(new URL('../keeper/keeper.mjs', import.meta.url))

/**
 * 스위치: 설정 폴더의 이 파일이 켬이면 새 대화를 백그라운드 실행기 아래에서 연다 (설정 › 앱 기본정보, `pnpm app:keeper on`). 대화를 열 때마다 본다.
 * off = 끔을 골랐다 · 빈 파일과 그 밖의 글 = 켬을 골랐다 (처음에는 빈 파일로 켰다) · 파일이 없음 = 고른 적 없음 → 처음 값(KEEPER_DEFAULT)
 */
export const KEEPER_SWITCH = 'agent-keeper'
/** 고른 적 없는 컴퓨터의 처음 값. scripts/service.sh keeper status의 처음 값도 함께 바꾼다 (service.test.mjs가 같은지 본다) */
export const KEEPER_DEFAULT = false
/** 사용자가 고른 것. 고른 적이 없으면 undefined, 파일이 있는데 읽지 못하면 끔 */
export function keeperPick(configDir: string): boolean | undefined {
  const file = path.join(configDir, KEEPER_SWITCH)
  try { return fs.readFileSync(file, 'utf8').trim() !== 'off' } catch { return fs.existsSync(file) ? false : undefined }
}
export const pickKeeper = (configDir: string, on: boolean): void => fs.writeFileSync(path.join(configDir, KEEPER_SWITCH), on ? 'on\n' : 'off\n', { mode: 0o600 })
export const keeperOn = (configDir: string, first = KEEPER_DEFAULT): boolean => keeperPick(configDir) ?? first

export interface AgentCommand { command: string; args: string[]; cwd?: string | undefined; env: Record<string, string | undefined> }
/** 붙었을 때 백그라운드 실행기가 알리는 것. last = 에이전트가 낸 마지막 줄, sent = 앞의 앱이 받은 마지막 줄, open = 답이 없는 요청, took = 에이전트에 이미 간 지시의 uuid */
export interface Hello { v: number; pid?: number; last: number; sent: number; open: { n: number; l: string }[]; took: string[]; tail: string; exit?: Exit }
export interface Exit { code: number | null; signal: NodeJS.Signals | null }
type Said = { taken?: true; no?: 'key'; hello?: Hello; n?: number; l?: string; err?: string; exit?: Exit }

/** 받는 쪽. 붙은 뒤에 정한다: 그 전에 온 것은 모아 두었다 준다 */
export interface Listener { line(n: number, line: string): void; exit(x: Exit): void }

/** 기다려도 붙을 수 없는 까닭: 이 앱이 모르는 통신 버전 · 맞지 않는 열쇠 · 소켓이나 열쇠 파일이 없음 */
export type Stuck = 'version' | 'key' | 'files'
/** why = 기다려도 풀리지 않는 까닭. closed = 답 없이 끊음: 열쇠가 달라도(버전 1), 바빠서 늦게 읽어도 그런다 */
export class KeeperGone extends Error { constructor(message: string, readonly why?: Stuck | 'closed') { super(message) } }
/** 답 없이 끊는 것이 이만큼 잇달으면 열쇠가 맞지 않는 것으로 본다 */
const CLOSES = 3
const noFile = (e: unknown): Stuck | undefined => (e instanceof Error && 'code' in e && e.code === 'ENOENT' ? 'files' : undefined)

const dirOf = (root: string, id: string): string => {
  if (!/^[0-9a-f]{10}$/.test(id)) throw new KeeperGone(`bad keeper id: ${id}`)
  return path.join(root, id)
}

/** 이 자리에서 백그라운드 실행기를 쓸 수 있나 (윈도우에는 유닉스 소켓과 프로세스 묶음이 없다) */
export const keeperFits = (root: string): boolean => process.platform !== 'win32' && Buffer.byteLength(path.join(root, '0123456789', 's')) <= SOCK_MAX

/** 이 앱에서 쓸 수 없는 까닭 (설정 › 앱 기본정보가 보인다). service = 앱이 스스로 다시 켜지는 앱인가, sample = 가짜 에이전트로 도는 예제 · 시험 */
export type KeeperNo = 'windows' | 'sample' | 'dev' | 'path'
export const keeperNo = (root: string, o: { sample: boolean; service: boolean }): KeeperNo | undefined =>
  process.platform === 'win32' ? 'windows' : o.sample ? 'sample' : !o.service ? 'dev' : keeperFits(root) ? undefined : 'path'
/** 이 앱의 대화가 쓸 백그라운드 실행기 (routes/agentChats.ts). 쓸 수 없으면 그 까닭만 */
export function keeperUse(configDir: string, sample: boolean, o: Pick<AppOptions, 'agentKeeper' | 'appRepo'>): { no?: KeeperNo; keeper?: { root: string; on(): boolean; quits(): boolean } } {
  const root = path.join(configDir, 'keepers'), no = keeperNo(root, { sample, service: !!(o.agentKeeper || o.appRepo?.steps?.canRestart()) })
  return no ? { no } : { keeper: { root, on: () => keeperOn(configDir), quits: () => !!o.agentKeeper?.quits } }
}

/** 붙어 있는 백그라운드 실행기 하나 */
export class Keeper {
  private on?: Listener
  private waiting: Said[] = []
  private exited?: Exit
  /** 앱이 스스로 떨어졌거나 닫았다: 그 뒤의 입력과 끄기는 에이전트에 닿지 않는다 */
  private left = false
  tail: string
  /** 옛 버전의 백그라운드 실행기다: 하던 일이 끝나면 대화를 새 버전으로 다시 연다 */
  readonly old: boolean
  constructor(readonly id: string, private readonly dir: string, private readonly sock: net.Socket, readonly hello: Hello) { this.tail = hello.tail; this.old = hello.v < PROTOCOL }

  /** 백그라운드 실행기가 보낸 말 (connect가 부른다) */
  take(m: Said): void {
    if (m.taken) { this.left = true; m = { exit: { code: null, signal: 'SIGTERM' } } } // 다른 앱이 이 에이전트를 맡았다: 여기서는 끝났고, 에이전트는 건드리지 않는다
    if (m.err !== undefined) { this.tail = (this.tail + m.err).slice(-8192); return }
    if (!this.on) { this.waiting.push(m); return }
    if (m.l !== undefined && m.n !== undefined) this.on.line(m.n, m.l)
    else if (m.exit && !this.exited) { this.exited = m.exit; this.on.exit(m.exit) }
  }
  /** 소켓이 닫혔다. 끝났다는 말 없이 닫혔으면 백그라운드 실행기가 꺼진 것이다: 남은 에이전트를 끈다 */
  lost(): void {
    if (this.left || this.exited) return
    reap(this.dir)
    this.take({ exit: { code: null, signal: 'SIGKILL' } })
  }
  /** 받기 시작한다. 버전 2부터는 이 말을 들은 뒤에 줄을 보낸다 (1은 붙자마자 보내고 이 말을 지나친다) */
  listen(on: Listener): void { this.on = on; for (const m of this.waiting.splice(0)) this.take(m); this.say({ go: true }) }

  /** 이 에이전트에만 쓰는 값을 백그라운드 실행기의 폴더에 둔다 (앱 도구의 열쇠). 대화를 닫으면 함께 지워진다 */
  put(name: 'mcp', text: string): void { fs.writeFileSync(path.join(this.dir, name), text, { mode: 0o600 }) }
  got(name: 'mcp'): string | undefined { try { return fs.readFileSync(path.join(this.dir, name), 'utf8') } catch { return undefined } }

  private say(m: object): void { if (!this.left && !this.sock.destroyed) this.sock.write(`${JSON.stringify(m)}\n`) }
  input(line: string): void { this.say({ in: line }) }
  /** 여기까지 대화 파일에 적었다: 백그라운드 실행기가 그 출력을 버린다 */
  ack(n: number): void { this.say({ ack: n }) }
  endInput(): void { this.say({ end: true }) }
  kill(signal: NodeJS.Signals): void { this.say({ kill: signal }) }
  /** 지금 에이전트 아래에 있는 프로세스(커넥터 등)는 계산으로 세지 않는다. 차례가 끝나고 뒤에서 도는 일이 없을 때 부른다 */
  restBase(): void { this.say({ base: true }) }
  /** 떨어진다: 에이전트는 계속 돈다. quit = 앱을 끝낸다(다시 켜는 것이 아니다): 계산이 끝나면 백그라운드 실행기도 끝난다 */
  detach(quit = false): void {
    if (quit) this.say({ leave: true })
    this.left = true
    this.sock.end()
  }
  /** 대화를 닫는다: 에이전트와 백그라운드 실행기를 끈다 */
  close(): void { this.say({ quit: true }); this.left = true; this.sock.end() }
}

/** 소켓에 붙어 열쇠를 보이고 첫 답을 받는다 */
function connect(root: string, id: string, from: number, ms = ATTACH_TIMES.answerMs): Promise<Keeper> {
  const dir = dirOf(root, id)
  return new Promise((ok, no) => {
    let key: string
    try { key = fs.readFileSync(path.join(dir, 'key'), 'utf8') } catch (e) { no(new KeeperGone('no keeper', noFile(e))); return }
    const sock = net.connect(path.join(dir, 's'))
    let k: Keeper | undefined, rest: string[] = []
    const fail = (message: string, why?: Stuck | 'closed') => { clearTimeout(timer); sock.destroy(); no(new KeeperGone(message, why)) }
    const timer = setTimeout(() => fail('the keeper did not answer'), ms)
    sock.setEncoding('utf8')
    sock.on('connect', () => sock.write(`${JSON.stringify({ key, from })}\n`))
    sock.on('error', (e) => { if (!k) fail(e.message, noFile(e)) })
    sock.on('close', () => { if (k) k.lost(); else fail('the keeper closed the connection', 'closed') })
    sock.on('data', (d: string) => {
      // 줄 하나가 수십 MB일 수 있다(그림 등): 조각이 올 때마다 앞의 것을 다시 잇지 않는다
      if (!d.includes('\n')) { rest.push(d); return }
      const parts = (rest.join('') + d).split('\n')
      rest = [parts.pop()!]
      for (const p of parts) {
        const m: Said = JSON.parse(p)
        if (k) { k.take(m); continue }
        if (m.no) { fail('the keeper did not accept the key', m.no); return }
        if (!m.hello || !(m.hello.v >= 1 && m.hello.v <= PROTOCOL)) { fail('another keeper version', 'version'); return }
        clearTimeout(timer)
        k = new Keeper(id, dir, sock, m.hello)
        ok(k)
      }
    })
  })
}

/** 에이전트를 새 백그라운드 실행기 아래에서 띄우고 붙는다. make가 함수면 백그라운드 실행기의 폴더를 받아 명령을 짓는다 (그 폴더에 둔 것은 함께 지워진다) */
export async function openKeeper(root: string, make: AgentCommand | ((dir: string) => AgentCommand), times: Partial<typeof KEEPER_TIMES> = KEEPER_TIMES, script = SCRIPT): Promise<Keeper> {
  if (!keeperFits(root)) throw new KeeperGone('the keeper folder path is too long')
  const id = crypto.randomBytes(5).toString('hex'), dir = dirOf(root, id), key = crypto.randomBytes(24).toString('hex')
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(path.join(dir, 'key'), key, { mode: 0o600 })
  let cmd: AgentCommand
  try { cmd = typeof make === 'function' ? make(dir) : make } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e }
  // 백그라운드 실행기의 환경에는 로그인 정보를 두지 않는다. 에이전트의 것은 표준 입력으로만 간다
  const child = spawn(process.execPath, [script], { cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME: process.env.HOME } })
  let dead = false
  child.on('error', () => { dead = true }).on('exit', () => { dead = true })
  child.stdin.on('error', () => { dead = true })
  child.stdin.end(JSON.stringify({ ...cmd, dir, sock: path.join(dir, 's'), key, ...times }))
  child.unref()
  for (const until = Date.now() + 15_000; !fs.existsSync(path.join(dir, 'keeper.json'));) {
    if (dead || Date.now() > until) { child.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); throw new KeeperGone('the keeper did not start') }
    await new Promise((r) => setTimeout(r, 20))
  }
  return connect(root, id, 0)
}

/** signal = 그만 붙는다(대화를 닫음 · 앱을 끔) · onWait = 살아 있는데 붙지 못해 다시 해 본다(true) · 다시 해 보지 않는다(true와 까닭) · 붙었다(false) · 나머지는 시험용 시간 */
export interface AttachOpts { signal?: AbortSignal; onWait?(waiting: boolean, stuck?: Stuck): void; answerMs?: number; retryMs?: number }

/**
 * 다시 붙는다. from = 앱이 대화 파일에 적은 마지막 줄.
 * - 백그라운드 실행기가 꺼졌으면 남은 에이전트를 끄고 던진다: 같은 세션을 다시 열어도 에이전트가 둘 붙지 않게.
 * - 살아 있는데 붙지 못하면(바빠서 늦게 답함 등) 끄지 않고 붙을 때까지 다시 해 본다: 그 아래에서 도는 계산을 잃지 않게. 그만두면(signal) 그대로 두고 던진다
 * - 기다려도 풀리지 않는 까닭(Stuck)이면 다시 해 보지 않는다. 그래도 끄지 않고, 꺼지거나 그만둘 때까지 돌아오지 않는다: 살아 있는 동안 같은 세션을 새로 열지 않게
 */
export async function attachKeeper(root: string, id: string, from: number, o: AttachOpts = {}): Promise<Keeper> {
  const dir = dirOf(root, id)
  const stopped = () => { if (o.signal?.aborted) throw new KeeperGone('stopped attaching') }
  for (let waiting = false, closed = 0; ;) {
    stopped()
    try {
      const k = await connect(root, id, from, o.answerMs)
      if (o.signal?.aborted) k.detach()
      stopped()
      if (waiting) o.onWait?.(false)
      return k
    } catch (e) {
      stopped()
      const pid = keeperPid(dir)
      if (pid === undefined) { reap(dir); throw e }
      const why = e instanceof KeeperGone ? e.why : undefined
      closed = why === 'closed' ? closed + 1 : 0
      const stuck = why !== 'closed' ? why : closed >= CLOSES ? 'key' : undefined
      if (stuck) {
        // 막 꺼지는 실행기도 제 파일부터 지운다: 잠깐 뒤에도 살아 있을 때만 알린다
        await new Promise((r) => setTimeout(r, ALIVE_MS))
        stopped()
        if (!exists(pid)) continue
      }
      if (stuck || !waiting) o.onWait?.(true, stuck)
      waiting = true
      for (const until = stuck ? Infinity : Date.now() + (o.retryMs ?? ATTACH_TIMES.retryMs); Date.now() < until && exists(pid);) {
        stopped()
        await new Promise((r) => setTimeout(r, Math.min(ALIVE_MS, Math.max(1, until - Date.now()))))
      }
    }
  }
}
const exists = (pid: number): boolean => { try { process.kill(pid, 0); return true } catch (e) { return !(e instanceof Error && 'code' in e && e.code === 'ESRCH') } }
/** 살아 있는 백그라운드 실행기의 번호. 번호가 다른 프로그램에 다시 쓰였으면 undefined. ps를 쓰지 못해 모르면 살아 있는 것으로 본다: 모르고 계산을 끄지 않게 */
function keeperPid(dir: string): number | undefined {
  let at: { keeper?: number }
  try { at = JSON.parse(fs.readFileSync(path.join(dir, 'keeper.json'), 'utf8')) } catch { return undefined }
  const pid = at.keeper
  if (!pid || !exists(pid)) return undefined
  const args = ps(['-o', 'args=', '-p', String(pid)])
  return args === '' ? (exists(pid) ? pid : undefined) : isKeeper(args) ? pid : undefined
}
/** 백그라운드 실행기의 명령인가 (keeper.mjs, 시험은 keeper-v1.mjs) */
const isKeeper = (args: string): boolean => /\/keeper[^/\s]*\.mjs/.test(args)

/** 태어난 때의 글이 백그라운드 실행기가 적은 것과 같게: 언어와 시간대를 정한다 (keeper.mjs born) */
const PS_ENV = { PATH: process.env.PATH, LC_ALL: 'C', TZ: 'UTC' }
const ps = (args: string[]): string => { try { return execFileSync('ps', args, { env: PS_ENV, encoding: 'utf8', maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }

/** 백그라운드 실행기 폴더 하나를 치운다: 백그라운드 실행기와 에이전트, 그 아래의 프로세스를 강제로 끄고 폴더를 지운다. 번호가 다른 프로그램에 다시 쓰였으면 건드리지 않는다 */
function reap(dir: string): void {
  let at: { keeper?: number; agent?: number; born?: string } = {}
  try { at = JSON.parse(fs.readFileSync(path.join(dir, 'keeper.json'), 'utf8')) } catch { /* 뜨다 만 것 */ }
  const hit = (pid: number) => { try { process.kill(pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }
  const keeper = at.keeper && isKeeper(ps(['-o', 'args=', '-p', String(at.keeper)])) ? at.keeper : undefined
  const all: number[] = []
  if (at.agent && at.born && ps(['-o', 'lstart=', '-p', String(at.agent)]).trim() === at.born) {
    const kids = new Map<number, number[]>()
    all.push(at.agent)
    for (const r of ps(['-axo', 'pid=,ppid=']).split('\n')) { const [p, q] = r.trim().split(/\s+/).map(Number); if (p && q !== undefined) kids.set(q, [...(kids.get(q) ?? []), p]) }
    for (let i = 0; i < all.length; i++) all.push(...(kids.get(all[i]!) ?? []))
  }
  // 아래의 프로세스를 다 찾은 뒤에 끈다: 백그라운드 실행기가 먼저 꺼지면 에이전트가 끝나며 아래의 것이 떨어져 나간다
  if (keeper) hit(keeper)
  all.forEach(hit)
  fs.rmSync(dir, { recursive: true, force: true })
}

/** 백그라운드 실행기 하나를 바로 치운다 (붙기 전에 그만둘 때) */
export const dropKeeper = (root: string, id: string): void => reap(dirOf(root, id))

/** 대화가 가리키지 않는 백그라운드 실행기를 치운다 (앱을 켤 때, 스위치를 끈 뒤). 치운 수 */
export function sweepKeepers(root: string, keep: ReadonlySet<string>): number {
  let names: string[]
  try { names = fs.readdirSync(root) } catch { return 0 }
  const gone = names.filter((n) => /^[0-9a-f]{10}$/.test(n) && !keep.has(n))
  for (const n of gone) reap(path.join(root, n))
  return gone.length
}
