// 앱이 꺼졌다 켜져도 대화가 끊기지 않는다 (명세 162): 진짜 실행기와 Claude Code를 가짜 모델 서버에 붙이고, 대화 층째로 앱을 껐다 켠다
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { fileURLToPath } from 'node:url'
import { ATTACH_TIMES, KEEPER_TIMES, sweepKeepers } from './agentKeeper.js'
import { fakeModel } from './agentKeeperTestkit.js'

/** 새로 띄울 백그라운드 실행기 (비우면 지금 것) */
const keeperScript = vi.hoisted(() => ({ at: undefined as string | undefined }))
vi.mock('./agentKeeper.js', async (real) => {
  const m = await real<typeof import('./agentKeeper.js')>()
  return { ...m, openKeeper: (root: string, make: Parameters<typeof m.openKeeper>[1]) => m.openKeeper(root, make, undefined, keeperScript.at) }
})

vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
const rules = vi.hoisted(() => ({ more: [] as string[] }))
vi.mock('./agentSandbox.js', async (real) => ({ ...(await real<typeof import('./agentSandbox.js')>()), readRules: () => ['Read(//no-such)', ...rules.more], sandboxForRun: async () => undefined }))

// 실제 앱이 쓰는 클래스: 실행기를 감싸는 층(agentHandOver · agentCentralReview)까지 지난다
const { ProposeCardChats } = await import('./agentProposeCard.js')
const { claudeAgentRunner } = await import('./agentRunner.js')

describe.skipIf(process.platform === 'win32')('앱이 다시 켜져도 도는 대화 (명세 162)', () => {
  let tmp = '', root = '', guide = 'guide 1', on = true, quits = false, merges = 0
  const server = fakeModel(), open: InstanceType<typeof ProposeCardChats>[] = []
  beforeAll(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kr-'))); root = path.join(tmp, 'k')
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    vi.stubEnv('HOME', tmp); vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(tmp, 'claude')); vi.stubEnv('RW_CONFIG_DIR', path.join(tmp, 'config'))
    vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`); vi.stubEnv('ANTHROPIC_API_KEY', 'dummy')
    vi.stubEnv('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1'); vi.stubEnv('NO_PROXY', '127.0.0.1')
  })
  afterEach(() => { for (const c of open.splice(0)) c.stopAll(); sweepKeepers(root, new Set()); guide = 'guide 1'; on = true; quits = false; rules.more = []; merges = 0 })
  afterAll(() => { vi.unstubAllEnvs(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  let n = 0
  const place = () => { const dir = path.join(tmp, `w${++n}`), repo = path.join(dir, 'repo'); fs.mkdirSync(repo, { recursive: true }); return { dir: path.join(dir, 'chats'), repo } }
  /** 앱을 한 번 켠다 */
  const boot = (p: { dir: string; repo: string }, minutes?: number, limit = 3) => {
    const mcp = () => { const s = new McpServer({ name: 'app', version: '0' }); s.registerTool('merge', { description: 'x' }, async () => { merges++; return { content: [{ type: 'text', text: 'merged' }] } }); return s }
    const c = new ProposeCardChats({ dir: p.dir, runner: claudeAgentRunner(mcp), limit, project: () => ({ repo: p.repo, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, guide: () => guide, ...(minutes && { settings: () => ({ ...DEFAULT_AGENT_SETTINGS, minutes }) }), keeper: { root, on: () => on, quits: () => quits } })
    open.push(c)
    return c
  }
  type App = ReturnType<typeof boot>
  const file = (p: { dir: string }, id: string) => JSON.parse(fs.readFileSync(path.join(p.dir, `${id}.json`), 'utf8')) as Chat & { keep?: { id: string; tries?: number }; askMeta?: Record<string, object> }
  const wait = (f: () => unknown) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: 25_000, interval: 50 })
  const has = (f: string) => fs.existsSync(f)
  const card = (c: App, id: string) => c.get(id).items.find((x): x is Extract<ChatItem, { kind: 'ask' }> => x.kind === 'ask' && !x.answer)
  const texts = (c: App, id: string) => c.get(id).items.flatMap((x) => (x.kind === 'text' ? [x.text] : []))
  const kinds = (c: App, id: string, k: ChatItem['kind']) => c.get(id).items.filter((x) => x.kind === k)
  const start = async (c: App, text: string, allow = true, mode = 'ask') => {
    const { id } = c.create({ rid: 'p', text, scope: { kind: 'project' }, write: 'notes', mode, model: 'haiku', effort: 'medium' } as Parameters<App['create']>[0])
    await wait(() => card(c, id))
    if (allow) c.answer(id, card(c, id)!.id, 'allow')
    return id
  }
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
  /** 갑자기 꺼짐: 닫기의 정리 없이 소켓만 끊긴다 */
  const crash = (c: App, id: string) => {
    const s = (c as unknown as { sessions: Map<string, { left?: true; keeper?: { leave(): void } }> }).sessions.get(id)!
    const dir = (c as unknown as { deps: { dir: string } }).deps.dir, chat = path.join(dir, `${id}.json`), was = fs.readFileSync(chat)
    s.keeper!.leave()
    fs.writeFileSync(chat, was)
  }

  it('명령이 도는 중에 꺼졌다 켜져도 한 번만 돌고, 이어 갔다는 말 없이 차례가 끝난다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await pause(500)
    a.stopAll()
    expect(file(p, id)).toMatchObject({ state: 'running', live: true, keep: { id: expect.any(String) as string } })
    await wait(() => has(path.join(p.repo, 'ran.txt')))
    const b = boot(p)
    expect(b.reattach()).toBe(1)
    expect(b.resumeRestarted()).toBe(0)
    await wait(() => b.get(id).state === 'idle')
    expect(texts(b, id).join()).toContain('slow-done')
    expect(kinds(b, id, 'user')).toHaveLength(1)
    expect(kinds(b, id, 'error')).toEqual([])
    expect(kinds(b, id, 'result')).toHaveLength(1)
    expect(kinds(b, id, 'step').every((x) => x.kind === 'step' && x.done)).toBe(true)
    expect(fs.readFileSync(path.join(p.repo, 'ran.txt'), 'utf8')).toBe('x\n')
    // 이어 간 에이전트가 다음 지시도 받는다
    b.send(id, { text: 'hello again' })
    await wait(() => kinds(b, id, 'result').length === 2)
  }, 60_000)

  it('허락 카드를 띄운 채 꺼지면 같은 카드에 답해 이어 간다. 꺼진 동안에는 돌지 않는다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CARD', false), was = card(a, id)!.id
    crash(a, id)
    await pause(500)
    const b = boot(p)
    b.reattach()
    await wait(() => (b as unknown as { asks: Map<string, unknown> }).asks.has(was))
    expect(has(path.join(p.repo, 'card.txt'))).toBe(false)
    expect(kinds(b, id, 'ask')).toHaveLength(1)
    expect(b.get(id).state).toBe('waiting')
    b.answer(id, was, 'allow')
    await wait(() => b.get(id).state === 'idle')
    expect(texts(b, id).join()).toContain('card-done')
    expect(kinds(b, id, 'ask')).toHaveLength(1)
  }, 60_000)

  it('다시 켜진 사이 카드가 묻는 것이 달라졌으면 옛 카드의 답을 쓰지 않고 새 카드로 묻는다 (합칠 PR의 끝 커밋이 바뀐 때와 같은 길)', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CARD', false), was = card(a, id)!.id
    crash(a, id)
    const at = path.join(p.dir, `${id}.json`), f = file(p, id)
    fs.writeFileSync(at, JSON.stringify({ ...f, askMeta: { [was]: { ...f.askMeta![was], key: 'app_merge:risk:old' } } }))
    const b = boot(p)
    b.reattach()
    await wait(() => card(b, id) && card(b, id)!.id !== was)
    expect(b.get(id).items.find((x) => x.kind === 'ask' && x.id === was)).toMatchObject({ answer: 'deny', expired: true })
    expect(() => b.answer(id, was, 'allow')).toThrow()
    expect(has(path.join(p.repo, 'card.txt'))).toBe(false)
    b.answer(id, card(b, id)!.id, 'allow')
    await wait(() => b.get(id).state === 'idle')
    expect(fs.readFileSync(path.join(p.repo, 'card.txt'), 'utf8')).toBe('x\n')
  }, 60_000)

  it('다시 붙기 전에 새 말이 오면 옛 에이전트를 끄고 하나만 돈다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await wait(() => a.get(id).state === 'idle')
    a.stopAll()
    const old = file(p, id).keep!.id, b = boot(p)
    b.send(id, { text: 'hello again' })
    expect(b.reattach()).toBe(0)
    expect(has(path.join(root, old))).toBe(false)
    await wait(() => kinds(b, id, 'result').length === 2)
    expect(kinds(b, id, 'error')).toEqual([])
  }, 60_000)

  it('에이전트를 잃었으면 전처럼 같은 세션을 새로 열어 이어 간다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await pause(300)
    a.stopAll()
    const at = JSON.parse(fs.readFileSync(path.join(root, file(p, id).keep!.id, 'keeper.json'), 'utf8')) as { keeper: number }
    process.kill(at.keeper, 'SIGKILL')
    const b = boot(p)
    b.reattach()
    await wait(() => kinds(b, id, 'error').length)
    expect(b.resumeRestarted() + kinds(b, id, 'user').length).toBeGreaterThan(1)
    await wait(() => b.get(id).state === 'idle')
    expect(b.get(id).items.some((x) => x.kind === 'user' && x.resumed)).toBe(true)
  }, 60_000)

  it('새 버전이 막는 자리를 더했으면, 도는 명령을 끝까지 기다렸다가 새로 연다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW THINK')
    await pause(300)
    a.stopAll()
    const old = file(p, id).keep!.id, f = file(p, id)
    // 옛 차례에서 끊겨 끝남이 없는 명령이 기록에 남아 있어도 닫는 것을 막지 않는다
    fs.writeFileSync(path.join(p.dir, `${id}.json`), JSON.stringify({ ...f, items: [{ kind: 'user', at: '2026-12-01T10:00', text: 'old' }, { kind: 'step', at: '2026-12-01T10:00', tool: 'Bash', summary: 'old', done: false, call: 'toolu_old' }, ...f.items] }))
    rules.more = ['Read(//new-secret/**)']
    const b = boot(p)
    b.reattach()
    b.resumeRestarted()
    await wait(() => b.get(id).items.some((x) => x.kind === 'user' && x.resumed))
    expect(fs.readFileSync(path.join(p.repo, 'ran.txt'), 'utf8')).toBe('x\n') // 끊기지 않고 한 번
    await wait(() => b.get(id).state === 'idle' && !has(path.join(root, old)))
    expect(kinds(b, id, 'interrupted')).toEqual([])
  }, 60_000)

  it('다시 켜진 앱에서도 도는 차례에 말을 보내고, 도는 명령을 「멈춤」으로 끊고, 새 지시로 이어 간다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await pause(300)
    a.stopAll()
    const b = boot(p)
    b.reattach()
    await wait(() => (b as unknown as { sessions: Map<string, { keeper?: object }> }).sessions.get(id)?.keeper)
    b.send(id, { text: 'hello while running' })
    expect(kinds(b, id, 'user')).toHaveLength(2)
    await pause(500)
    b.stop(id, 'user')
    await wait(() => b.get(id).state === 'stopped')
    await pause(3500)
    expect(b.get(id).state).toBe('stopped')
    expect(has(path.join(p.repo, 'ran.txt'))).toBe(false) // 끊긴 명령은 더 돌지 않는다
    b.send(id, { text: 'hello after stop' })
    await wait(() => b.get(id).state === 'idle')
    expect(kinds(b, id, 'error')).toEqual([])
  }, 60_000)

  it('명령 둘을 함께 부른 채 벽이 좁아졌으면, 도는 명령만 기다리고 허락을 기다리는 명령은 기다리지 않는다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'PAIR')
    await pause(300)
    a.stopAll()
    const old = file(p, id).keep!.id
    rules.more = ['Read(//new-secret/**)']
    const b = boot(p)
    b.reattach()
    b.resumeRestarted()
    await wait(() => b.get(id).items.some((x) => x.kind === 'user' && x.resumed))
    expect(fs.readFileSync(path.join(p.repo, 'ran.txt'), 'utf8')).toBe('x\n') // 허락한 명령은 끊기지 않고 한 번
    expect(has(path.join(p.repo, 'second.txt'))).toBe(false)
    await wait(() => b.get(id).state === 'idle' && !has(path.join(root, old)))
  }, 60_000)

  it('명령 둘 가운데 앞의 것의 허락을 묻는 채 벽이 좁아졌으면, 바로 닫고 그 카드를 남긴다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'PAIR', false)
    await pause(300)
    a.stopAll()
    const old = file(p, id).keep!.id
    rules.more = ['Read(//new-secret/**)']
    const b = boot(p)
    b.reattach()
    b.resumeRestarted()
    await wait(() => !has(path.join(root, old)))
    expect(card(b, id)).toBeTruthy()
    b.answer(id, card(b, id)!.id, 'allow')
    await wait(() => b.get(id).state === 'idle')
    expect(has(path.join(p.repo, 'second.txt'))).toBe(false)
  }, 60_000)

  it('계획 카드를 띄운 채 벽이 좁아졌으면, 옛 에이전트를 닫고 그 카드를 남긴다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'PLAN', false, 'plan')
    a.stopAll()
    const old = file(p, id).keep!.id
    rules.more = ['Read(//new-secret/**)']
    const b = boot(p)
    b.reattach()
    b.resumeRestarted()
    await wait(() => !has(path.join(root, old)))
    await pause(500)
    expect(card(b, id)).toMatchObject({ tool: 'ExitPlanMode' })
    expect(kinds(b, id, 'result')).toEqual([]) // 옛 에이전트의 「허락을 받지 못함」이 차례의 답으로 남지 않는다
  }, 60_000)

  it('지침만 바뀌었으면 차례를 마친 뒤 닫고, 다음 지시는 새로 연다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await pause(300)
    a.stopAll()
    const old = file(p, id).keep!.id
    guide = 'guide 2'
    const b = boot(p)
    b.reattach()
    await wait(() => b.get(id).state === 'idle')
    expect(kinds(b, id, 'error')).toEqual([])
    expect(texts(b, id).join()).toContain('slow-done')
    await wait(() => !has(path.join(root, old)))
  }, 60_000)

  it('업데이트는 도는 차례와 뒤에서 도는 계산을 기다리지 않는다. 쉬는 것으로 보지는 않는다', async () => {
    const none = { running: 0, background: 0, command: 0, tools: 0 }
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await wait(() => a.get(id).state === 'running')
    expect(a.restartHolds()).toEqual(none)
    expect(a.workingNow()).toBe(1)
    await wait(() => a.get(id).state === 'idle')
    expect(a.workingNow()).toBe(0)
    const calc = await start(a, 'CALC')
    await wait(() => a.get(calc).state === 'idle')
    expect(a.restartHolds()).toEqual(none)
    expect(a.workingNow()).toBe(1)
    // 다시 켜면 끊기는 대화(백그라운드 실행기 없이 연 것)는 전처럼 기다린다
    on = false
    const plain = await start(a, 'SLOW')
    await wait(() => a.get(plain).state === 'running')
    expect(a.restartHolds()).toMatchObject({ running: 1, background: 0 })
  }, 60_000)

  it('도는 앱 도구는 시작한 때부터 10분까지만 센다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    let done!: () => void
    const run = a.duringTool(id, () => new Promise<void>((r) => { done = r }))
    expect(a.restartHolds()).toMatchObject({ running: 0, tools: 1 })
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000 + 1000)
    try { expect(a.restartHolds().tools).toBe(0) } finally { clock.mockRestore() }
    done()
    await run
    expect(a.restartHolds().tools).toBe(0)
  }, 60_000)

  it('뒤에서 도는 계산은 앱이 꺼진 동안 끝까지 돌고, 다시 켜진 앱의 대화가 끝난 것을 안다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CALC')
    await wait(() => a.get(id).state === 'idle')
    a.stopAll()
    await wait(() => has(path.join(p.repo, 'calc.txt')))
    const b = boot(p)
    b.reattach()
    await wait(() => b.get(id).jobs?.some((j) => j.state === 'done'))
    expect(fs.readFileSync(path.join(p.repo, 'calc.txt'), 'utf8')).toBe('x\n')
  }, 60_000)

  it('계산이 도는 동안 다른 차례가 더 돌았어도, 앱을 끝낸 뒤 그 계산을 끝까지 돌리고 나서 꺼진다', async () => {
    const times = { ...KEEPER_TIMES }
    Object.assign(KEEPER_TIMES, { leaveMs: 500, checkMs: 200 })
    try {
      const p = place(), a = boot(p), id = await start(a, 'CALC')
      await wait(() => a.get(id).state === 'idle')
      a.send(id, { text: 'hello again' })
      await wait(() => kinds(a, id, 'result').length === 2)
      quits = true
      a.stopAll()
      const old = file(p, id).keep!.id
      expect(has(path.join(p.repo, 'calc.txt'))).toBe(false)
      await wait(() => has(path.join(p.repo, 'calc.txt')))
      await wait(() => !has(path.join(root, old)))
    } finally { Object.assign(KEEPER_TIMES, times) }
  }, 60_000)

  it('다시 붙은 뒤 두 번 갑자기 꺼졌으면 붙지 않고 멈춤으로 둔다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CARD', false)
    crash(a, id)
    for (let i = 0; i < 2; i++) {
      const c = boot(p)
      c.reattach()
      await wait(() => (c as unknown as { sessions: Map<string, { keeper?: object }> }).sessions.get(id)?.keeper)
      crash(c, id)
    }
    const last = boot(p)
    expect(last.reattach()).toBe(0)
    expect(last.get(id).state).toBe('stopped')
    expect(last.resumeRestarted()).toBe(0)
    expect(fs.readdirSync(root)).toEqual([])
  }, 60_000)

  const keeperPid = (id: string) => (JSON.parse(fs.readFileSync(path.join(root, id, 'keeper.json'), 'utf8')) as { keeper: number }).keeper
  const waitLine = (c: App, id: string) => c.get(id).items.some((x) => x.kind === 'notice' && x.text.includes('다시 잇는 중'))
  /** 실행기를 얼려 답하지 않게 하고 앱을 다시 켠다 */
  const frozen = async (text: string, then: (x: { p: ReturnType<typeof place>; b: App; id: string; keep: string; thaw(): void }) => Promise<void>, minutes?: number) => {
    const times = { ...ATTACH_TIMES }, p = place(), a = boot(p), id = await start(a, text, text !== 'CARD')
    if (text === 'CALC') await wait(() => a.get(id).state === 'idle'); else await pause(500)
    a.stopAll()
    const keep = file(p, id).keep!.id, pid = keeperPid(keep), thaw = () => { try { process.kill(pid, 'SIGCONT') } catch { /* 이미 끝남 */ } }
    Object.assign(ATTACH_TIMES, { answerMs: 300, retryMs: 300 })
    process.kill(pid, 'SIGSTOP')
    if (minutes) { // 한 차례 한도는 피드백 대화에만 있다
      const f = file(p, id)
      fs.writeFileSync(path.join(p.dir, `${id}.json`), JSON.stringify({ ...f, feedback: 'x', keep: { ...f.keep, since: Date.now() } }))
    }
    try {
      const b = boot(p, minutes)
      expect(b.reattach()).toBe(1)
      expect(b.resumeRestarted()).toBe(0)
      await wait(() => waitLine(b, id))
      await then({ p, b, id, keep, thaw })
    } finally { thaw(); Object.assign(ATTACH_TIMES, times) }
  }

  it('살아 있는 실행기가 늦게 답하면 계산을 끊지 않고 기다렸다 붙고, 그동안 보낸 말은 한 번만 간다', () => frozen('CALC', async ({ p, b, id, keep, thaw }) => {
    b.send(id, { text: 'hello again' })
    expect(kinds(b, id, 'user').at(-1)).toMatchObject({ queued: true })
    expect((file(p, id) as { pending?: object[] }).pending).toHaveLength(1)
    expect(b.restartHolds()).toMatchObject({ running: 0, background: 0 })
    expect(has(path.join(p.repo, 'calc.txt'))).toBe(false)
    thaw()
    await wait(() => b.get(id).jobs?.some((j) => j.state === 'done') && b.get(id).state === 'idle')
    expect(waitLine(b, id)).toBe(false)
    expect(fs.readFileSync(path.join(p.repo, 'calc.txt'), 'utf8')).toBe('x\n')
    expect(file(p, id).keep?.id).toBe(keep) // 같은 에이전트다
    expect(kinds(b, id, 'user').map((x) => x.kind === 'user' && [x.text, !!x.queued])).toEqual([['CALC', false], ['hello again', false]])
    expect(kinds(b, id, 'error')).toEqual([])
  }), 60_000)

  it('다시 붙기를 기다리는 동안 「멈춤」은 바로 듣고, 저절로 이어 가지 않는다', () => frozen('SLOW', async ({ b, id, keep }) => {
    b.stop(id, 'user')
    await vi.waitFor(() => { expect(b.get(id).state).toBe('stopped') }, { timeout: 3000 })
    await wait(() => !has(path.join(root, keep)))
    await pause(300)
    expect([b.get(id).state, b.get(id).live]).toEqual(['stopped', undefined])
  }), 60_000)

  it('다시 붙기를 기다리는 동안 앱이 또 꺼져도 다음에 켜진 앱이 붙고, 보낸 말을 잃지 않는다', () => frozen('SLOW', async ({ p, b, id, keep, thaw }) => {
    b.send(id, { text: 'hello again' })
    b.stopAll()
    expect(file(p, id)).toMatchObject({ state: 'running', live: true, keep: { id: keep } })
    thaw()
    const c = boot(p)
    expect(c.reattach()).toBe(1)
    await wait(() => c.get(id).state === 'idle' && !c.get(id).items.some((x) => x.kind === 'user' && x.queued))
    expect(fs.readFileSync(path.join(p.repo, 'ran.txt'), 'utf8')).toBe('x\n')
    expect(kinds(c, id, 'user')).toHaveLength(2)
    expect(notices(c, id)).toEqual(['답이 늦던 에이전트에 다시 이었습니다']) // 바로 붙은 앱도 앞의 앱이 남긴 줄을 마친다
  }), 60_000)

  const notices = (c: App, id: string) => c.get(id).items.flatMap((x) => (x.kind === 'notice' ? [x.text] : []))

  it('쉬던 대화도 기다리는 동안은 도는 것으로 보여 「멈춤」을 누를 수 있고, 누르면 계산까지 꺼진다', () => frozen('CALC', async ({ p, b, id, keep }) => {
    expect([b.get(id).state, b.loadNow().live, b.workingNow()]).toEqual(['running', 0, 1]) // 차례는 돌지 않고 뒤의 계산만 돈다
    b.stop(id, 'user')
    await vi.waitFor(() => { expect(b.get(id).state).toBe('stopped') }, { timeout: 3000 })
    await wait(() => !has(path.join(root, keep)))
    await pause(6500)
    expect(has(path.join(p.repo, 'calc.txt'))).toBe(false)
    expect(notices(b, id)).toEqual(['답이 늦던 에이전트에 다시 잇지 못했습니다'])
  }), 60_000)

  it('쉬던 대화가 기다리다 붙으면 쉬는 상태로 돌아간다', () => frozen('CALC', async ({ b, id, thaw }) => {
    thaw()
    await wait(() => b.get(id).jobs?.some((j) => j.state === 'done') && b.get(id).state === 'idle')
    expect(notices(b, id)).toEqual(['답이 늦던 에이전트에 다시 이었습니다'])
    expect(kinds(b, id, 'user')).toHaveLength(1)
  }), 60_000)

  it('쉬던 대화가 기다리다 실행기를 잃으면, 그동안 보낸 말을 새로 연 에이전트가 한 번 읽는다', () => frozen('CALC', async ({ b, id, keep }) => {
    b.send(id, { text: 'hello again' })
    process.kill(keeperPid(keep), 'SIGKILL')
    await wait(() => kinds(b, id, 'result').length === 2 && b.get(id).state === 'idle')
    expect(has(path.join(root, keep))).toBe(false)
    expect(kinds(b, id, 'user').map((x) => x.kind === 'user' && [x.text, !!x.queued])).toEqual([['CALC', false], ['hello again', false]])
    expect(notices(b, id)).toContain('답이 늦던 에이전트에 다시 잇지 못했습니다')
  }), 60_000)

  it('기다리는 동안 카드에 답하면 다시 눌러 달라고 하고, 붙은 뒤에는 그 카드에 답한다', () => frozen('CARD', async ({ p, b, id, thaw }) => {
    const ask = card(b, id)!.id
    expect(() => b.answer(id, ask, 'allow')).toThrow(expect.objectContaining({ status: 409, message: expect.stringContaining('다시 잇는 중') as string }))
    expect(card(b, id)!.id).toBe(ask)
    thaw()
    await wait(() => (b as unknown as { asks: Map<string, unknown> }).asks.has(ask))
    b.answer(id, ask, 'allow')
    await wait(() => b.get(id).state === 'idle')
    expect(fs.readFileSync(path.join(p.repo, 'card.txt'), 'utf8')).toBe('x\n')
  }), 60_000)

  it('기다린 시간은 한 차례 한도에 세지 않는다: 붙자마자 끊기지 않는다', () => frozen('SLOW', async ({ b, id, thaw }) => {
    await pause(7000) // 한도는 6초
    thaw()
    await wait(() => b.get(id).state !== 'running')
    expect(b.get(id).state).toBe('idle')
    expect(kinds(b, id, 'error')).toEqual([])
    expect(texts(b, id).join()).toContain('slow-done')
  }, 0.1), 60_000)

  it.each(['닫기', '갑자기 꺼짐'])('기다리는 중에 앱이 두 번 다시 켜져도(%s) 기다린 시간을 한 차례 한도에 세지 않는다', (how) => frozen('SLOW', async ({ p, b, id, thaw }) => {
    const at = path.join(p.dir, `${id}.json`), since = (f: object) => (f as { keep: { since: number; waitFrom?: number } }).keep
    const first = since(file(p, id)).waitFrom
    expect(first).toEqual(expect.any(Number))
    const off = (x: App) => { const was = fs.readFileSync(at); x.stopAll(); if (how !== '닫기') fs.writeFileSync(at, was) } // 갑자기 꺼지면 닫기의 정리가 파일에 없다
    await pause(3500)
    off(b)
    const c = boot(p, 0.1)
    expect(c.reattach()).toBe(1)
    await pause(3500) // 기다린 시간은 모두 7초, 한도는 6초
    expect(since(file(p, id)).waitFrom).toBe(first)
    off(c)
    thaw()
    const d = boot(p, 0.1)
    expect(d.reattach()).toBe(1) // 셋째 앱은 기다리지 않고 바로 붙는다
    await wait(() => d.get(id).state !== 'running')
    expect(d.get(id).state).toBe('idle')
    expect(kinds(d, id, 'error')).toEqual([])
    expect(texts(d, id).join()).toContain('slow-done')
    expect(since(file(p, id)).waitFrom).toBeUndefined()
  }, 0.1), 60_000)

  it('기다려도 붙을 수 없으면 까닭을 보이고, 계산과 세션은 「멈춤」을 누를 때까지 그대로 둔다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CALC')
    await wait(() => a.get(id).state === 'idle')
    a.stopAll()
    const keep = file(p, id).keep!.id, b = boot(p)
    fs.writeFileSync(path.join(root, keep, 'key'), 'wrong')
    b.reattach()
    b.resumeRestarted()
    await wait(() => notices(b, id).some((x) => x.includes('열쇠를 받지 않습니다')))
    expect(kinds(b, id, 'notice')).toMatchObject([{ warn: true }])
    // 「멈춤」을 누를 때까지 도는 것으로 보이지만, 동시 실행 자리도 「쉬는 때」도 막지 않는다
    expect([b.get(id).state, b.loadNow().live, b.workingNow(), b.restartHolds()]).toEqual(['running', 0, 0, { running: 0, background: 0, command: 0, tools: 0 }])
    b.send(id, { text: 'hello again' })
    await wait(() => has(path.join(p.repo, 'calc.txt'))) // 계산은 끝까지 돈다
    expect(fs.readdirSync(root)).toEqual([keep]) // 에이전트는 하나다
    expect(kinds(b, id, 'user').at(-1)).toMatchObject({ queued: true })
    b.stop(id, 'user')
    await wait(() => b.get(id).state === 'stopped' && !has(path.join(root, keep)))
    b.send(id, { text: 'hello after stop' })
    await wait(() => b.get(id).state === 'idle')
    expect(kinds(b, id, 'user').some((x) => x.kind === 'user' && x.queued)).toBe(false)
    expect(kinds(b, id, 'error')).toEqual([])
  }, 60_000)

  it('차례가 돌던 대화가 붙을 수 없게 되면, 그 자리를 기다리던 대화를 시작한다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW')
    await pause(300)
    a.stopAll()
    fs.writeFileSync(path.join(root, file(p, id).keep!.id, 'key'), 'wrong')
    const b = boot(p, undefined, 1)
    b.reattach()
    const { id: next } = b.create({ rid: 'p', text: 'hello', scope: { kind: 'project' }, write: 'notes', mode: 'ask', model: 'haiku', effort: 'medium' } as Parameters<App['create']>[0])
    expect(b.get(next).state).toBe('queued')
    await wait(() => b.get(next).state === 'idle')
    expect(b.get(id).state).toBe('running')
    b.stop(id, 'user')
    await wait(() => b.get(id).state === 'stopped')
  }, 60_000)

  it('통신 버전이 옛것인 실행기에도 붙어 계산을 끝까지 돌리고, 끝난 뒤 새 버전으로 연다', async () => {
    keeperScript.at = fileURLToPath(new URL('../../../fixtures/keeper/keeper-v1.mjs', import.meta.url))
    const p = place(), a = boot(p), id = await start(a, 'CALC').finally(() => { keeperScript.at = undefined })
    await wait(() => a.get(id).state === 'idle')
    a.stopAll()
    const old = file(p, id).keep!.id, b = boot(p)
    b.reattach()
    await wait(() => b.get(id).jobs?.some((j) => j.state === 'done'))
    expect(fs.readFileSync(path.join(p.repo, 'calc.txt'), 'utf8')).toBe('x\n')
    await wait(() => !has(path.join(root, old)))
    const was = kinds(b, id, 'result').length
    b.send(id, { text: 'hello again' })
    await wait(() => kinds(b, id, 'result').length > was)
    const { v } = JSON.parse(fs.readFileSync(path.join(root, file(p, id).keep!.id, 'keeper.json'), 'utf8')) as { v: number }
    expect(v).toBeGreaterThan(1)
    expect(kinds(b, id, 'error')).toEqual([])
  }, 60_000)

  it('앱이 없는 동안 출력이 한도에 닿아 에이전트가 기다려도, 앱이 붙으면 차례를 마친다', async () => {
    const times = { ...KEEPER_TIMES }
    Object.assign(KEEPER_TIMES, { maxBytes: 1 })
    try {
      const p = place(), a = boot(p), id = await start(a, 'SLOW')
      await pause(500)
      a.stopAll()
      await wait(() => has(path.join(p.repo, 'ran.txt')))
      await pause(1000)
      const b = boot(p)
      b.reattach()
      await wait(() => b.get(id).state === 'idle')
      expect(texts(b, id).filter((x) => x.includes('slow-done'))).toHaveLength(1)
      expect(fs.readFileSync(path.join(p.repo, 'ran.txt'), 'utf8')).toBe('x\n')
      expect(kinds(b, id, 'error')).toEqual([])
    } finally { Object.assign(KEEPER_TIMES, times) }
  }, 60_000)

  it('스위치를 끄면 하던 차례를 마친 뒤 실행기를 닫는다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'SLOW'), keep = file(p, id).keep!.id
    on = false
    await wait(() => a.get(id).state === 'idle')
    expect(texts(a, id).join()).toContain('slow-done')
    await wait(() => !has(path.join(root, keep)))
  }, 60_000)

  it('멈춤은 백그라운드 실행기까지 닫고, 스위치가 꺼져 있으면 백그라운드 실행기를 쓰지 않는다', async () => {
    const p = place(), a = boot(p), id = await start(a, 'CARD', false), keep = file(p, id).keep!.id
    a.stop(id, 'user')
    await wait(() => a.get(id).state === 'stopped')
    ;(a as unknown as { aborts: Map<string, AbortController> }).aborts.get(id)?.abort()
    await wait(() => !has(path.join(root, keep)))
    on = false
    const q = place(), b = boot(q), off = await start(b, 'CARD', false)
    expect(file(q, off).keep).toBeUndefined()
    b.stop(off, 'user')
    await wait(() => b.get(off).state === 'stopped')
    expect(merges).toBe(0)
  }, 60_000)
})
