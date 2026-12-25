// 완료를 확인하는 대화 (명세 133 PR 2c): 언제 열고, 답을 어떻게 읽고, 실패하면 어떻게 되는가 (C22 · C23 · C48)
import { readSpecDoc, type SpecPr } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appDocsChecker, type CheckDeps } from './appDocsCheck.js'
import { askedOf, donePrompt, nextDone, readDone } from './appDocsDone.js'
import type { DocChats } from './appDocsWrite.js'
import { DAY, fixture, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
const LIST = '- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림)\n  - 근거: `a.png`'
const ready = (conditions = LIST) => specText('2026-12-24 사용자: 「승인」').replace('- C1. 하나 (시험)', () => conditions)
const SECOND = '.agents/specs/6-second.md', END = '\nEND OF ANSWER', OK = `C1: 맞음\nC2: 맞음${END}`
let f: Fixture, a: ReturnType<Fixture['start']>
const begin = (files: Record<string, string> = { [SPEC]: ready() }) => { f = fixture(files); a = f.start() }
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const fetch = () => f.g(f.root, 'fetch', '-q', 'origin')
const spec = async (p = SPEC) => (await a.docs.list()).docs.find((d) => d.path === p)!.spec!
const row = () => a.checker.rows().find((r) => r.kind === 'done')
const wait = (min: number) => { f.st.later += min * 60_000 }

describe('확인하는 대화', () => {
  beforeEach(() => begin())
  it('근거가 다 붙으면 읽기만인 대화 하나를 열고, 모두 맞으면 에이전트가 손대지 않아도 완료다', async () => {
    expect((await spec()).state).toBe('진행 중')
    await a.checker.tick(); wait(120); await a.checker.tick()
    expect(f.made).toHaveLength(1)
    expect(f.made[0]).toMatchObject({ rid: '_app', write: 'read', text: expect.stringContaining('- C2. 둘 (그림)\n  evidence: `a.png`') })
    expect(f.made[0]!.text).not.toContain('차례대로 한다')
    f.answer('made-1', `모두 보았습니다.\n${OK}`); await a.checker.tick()
    expect((await spec()).state).toBe('완료')
    await settle()
    expect(f.st.prs[0]).toMatchObject({ title: '앱 문서: 「5 보기 명세」 확인한 결과를 적음', body: expect.stringContaining('앱이 연 확인 대화의 결과를 앱이 적은 PR입니다.') })
    expect(f.onMain(SPEC)).toContain(`  - 근거: #8\n  - 확인: ${DAY} · 맞음 · 앱이 연 확인 대화`)
    expect((await spec()).state).toBe('완료')
    await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
  it('어긋난 조건은 [x]를 지우고 맡은 대화에 알린다. 새 근거가 붙으면 그 조건만 다시 확인한다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 }))
    await a.checker.tick()
    f.answer('made-1', `C1: 맞음\nC2: 어긋남 — 그림에 단추가 없다${END}`); await a.checker.tick(); await settle()
    expect(await spec()).toMatchObject({ state: '진행 중', conditions: { done: 1 } })
    expect(f.onMain(SPEC)).toContain('- [ ] C2. 둘 (그림)')
    expect(f.sent).toMatchObject([{ id: 'c1', text: expect.stringContaining('C2: 그림에 단추가 없다') }])
    await a.checker.tick(); expect(f.made).toHaveLength(1)
    f.mainChanged(SPEC, f.onMain(SPEC).replace('- [ ] C2', '- [x] C2').replace('`a.png`', '`b.png`')); fetch()
    await a.checker.tick(); expect(f.made).toHaveLength(2)
    expect(f.made[1]!.text).toContain('C2. 둘'); expect(f.made[1]!.text).not.toContain('- C1. 하나')
  })
  it.each([['끊긴 대화', null], ['조건 하나가 빠진 답', `C1: 맞음${END}`], ['끝나지 않은 답', 'C1: 맞음\nC2: 맞음']])('실패하면 다시 열지 않고 한 번만 알린다: %s (C48)', async (_n, said) => {
    await a.checker.tick()
    if (said === null) f.rows.delete('made-1'); else f.answer('made-1', said)
    await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed', error: expect.any(String) })
    wait(24 * 60); await a.checker.tick(); a = f.start(); await a.checker.tick()
    expect(f.made).toHaveLength(1); expect(a.checker.rows()).toHaveLength(1); expect(f.st.prs).toHaveLength(0)
    a.checker.drop(row()!.id); expect(row()).toBeDefined()
    // 사용자가 누르면 새로 연다. 두 번 눌러도 하나다
    await a.checker.start({ kind: 'done', path: SPEC }); await a.checker.start({ kind: 'done', path: SPEC })
    expect(f.made).toHaveLength(2)
    f.answer('made-2', OK); await a.checker.tick()
    expect((await spec()).state).toBe('완료')
  })
  it('확인하는 사이 근거가 바뀌었으면 적지 않고 새 글로 다시 연다', async () => {
    await a.checker.tick()
    f.mainChanged(SPEC, ready().replace('#8', '#9')); fetch()
    f.answer('made-1', OK); await a.checker.tick()
    expect((await a.docs.list()).writes).toEqual([]); expect(f.made).toHaveLength(2)
  })
  it('결과를 적지 못하면 실패로 남기고, 다시 누르면 답은 두고 적기만 한다', async () => {
    await a.checker.tick()
    vi.spyOn(a.writer, 'reviewed').mockRejectedValueOnce(new Error('적을 수 없음'))
    f.answer('made-1', OK); await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed', error: expect.stringContaining('적을 수 없음') })
    await a.checker.start({ kind: 'done', path: SPEC })
    expect(f.made).toHaveLength(1); expect((await spec()).state).toBe('완료')
  })
  it('적은 결과가 글에 남지 않으면 한 번 알리고 저절로 다시 열지 않는다', async () => {
    f.st.checks = 'FAILURE'
    await a.checker.tick(); f.answer('made-1', OK); await a.checker.tick(); await settle()
    const w = (await a.docs.list()).writes[0]!
    expect(w.state).toBe('blocked')
    await a.writer.choose({ id: w.id, act: 'drop' }); await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed' }); expect(f.made).toHaveLength(1)
  })
  it('바뀐 것이 없으면 목록을 다시 만들지 않는다. 견줌이 실패해도 확인은 이어진다', async () => {
    await a.checker.tick()
    const list = vi.spyOn(a.docs, 'list')
    for (let i = 0; i < 3; i++) { wait(1); await a.checker.tick() }
    expect(list.mock.calls.length).toBeLessThanOrEqual(1)
  })
  it('다른 컴퓨터가 확인한 결과를 이미 올렸으면 열지 않고 한참 뒤에 본다', async () => {
    const on = vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 9, branch: 'x', title: '앱 문서: 「5 보기 명세」 확인한 결과를 적음' }])
    await a.checker.tick(); wait(5); await a.checker.tick()
    expect(f.made).toHaveLength(0); expect(on).toHaveBeenCalledTimes(1)
    on.mockResolvedValue([]); wait(60); await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
})

it('한 번에 하나만 열고, 하나가 실패해도 다음 명세로 이어진다', async () => {
  begin({ [SPEC]: ready(), [SECOND]: ready() })
  await a.checker.tick(); await a.checker.tick(); expect(f.made).toHaveLength(1)
  f.rows.delete('made-1'); await a.checker.tick(); expect(f.made).toHaveLength(2)
  f.answer('made-2', OK); await a.checker.tick()
  expect([(await spec()).state, (await spec(SECOND)).state]).toEqual(['진행 중', '완료'])
})
it('해 볼 방법이 없으면 초안을 함께 받아 「초안」으로 적는다. 이 컴퓨터의 경로가 든 답은 적지 않는다', async () => {
  begin({ [SPEC]: ready(`${LIST.split('\n- [x] C2')[0]}\n- C3. 셋 (사용자 확인)`) })
  await a.checker.tick()
  expect(f.made[0]!.text).toContain('TRY C1:')
  f.answer('made-1', `C1: 맞음\nTRY C3: 「설정」을 열면 셋이 보인다 · 화면 \`#/settings\`${END}`); await a.checker.tick()
  expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C3' }] })
  expect((await spec()).conditions.list[1]!.how).toEqual({ text: '「설정」을 열면 셋이 보인다', to: '#/settings', draft: true })
  await expect(a.checker.start({ kind: 'done', path: SPEC })).rejects.toThrow('확인할 조건이 없습니다')
})
it('이 컴퓨터의 경로가 든 결과는 저장소에 적지 않고 실패로 알린다', async () => {
  begin()
  await a.checker.tick(); f.answer('made-1', `C1: 맞음\nC2: 어긋남 — /Users/someone/a.png가 없다${END}`); await a.checker.tick()
  expect(row()).toMatchObject({ state: 'failed', error: expect.stringContaining('공개 저장소') })
  expect((await a.docs.list()).writes).toEqual([])
})

describe('확인 못 함 (명세 137)', () => {
  beforeEach(() => begin())
  it('이유를 글에 적고 사용자의 확인 항목으로 보낸다. 맡은 대화에는 어긋났다고 알리지 않고, 다시 확인하지도 않는다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 }))
    await a.checker.tick()
    expect(f.made[0]!.text).toContain('"C1: 확인 못 함 — ')
    f.answer('made-1', `C1: 맞음\nC2: 확인 못 함 — 휴대폰에서 봐야 함\nTRY C2: 휴대폰에서 목록을 연다${END}`); await a.checker.tick(); await settle()
    expect(f.onMain(SPEC)).toContain(`- [x] C2. 둘 (그림)\n  - 근거: \`a.png\`\n  - 확인: ${DAY} · 확인 못 함 · 휴대폰에서 봐야 함 · 앱이 연 확인 대화\n  - 해 보기 (초안): 휴대폰에서 목록을 연다`)
    expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }], conditions: { done: 1 } })
    wait(24 * 60); await a.checker.tick()
    expect(f.sent).toEqual([]); expect(f.made).toHaveLength(1); expect(row()).toMatchObject({ state: 'done' })
  })
  it('사용자가 화면에서 「확인함」을 눌러야 완료다. 에이전트가 글에 적은 「확인함」으로는 닫히지 않는다', async () => {
    await a.checker.tick(); f.answer('made-1', `C1: 맞음\nC2: 확인 못 함 — 휴대폰에서 봐야 함${END}`); await a.checker.tick(); await settle()
    const sum = (await spec()).conditions.list[1]!.sum, was = f.onMain(SPEC)
    f.mainChanged(SPEC, was.replace('앱이 연 확인 대화\n\n', `앱이 연 확인 대화\n  - 확인함: ${DAY} · 사용자가 누름\n\n`)); fetch()
    expect((await spec()).conditions.list[1]).toMatchObject({ claimed: DAY, confirmed: null })
    expect((await spec()).state).toBe('확인 기다림')
    await a.writer.do({ op: 'confirm', path: SPEC, id: 'C2', sum }); await settle(); fetch()
    expect((await spec()).state).toBe('완료')
  })
})

describe('돈과 한도 (명세 137)', () => {
  type Port = NonNullable<ReturnType<NonNullable<CheckDeps['accounts']>>>
  let paid: ReturnType<Port['paid']>, rest: ReturnType<Port['rest']>, opened: { b: NewChatBody; link: unknown }[]
  const make = () => appDocsChecker({ docs: a.docs, writer: a.writer, configDir: f.config, now: () => new Date(Date.parse(`${DAY}T12:00:00`) + f.st.later), accounts: () => ({ paid: () => paid, rest: () => rest }), chats: (): DocChats => ({
    get: (id) => f.rows.get(id)!, send: () => {}, specClaims: async () => ({ claims: [], at: null, error: null }),
    create: (b, link) => { opened.push({ b, link }); const c = { id: `k${opened.length}`, state: 'running' as const, items: [] }; f.rows.set(c.id, c); return c },
  }) })
  const only = (c: ReturnType<typeof make>) => c.rows().filter((r) => r.kind === 'done')
  beforeEach(() => { begin({ [SPEC]: ready(), [SECOND]: ready() }); paid = undefined; rest = undefined; opened = [] })
  it('돈이 들 수 있는 계정이면 대화를 열지 않고 명세마다 이유를 남긴다. 저절로 다시 열지 않고, 사용자가 누르면 연다', async () => {
    paid = { why: '추가 사용량이 켜져 있음' }
    let c = make(); await c.tick(); wait(24 * 60); await c.tick(); c = make(); await c.tick()
    expect(opened).toEqual([])
    expect(only(c).map((r) => [r.path, r.state, r.chat, r.error])).toEqual([SPEC, SECOND].map((p) => [p, 'failed', null, '돈이 들 수 있어 확인하는 대화를 열지 않음: 추가 사용량이 켜져 있음']))
    await c.start({ kind: 'done', path: SPEC })
    expect(opened).toMatchObject([{ b: { write: 'read' }, link: { typed: true } }])
    expect(only(c).filter((r) => r.path === SPEC)).toMatchObject([{ state: 'running', chat: 'k1' }])
  })
  it('새로 읽는 동안은 기다리고, 돈이 들지 않으면 연다. 10분이 지나도 모르면 돈이 드는 쪽으로 본다', async () => {
    paid = { why: '확인하지 못함', asking: true }
    const c = make(); await c.tick(); wait(5); await c.tick()
    expect([opened.length, only(c).length]).toEqual([0, 0])
    paid = undefined; wait(1); await c.tick()
    expect(opened).toMatchObject([{ link: undefined }])
    f.rows.set('k1', { id: 'k1', state: 'idle', items: [{ kind: 'text', at: DAY, text: OK }] }); paid = { why: '확인하지 못함', asking: true }
    await c.tick(); wait(9); await c.tick(); expect(only(c)).toHaveLength(1)
    wait(1); await c.tick()
    expect(only(c)).toMatchObject([{ state: 'done' }, { path: SECOND, state: 'failed', error: expect.stringContaining('확인하지 못함') }]); expect(opened).toHaveLength(1)
  })
  it('모르는 계정이라 열지 않은 확인은 계정을 읽게 되면 한 번만 더 본다. 돈이 든다고 읽히면 그 이유로 남는다', async () => {
    const unknown = { why: '확인하지 못함', asking: true as const }, refuse = async (x: ReturnType<typeof make>) => { paid = unknown; await x.tick(); wait(10); await x.tick() }, states = (x: ReturnType<typeof make>) => only(x).map((r) => r.state)
    let c = make(); await refuse(c); wait(24 * 60); await c.tick()
    expect([states(c), opened.length]).toEqual([['failed', 'failed'], 0])
    // 앱이 다시 켜진 뒤 읽게 됐다. 여는 순간 다시 모르면 그것이 마지막이다
    c = make(); const real = a.docs.list; let once = true
    paid = undefined
    a.docs.list = async () => { if (once) { once = false; paid = unknown } return real() }
    await c.tick(); wait(10); await c.tick(); a.docs.list = real
    expect([states(c), opened.length]).toEqual([['failed', 'failed'], 0])
    paid = undefined; wait(24 * 60); await c.tick(); await c.tick(); expect(opened).toHaveLength(0)
  })
  it('모르던 계정이 돈이 들지 않으면 그 확인을 열고, 돈이 들면 열지 않는다', async () => {
    paid = { why: '확인하지 못함', asking: true }
    const c = make(); await c.tick(); wait(10); await c.tick(); expect(only(c)).toHaveLength(2)
    paid = undefined; await c.tick()
    expect(opened).toHaveLength(1); expect(only(c).find((r) => r.path === SPEC)).toMatchObject({ state: 'running' })
    f.rows.set('k1', { id: 'k1', state: 'idle', items: [{ kind: 'text', at: DAY, text: OK }] }); paid = { why: '추가 사용량이 켜져 있음' }
    await c.tick(); await c.tick()
    expect(only(c).find((r) => r.path === SECOND)).toMatchObject({ state: 'failed', error: expect.stringContaining('추가 사용량이 켜져') }); expect(opened).toHaveLength(1)
    paid = undefined; wait(24 * 60); await c.tick(); expect(opened).toHaveLength(1)
  })
  it('한도에 걸려 끊긴 확인은 실패도 어긋남도 아니다. 앱이 다시 켜져도 기다리고, 이은 뒤의 답을 읽는다', async () => {
    let c = make(); await c.tick()
    f.rows.set('k1', { id: 'k1', state: 'error', items: [{ kind: 'text', at: DAY, text: 'C1: 맞음\nC2: 어긋남 — 아직 보는 중' }] }); rest = 'wait'
    await c.tick(); wait(5 * 60); c = make(); await c.tick()
    expect(only(c)).toMatchObject([{ state: 'running', error: null }]); expect(opened).toHaveLength(1)
    expect((await spec()).conditions.list.map((x) => x.review)).toEqual([null, null])
    rest = undefined; f.rows.set('k1', { id: 'k1', state: 'idle', items: [...f.rows.get('k1')!.items, { kind: 'text', at: DAY, text: OK }] })
    await c.tick(); expect((await spec()).state).toBe('완료')
  })
  it('되풀이 한도에 걸리거나 돈 때문에 잇지 못하면 그 이유로 한 번 실패한다', async () => {
    const c = make(); await c.tick()
    f.rows.set('k1', { id: 'k1', state: 'error', items: [] }); rest = { why: '고친 것 없이 3번 되풀이함' }
    await c.tick(); expect(only(c)[0]).toMatchObject({ path: SPEC, state: 'failed', error: '고친 것 없이 3번 되풀이함' })
    expect((await spec()).conditions.list.every((x) => x.checked && !x.review)).toBe(true)
  })
})

describe('답과 차례', () => {
  const read = (text: string, prs: SpecPr[] = []) => readSpecDoc(text, { file: SPEC, prs })
  const asked = askedOf(read(ready()))
  it('마지막으로 말한 결과를 읽고, 모르는 말과 빠진 조건은 받지 않는다', () => {
    expect(readDone('- **C1**: 어긋남 — 아직\nC1: 맞음\n`C2`: 어긋남', asked)!.results).toMatchObject([{ id: 'C1', ok: true }, { id: 'C2', ok: false, text: '이유를 적지 않음' }])
    for (const bad of ['', 'C1: 맞음', 'C1: 맞음\nC2: 맞음직함', 'C1: 맞음\nC2: 모름', 'C1: 맞음\nC20: 맞음']) expect(readDone(bad, asked), bad).toBeNull()
  })
  it('「확인 못 함」은 이유가 있을 때만 받고, 맞음이나 어긋남으로 세지 않는다', () => {
    const got = readDone('C1: 맞음\nC2: 확인 못 함 — 실제 기기가 필요함\nTRY C2: 폰에서 연다', asked)!
    expect(got.results.map((r) => r.id)).toEqual(['C1']); expect(got.tries).toMatchObject([{ id: 'C2', unsure: '실제 기기가 필요함', text: '폰에서 연다' }])
    for (const bad of ['C2: 확인 못 함', 'C2: 확인 못 함 —', 'C2: 확인 못 함 — .', 'C2: 맞음\nC2: 확인 못 함', 'C2: 확인 못 함직 — 가']) expect(readDone(`C1: 맞음\n${bad}`, asked), bad).toBeNull()
    // 마지막 말을 읽는다
    expect(readDone('C1: 맞음\nC2: 확인 못 함 — 폰\nC2: 어긋남 — 없음', asked)).toMatchObject({ results: [{ ok: true }, { ok: false, text: '없음' }], tries: [] })
  })
  it('조건과 PR만 주고 명세의 방법은 주지 않는다', () => {
    const text = donePrompt(read(ready(), [{ number: 8, branch: 'x', state: 'merged', files: ['a.ts', SPEC], date: '2026-12-24' }]), asked, 'abc1234', () => 'RULES')
    expect(text).toContain('#8'); expect(text).toContain('abc1234'); expect(text).not.toContain('차례대로')
  })
  it('열린 PR이 있거나 GitHub를 읽지 못하면 열지 않고 기다린다', () => {
    const list = (s: ReturnType<typeof read>, error: string | null = null) => ({ docs: [{ path: SPEC, title: { ko: '' }, summary: null, updated: null, locked: false, highRisk: false, risk: [], chars: 0, spec: s, course: null }], prs: { at: null, error } })
    expect(nextDone(list(read(ready())), [])).toMatchObject({ open: [{ path: SPEC }], wait: false })
    expect(nextDone(list(read(ready()), 'offline'), [])).toEqual({ open: [], wait: true, lost: [] })
    expect(nextDone(list(read(ready(), [{ number: 9, branch: 'x', state: 'open', files: ['a.ts', SPEC] }])), [])).toEqual({ open: [], wait: true, lost: [] })
  })
})
