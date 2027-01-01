// 백그라운드 실행기와 다시 붙기 (명세 162): 가짜 에이전트(줄을 주고받는 작은 node 프로그램)를 진짜 백그라운드 실행기 아래에서 띄운다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileURLToPath } from 'node:url'
import { attachKeeper, type Exit, type Keeper, KEEPER_SWITCH, KEEPER_TIMES, keeperFits, KeeperGone, keeperOn, keeperPick, openKeeper, pickKeeper, sweepKeepers } from './agentKeeper.js'
import { CUT_CALL, leftover } from './agentKeeperClaude.js'

// say = 그대로 적는다, calc = 다른 묶음에서 뒤로 돌며 파일에 적는 계산, 나머지 JSON은 받은 대로 돌려준다
const AGENT = `
import { spawn } from 'node:child_process'
import readline from 'node:readline'
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
out({ type: 'ready', token: process.env.TOKEN })
if (process.env.STUBBORN) process.on('SIGTERM', () => {})
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l)
  if (m.say) setTimeout(() => m.say.forEach(out), m.after ?? 0)
  else if (m.calc) spawn(process.execPath, ['-e', "const fs=require('fs');let n=0;const t=setInterval(()=>{fs.writeFileSync(process.argv[1],String(++n));if(n>=+process.argv[2])clearInterval(t)},50)", m.calc, String(m.n)], { detached: true, stdio: 'ignore' })
  else if (m.flood) for (let i = 0; i < m.flood; i++) out({ i, pad: 'x'.repeat(1000) })
  else if (m.err) { process.stderr.write(m.err); process.exit(3) }
  else out({ got: m })
}).on('close', () => process.env.STUBBORN || process.exit(0))
setInterval(() => {}, 1000)
`
/** 통신 버전 1의 백그라운드 실행기 (#2236에서 낸 그대로, 고치지 않는다): 새 앱이 옛것에 붙는지 본다 */
const KEEPER_V1 = fileURLToPath(new URL('../../../fixtures/keeper/keeper-v1.mjs', import.meta.url))
const wait = (f: () => unknown, ms = 8000) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: ms, interval: 20 })
const alive = (pid: number | undefined) => { try { process.kill(pid!, 0); return !/^Z/.test(fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]! : '') } catch { return false } }

describe.skipIf(process.platform === 'win32')('백그라운드 실행기 (명세 162)', () => {
  let tmp = '', root = '', bin = ''
  const quick = { awayMs: 300, leaveMs: 100, checkMs: 50 }
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kp-'))
    root = path.join(tmp, 'k'); bin = path.join(tmp, 'agent.mjs')
    fs.writeFileSync(bin, AGENT)
  })
  afterEach(() => { sweepKeepers(root, new Set()); fs.rmSync(tmp, { recursive: true, force: true }) })

  const open = (env: Record<string, string> = {}, times: Partial<typeof KEEPER_TIMES> = KEEPER_TIMES) => openKeeper(root, { command: process.execPath, args: [bin], cwd: tmp, env: { ...process.env, ...env } }, times)
  const hear = (k: Keeper) => {
    const got: { n: number; m: Record<string, unknown> }[] = [], ends: Exit[] = []
    k.listen({ line: (n, l) => got.push({ n, m: JSON.parse(l) as Record<string, unknown> }), exit: (x) => ends.push(x) })
    return { got, ends }
  }
  const say = (k: Keeper, say: object[], after = 0) => k.input(JSON.stringify({ say, after }))

  it('앱이 떨어진 동안 나온 줄을 다시 붙은 앱이 한 번씩 받는다', async () => {
    const a = await open(), one = hear(a)
    say(a, [{ a: 1 }, { a: '한글' }])
    await wait(() => one.got.length === 3)
    a.ack(2)
    say(a, [{ a: 3 }], 200)
    await new Promise((r) => setTimeout(r, 50))
    a.detach()
    await new Promise((r) => setTimeout(r, 400))
    const b = await attachKeeper(root, a.id, 2), two = hear(b)
    await wait(() => two.got.length === 2)
    expect(two.got).toEqual([{ n: 3, m: { a: '한글' } }, { n: 4, m: { a: 3 } }])
    expect(b.hello).toMatchObject({ sent: 3, last: 4, pid: a.hello.pid })
    expect(one.got).toHaveLength(3)
  })

  it('처리했다고 알린 출력은 디스크에서 지우고, 환경 변수는 파일에 남기지 않는다', async () => {
    const k = await open({ TOKEN: 'secret-token-value' }), h = hear(k)
    await wait(() => h.got.length === 1)
    const dir = path.join(root, k.id)
    for (const f of fs.readdirSync(dir)) if (f !== 'out.jsonl' && f !== 's') expect(fs.readFileSync(path.join(dir, f), 'utf8')).not.toContain('secret-token-value')
    for (const f of fs.readdirSync(dir)) expect(fs.statSync(path.join(dir, f)).mode & 0o077).toBe(0)
    expect(fs.statSync(dir).mode & 0o077).toBe(0)
    k.ack(1)
    await wait(() => fs.statSync(path.join(dir, 'out.jsonl')).size === 0)
  })

  it('다른 앱이 맡으면 앞의 앱은 떨어지기만 하고 에이전트를 끄지 않는다', async () => {
    const a = await open(), one = hear(a)
    const b = await attachKeeper(root, a.id, 0), two = hear(b)
    await wait(() => one.ends.length === 1)
    say(b, [{ still: 1 }])
    await wait(() => two.got.some((x) => x.m.still))
    expect(alive(b.hello.pid)).toBe(true)
  })

  it('답이 없는 요청만 기억한다 (Claude의 물음과 ACP의 요청)', async () => {
    const a = await open(), h = hear(a)
    say(a, [{ type: 'control_request', request_id: 'x' }, { type: 'control_request', request_id: 'y' }, { type: 'control_request', request_id: 'z' }, { type: 'control_cancel_request', request_id: 'z' }, { jsonrpc: '2.0', id: 0, method: 'session/request_permission' }, { jsonrpc: '2.0', id: 1, method: 'fs/read' }, { jsonrpc: '2.0', method: 'session/update' }])
    await wait(() => h.got.length === 8)
    a.input(JSON.stringify({ type: 'control_response', response: { request_id: 'x' } }))
    a.input(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }))
    await wait(() => h.got.length === 10)
    a.detach()
    const b = await attachKeeper(root, a.id, 10)
    expect(b.hello.open.map((x) => JSON.parse(x.l) as object)).toEqual([{ type: 'control_request', request_id: 'y' }, { jsonrpc: '2.0', id: 0, method: 'session/request_permission' }])
  })

  it.each([
    ['모르는 통신 버전', 'version', (_: string) => {}],
    ['맞지 않는 열쇠', 'key', (dir: string) => fs.writeFileSync(path.join(dir, 'key'), 'wrong')],
    ['말없이 끊는 옛 버전의 맞지 않는 열쇠', 'key', (dir: string) => fs.writeFileSync(path.join(dir, 'key'), 'wrong')],
    ['없는 열쇠 파일', 'files', (dir: string) => fs.rmSync(path.join(dir, 'key'))],
    ['없는 소켓', 'files', (dir: string) => fs.rmSync(path.join(dir, 's'))],
  ] as const)('기다려도 풀리지 않으면(%s) 까닭을 한 번 알리고 다시 해 보지 않는다. 계산은 두고, 꺼지면 던진다', async (name, why, spoil) => {
    // 이 앱보다 새로운 실행기: 통신 버전만 올린 사본
    const next = path.join(tmp, 'keeper-next.mjs')
    fs.writeFileSync(next, fs.readFileSync(fileURLToPath(new URL('../keeper/keeper.mjs', import.meta.url)), 'utf8').replace('const V = 2\n', 'const V = 99\n'))
    const script = name.startsWith('말없이') ? KEEPER_V1 : undefined
    const k = await openKeeper(root, { command: process.execPath, args: [bin], cwd: tmp, env: { ...process.env } }, KEEPER_TIMES, script), waits: unknown[][] = []
    k.detach()
    const dir = path.join(root, k.id), stop = new AbortController()
    spoil(dir)
    let id = k.id
    if (why === 'version') {
      // 붙을 수 없어 openKeeper는 던지지만 실행기는 남는다
      await expect(openKeeper(root, { command: process.execPath, args: [bin], cwd: tmp, env: { ...process.env } }, KEEPER_TIMES, next)).rejects.toThrow(KeeperGone)
      id = fs.readdirSync(root).find((x) => x !== k.id)!
    }
    const at = JSON.parse(fs.readFileSync(path.join(root, id, 'keeper.json'), 'utf8')) as { keeper: number; agent: number }
    const b = attachKeeper(root, id, 0, { signal: stop.signal, onWait: (...x) => waits.push(x), answerMs: 2000, retryMs: 100 }), end = expect(b).rejects.toThrow(KeeperGone)
    await wait(() => waits.some((x) => x[1]))
    await new Promise((r) => setTimeout(r, 1000))
    expect(waits.filter((x) => x[1])).toEqual([[true, why]])
    expect(alive(at.keeper) && alive(at.agent)).toBe(true)
    process.kill(at.keeper, 'SIGKILL')
    await end
    await wait(() => !alive(at.agent) && !fs.existsSync(path.join(root, id)))
  })

  it('계산이 도는 동안에는 앱이 없어도 남고, 끝나면 시간이 지난 뒤 에이전트까지 꺼진다', async () => {
    const k = await open({}, quick), file = path.join(tmp, 'calc')
    hear(k)
    k.input(JSON.stringify({ calc: file, n: 30 }))
    await wait(() => fs.existsSync(file))
    k.detach()
    await wait(() => fs.readFileSync(file, 'utf8') === '30')
    await wait(() => !alive(k.hello.pid) && !fs.existsSync(path.join(root, k.id)))
  })

  it('연 뒤부터 있던 프로세스(커넥터)는 계산으로 세지 않는다', async () => {
    const k = await open({}, quick), file = path.join(tmp, 'calc')
    hear(k)
    k.input(JSON.stringify({ calc: file, n: 100_000 }))
    await wait(() => fs.existsSync(file))
    k.restBase()
    await new Promise((r) => setTimeout(r, 200))
    k.detach()
    await wait(() => !alive(k.hello.pid) && !fs.existsSync(path.join(root, k.id)))
  })

  it('닫으면 답하지 않는 에이전트와 다른 묶음의 계산까지 꺼진다', async () => {
    const k = await open({ STUBBORN: '1' }), file = path.join(tmp, 'calc')
    hear(k)
    k.input(JSON.stringify({ calc: file, n: 100_000 }))
    await wait(() => fs.existsSync(file))
    k.close()
    await wait(() => !alive(k.hello.pid) && !fs.existsSync(path.join(root, k.id)))
    const n = fs.readFileSync(file, 'utf8')
    await new Promise((r) => setTimeout(r, 200))
    expect(fs.readFileSync(file, 'utf8')).toBe(n)
  })

  it('백그라운드 실행기가 갑자기 꺼지면 남은 에이전트를 끄고, 다시 붙으려 하면 던진다', async () => {
    const k = await open({ STUBBORN: '1' }), h = hear(k)
    const { keeper } = JSON.parse(fs.readFileSync(path.join(root, k.id, 'keeper.json'), 'utf8')) as { keeper: number }
    process.kill(keeper, 'SIGKILL')
    await wait(() => h.ends.length === 1 && !alive(k.hello.pid))
    await expect(attachKeeper(root, k.id, 0)).rejects.toThrow(KeeperGone)

    const off = await open({ STUBBORN: '1' })
    const at = JSON.parse(fs.readFileSync(path.join(root, off.id, 'keeper.json'), 'utf8')) as { keeper: number }
    off.detach()
    process.kill(at.keeper, 'SIGKILL')
    await wait(() => !alive(at.keeper))
    await expect(attachKeeper(root, off.id, 0)).rejects.toThrow(KeeperGone)
    await wait(() => !alive(off.hello.pid))
  })

  it('앱이 없는 동안 끝난 에이전트의 마지막 줄과 끝남을 받는다', async () => {
    const a = await open()
    hear(a)
    a.input(JSON.stringify({ say: [{ last: true }] }))
    a.input(JSON.stringify({ err: 'boom' }))
    a.detach()
    await wait(() => !alive(a.hello.pid))
    const b = await attachKeeper(root, a.id, 0), h = hear(b)
    await wait(() => h.ends.length === 1)
    expect(h.ends[0]).toEqual({ code: 3, signal: null })
    expect(b.tail).toContain('boom')
  })

  it('대화가 가리키지 않는 백그라운드 실행기만 치운다', async () => {
    const a = await open(), b = await open()
    expect(sweepKeepers(root, new Set([a.id]))).toBe(1)
    await wait(() => !alive(b.hello.pid))
    expect(alive(a.hello.pid)).toBe(true)
  })

  const pidOf = (id: string) => (JSON.parse(fs.readFileSync(path.join(root, id, 'keeper.json'), 'utf8')) as { keeper: number }).keeper

  it('살아 있는 백그라운드 실행기가 늦게 답하면 계산을 끊지 않고 다시 붙는다', async () => {
    const a = await open(), file = path.join(tmp, 'calc'), pid = pidOf(a.id)
    hear(a)
    a.input(JSON.stringify({ calc: file, n: 40 }))
    await wait(() => fs.existsSync(file))
    a.detach()
    process.kill(pid, 'SIGSTOP')
    const waits: boolean[] = []
    try {
      const b = attachKeeper(root, a.id, 0, { onWait: (w) => waits.push(w), answerMs: 200, retryMs: 200 })
      await wait(() => waits.length === 1)
      process.kill(pid, 'SIGCONT')
      const k = await b, h = hear(k)
      expect(waits).toEqual([true, false])
      expect(alive(a.hello.pid)).toBe(true)
      await wait(() => fs.readFileSync(file, 'utf8') === '40')
      say(k, [{ after: 1 }])
      await wait(() => h.got.some((x) => x.m.after))
      expect(h.got.map((x) => x.n)).toEqual(h.got.map((_, i) => i + 1))
    } finally { try { process.kill(pid, 'SIGCONT') } catch { /* 이미 끝남 */ } }
  })

  it('다시 붙어 보는 사이 그만두면 바로 던지고, 백그라운드 실행기는 그대로 둔다', async () => {
    const a = await open(), stop = new AbortController()
    a.detach()
    process.kill(pidOf(a.id), 'SIGSTOP')
    try {
      const b = attachKeeper(root, a.id, 0, { signal: stop.signal, onWait: () => stop.abort(), answerMs: 100, retryMs: 60_000 })
      await expect(b).rejects.toThrow(KeeperGone)
      expect(alive(a.hello.pid)).toBe(true)
    } finally { process.kill(pidOf(a.id), 'SIGCONT') }
  })

  it('다시 붙어 보는 사이 백그라운드 실행기가 꺼지면 기다리지 않고 치우고 던진다', async () => {
    const a = await open({ STUBBORN: '1' }), pid = pidOf(a.id)
    a.detach()
    process.kill(pid, 'SIGSTOP')
    await expect(attachKeeper(root, a.id, 0, { onWait: (w) => { if (w) process.kill(pid, 'SIGKILL') }, answerMs: 100, retryMs: 60_000 })).rejects.toThrow(KeeperGone)
    await wait(() => !alive(a.hello.pid) && !fs.existsSync(path.join(root, a.id)))
  })

  /** 앱이 없는 동안 에이전트가 줄 n개(하나에 1KB)를 낸다 */
  const flood = (k: Keeper, n: number) => k.input(JSON.stringify({ flood: n }))
  const outOf = (id: string) => path.join(root, id, 'out.jsonl')
  const settled = async (f: string) => { let was = -1; await vi.waitFor(() => { const now = fs.statSync(f).size; const same = now === was; was = now; if (!same || !now) throw new Error('growing') }, { timeout: 8000, interval: 150 }) }

  it('앱이 없는 동안 쌓인 출력이 한도에 닿으면 에이전트가 기다리고, 앱이 붙으면 줄을 잃거나 두 번 받지 않고 이어 간다', async () => {
    const max = 300_000, a = await open({}, { ...KEEPER_TIMES, maxBytes: max }), one = hear(a)
    await wait(() => one.got.length === 1)
    flood(a, 3000)
    a.detach()
    await wait(() => fs.statSync(outOf(a.id)).size >= max)
    await settled(outOf(a.id))
    expect(fs.statSync(outOf(a.id)).size).toBeLessThan(max + 200_000)
    const b = await attachKeeper(root, a.id, 1)
    expect(b.hello.last).toBeLessThan(3001)
    const two = hear(b)
    await wait(() => two.got.length === 3000)
    expect(two.got.map((x) => x.n)).toEqual(Array.from({ length: 3000 }, (_, i) => i + 2))
    expect(two.got.map((x) => x.m.i)).toEqual(Array.from({ length: 3000 }, (_, i) => i))
  })

  it.skipIf(process.getuid?.() === 0)('출력을 디스크에 적지 못해도 꺼지지 않고, 적을 수 있게 되면 줄을 잃지 않고 이어 간다', async () => {
    const a = await open(), one = hear(a)
    await wait(() => one.got.length === 1)
    fs.chmodSync(outOf(a.id), 0o400)
    flood(a, 2000)
    a.detach()
    await new Promise((r) => setTimeout(r, 500))
    expect(alive(pidOf(a.id)) && alive(a.hello.pid)).toBe(true)
    const b = await attachKeeper(root, a.id, 1), two = hear(b)
    await wait(() => two.got.length > 0) // 적지 못한 줄도 붙은 앱에는 준다
    fs.chmodSync(outOf(a.id), 0o600)
    await wait(() => two.got.length === 2000)
    expect(two.got.map((x) => x.m.i)).toEqual(Array.from({ length: 2000 }, (_, i) => i))
  })

  it('통신 버전이 옛것인 백그라운드 실행기에도 붙어 줄을 받고, 옛것이라고 알린다', async () => {
    const a = await openKeeper(root, { command: process.execPath, args: [bin], cwd: tmp, env: { ...process.env } }, KEEPER_TIMES, KEEPER_V1)
    const one = hear(a), file = path.join(tmp, 'calc')
    expect([a.hello.v, a.old]).toEqual([1, true])
    a.input(JSON.stringify({ calc: file, n: 20 }))
    say(a, [{ a: 1 }])
    await wait(() => one.got.length === 2 && fs.existsSync(file))
    a.detach()
    const b = await attachKeeper(root, a.id, 1), two = hear(b)
    await wait(() => two.got.length === 1)
    expect([two.got[0]?.n, b.old]).toEqual([2, true])
    await wait(() => fs.readFileSync(file, 'utf8') === '20')
  })

  it('스위치: off는 끔, on과 빈 파일은 켬, 파일이 없으면 고른 적 없음', () => {
    const at = path.join(tmp, KEEPER_SWITCH)
    expect(keeperPick(tmp)).toBeUndefined()
    for (const [text, on] of [['', true], ['on\n', true], ['off\n', false]] as const) { fs.writeFileSync(at, text); expect(keeperPick(tmp)).toBe(on) }
    pickKeeper(tmp, true); expect([keeperPick(tmp), fs.readFileSync(at, 'utf8')]).toEqual([true, 'on\n'])
    pickKeeper(tmp, false); expect(keeperPick(tmp)).toBe(false)
    // 처음 값이 켬으로 바뀌어도 고른 「끔」은 지킨다
    expect([keeperOn(tmp, true), keeperOn(path.join(tmp, 'none'), true), keeperOn(path.join(tmp, 'none'), false)]).toEqual([false, true, false])
  })

  it('소켓 경로가 너무 길면 쓰지 않는다', () => {
    expect(keeperFits('/Users/someone-with-a-name/.config/research-workspace/keepers')).toBe(true)
    expect(keeperFits(`/${'x'.repeat(100)}`)).toBe(false)
  })
})

describe('Claude에 다시 붙을 때 남은 요청 (명세 162)', () => {
  const ask = (request: object) => JSON.stringify({ type: 'control_request', request_id: 'r', request })
  it('훅은 빈 답, 끊긴 앱 도구는 모른다는 오류, 허락은 다시 오니 버린다', () => {
    expect(leftover(ask({ subtype: 'hook_callback' }), false, true)).toEqual({ answer: JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: 'r', response: {} } }) })
    const call = ask({ subtype: 'mcp_message', message: { id: 7, method: 'tools/call' } }), r = leftover(call, true, true)
    expect(typeof r === 'object' && JSON.parse(r.answer)).toMatchObject({ response: { response: { mcp_response: { id: 7, error: { message: CUT_CALL } } } } })
    expect(leftover(call, false, true)).toBe('pass') // 꺼진 동안 처음 부른 것은 새 앱이 한다
    expect(leftover(ask({ subtype: 'can_use_tool' }), true, true)).toBe('drop')
    expect(leftover(call, true, false)).toBe('drop')
    expect(leftover(JSON.stringify({ type: 'control_response' }), true, false)).toBe('drop')
    expect(leftover(JSON.stringify({ type: 'assistant' }), true, false)).toBe('pass')
  })
})
