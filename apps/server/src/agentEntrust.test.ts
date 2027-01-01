// 맡긴 명세가 쓰는 대화의 일 (명세 137 PR 2): 조각을 열고, 지금을 읽고, 검토의 결과를 받고, 모두 멈춘다. 흐름은 entrust.test.ts, 고르기는 entrustPick.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import type { SendBody, Stored } from './agentChatsBase.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { saveClaudeLimits, setLimitsFile, type ExtraUsage, type Limits } from './agentLimits.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { NextAccounts } from './nextAccounts.js'

const SPEC = '.agents/specs/5-s.md'
let dir: string, chats: CentralChats, turns: string[], answers: string[], risky: boolean | Error, hold: Promise<void> | undefined
let flow: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  turns.push(JSON.stringify(input))
  yield { type: 'session', id: 's' }
  await hold
  yield { type: 'text', text: '한 줄 답' }; yield { type: 'result', ok: true }
}
const runner: AgentRunner = Object.assign((...a: Parameters<AgentRunner>) => flow(...a), { side: async () => answers.shift() ?? '[]' })

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-entrust-')); turns = []; answers = []; risky = false; hold = undefined
  const base = sampleAppWork(path.join(dir, 'work'))
  const app: AppWork = {
    ...base,
    async open(id, o, use) { const at = await base.prepare(id); o.claim!.title('# 5 보기\n'); return use({ dir: at.dir, branch: at.branch, pr: { number: 41, url: 'https://x/pull/41' } }) },
    openPrs: async () => [],
    diff: async () => [{ file: 'src/a.ts', added: 1, removed: 0, state: 'M', patch: '+1' }] as unknown as Awaited<ReturnType<NonNullable<AppWork['diff']>>>,
    risk: async () => { if (risky instanceof Error) throw risky; return risky ? { number: 41, head: 'h', files: ['src/a.ts'] } : undefined },
  }
  chats = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, app, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
  chats.entrust.paid = () => undefined // 계정은 아래의 「계정」에서 본다
})
afterEach(() => { chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })
const open = async () => (await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, '맡아 주세요', 'default', 'r1')).chat
const state = (id: string, s: string) => vi.waitFor(async () => expect((await chats.entrust.look(id)).state).toBe(s))

describe('조각의 대화', () => {
  it('새 대화로 열고, 같은 조각은 그 대화를 준다. 끝난 차례는 쉬는 것이고 앱의 말은 사용자의 말로 세지 않는다', async () => {
    const id = await open()
    expect(chats.get(id).openedBy).toMatchObject({ kind: 'app', spec: SPEC }) // 사용자가 직접 맡긴 것과 가른다
    expect(await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, 'x', 'default', 'r2')).toEqual({ chat: id, opened: false })
    // 이번 실행이 만든 대화만 제 것으로 본다
    const u = { spec: SPEC, unit: 'PR 1' }
    expect([chats.entrust.mine(u, 'r1'), chats.entrust.mine(u, 'r2'), chats.entrust.mine({ ...u, unit: 'PR 2' }, 'r1')]).toEqual([id, undefined, undefined])
    await state(id, 'idle')
    expect(await chats.entrust.look(id)).toMatchObject({ pr: 41, last: '한 줄 답' })
    chats.entrust.say(id, '이어서', 'PROMPT')
    await state(id, 'idle')
    expect(turns.at(-1)).toContain('PROMPT')
    expect(chats.get(id).items.filter((x) => x.kind === 'user').at(-1)).toMatchObject({ text: '이어서', auto: true })
    expect((await chats.entrust.look('20260101-00000000')).state).toBe('gone')
  })

  it('모두 멈춘 실행의 쉬는 대화에 표시를 남기고, 사용자가 그 대화에 말하면 지운다', async () => {
    const id = await open(), mark = () => chats['chats'].get(id)!.entrust!.over
    await state(id, 'idle')
    chats.entrust.over('r2'); expect(mark()).toBeUndefined()
    chats.entrust.over('r1'); expect(mark()).toBe(true)
    chats.entrust.say(id, '이어서', 'PROMPT'); await state(id, 'idle')
    expect(mark()).toBe(true) // 앱의 말은 풀지 않는다
    const said = { text: '계속해 줘', typed: true }
    chats.send(id, said); await state(id, 'idle')
    expect(mark()).toBeUndefined()
    // 사용자가 연 차례가 도는 중에 앱의 말이 끼어도 지우지 않는다
    let free = () => {}
    hold = new Promise((r) => { free = r })
    chats.send(id, said); await state(id, 'live')
    chats.entrust.over('r1')
    const note = { text: '자동 알림', app: true }
    chats.send(id, note)
    expect(chats['chats'].get(id)!.typedTurn).toBe(true)
    expect(mark()).toBe(true)
    chats.send(id, said)
    expect(mark()).toBeUndefined()
    free(); await state(id, 'idle')
  })

  it('모두 멈추면 도는 차례를 사용자가 멈춘 것으로 끝낸다. 보관한 대화도 사용자의 것이다', async () => {
    let free = () => {}
    hold = new Promise((r) => { free = r })
    const id = await open()
    await state(id, 'live')
    chats.entrust.quiet(id, 'user'); free()
    await state(id, 'user')
    expect(chats.stoppedByUser(id)).toBe(true)
    expect(await chats.entrust.look(id)).not.toHaveProperty('away')
    chats.archive(id, true)
    expect(await chats.entrust.look(id)).toMatchObject({ state: 'user', away: 'archived' })
  })

  it('사용자가 직접 친 말로 연 차례를 알린다 (L4)', async () => {
    const id = await open()
    await state(id, 'idle')
    let free = () => {}
    hold = new Promise((r) => { free = r })
    chats.entrust.say(id, '이어서', 'P'); await state(id, 'live')
    expect(await chats.entrust.look(id)).not.toHaveProperty('byUser')
    free(); await state(id, 'idle')
    hold = new Promise((r) => { free = r })
    chats.send(id, { text: '이것도 봐 줘', typed: true } as SendBody); await state(id, 'live')
    expect(await chats.entrust.look(id)).toMatchObject({ byUser: true })
    expect(await chats.entrust.look(id)).not.toHaveProperty('talked')
    const from = Date.now()
    free(); await state(id, 'idle')
    expect((await chats.entrust.look(id)).talked).toBeGreaterThan(from - 60_000)
  })

  it('고위험인지 읽는다. 읽지 못하면 아니라고 하지 않는다', async () => {
    const id = await open()
    expect(await chats.entrust.risk(id)).toBe('no')
    risky = true
    expect(await chats.entrust.risk(id)).toBe('yes')
    risky = new Error('gh')
    expect(await chats.entrust.risk(id)).toBe('unread')
  })

  it('독립 검토의 결과는 중앙을 깨우지 않고 받는다: 지적 없음 · 실패', async () => {
    const id = await open(), wakes = vi.spyOn(chats as unknown as { note(): void }, 'note')
    await state(id, 'idle')
    const clean = async (o: { prompt: string }) => `없음\n판정 · ${/판정 · ([0-9a-f]+) · 심각 N/.exec(o.prompt)![1]} · 심각 0`
    try {
      runner.side = clean
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [] }))
      // 정한 꼴이 아닌 답은 지적 없음과 다르다 (12/27)
      runner.side = async () => '[]'
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [], doubt: expect.stringContaining('판정을 읽지 못함') }))
      // 확인 단계가 뺀 심각도 지적 없음과 다르다
      let n = 0
      runner.side = async (o) => (n++ ? clean(o) : (await clean(o)).replace('없음', '버그 · 심각 · a.ts:1 · 큰 것').replace(/0$/, '1'))
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [], doubt: '확인 단계가 뺀 심각한 지적 1개: 버그 · 심각 · a.ts:1 · 큰 것' }))
      // 같은 줄이 겹쳐도 수가 맞다
      const line = '버그 · 심각 · a.ts:1 · 큰 것', many = (k: number) => async (o: { prompt: string }) => (await clean(o)).replace('없음', Array(k).fill(line).join('\n')).replace(/0$/, String(k))
      n = 0
      runner.side = async (o) => many(n++ ? 1 : 3)(o)
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [line], doubt: `확인 단계가 뺀 심각한 지적 2개: ${line}` }))
      runner.side = async () => { throw new Error('모델 오류') }
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toMatchObject({ running: false, error: '모델 오류' }))
    } finally { runner.side = async () => answers.shift() ?? '[]' }
    expect(wakes).not.toHaveBeenCalled()
  })

  it('도는 독립 검토는 대화 파일에 적지 않는다: 앱이 다시 켜지면 맡긴 명세가 다시 부른다 (12/28)', async () => {
    const id = await open()
    await state(id, 'idle')
    let free = (_: string) => {}
    try {
      runner.side = () => new Promise<string>((r) => { free = r })
      await chats.entrust.review(id)
      expect(chats.entrust.reviewed(id)).toMatchObject({ running: true })
      expect(JSON.parse(fs.readFileSync(path.join(dir, 'chats', `${id}.json`), 'utf8'))).not.toHaveProperty('review')
      await vi.waitFor(() => { free('[]'); expect(chats.entrust.reviewed(id)).toMatchObject({ running: false }) })
    } finally { runner.side = async () => answers.shift() ?? '[]' }
  })

  it('검토의 두 번째 물음 앞에서도 돈을 본다: 그사이 과금될 수 있게 됐으면 묻지 않고 실패로 남긴다', async () => {
    const id = await open()
    await state(id, 'idle')
    let no: { why: string } | undefined, asked = 0
    chats.entrust.paid = () => no
    runner.side = async () => { asked++; no = { why: '추가 사용량이 켜져 있음' }; return '버그 · src/a.ts:1 · 틀림' }
    try {
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toMatchObject({ running: false, error: '추가 사용량이 켜져 있음' }))
      expect(asked).toBe(1)
    } finally { runner.side = async () => answers.shift() ?? '[]' }
  })

  it('끝나지 않는 검토의 보류를 풀면 합치기를 막지 않는다', async () => {
    const id = await open()
    await state(id, 'idle')
    runner.side = () => new Promise(() => {})
    try {
      await chats.entrust.review(id)
      await expect(chats.appMerge(id)).rejects.toThrow('보류')
      chats.entrust.release(id)
      await expect(chats.appMerge(id)).resolves.toMatchObject({ sha: expect.any(String) })
    } finally { runner.side = async () => answers.shift() ?? '[]' }
  })

  it('중앙이 검토 중에 보류를 풀어도 끝난 것으로 보지 않는다 (L3)', async () => {
    const id = await open()
    await state(id, 'idle')
    let done = (_: string) => {}
    runner.side = () => new Promise((r) => { done = r })
    try {
      await chats.entrust.review(id)
      chats.hold(id, false)
      expect(chats.entrust.reviewed(id)).toMatchObject({ running: true })
      done('[]')
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toMatchObject({ running: false, found: [] }))
    } finally { runner.side = async () => answers.shift() ?? '[]' }
  })
})

describe('계정 (H1 · H2 · M2)', () => {
  const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }
  let book: ClaudeAccounts, next: NextAccounts, two: string, many: CentralChats, reads: number, answer: () => Limits | undefined
  const extra = (at: string, on: ExtraUsage, used = 10, ago = 0) => saveClaudeLimits(at, { at: new Date(Date.now() - ago).toISOString(), week: { used }, extra: on })
  const home = () => path.join(dir, 'home', '.claude')
  beforeEach(() => {
    setLimitsFile(path.join(dir, 'limits.json')); reads = 0; answer = () => undefined
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']) vi.stubEnv(k, undefined)
    fs.mkdirSync(path.join(dir, 'home')); fs.writeFileSync(path.join(dir, 'home', '.claude.json'), JSON.stringify(SUB))
    book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home: path.join(dir, 'home') })
    two = book.add('둘').accounts.at(-1)!.id; fs.writeFileSync(path.join(book.dirOf(two)!, '.claude.json'), JSON.stringify(SUB))
    book.setRole('base', 'default')
    next = new NextAccounts(path.join(dir, 'next.json'), { claude: book })
    const asks: AgentRunner = Object.assign((...a: Parameters<AgentRunner>) => flow(...a), { usage: async () => { reads++; return answer() } })
    many = new CentralChats({ dir: path.join(dir, 'many'), runner: asks, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, accounts: { claude: book }, next })
  })
  afterEach(() => { many.stopAll(); vi.unstubAllEnvs(); setLimitsFile(undefined) })

  it('시작한 직후 추가 사용량을 모르면 열지 않고, 도는 동안 새로 읽어 연다', async () => {
    extra(home(), 'off', 10, 11 * 60_000)
    expect(many.entrust.account()).toMatchObject({ why: expect.stringContaining('확인하지 못') })
    expect(many.entrust.paid()).toMatchObject({ asking: true })
    expect(reads).toBe(0)
    answer = () => ({ at: new Date().toISOString(), week: { used: 10 }, extra: 'off' })
    many.entrust.refresh('open')
    await vi.waitFor(() => expect(many.entrust.account()).toEqual({ id: 'default' }))
    expect(many.entrust.paid()).toBeUndefined()
  })

  it('필요한 계정만 읽고, 잇달아 두 번 읽지 못하면 쉰다', async () => {
    for (let i = 0; i < 5; i++) { many.entrust.refresh('review'); await new Promise((r) => setTimeout(r, 5)) }
    expect(reads).toBe(2)
    // 다 쓴 계정은 다시 차는 때까지 읽지 않는다
    next.markFull({ kind: 'claude', id: 'default' }, Date.now() + 3_600_000)
    many.entrust.refresh('open'); await new Promise((r) => setTimeout(r, 5))
    expect(reads).toBe(2)
  })

  it('읽어도 풀리지 않는 이유(API 키)는 새로 읽기를 기다리지 않는다', () => {
    extra(home(), 'off', 10, 11 * 60_000); vi.stubEnv('ANTHROPIC_API_KEY', 'x')
    expect(many.entrust.paid()).not.toHaveProperty('asking')
  })

  /** 맡긴 조각의 대화 하나 (계정은 기본) */
  const unit = async () => {
    const id = many.create({ rid: 'p', text: '일' }).id, c = Reflect.get(many, 'chats').get(id) as Stored
    await vi.waitFor(() => expect(many.get(id).state).toBe('idle'))
    c.entrust = { spec: SPEC, unit: 'PR 1', run: 'r1' }
    return { id, c }
  }
  it('확인 예약은 그 계정이 과금될 수 있으면 대화를 깨우지 않고 이유와 함께 닫는다. 모르면 읽을 때까지 기다린다', async () => {
    extra(home(), 'off')
    const { id, c } = await unit(), n = turns.length
    many.setAlarm(id, { minutes: 1, check: '계산' })
    extra(home(), 'off', 10, 11 * 60_000)
    many.ringAlarms(Date.now() + 120_000)
    expect(c.jobs!.at(-1)).toMatchObject({ state: 'running' })
    extra(home(), 'on')
    many.ringAlarms(Date.now() + 120_000)
    expect(c.jobs!.at(-1)).toMatchObject({ state: 'failed', summary: expect.stringContaining('추가 사용량') })
    expect(turns).toHaveLength(n)
  })

  it('완료를 확인하는 대화를 열기 전에 앱 고치기 대화의 계정을 본다: 켜졌거나 모르는 추가 사용량 · 콘솔은 돈이 드는 쪽이고, 모르면 새로 읽는다', async () => {
    extra(home(), 'off'); expect(many.doneCheck.paid()).toBeUndefined()
    book.setRole('base', two); extra(book.dirOf(two)!, 'on')
    expect(many.doneCheck.paid()).toEqual({ why: expect.stringContaining('추가 사용량') })
    book.setRole('base', 'default'); extra(home(), 'off', 10, 11 * 60_000)
    answer = () => ({ at: new Date().toISOString(), week: { used: 10 }, extra: 'off' })
    expect(many.doneCheck.paid()).toMatchObject({ asking: true })
    await vi.waitFor(() => expect(many.doneCheck.paid()).toBeUndefined())
    vi.stubEnv('ANTHROPIC_API_KEY', 'x'); expect(many.doneCheck.paid()).toMatchObject({ why: expect.stringContaining('API') })
  })

  it('확인하는 대화가 한도에 걸리면 풀릴 때까지 기다린다. 진척 없이 3번 되풀이하면 이유를 준다. 앱이 다시 켜져도 같다', async () => {
    extra(home(), 'off')
    const was = flow, HOUR = 3_600_000
    flow = async function* (): AsyncIterable<RunEvent> { yield { type: 'session', id: 's' }; yield { type: 'result', ok: false, error: "You've hit your 5-hour limit · resets in 2h" } }
    try {
      const id = many.create({ rid: 'p', text: '확인', write: 'read' }).id
      expect(many.doneCheck.rest(id)).toBeUndefined()
      await vi.waitFor(() => expect(many.doneCheck.rest(id)).toBe('wait'))
      let at = Date.now()
      for (let i = 0; i < 6 && many.doneCheck.rest(id) === 'wait'; i++) { at += 6 * HOUR; const n = many.get(id).items.length; many.tickLimits(at); await vi.waitFor(() => { expect(many.get(id).items.length).toBeGreaterThan(n); expect(many.get(id).state).toBe('error') }) }
      expect(many.doneCheck.rest(id)).toEqual({ why: expect.stringContaining('3번 되풀이') })
    } finally { flow = was }
    expect(many.doneCheck.rest('20260101-00000000')).toBeUndefined()
  })

  it('상태 파일을 잃으면 맡긴 조각의 확인 예약만 끈다', async () => {
    extra(home(), 'off')
    const { id, c } = await unit(), other = await unit()
    delete other.c.entrust
    for (const x of [id, other.id]) many.setAlarm(x, { minutes: 1, check: '계산' })
    many.entrust.quietAll()
    await vi.waitFor(() => expect(c.jobs!.at(-1)).toMatchObject({ state: 'stopped' }))
    expect(other.c.jobs!.at(-1)).toMatchObject({ state: 'running' })
  })

  it('정한 값까지 썼거나 돈이 들 수 있는 계정은 건너뛴다. 목록에 없는 계정의 값은 옮길 때와 같다', () => {
    extra(home(), 'off', 85); extra(book.dirOf(two)!, 'off', 10)
    expect(many.entrust.account()).toEqual({ id: 'default' }) // 이어서 할 계정을 정하지 않았으면 끝까지
    next.set([{ kind: 'claude', id: two, upTo: 80 }])
    expect(many.entrust.account()).toEqual({ id: two })
    extra(book.dirOf(two)!, 'on')
    expect(many.entrust.account()).toMatchObject({ why: expect.stringMatching(/80%까지 썼거나.*추가 사용량이 켜져/) })
  })

  it('독립 검토는 대화의 계정이 아니라 기본 계정의 돈을 본다: 추가 사용량 · 환경의 API 키 · 바꾼 기본 계정', () => {
    extra(home(), 'off'); extra(book.dirOf(two)!, 'on')
    expect(many.entrust.paid()).toBeUndefined()
    book.setRole('base', two)
    expect(many.entrust.paid()).toMatchObject({ why: expect.stringContaining('추가 사용량') })
    book.setRole('base', 'default'); vi.stubEnv('ANTHROPIC_API_KEY', 'x')
    expect(many.entrust.paid()).toMatchObject({ why: expect.stringContaining('API') })
  })
})
