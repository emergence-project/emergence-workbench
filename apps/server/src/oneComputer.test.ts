// 앱이 저절로 여는 일은 한 컴퓨터만 (12/27): 완료의 확인과 승인 전 견줌을 컴퓨터 세 대가 하나씩 열어 대화와 PR이 셋이 됐다.
// 두 컴퓨터는 설정 폴더 · 앱 저장소의 사본 · 개인 저장소의 사본이 따로이고, GitHub(빈 저장소)는 같다
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readSpecDoc, specCompare } from '@rw/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appDocsChecker } from './appDocsCheck.js'
import { DAY, fixture, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'
import { CLAIM_TTL_MS, readClaims, writeClaim } from './feedbackClaims.js'
import { publishFeedback } from './feedbackPublish.js'
import { oneComputer } from './oneComputer.js'
import { ensurePersonalClone, pullPersonal } from './personalRepo.js'

vi.setConfig({ testTimeout: 60_000 })
const END = '\nEND OF ANSWER', OK = `C1: 맞음\nC2: 맞음${END}`, BAD = `C1: 맞음\nC2: 어긋남 — 그림에 단추가 없다${END}`
const ready = specText('2026-12-24 사용자: 「승인」').replace('- C1. 하나 (시험)', () => '- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림)\n  - 근거: `a.png`')
type App = ReturnType<Fixture['start']>
let f: Fixture, apps: App[] = []
afterEach(async () => { for (const a of apps) await a.writer.idle(); apps = []; f.clean() })
const wait = (min: number) => { f.st.later += min * 60_000 }
const clock = () => Date.parse(`${DAY}T12:00:00`) + f.st.later

/** 개인 저장소의 사본 하나 */
async function personal(name: string) {
  const remote = path.join(f.tmp, 'personal.git'), dir = path.join(f.tmp, `${name}-personal`)
  if (!f.g(f.tmp, 'ls-remote', remote).trim()) {
    const seed = path.join(f.tmp, 'seed')
    f.g(f.tmp, 'clone', '-q', remote, seed); f.put(seed, 'feedback/2026-12-25.md', '# 피드백 2026-12-25\n'); f.g(seed, 'add', '-A'); f.g(seed, 'commit', '-qm', 'seed'); f.g(seed, 'push', '-q', 'origin', 'HEAD:main')
  }
  await ensurePersonalClone(dir, remote)
  f.g(dir, 'config', 'user.name', name); f.g(dir, 'config', 'user.email', `${name}@t`)
  const fb = path.join(dir, 'feedback')
  return { fb, deps: { dir: fb, machine: name, pull: () => pullPersonal(dir), publish: () => publishFeedback(fb) } }
}
function begin(files: Record<string, string>) {
  f = fixture(files)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(f.tmp, 'personal.git')])
}
async function computer(name: string) {
  const p = await personal(name), at = f.computer(name)
  const start = () => { const a = f.start(at, oneComputer(p.deps, clock)); apps.push(a); return a }
  return { ...p, at, start, fetch: () => f.g(at.root, 'fetch', '-q', 'origin') }
}
const both = (a: App, b: App) => Promise.all([a.checker.tick(), b.checker.tick()])
const settle = async (a: App) => { await a.writer.pump(); await a.writer.idle() }
const review = (id: string) => readSpecDoc(f.onMain(SPEC), { file: SPEC }).conditions.list.find((c) => c.id === id)!.review?.text ?? ''

describe('두 컴퓨터가 같은 때에 돌아도 하나', () => {
  it.each([
    ['완료의 확인', { [SPEC]: ready }, OK, '확인한 결과를 적음'],
    ['승인 전 견줌', { [SPEC]: specText() }, `RESULT: 맞음${END}`, '견준 결과를 적음'],
  ])('%s: 대화도 PR도 하나다', async (_n, files, answer, title) => {
    begin(files)
    const A = await computer('alpha'), B = await computer('beta'), a = A.start(), b = B.start()
    for (let i = 0; i < 4; i++) { await both(a, b); wait(1) }
    expect(f.made).toHaveLength(1)
    f.answer('made-1', answer); f.st.checks = 'PENDING'
    for (let i = 0; i < 3; i++) { await both(a, b); await settle(a); await settle(b); wait(1) }
    expect(f.st.prs.map((p) => p.title)).toEqual([expect.stringContaining(title)])
    // 합친 뒤에도 다른 컴퓨터가 또 열지 않는다
    f.st.checks = 'SUCCESS'; await settle(a); await settle(b); A.fetch(); B.fetch()
    for (let i = 0; i < 3; i++) { wait(61); await both(a, b) }
    expect(f.st.prs.map((p) => p.state)).toEqual(['merged']); expect(f.made).toHaveLength(1)
  })
  it('사용자가 「다시 확인」을 누르면 다른 컴퓨터가 맡았어도 바로 연다', async () => {
    begin({ [SPEC]: ready })
    const A = await computer('alpha'), B = await computer('beta'), a = A.start(), b = B.start()
    await a.checker.tick(); wait(1); await a.checker.tick(); expect(f.made).toHaveLength(1)
    await b.checker.start({ kind: 'done', path: SPEC }); expect(f.made).toHaveLength(2)
    await b.checker.tick(); expect(readClaims(B.fb)[`앱 문서 완료 확인 ${SPEC}`]?.machine).toBe('alpha')
  })
})

describe('맡은 컴퓨터가 해내지 못하면 다른 컴퓨터가 이어받는다', () => {
  it('꺼졌으면 맡음이 풀린 뒤에 연다. 켜져 있는 동안은 오래 걸려도 늘어나 열지 않는다', async () => {
    begin({ [SPEC]: ready })
    const A = await computer('alpha'), B = await computer('beta'), a = A.start(), b = B.start()
    await both(a, b); wait(1); await both(a, b); expect(f.made).toHaveLength(1)
    for (let i = 0; i < 5; i++) { wait(61); await both(a, b) }
    expect(f.made).toHaveLength(1)
    // alpha가 꺼졌다
    const on = readClaims(B.fb)[`앱 문서 완료 확인 ${SPEC}`]!.machine === 'alpha' ? b : a
    wait(61); await on.checker.tick(); expect(f.made).toHaveLength(1)
    for (let i = 0; i < 4; i++) { wait(61); await on.checker.tick() }
    wait(1); await on.checker.tick(); expect(f.made).toHaveLength(2)
  })
  it('확인이 실패하면 바로 풀어 다른 컴퓨터가 연다. 실패한 컴퓨터는 다시 열지 않는다', async () => {
    begin({ [SPEC]: ready })
    const A = await computer('alpha'), B = await computer('beta'), a = A.start(), b = B.start()
    await a.checker.tick(); wait(1); await a.checker.tick(); await b.checker.tick(); expect(f.made).toHaveLength(1)
    f.answer('made-1', '끝나지 않은 답'); await a.checker.tick(); expect(readClaims(A.fb)).toEqual({})
    wait(61); await both(a, b); wait(1); await both(a, b); expect(f.made).toHaveLength(2)
    expect(b.checker.rows()).toMatchObject([{ state: 'running' }]); expect(a.checker.rows()).toMatchObject([{ state: 'failed' }])
  })
})

describe('올리기 직전에 다시 본다', () => {
  const state = async (x: App) => (await x.docs.list()).docs.find((y) => y.path === SPEC)!.spec!.state
  const later = async (x: App) => { for (let i = 0; i < 3; i++) { wait(11); await settle(x); await x.checker.tick() } }
  /** 맡음 없이 두 컴퓨터가 저마다 확인했다 (옛 버전의 앱이 함께 돌 때) */
  const twice = async (first: string, second: string) => {
    begin({ [SPEC]: ready }); f.st.checks = 'PENDING'
    const A = f.computer('alpha'), B = f.computer('beta'), a = f.start(A), b = f.start(B); apps.push(a, b)
    await both(a, b); expect(f.made).toHaveLength(2)
    f.answer(a.checker.rows()[0]!.chat!, first); f.answer(b.checker.rows()[0]!.chat!, second)
    await a.checker.tick(); await settle(a)
    return { a, b }
  }
  it('같은 확인의 PR이 이미 열려 있으면 올리지 않고 들고 있다가, 합쳐지면 치운다', async () => {
    const { a, b } = await twice(BAD, OK)
    await b.checker.tick(); await settle(b)
    expect(f.st.prs).toHaveLength(1); expect((await b.docs.list()).writes).toMatchObject([{ state: 'opening', did: ['review'] }])
    f.st.checks = 'SUCCESS'; await settle(a); wait(1); await settle(b); await settle(b); await later(b)
    expect(review('C2')).toContain('어긋남'); expect(f.st.prs).toHaveLength(1); expect((await b.docs.list()).writes).toEqual([])
  })
  it.each([['닫히면 바로', 1], ['막힌 채 열려 있으면 한 시간 뒤에', 61]])('먼저 연 PR이 합쳐지지 못하면 들고 있던 결과를 올린다: %s', async (_n, min) => {
    const { b } = await twice(OK, OK)
    await b.checker.tick(); await settle(b); expect(f.st.prs).toHaveLength(1)
    if (min === 1) f.g(f.origin, 'branch', '-D', f.st.prs[0]!.branch)
    else { f.st.checks = 'FAILURE'; wait(50); await settle(b); expect(f.st.prs).toHaveLength(1); wait(-50) }
    f.st.checks = 'SUCCESS'; wait(min); await settle(b); await settle(b)
    expect(f.st.prs.map((p) => p.state)).toEqual([min === 1 ? 'closed' : 'open', 'merged'])
    expect(await state(b)).toBe('완료'); expect(b.checker.rows()).toMatchObject([{ state: 'done' }])
  })
  it('먼저 연 PR이 푸시나 댓글로 계속 바뀌어도 연 지 한 시간이면 들고 있던 「어긋남」을 올린다', async () => {
    const { b } = await twice(OK, BAD)
    await b.checker.tick()
    const look = async (min: number) => { wait(min); f.st.prs[0]!.touched = new Date(clock()).toISOString(); await settle(b); return f.st.prs.length }
    expect(await look(0)).toBe(1); expect(await look(30)).toBe(1); expect(await look(25)).toBe(1); expect(await look(6)).toBe(2)
    expect(f.st.prs.map((p) => p.state)).toEqual(['open', 'open'])
    f.st.checks = 'SUCCESS'; wait(1); await settle(b); expect(review('C2')).toContain('어긋남')
  })
  it('GitHub에 오래 닿지 않던 컴퓨터가 돌아와도 방금 열린 다른 컴퓨터의 PR을 기다린다', async () => {
    begin({ [SPEC]: ready }); f.st.checks = 'PENDING'
    const a = f.start(f.computer('alpha')), b = f.start(f.computer('beta')); apps.push(a, b)
    await both(a, b); for (const x of [a, b]) f.answer(x.checker.rows()[0]!.chat!, OK)
    f.st.down = true; await b.checker.tick(); await settle(b); wait(120)
    f.st.down = false; await a.checker.tick(); await settle(a); wait(1); await settle(b)
    expect(f.st.prs).toHaveLength(1); expect((await b.docs.list()).writes).toMatchObject([{ did: ['review'] }])
  })
  it('오래 막힌 PR이 있어도 사용자가 「다시 확인」으로 얻은 결과는 바로 올린다', async () => {
    const { b } = await twice(BAD, `C1: 맞음${END}`)
    await b.checker.tick(); expect(b.checker.rows()).toMatchObject([{ state: 'failed' }])
    wait(120); await b.checker.start({ kind: 'done', path: SPEC })
    f.answer(`made-${f.made.length}`, OK); await b.checker.tick(); await settle(b)
    expect(f.st.prs.map((p) => p.state)).toEqual(['open', 'open'])
    f.st.checks = 'SUCCESS'; wait(1); await settle(b); expect(review('C2')).toContain('맞음')
  })
  it('main에 합친 「어긋남」을 다른 컴퓨터의 「맞음」이 덮지 않는다', async () => {
    const { a, b } = await twice(BAD, OK)
    f.st.checks = 'SUCCESS'; await settle(a); expect(review('C2')).toContain('어긋남')
    // beta는 main을 아직 받지 않았다
    await b.checker.tick(); await settle(b)
    expect(f.st.prs).toHaveLength(1); expect(review('C2')).toContain('어긋남')
  })
  it('「맞음」의 PR이 먼저 열렸어도 「어긋남」은 버리지 않는다. 「맞음」이 합쳐지면 그 위에 이유를 자르지 않고 적는다', async () => {
    const { a, b } = await twice(OK, `C1: 확인 못 함 — 휴대폰 · 실제 계정\nC2: 어긋남 — 제목 · 단추 · 그림이 없다${END}`)
    await b.checker.tick(); await settle(b)
    expect(f.st.prs.map((p) => p.state)).toEqual(['open']); expect(await state(b)).toBe('진행 중')
    f.st.checks = 'SUCCESS'; await settle(a); expect(review('C2')).toContain('맞음')
    wait(1); await settle(b); await later(b)
    expect(f.st.prs.map((p) => p.state)).toEqual(['merged', 'merged'])
    // 이유의 「·」는 칸을 나누는 기호라 적을 때 「,」로 바뀐다 (doc-check.ts reviewSpec)
    expect(review('C2')).toContain('· 어긋남 · 제목 , 단추 , 그림이 없다 ·'); expect(review('C1')).toContain('· 확인 못 함 · 휴대폰 , 실제 계정 ·')
    // alpha도 이제 완료로 보지 않고, 「맞음」을 다시 적지 않는다
    f.g(path.join(f.tmp, 'alpha-app'), 'fetch', '-q', 'origin'); await later(a)
    expect(await state(a)).toBe('진행 중'); expect(f.st.prs).toHaveLength(2)
  })
  it.each([['올리기 전에', false], ['답을 읽기 전에', true]])('%s 다른 컴퓨터의 「맞음」이 합쳐졌어도 「어긋남」을 적는다', async (_n, fetched) => {
    const { a, b } = await twice(OK, BAD)
    f.st.checks = 'SUCCESS'; await settle(a); expect(review('C2')).toContain('맞음')
    if (fetched) f.g(path.join(f.tmp, 'beta-app'), 'fetch', '-q', 'origin')
    await b.checker.tick(); await settle(b); await later(b)
    expect(review('C2')).toContain('어긋남'); expect(review('C1')).toContain('맞음'); expect(await state(b)).toBe('진행 중')
  })
  it('그사이 명세를 완료해 옮겼으면 「어긋남」을 막힌 일로 사용자에게 알린다', async () => {
    const { a, b } = await twice(OK, BAD)
    f.st.checks = 'SUCCESS'; await settle(a)
    f.mainChanged(SPEC.replace('specs/', 'specs/archive/'), f.onMain(SPEC)); f.mainChanged(SPEC, null)
    await b.checker.tick(); await settle(b); await settle(b)
    expect((await b.docs.list()).writes).toMatchObject([{ state: 'blocked', error: expect.stringContaining('C2 어긋남 — 그림에 단추가 없다') }])
  })
  it.each([['맞음', '빠짐 — 위험이 없다', '빠짐'], ['빠짐 — 위험이 없다', '맞음', '빠짐']])('견줌도 같다: 먼저 「%s」, 뒤에 「%s」', async (first, second, left) => {
    begin({ [SPEC]: specText() })
    const a = f.start(f.computer('alpha')), b = f.start(f.computer('beta')); apps.push(a, b)
    await both(a, b); f.answer('made-1', `RESULT: ${first}${END}`); f.answer('made-2', `RESULT: ${second}${END}`)
    const [x, y] = a.checker.rows()[0]!.chat === 'made-1' ? [a, b] : [b, a]
    await x.checker.tick(); await settle(x); await y.checker.tick(); await settle(y); await later(y)
    expect(specCompare(f.onMain(SPEC))!.text).toContain(left)
  })
  it('옛 글로 연 PR이 남아 있어도 바뀐 글의 새 결과는 올린다', async () => {
    const { b } = await twice(OK, OK)
    f.mainChanged(SPEC, f.onMain(SPEC).replace('`a.png`', '`b.png`')); f.g(path.join(f.tmp, 'beta-app'), 'fetch', '-q', 'origin')
    await b.checker.tick(); await b.checker.start({ kind: 'done', path: SPEC })
    f.answer(`made-${f.made.length}`, OK); await b.checker.tick(); await settle(b)
    expect(f.st.prs).toHaveLength(2)
  })
})

describe('한 대이거나 개인 저장소가 없을 때', () => {
  it('한 대면 한 차례 뒤에 열고, 앱이 다시 켜져도 하나다', async () => {
    begin({ [SPEC]: ready })
    const A = await computer('alpha')
    await A.start().checker.tick(); expect(f.made).toHaveLength(0)
    // 다시 켜지면 올렸는지 몰라 새로 적고 한 차례 더 기다린다
    const a = A.start(); wait(1); await a.checker.tick(); expect(f.made).toHaveLength(0)
    wait(1); await a.checker.tick(); expect(f.made).toHaveLength(1)
    wait(1); await A.start().checker.tick(); expect(f.made).toHaveLength(1)
  })
  it('개인 저장소가 없으면 전처럼 바로 연다', async () => {
    begin({ [SPEC]: ready }); const a = f.start(); apps.push(a)
    await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
  it('개인 저장소에 닿지 않으면 열지 않고 쉬었다가 다시 본다', async () => {
    begin({ [SPEC]: ready })
    const p = await personal('alpha'); let down = true
    const a = f.start(f.computer('alpha'), oneComputer({ ...p.deps, pull: async () => (down ? { ok: false } : p.deps.pull()) }, clock)); apps.push(a)
    await a.checker.tick(); wait(5); await a.checker.tick(); expect(f.made).toHaveLength(0)
    down = false; wait(6); await a.checker.tick(); wait(1); await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
})

describe('승인 전 견줌의 맡음', () => {
  const KEY = `앱 문서 승인 전 견줌 ${SPEC}`, DRAFT = '.agents/specs/7-draft.md'
  /** 이 컴퓨터의 대화 c1이 가진 초안 */
  const draft = (base: string) => {
    const dir = path.join(base, 'c1')
    f.g(f.tmp, 'clone', '-q', f.origin, dir); f.put(dir, DRAFT, specText()); f.g(dir, 'add', '-A'); f.g(dir, 'commit', '-qm', '초안')
  }
  it('실패해도 두 번 다시 할 때까지는 맡고 있고, 그 뒤에 풀어 다른 컴퓨터가 연다', async () => {
    begin({ [SPEC]: specText() })
    const A = await computer('alpha'), B = await computer('beta'), a = A.start(), b = B.start()
    await a.checker.tick(); wait(1); await a.checker.tick(); expect(f.made).toHaveLength(1)
    for (const n of [2, 3]) {
      f.answer(`made-${n - 1}`, '끝나지 않은 답'); await a.checker.tick()
      expect(readClaims(A.fb)[KEY]?.machine).toBe('alpha')
      wait(11); await both(a, b); expect(f.made).toHaveLength(n)
    }
    f.answer('made-3', '끝나지 않은 답'); await a.checker.tick(); expect(readClaims(A.fb)).toEqual({})
    wait(61); await b.checker.tick(); wait(1); await both(a, b); expect(f.made).toHaveLength(4)
    expect(b.checker.rows()).toMatchObject([{ state: 'running' }])
  })
  it('돈이 들 수 있어 열지 않으면 맡음을 푼다', async () => {
    begin({ [SPEC]: specText() })
    const A = await computer('alpha'), a = A.start(); let paid: { why: string } | undefined
    const make = () => appDocsChecker({ docs: a.docs, writer: a.writer, configDir: A.at.config, chats: () => { throw new Error('열지 않는다') }, accounts: () => ({ paid: () => paid, rest: () => undefined }), now: () => new Date(clock()), claims: oneComputer(A.deps, clock) })
    const c = make(); await c.tick(); expect(readClaims(A.fb)[KEY]?.machine).toBe('alpha')
    paid = { why: '추가 사용량이 켜져 있음' }; wait(1); await c.tick(); await c.tick()
    expect(c.rows()).toMatchObject([{ kind: 'compare', state: 'failed', error: expect.stringContaining('추가 사용량') }])
    expect(readClaims(A.fb)).toEqual({})
  })
  it('대화의 초안은 맡지 않고 바로 연다', async () => {
    begin({}); const A = await computer('alpha'), a = A.start(); draft(A.at.base)
    f.mainChanged(SPEC, null); A.fetch()
    await a.checker.tick(); expect(f.made).toMatchObject([{ text: expect.stringContaining(DRAFT) }])
    wait(1); await a.checker.tick(); expect(readClaims(A.fb)).toEqual({})
  })
  it('개인 저장소에 닿지 않아도 대화의 초안은 견준다', async () => {
    begin({ [SPEC]: specText() })
    const p = await personal('alpha'), at = f.computer('alpha'); let pulls = 0; draft(at.base)
    const a = f.start(at, oneComputer({ ...p.deps, pull: async () => { pulls++; return { ok: false } } }, clock)); apps.push(a)
    await a.checker.tick()
    expect(f.made).toMatchObject([{ text: expect.stringContaining(DRAFT) }]); expect(pulls).toBe(1)
  })
})

describe('맡음', () => {
  it('함께 적으면 먼저 올린 쪽이 남고, 먼저 적었어도 나중에 올린 쪽이 물러난다', async () => {
    begin({}); let now = clock()
    const A = await personal('alpha'), B = await personal('beta'), a = oneComputer(A.deps, () => now)
    // beta가 조금 먼저 적었지만 alpha가 먼저 올렸다. z = 합친 글이 beta의 글과 같지 않게 하는 다른 맡음
    writeClaim(A.fb, 'z', 'alpha', new Date(now))
    let up = async () => { up = async () => undefined; expect(await a.take('k')).toBe('wait') }
    const b = oneComputer({ ...B.deps, publish: async () => { await up(); return B.deps.publish() } }, () => now - 1000)
    expect(await b.take('k')).toBe('wait'); now += 60_000
    expect(await a.take('k')).toBe('mine'); expect(await b.take('k')).toBe('other')
  })
  it('올리기 전에 앱이 멈춰 남은 옛 맡음은, 그사이 맡은 컴퓨터를 이기지 못한다', async () => {
    begin({}); let now = clock()
    const A = await personal('alpha'), B = await personal('beta'), a = oneComputer(A.deps, () => now)
    writeClaim(B.fb, 'k', 'beta', new Date(now - 60_000))
    await a.take('k'); now += 60_000; expect(await a.take('k')).toBe('mine')
    const b = oneComputer(B.deps, () => now)
    expect(await b.take('k')).toBe('other'); expect(await a.take('k')).toBe('mine')
  })
  it('올리기가 한 번 부딪쳐도 다음에는 받아 누가 맡았는지 본다', async () => {
    begin({}); let now = clock(), bad = true
    const A = await personal('alpha'), B = await personal('beta'), a = oneComputer(A.deps, () => now)
    const b = oneComputer({ ...B.deps, publish: async () => { if (bad) { bad = false; f.g(B.fb, 'add', '-A'); f.g(B.fb, 'commit', '-qm', 'x'); throw new Error('cannot lock ref') } return B.deps.publish() } }, () => now)
    expect(await b.take('k')).toBe('offline'); await a.take('k'); now += 60_000
    expect(await b.take('k')).toBe('other'); expect(await a.take('k')).toBe('mine')
  })
  it('올리지 못한 맡음은 남기지 않는다. 다른 컴퓨터의 맡음은 풀거나 늘리지 않는다', async () => {
    begin({}); let now = clock()
    const A = await personal('alpha'), B = await personal('beta'), b = oneComputer(B.deps, () => now)
    expect(await oneComputer({ ...A.deps, publish: async () => { throw new Error('offline') } }, () => now).take('k')).toBe('offline')
    expect(readClaims(A.fb)).toEqual({})
    const a = oneComputer(A.deps, () => now)
    await a.take('k'); await b.take('k'); await b.release('k'); now += CLAIM_TTL_MS * 0.6; await b.keep('k')
    expect(readClaims(B.fb).k?.machine).toBe('alpha')
    await a.keep('k'); now += CLAIM_TTL_MS * 0.6; expect(await b.take('k')).toBe('other')
    await a.release('k'); expect(await b.take('k')).toBe('wait')
  })
})
