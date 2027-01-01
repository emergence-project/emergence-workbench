// 앱이 꺼졌다 켜져도 Codex · Gemini · Grok 대화가 끊기지 않는다 (명세 162): agentChatsKeeper.test.ts와 같은 것을 가짜 ACP 에이전트로 본다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import { FAKE_ACP } from './acpKeeperTestkit.js'
import { fileURLToPath } from 'node:url'
import { ATTACH_TIMES, sweepKeepers } from './agentKeeper.js'
import { customSpec } from './agentKinds.js'
import { registerChatMcp } from './agentMcpHttp.js'

/** 새로 띄울 백그라운드 실행기 (비우면 지금 것) */
const keeperScript = vi.hoisted(() => ({ at: undefined as string | undefined }))
vi.mock('./agentKeeper.js', async (real) => {
  const m = await real<typeof import('./agentKeeper.js')>()
  return { ...m, openKeeper: (root: string, make: Parameters<typeof m.openKeeper>[1]) => m.openKeeper(root, make, undefined, keeperScript.at) }
})

const { ProposeCardChats } = await import('./agentProposeCard.js')

describe.skipIf(process.platform === 'win32').each(['codex', 'gemini', 'grok'] as const)('앱이 다시 켜져도 도는 %s 대화 (명세 162)', (kind) => {
  let tmp = '', root = '', bin = '', guide = 'guide 1', port = 0
  const agent = kind === 'grok' ? 'x-Grok' as const : kind
  const open: { c: InstanceType<typeof ProposeCardChats>; app: FastifyInstance }[] = []
  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ka-'))); root = path.join(tmp, 'k'); bin = path.join(tmp, 'fake')
    fs.writeFileSync(bin, FAKE_ACP, { mode: 0o755 })
    vi.stubEnv('FAKE_KIND', kind); vi.stubEnv('FAKE_LOG', path.join(tmp, 'log')); vi.stubEnv('NO_PROXY', '127.0.0.1')
  })
  afterEach(async () => { for (const x of open.splice(0)) await off(x); sweepKeepers(root, new Set()); guide = 'guide 1'; port = 0; fs.rmSync(path.join(tmp, 'log'), { force: true }) })
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })

  let n = 0
  const place = () => { const dir = path.join(tmp, `w${++n}`), repo = path.join(dir, 'repo'); fs.mkdirSync(repo, { recursive: true }); return { dir: path.join(dir, 'chats'), repo } }
  const off = async (x: { c: App['c']; app: FastifyInstance }) => { x.c.stopAll(); await x.app.close() }
  /** 앱을 한 번 켠다: 앱 도구의 입구도 같은 포트로 */
  const boot = async (p: { dir: string; repo: string }) => {
    const app = Fastify(), mcp = registerChatMcp(app, () => { const s = new McpServer({ name: 'app', version: '0' }); s.registerTool('overview', { description: 'x' }, async () => ({ content: [{ type: 'text', text: 'app-done' }] })); return s })
    await app.listen({ port, host: '127.0.0.1' })
    const a = app.server.address(); if (a && typeof a === 'object') port = a.port
    const run = acpAgentRunner(customSpec({ id: 'x-Grok', name: kind, command: bin, args: ['stdio'] }), mcp)
    const own = kind === 'grok' ? run : acpAgentRunner({ ...customSpec({ id: 'x-Fake', name: kind, command: bin, args: ['stdio'] }), id: kind }, mcp)
    const c = new ProposeCardChats({ dir: p.dir, runner: own, others: { codex: own, gemini: own }, otherFor: () => own, limit: 3, project: () => ({ repo: p.repo, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, guide: () => guide, keeper: { root, on: () => true, quits: () => false } })
    const x = { c, app }
    open.push(x)
    return x
  }
  type App = Awaited<ReturnType<typeof boot>>
  type C = App['c']
  const file = (p: { dir: string }, id: string) => JSON.parse(fs.readFileSync(path.join(p.dir, `${id}.json`), 'utf8')) as Chat & { keep?: { id: string } }
  const wait = (f: () => unknown) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: 15_000, interval: 30 })
  const has = (f: string) => fs.existsSync(f)
  const read = (f: string) => (has(f) ? fs.readFileSync(f, 'utf8') : '')
  const card = (c: C, id: string) => c.get(id).items.find((x): x is Extract<ChatItem, { kind: 'ask' }> => x.kind === 'ask' && !x.answer)
  const texts = (c: C, id: string) => c.get(id).items.flatMap((x) => (x.kind === 'text' ? [x.text] : []))
  const kinds = (c: C, id: string, k: ChatItem['kind']) => c.get(id).items.filter((x) => x.kind === k)
  const prompts = () => read(path.join(tmp, 'log')).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { prompt?: string; open?: string }).flatMap((x) => x.prompt ?? [])
  const create = (c: C, text: string) => c.create({ rid: 'p', text, scope: { kind: 'project' }, write: 'notes', mode: 'ask', model: 'default', effort: 'medium', agent } as Parameters<C['create']>[0]).id
  const start = async (c: C, text: string, allow = true) => {
    const id = create(c, text)
    await wait(() => card(c, id))
    if (allow) c.answer(id, card(c, id)!.id, 'allow')
    return id
  }
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const live = (c: C, id: string) => (c as unknown as { sessions: Map<string, { left?: true; keeper?: { leave(): void } }> }).sessions.get(id)
  /** 갑자기 꺼짐: 닫기의 정리 없이 소켓만 끊긴다. file = 대화 파일을 이 때의 것으로 */
  const crash = async (x: App, p: { dir: string }, id: string, old?: Buffer) => {
    const at = path.join(p.dir, `${id}.json`), was = old ?? fs.readFileSync(at)
    live(x.c, id)!.keeper!.leave()
    await x.app.close()
    fs.writeFileSync(at, was)
  }

  it('명령이 도는 중에 꺼졌다 켜져도 한 번만 돌고, 이어 갔다는 말 없이 차례가 끝난다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(500)
    await off(a)
    expect(file(p, id)).toMatchObject({ state: 'running', live: true, keep: { id: expect.any(String) as string } })
    await wait(() => has(path.join(p.repo, 'ran.txt')))
    const b = await boot(p)
    expect(b.c.reattach()).toBe(1)
    expect(b.c.resumeRestarted()).toBe(0)
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done'])
    expect([kinds(b.c, id, 'user').length, kinds(b.c, id, 'error'), kinds(b.c, id, 'result').length, kinds(b.c, id, 'step').length]).toEqual([1, [], 1, 1])
    expect(kinds(b.c, id, 'step').every((x) => x.kind === 'step' && x.done)).toBe(true)
    expect(read(path.join(p.repo, 'ran.txt'))).toBe('x\n')
    b.c.send(id, { text: 'hello again' })
    await wait(() => kinds(b.c, id, 'result').length === 2)
    expect(prompts()).toEqual(['SLOW', 'hello again'])
  }, 40_000)

  it('갑자기 꺼져 대화 파일이 조금 전의 것이어도 글과 결과를 한 번씩만 받는다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    const old = fs.readFileSync(path.join(p.dir, `${id}.json`))
    await pause(500)
    await crash(a, p, id, old)
    await wait(() => has(path.join(p.repo, 'ran.txt')))
    await pause(300)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done'])
    expect([kinds(b.c, id, 'result').length, prompts()]).toEqual([1, ['SLOW']])
  }, 40_000)

  it('허락 카드를 띄운 채 꺼지면 같은 카드에 답해 이어 간다. 꺼진 동안에는 돌지 않는다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'CARD', false), was = card(a.c, id)!.id
    await crash(a, p, id)
    await pause(300)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => (b.c as unknown as { asks: Map<string, unknown> }).asks.has(was))
    expect(has(path.join(p.repo, 'card.txt'))).toBe(false)
    b.c.answer(id, was, 'allow')
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW card-done'])
    expect([kinds(b.c, id, 'ask').length, kinds(b.c, id, 'step').length]).toEqual([1, 1])
  }, 40_000)

  it('꺼지기 전에 보낸 말과 다시 켜진 뒤 보낸 말을 잃지도 두 번 읽지도 않는다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    a.c.send(id, { text: 'before' })
    await pause(200)
    await off(a)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => live(b.c, id)?.keeper)
    await pause(200)
    b.c.send(id, { text: 'after' })
    const all = () => [...texts(b.c, id), ...prompts()].join(' | ')
    await wait(() => b.c.get(id).state === 'idle' && all().includes('after'))
    if (kind === 'gemini') expect(prompts().slice(1).join('\n').match(/before|after/g)).toEqual(['before', 'after'])
    else { expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done + before + after']); expect(prompts()).toEqual(['SLOW']) }
    expect(kinds(b.c, id, 'error')).toEqual([])
  }, 40_000)

  it('다시 켜진 앱에서 도는 명령을 「멈춤」으로 끊고, 읽지 않은 말을 돌려받고, 새 지시로 이어 간다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    a.c.send(id, { text: 'before' })
    await pause(200)
    await off(a)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => live(b.c, id)?.keeper)
    await pause(300)
    b.c.stop(id, 'user')
    await wait(() => b.c.get(id).state === 'stopped')
    await pause(3300)
    expect(b.c.get(id).state).toBe('stopped')
    expect(has(path.join(p.repo, 'ran.txt'))).toBe(false)
    b.c.send(id, { text: 'hello after stop' })
    await wait(() => b.c.get(id).state === 'idle')
    expect(prompts().slice(1).join('\n').match(/before|hello after stop/g)).toEqual(['before', 'hello after stop'])
    expect(kinds(b.c, id, 'error')).toEqual([])
  }, 40_000)

  it('앱 도구를 부르던 중에 꺼져도 멈춰 있지 않고, 다시 켜진 앱의 도구를 같은 주소로 부른다. 열쇠는 대화 파일에 없다', async () => {
    const p = place(), a = await boot(p), id = create(a.c, 'APPTOOL')
    await wait(() => kinds(a.c, id, 'step').length)
    const key = read(path.join(root, file(p, id).keep!.id, 'mcp'))
    expect(key).toMatch(/^[0-9a-f]{48}$/)
    await off(a)
    expect(read(path.join(p.dir, `${id}.json`))).not.toContain(key)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id).join()).toContain('app-done')
  }, 40_000)

  it('에이전트를 잃었으면 같은 세션을 새로 열어 이어 간다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    await off(a)
    process.kill((JSON.parse(read(path.join(root, file(p, id).keep!.id, 'keeper.json'))) as { keeper: number }).keeper, 'SIGKILL')
    const b = await boot(p)
    b.c.reattach()
    await wait(() => kinds(b.c, id, 'error').length)
    b.c.resumeRestarted()
    await wait(() => b.c.get(id).items.some((x) => x.kind === 'user' && x.resumed))
    await wait(() => prompts().length === 2)
    expect(read(path.join(tmp, 'log'))).toContain('session/load')
  }, 40_000)

  const keeperOf = (k: string) => JSON.parse(read(path.join(root, k, 'keeper.json'))) as { v: number; keeper: number }
  const notices = (c: C, id: string) => c.get(id).items.flatMap((x) => (x.kind === 'notice' ? [x.text] : []))
  /** 차례가 도는 중에 앱을 끄고, 실행기를 얼려 답하지 않게 한 뒤 다시 켠다 */
  const frozen = async (then: (x: { p: ReturnType<typeof place>; b: App; id: string; keep: string; thaw(): void }) => Promise<void>) => {
    const times = { ...ATTACH_TIMES }, p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    await off(a)
    const keep = file(p, id).keep!.id, pid = keeperOf(keep).keeper, thaw = () => { try { process.kill(pid, 'SIGCONT') } catch { /* 이미 끝남 */ } }
    Object.assign(ATTACH_TIMES, { answerMs: 300, retryMs: 300 })
    process.kill(pid, 'SIGSTOP')
    try {
      const b = await boot(p)
      expect(b.c.reattach()).toBe(1)
      expect(b.c.resumeRestarted()).toBe(0)
      await wait(() => notices(b.c, id).some((x) => x.includes('다시 잇는 중')))
      await then({ p, b, id, keep, thaw })
    } finally { thaw(); Object.assign(ATTACH_TIMES, times) }
  }

  it('살아 있는 실행기가 늦게 답하면 끄지 않고 기다렸다 붙고, 그동안 보낸 말은 한 번만 간다', () => frozen(async ({ p, b, id, keep, thaw }) => {
    b.c.send(id, { text: 'after' })
    expect(kinds(b.c, id, 'user').at(-1)).toMatchObject({ queued: true })
    await pause(1000) // 여러 번 붙어 보아도 끄지 않는다
    expect(has(path.join(root, keep))).toBe(true)
    thaw()
    const all = () => [...texts(b.c, id), ...prompts()].join(' | ')
    await wait(() => b.c.get(id).state === 'idle' && all().includes('after'))
    expect(all().match(/after/g)).toHaveLength(1)
    expect(all().match(/slow-done/g)).toHaveLength(1)
    expect(read(path.join(p.repo, 'ran.txt'))).toBe('x\n')
    expect(file(p, id).keep?.id).toBe(keep) // 같은 에이전트다
    expect(read(path.join(tmp, 'log'))).not.toContain('session/load')
    expect(notices(b.c, id)).toEqual(['답이 늦던 에이전트에 다시 이었습니다'])
    expect(kinds(b.c, id, 'error')).toEqual([])
  }), 40_000)

  it('살아 있는 실행기를 기다리는 동안 「멈춤」은 바로 듣고 에이전트까지 끈다', () => frozen(async ({ b, id, keep }) => {
    b.c.stop(id, 'user')
    await vi.waitFor(() => { expect(b.c.get(id).state).toBe('stopped') }, { timeout: 3000 })
    await wait(() => !has(path.join(root, keep)))
    b.c.send(id, { text: 'hello after stop' })
    await wait(() => b.c.get(id).state === 'idle')
    expect(prompts().at(-1)).toContain('hello after stop')
    expect(kinds(b.c, id, 'error')).toEqual([])
  }), 40_000)

  it('통신 버전이 옛것인 실행기에도 붙어 차례를 마치고, 끝난 뒤 새 버전으로 연다', async () => {
    keeperScript.at = fileURLToPath(new URL('../../../fixtures/keeper/keeper-v1.mjs', import.meta.url))
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW').finally(() => { keeperScript.at = undefined })
    await pause(300)
    await off(a)
    const old = file(p, id).keep!.id, { v } = keeperOf(old), b = await boot(p)
    expect(v).toBe(1)
    expect(b.c.reattach()).toBe(1)
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done'])
    expect(read(path.join(p.repo, 'ran.txt'))).toBe('x\n')
    await wait(() => !has(path.join(root, old)))
    b.c.send(id, { text: 'hello again' })
    await wait(() => kinds(b.c, id, 'result').length === 2)
    expect(keeperOf(file(p, id).keep!.id).v).toBeGreaterThan(1)
    expect(prompts().filter((x) => x.includes('SLOW'))).toHaveLength(1)
    expect(kinds(b.c, id, 'error')).toEqual([])
  }, 40_000)

  it('지침만 바뀌었으면 차례를 마친 뒤 닫는다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    await off(a)
    const old = file(p, id).keep!.id
    guide = 'guide 2'
    const b = await boot(p)
    b.c.reattach()
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done'])
    await wait(() => !has(path.join(root, old)))
  }, 40_000)

  it('명령 둘을 나란히 부른 채 벽이 달라졌으면, 도는 명령이 끝난 뒤에 닫고 허락을 기다리는 카드를 남긴다', async () => {
    const p = place(), a = await boot(p), id = create(a.c, 'PAIR')
    // 둘의 물음은 어느 것이 먼저 올지 정해져 있지 않다
    const first = () => a.c.get(id).items.find((x) => x.kind === 'ask' && x.summary.includes('ran.txt'))
    await wait(() => kinds(a.c, id, 'ask').length === 2)
    a.c.answer(id, (first() as { id: string }).id, 'allow')
    await pause(300)
    await off(a)
    const old = file(p, id).keep!.id, f = file(p, id) as unknown as { keep: { shape: { rules: number } } }
    f.keep.shape.rules = 0
    fs.writeFileSync(path.join(p.dir, `${id}.json`), JSON.stringify(f))
    const b = await boot(p)
    b.c.reattach()
    b.c.resumeRestarted()
    await wait(() => !has(path.join(root, old)))
    expect(read(path.join(p.repo, 'ran.txt'))).toBe('x\n')
    expect(has(path.join(p.repo, 'second.txt'))).toBe(false)
    expect(card(b.c, id)?.summary).toContain('second.txt')
    expect(kinds(b.c, id, 'result')).toEqual([])
  }, 40_000)

  it('꺼진 사이에 새 명령이 시작되었으면, 벽이 달라졌어도 그 명령이 끝난 뒤에 닫는다', async () => {
    const p = place(), a = await boot(p), id = create(a.c, 'CHAIN')
    await wait(() => kinds(a.c, id, 'step').length === 1)
    await off(a)
    await wait(() => has(path.join(p.repo, 'first.txt')))
    await pause(500)
    const old = file(p, id).keep!.id, f = file(p, id) as unknown as { keep: { shape: { rules: number } } }
    f.keep.shape.rules = 0
    fs.writeFileSync(path.join(p.dir, `${id}.json`), JSON.stringify(f))
    const b = await boot(p)
    b.c.reattach()
    await wait(() => !has(path.join(root, old)))
    expect(read(path.join(p.repo, 'late.txt'))).toBe('x\n')
  }, 40_000)

  it('한 줄의 글과 결과 사이에 꺼져도 글이 두 번 보이지 않는다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW', false), at = path.join(p.dir, `${id}.json`)
    const c = a.c as unknown as { write(x: Chat, strict?: boolean): void }, write = c.write.bind(a.c)
    let old: Buffer | undefined
    c.write = (x, strict) => { write(x, strict); if (!old && texts(a.c, id).length === 2 && !kinds(a.c, id, 'result').length) { old = fs.readFileSync(at); live(a.c, id)!.keeper!.leave() } }
    a.c.answer(id, card(a.c, id)!.id, 'allow')
    await wait(() => old)
    await a.app.close()
    fs.writeFileSync(at, old!)
    const b = await boot(p)
    b.c.reattach()
    await wait(() => b.c.get(id).state === 'idle')
    expect(texts(b.c, id)).toEqual(['start ', 'SAW slow-done'])
    expect([kinds(b.c, id, 'result').length, prompts()]).toEqual([1, ['SLOW']])
  }, 40_000)

  it('첫 지시를 받은 에이전트가 아직 말이 없을 때 꺼져도 지시를 다시 보내지 않는다', async () => {
    const p = place(), a = await boot(p), id = create(a.c, 'QUIET')
    await wait(() => prompts().length === 1)
    await off(a)
    const b = await boot(p)
    expect(b.c.reattach()).toBe(1)
    await wait(() => b.c.get(id).state === 'idle')
    expect([texts(b.c, id), prompts()]).toEqual([['start SAW '], ['QUIET']])
  }, 40_000)

  it('앱 도구의 열쇠를 잃었으면 빈 주소를 열지 않고, 차례를 마친 뒤 새로 연다', async () => {
    const p = place(), a = await boot(p), id = await start(a.c, 'SLOW')
    await pause(300)
    await off(a)
    const old = file(p, id).keep!.id
    fs.rmSync(path.join(root, old, 'mcp'))
    const b = await boot(p)
    b.c.reattach()
    await wait(() => live(b.c, id)?.keeper)
    const r = await fetch(`http://127.0.0.1:${port}/api/agent-mcp/`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' })
    expect(r.status).toBe(404)
    await wait(() => b.c.get(id).state === 'idle')
    await wait(() => !has(path.join(root, old)))
  }, 40_000)

  it('쉬는 대화를 닫으면 백그라운드 실행기와 에이전트가 남지 않는다', async () => {
    const p = place(), a = await boot(p), id = create(a.c, 'hello')
    await wait(() => a.c.get(id).state === 'idle')
    const old = file(p, id).keep!.id, { agent: pid } = JSON.parse(read(path.join(root, old, 'keeper.json'))) as { agent: number }
    ;(a.c as unknown as { aborts: Map<string, AbortController> }).aborts.get(id)?.abort()
    await wait(() => !has(path.join(root, old)))
    await wait(() => { try { process.kill(pid, 0); return false } catch { return true } })
  }, 40_000)
})
