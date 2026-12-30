// 백그라운드 실행기와 다시 붙기 (명세 162): 가짜 에이전트(줄을 주고받는 작은 node 프로그램)를 진짜 백그라운드 실행기 아래에서 띄운다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attachKeeper, type Exit, type Keeper, KEEPER_TIMES, keeperFits, KeeperGone, openKeeper, sweepKeepers } from './agentKeeper.js'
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
  else if (m.err) { process.stderr.write(m.err); process.exit(3) }
  else out({ got: m })
}).on('close', () => process.env.STUBBORN || process.exit(0))
setInterval(() => {}, 1000)
`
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

  const open = (env: Record<string, string> = {}, times = KEEPER_TIMES) => openKeeper(root, { command: process.execPath, args: [bin], cwd: tmp, env: { ...process.env, ...env } }, times)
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

  it('열쇠가 다르면 붙지 못한다', async () => {
    const k = await open()
    fs.writeFileSync(path.join(root, k.id, 'key'), 'wrong')
    await expect(attachKeeper(root, k.id, 0)).rejects.toThrow(KeeperGone)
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
