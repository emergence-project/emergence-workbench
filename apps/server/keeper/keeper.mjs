// 에이전트 백그라운드 실행기 (명세 162): 에이전트 하나를 쥐고, 앱이 꺼졌다 켜져도 그 에이전트를 살려 두는 작은 프로그램. 의존성이 없다.
// - 앱(agentKeeper.ts)이 떼어 내어 띄운다. 여는 데 필요한 값(명령 · 환경 변수 · 열쇠)은 표준 입력으로만 받는다: 로그인 정보가 파일에 남지 않게.
// - 에이전트의 표준 입출력을 유닉스 소켓으로 한 줄씩 나른다. 줄에 번호를 매겨, 앱이 처리했다고 알릴 때(ack)까지 디스크에 둔다.
// - 에이전트의 종류를 모른다. JSON 줄에서 답이 필요한 요청만 알아보고, 답이 없는 것을 기억한다. 허락은 판단하지 않는다.
// - 앱이 오래 붙지 않으면 에이전트를 끄고 끝난다. 에이전트 아래에서 계산이 도는 동안에는 그 시간을 세지 않는다.
//
// 소켓의 말 (한 줄에 JSON 하나)
//   앱 → 백그라운드 실행기: {key, from} 첫 줄 · {in: 줄} · {ack: 번호} · {end: true} 입력 닫기 · {kill: 신호} · {base: true} 지금의 하위 프로세스를 계산으로 세지 않기 · {leave: true} 앱을 끝냄 · {quit: true} 대화를 닫음(에이전트까지 끈다)
//   백그라운드 실행기 → 앱: {hello: {v, pid, last, sent, open, took, tail, exit?}} · {n, l: 줄} · {err: 글} · {exit: {code, signal}}
import { execFile, execFileSync, spawn } from 'node:child_process'
import { timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

/** 소켓의 말이 바뀌면 올린다. 앱은 번호가 다른 백그라운드 실행기에 붙지 않고 새로 연다 (agentKeeper.ts PROTOCOL) */
const V = 1

const text = await new Promise((ok) => { let s = ''; process.stdin.setEncoding('utf8').on('data', (d) => { s += d }).on('end', () => ok(s)) })
const o = JSON.parse(text)
const { dir, sock, key, awayMs, leaveMs, checkMs } = o
const file = (n) => path.join(dir, n)
const OUT = file('out.jsonl')
fs.writeFileSync(OUT, '', { mode: 0o600 })

/** 에이전트가 낸 마지막 줄 · 앱에 한 번이라도 보낸 마지막 줄 · 앱이 처리한 마지막 줄 */
let last = 0, sent = 0, acked = 0
/** 답이 없는 에이전트의 요청: 번호 → {n, l} */
const open = new Map()
/** 에이전트에 넘긴 지시의 uuid와 요청의 번호(ACP, j:번호) (마지막 200개): 앱이 넘긴 줄 모르고 꺼졌어도 두 번 보내지 않게 */
const took = []
let gone = false, client = null, exit = null, awaySince = Date.now(), left = false, busyAt = Date.now(), base = new Set()

const agent = spawn(o.command, o.args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], detached: true })
agent.on('error', (e) => { say({ err: `${e.message}\n` }); done({ code: 127, signal: null }) })
agent.on('close', (code, signal) => done({ code, signal }))
agent.stdin.on('error', () => {})

const say = (m) => { if (client && !client.destroyed) client.write(`${JSON.stringify(m)}\n`) }

/** 줄마다 부른다. 여러 바이트 글자가 조각 사이에서 갈라지지 않게 Buffer로 모은다 */
function lines(stream, on) {
  let parts = []
  stream.on('data', (d) => {
    let from = 0
    for (let i = d.indexOf(10); i >= 0; i = d.indexOf(10, from)) { parts.push(d.subarray(from, i)); on(Buffer.concat(parts).toString('utf8')); parts = []; from = i + 1 }
    if (from < d.length) parts.push(d.subarray(from))
  })
  stream.on('end', () => { if (parts.length) { on(Buffer.concat(parts).toString('utf8')); parts = [] } })
}
const json = (l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' ? v : {} } catch { return {} } }

lines(agent.stdout, (l) => {
  if (!l || gone) return // 폴더를 지운 뒤에 온 줄은 적을 곳이 없다
  const n = ++last, m = json(l)
  busyAt = Date.now()
  // Claude: control_request와 그 취소 · ACP(JSON-RPC): method와 id가 함께 있는 줄
  if (m.type === 'control_request') open.set(`c:${m.request_id}`, { n, l })
  else if (m.type === 'control_cancel_request') open.delete(`c:${m.request_id}`)
  else if (m.method && m.id !== undefined) open.set(`j:${JSON.stringify(m.id)}`, { n, l })
  fs.appendFileSync(OUT, `${JSON.stringify({ n, l })}\n`)
  if (client) { say({ n, l }); sent = n }
})
let tail = ''
agent.stderr.setEncoding('utf8').on('data', (d) => { tail = (tail + d).slice(-8192); say({ err: d }) })

function input(l) {
  const m = json(l)
  if (m.type === 'control_response') open.delete(`c:${m.response?.request_id}`)
  else if (m.id !== undefined && !m.method) open.delete(`j:${JSON.stringify(m.id)}`)
  const sentId = m.type === 'user' ? m.uuid : m.method && m.id !== undefined ? `j:${JSON.stringify(m.id)}` : undefined
  if (sentId) { took.push(sentId); if (took.length > 200) took.shift() }
  if (!exit) agent.stdin.write(`${l}\n`)
}

function ack(n) {
  if (!(n > acked)) return
  acked = Math.min(n, last)
  // 모두 처리했으면 비운다. 하나라도 남았으면 그대로 둔다: 붙을 때 번호로 거른다
  if (acked === last) fs.truncateSync(OUT, 0)
  if (exit && acked === last) bye()
}

function done(x) {
  if (exit) return
  exit = x
  say({ exit })
  if (client && acked === last) setTimeout(bye, 200)
}

const hit = (pid, signal) => { try { process.kill(pid, signal); return true } catch { return false } }
/** 에이전트의 묶음에 보낸다. 강제로 끌 때는 그 아래의 프로세스까지: 에이전트는 명령을 다른 묶음에서 띄우기도 한다 */
function kill(signal) {
  if (exit || !agent.pid) return
  const all = signal === 'SIGKILL' ? belowNow() : []
  if (!hit(-agent.pid, signal)) hit(agent.pid, signal)
  for (const p of all) hit(p, signal)
}

function bye() {
  if (gone) return
  gone = true
  kill('SIGKILL')
  server.close()
  client?.end()
  fs.rmSync(dir, { recursive: true, force: true })
  setTimeout(() => process.exit(0), 100)
}

/** 대화를 닫는다: 에이전트가 제 하위 프로세스를 정리할 틈을 주고, 남은 것은 강제로 끈다 */
function quit() {
  if (exit) { bye(); return }
  // 에이전트가 제 명령을 끄지 않고 먼저 끝나면 그 명령은 떨어져 나간다: 지금 아래에 있는 것을 적어 두고 함께 끈다
  const kids = belowNow()
  process.once('exit', () => kids.forEach((p) => hit(p, 'SIGKILL')))
  kill('SIGTERM')
  setTimeout(bye, 2000)
  agent.once('close', () => setTimeout(bye, 100))
}

const same = (a) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(key); return x.length === y.length && timingSafeEqual(x, y) }

const server = net.createServer((s) => {
  let ok = false
  s.on('error', () => {})
  const late = setTimeout(() => { if (!ok) s.destroy() }, 5000)
  lines(s, (l) => {
    const m = json(l)
    if (!ok) {
      if (!same(m.key)) { s.destroy(); return }
      ok = true
      clearTimeout(late)
      if (client && client !== s) { const old = client; say({ taken: true }); old.end(); setTimeout(() => old.destroy(), 1000).unref() } // 새로 붙은 앱이 맡는다: 앱이 둘 붙어 답이 갈리지 않게
      client = s
      left = false
      const from = Math.max(Number(m.from) || 0, acked)
      say({ hello: { v: V, pid: agent.pid, last, sent, open: [...open.values()], took, tail, ...(exit && { exit }) } })
      for (const row of fs.readFileSync(OUT, 'utf8').split('\n')) if (row) { const r = JSON.parse(row); if (r.n > from) say(r) }
      sent = last
      if (exit) { say({ exit }); if (acked === last) setTimeout(bye, 200) }
      return
    }
    if (typeof m.in === 'string') input(m.in)
    else if (typeof m.ack === 'number') ack(m.ack)
    else if (m.end) agent.stdin.end()
    else if (m.kill) kill(m.kill === 'SIGKILL' ? 'SIGKILL' : 'SIGTERM')
    else if (m.base) void below().then((all) => { if (all) base = new Set(all) })
    else if (m.leave) left = true
    else if (m.quit) quit()
  })
  s.on('close', () => { clearTimeout(late); if (client === s) { client = null; awaySince = Date.now() } })
})
fs.rmSync(sock, { force: true })
server.listen(sock, () => {
  fs.chmodSync(sock, 0o600)
  // 앱이 백그라운드 실행기를 찾고, 백그라운드 실행기가 갑자기 꺼졌을 때 남은 에이전트를 끄는 데 쓰는 값. 열쇠는 앱이 따로 둔다
  fs.writeFileSync(file('keeper.json'), JSON.stringify({ v: V, keeper: process.pid, agent: agent.pid, born: born(agent.pid) }), { mode: 0o600 })
})

/** 프로세스가 태어난 때: 번호가 다른 프로그램에 다시 쓰였는지 앱이 가린다 */
function born(pid) { try { return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { env: { PATH: process.env.PATH, LC_ALL: 'C', TZ: 'UTC' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }

/** ps의 「번호 · 부모」 줄에서 에이전트 아래의 프로세스를 (손자까지) */
function under(out) {
  const kids = new Map(), all = [], todo = [agent.pid]
  for (const r of out.split('\n')) { const [p, q] = r.trim().split(/\s+/).map(Number); if (p) kids.set(q, [...(kids.get(q) ?? []), p]) }
  while (todo.length) for (const p of kids.get(todo.pop()) ?? []) { all.push(p); todo.push(p) }
  return all
}
const PS = ['-axo', 'pid=,ppid='], PS_OPTS = { encoding: 'utf8', maxBuffer: 8 << 20 }
/** 에이전트 아래에서 도는 프로세스. ps가 실패하면 undefined: 모르면 계산이 도는 것으로 본다. ps 자신은 백그라운드 실행기의 자식이라 들지 않는다 */
const below = () => new Promise((ok) => execFile('ps', PS, PS_OPTS, (e, out) => ok(e ? undefined : under(out))))
function belowNow() { try { return under(execFileSync('ps', PS, PS_OPTS)) } catch { return [] } }

// 앱이 없는 동안만 본다. 계산이 돌면 시계를 처음으로 돌린다
setInterval(async () => {
  if (client) return
  if (!exit && ((await below()) ?? [-1]).some((p) => !base.has(p))) { awaySince = busyAt = Date.now(); return }
  if (client) return
  const now = Date.now()
  // 앱을 끝냈으면(leave) 계산이 끝나고 에이전트가 조용해진 뒤 바로, 아니면 awayMs 뒤에
  if (left ? now - Math.max(awaySince, busyAt) >= leaveMs : now - awaySince >= awayMs) bye()
}, checkMs).unref?.()

for (const s of ['SIGTERM', 'SIGINT']) process.on(s, bye)
process.on('SIGHUP', () => {})
