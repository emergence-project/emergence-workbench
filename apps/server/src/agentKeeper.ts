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

/** 백그라운드 실행기와 나누는 말의 번호 (keeper.mjs V). 다르면 붙지 않는다 */
const PROTOCOL = 1
/** 맥은 104바이트가 넘는 소켓 경로를 열지 못한다 */
const SOCK_MAX = 100
/** 계산이 없는 에이전트를 앱 없이 두는 시간 · 앱을 끝낸 뒤 계산이 끝나고 기다리는 시간 · 앱이 없는 동안 보는 간격 */
export const KEEPER_TIMES = { awayMs: 24 * 60 * 60_000, leaveMs: 60_000, checkMs: 30_000 }

const SCRIPT = fileURLToPath(new URL('../keeper/keeper.mjs', import.meta.url))

/** 스위치: 설정 폴더에 이 파일이 있으면 새 대화를 백그라운드 실행기 아래에서 연다 (`pnpm app:keeper on`). 대화를 열 때마다 본다 */
export const KEEPER_SWITCH = 'agent-keeper'

export interface AgentCommand { command: string; args: string[]; cwd?: string | undefined; env: Record<string, string | undefined> }
/** 붙었을 때 백그라운드 실행기가 알리는 것. last = 에이전트가 낸 마지막 줄, sent = 앞의 앱이 받은 마지막 줄, open = 답이 없는 요청, took = 에이전트에 이미 간 지시의 uuid */
export interface Hello { v: number; pid?: number; last: number; sent: number; open: { n: number; l: string }[]; took: string[]; tail: string; exit?: Exit }
export interface Exit { code: number | null; signal: NodeJS.Signals | null }
type Said = { taken?: true; hello?: Hello; n?: number; l?: string; err?: string; exit?: Exit }

/** 받는 쪽. 붙은 뒤에 정한다: 그 전에 온 것은 모아 두었다 준다 */
export interface Listener { line(n: number, line: string): void; exit(x: Exit): void }

export class KeeperGone extends Error {}

const dirOf = (root: string, id: string): string => {
  if (!/^[0-9a-f]{10}$/.test(id)) throw new KeeperGone(`bad keeper id: ${id}`)
  return path.join(root, id)
}

/** 이 자리에서 백그라운드 실행기를 쓸 수 있나 (윈도우에는 유닉스 소켓과 프로세스 묶음이 없다) */
export const keeperFits = (root: string): boolean => process.platform !== 'win32' && Buffer.byteLength(path.join(root, '0123456789', 's')) <= SOCK_MAX

/** 붙어 있는 백그라운드 실행기 하나 */
export class Keeper {
  private on?: Listener
  private waiting: Said[] = []
  private exited?: Exit
  /** 앱이 스스로 떨어졌거나 닫았다: 그 뒤의 입력과 끄기는 에이전트에 닿지 않는다 */
  private left = false
  tail: string
  constructor(readonly id: string, private readonly dir: string, private readonly sock: net.Socket, readonly hello: Hello) { this.tail = hello.tail }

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
  listen(on: Listener): void { this.on = on; for (const m of this.waiting.splice(0)) this.take(m) }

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
function connect(root: string, id: string, from: number, ms = 5000): Promise<Keeper> {
  const dir = dirOf(root, id)
  return new Promise((ok, no) => {
    let key: string
    try { key = fs.readFileSync(path.join(dir, 'key'), 'utf8') } catch { no(new KeeperGone('no keeper')); return }
    const sock = net.connect(path.join(dir, 's'))
    let k: Keeper | undefined, rest = ''
    const fail = (why: string) => { clearTimeout(timer); sock.destroy(); no(new KeeperGone(why)) }
    const timer = setTimeout(() => fail('the keeper did not answer'), ms)
    sock.setEncoding('utf8')
    sock.on('connect', () => sock.write(`${JSON.stringify({ key, from })}\n`))
    sock.on('error', (e) => { if (!k) fail(e.message) })
    sock.on('close', () => { if (k) k.lost(); else fail('the keeper closed the connection') })
    sock.on('data', (d: string) => {
      const parts = (rest + d).split('\n')
      rest = parts.pop()!
      for (const p of parts) {
        const m: Said = JSON.parse(p)
        if (k) { k.take(m); continue }
        if (!m.hello || m.hello.v !== PROTOCOL) { fail('another keeper version'); return }
        clearTimeout(timer)
        k = new Keeper(id, dir, sock, m.hello)
        ok(k)
      }
    })
  })
}

/** 에이전트를 새 백그라운드 실행기 아래에서 띄우고 붙는다. make가 함수면 백그라운드 실행기의 폴더를 받아 명령을 짓는다 (그 폴더에 둔 것은 함께 지워진다) */
export async function openKeeper(root: string, make: AgentCommand | ((dir: string) => AgentCommand), times = KEEPER_TIMES): Promise<Keeper> {
  if (!keeperFits(root)) throw new KeeperGone('the keeper folder path is too long')
  const id = crypto.randomBytes(5).toString('hex'), dir = dirOf(root, id), key = crypto.randomBytes(24).toString('hex')
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(path.join(dir, 'key'), key, { mode: 0o600 })
  let cmd: AgentCommand
  try { cmd = typeof make === 'function' ? make(dir) : make } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e }
  // 백그라운드 실행기의 환경에는 로그인 정보를 두지 않는다. 에이전트의 것은 표준 입력으로만 간다
  const child = spawn(process.execPath, [SCRIPT], { cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME: process.env.HOME } })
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

/** 다시 붙는다. from = 앱이 대화 파일에 적은 마지막 줄. 붙지 못하면 남은 에이전트를 끄고 던진다: 같은 세션을 다시 열어도 에이전트가 둘 붙지 않게 */
export async function attachKeeper(root: string, id: string, from: number): Promise<Keeper> {
  try { return await connect(root, id, from) } catch (e) { reap(dirOf(root, id)); throw e }
}

/** 태어난 때의 글이 백그라운드 실행기가 적은 것과 같게: 언어와 시간대를 정한다 (keeper.mjs born) */
const PS_ENV = { PATH: process.env.PATH, LC_ALL: 'C', TZ: 'UTC' }
const ps = (args: string[]): string => { try { return execFileSync('ps', args, { env: PS_ENV, encoding: 'utf8', maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }

/** 백그라운드 실행기 폴더 하나를 치운다: 백그라운드 실행기와 에이전트, 그 아래의 프로세스를 강제로 끄고 폴더를 지운다. 번호가 다른 프로그램에 다시 쓰였으면 건드리지 않는다 */
function reap(dir: string): void {
  let at: { keeper?: number; agent?: number; born?: string } = {}
  try { at = JSON.parse(fs.readFileSync(path.join(dir, 'keeper.json'), 'utf8')) } catch { /* 뜨다 만 것 */ }
  const hit = (pid: number) => { try { process.kill(pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }
  // 백그라운드 실행기의 명령에는 keeper.mjs가 있다
  const keeper = at.keeper && ps(['-o', 'args=', '-p', String(at.keeper)]).includes('keeper.mjs') ? at.keeper : undefined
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
