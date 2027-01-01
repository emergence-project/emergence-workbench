// 조각이 모두 합쳐진 뒤의 완료 조건 확인 (명세 137 PR 2b). 명세의 글은 진짜 읽는 함수로 읽고, 대화 · 확인 줄 · 시계는 가짜다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { confirmCondition, okKey, readSpecDoc, reviewSpec, toReview } from '@rw/core'
import type { AppDoc, AppDocCheck, AppDocWrite } from '@rw/core/contract/appDocs'
import { Entrust, type EntrustChats, type UnitLook } from './entrust.js'

const MIN = 60_000, SPEC = '.agents/specs/1-s.md', OTHER = '.agents/specs/2-s.md', GOOD = '(PR #900)'
type Cond = { x?: boolean; proof?: string; user?: boolean }
const textOf = (conds: Cond[]) => `---\narea: [가]\n---\n# 1 명세\n\n**목표.** 글.\n\n**완료 조건.**\n${conds.map((c, i) => `- [${c.x ? 'x' : ' '}] C${i + 1}. 조건 ${i + 1} (${c.user ? '사용자 확인' : '시험'})${c.proof ? `\n  - 근거: ${c.proof}` : ''}`).join('\n')}\n\n**승인.** 2026-01-01 「승인」\n`

let dir: string, at: number, text: string, units: Record<string, 'wait' | 'open' | 'merged'>, fixPrs: { pr: number; state: 'open' | 'merged' }[], chats: Map<string, { spec: string; unit: string; first: string } & Partial<UnitLook>>, checks: AppDocCheck[], writes: AppDocWrite[]
let quiet: [string, string | undefined][], paid: Map<string, { why: string; asking?: true }>, risk: 'yes' | 'no', runner: Entrust, pressed: Record<string, { sum: string; date: string }>, two: boolean
const port: EntrustChats = {
  open: async ({ spec, unit }, first) => { const id = `c${chats.size + 1}`; chats.set(id, { spec, unit, first, state: 'live' }); return { chat: id, opened: true } },
  mine: () => undefined, paid: (id) => paid.get(id ?? ''), refresh: () => {}, release: () => {}, quietAll: () => {},
  look: async (id) => { const c = chats.get(id); if (!c) return { chat: id, state: id === 'k' ? 'live' : 'gone' }; const { spec: _s, unit: _u, first: _f, ...l } = c; return { chat: id, state: 'idle', ...l } },
  say: () => {}, risk: async () => risk, review: async () => {}, reviewed: () => ({ running: false, found: [] }),
  quiet: (id, stop) => { quiet.push([id, stop]) }, over: () => {}, account: () => ({ id: 'default' }), usage: () => [],
}
const facts = async () => {
  const one = (p: string, course: unknown[]) => ({ path: p, title: { ko: p === SPEC ? '1 명세' : '2 명세' }, risk: [], spec: { ...readSpecDoc(text, { file: p, pressed }), paths: [`${p}/`], questions: [] }, course: { units: course, judgments: [], lost: [], branches: [] } } as unknown as AppDoc)
  const row = (u: string[], state: string, pr: number | null) => ({ units: u, name: null, title: null, pr, state })
  return { docs: [one(SPEC, [...Object.entries(units).map(([u, s]) => row([u], s, s === 'wait' ? null : 900)), ...fixPrs.map((f) => row([], f.state, f.pr))]), ...(two ? [one(OTHER, [row(['1'], 'wait', null)])] : [])], checks, writes, overlaps: () => ({ mine: [], rows: [] }) }
}
const make = () => new Entrust({ file: path.join(dir, 'e.json'), chats: () => port, now: () => at, mainCi: async () => 'ok', docs: facts, fresh: facts })
const minutes = async (n: number) => { for (let i = 0; i < n; i++) { at += MIN; await runner.tick() } }
const check = (o: Partial<AppDocCheck>): AppDocCheck => ({ id: 'k', kind: 'done', path: SPEC, state: 'running', chat: 'k', at: '', words: null, hash: null, files: [], impact: null, error: null, ...o })
/** 앱이 연 확인 대화가 맞다고 답한 기록 */
const passed = (...list: { id: string; sum: string }[]) => { for (const c of list) pressed[okKey(c.id)] = { sum: c.sum, date: '2026-01-05' } }
/** 앱 문서의 확인 대화가 답했다: 결과가 글에 적히고 기록이 남는다 */
const answer = (...bad: [string, string][]) => {
  const due = toReview(readSpecDoc(text, { file: SPEC, pressed }))
  expect(due.length).toBeGreaterThan(0)
  text = reviewSpec(text, due.map((c) => { const no = bad.find(([id]) => id === c.id); return { id: c.id, sum: c.sum, ok: !no, text: no?.[1] ?? '' } }), [], '2026-01-05')!
  passed(...due.filter((c) => !bad.some(([id]) => id === c.id)))
  checks = [check({ state: 'done' })]
}
const opened = () => [...chats.values()].map((c) => c.unit)
/** 고치는 조각이 합쳐졌다. 고친 글을 준다 */
const fixed = (id: string, pr: number, next: string) => { chats.get(id)!.merged = { number: pr, sha: 's' }; fixPrs.push({ pr, state: 'merged' }); text = next }
const mark = (s: string, id: string) => s.replace(new RegExp(`- \\[ \\] (${id}\\..*)`), `- [x] $1\n  - 근거: ${GOOD}`)
const report = async () => (await runner.state()).report!
const run = async () => (await runner.state()).run
const begin = async () => { await runner.set(two ? [SPEC, OTHER] : [SPEC]); await runner.start(); await minutes(1) }
/** 마지막 조각을 합친다 */
const land = async () => { units[1] = 'merged'; chats.get('c1')!.merged = { number: 900, sha: 's' }; await minutes(1) }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrust-done-')); at = new Date(2026, 0, 5, 12).getTime()
  text = textOf([{ x: true, proof: GOOD }, { x: true, proof: GOOD }]); units = { 1: 'wait' }; fixPrs = []; chats = new Map(); checks = []; writes = []; quiet = []; paid = new Map(); risk = 'no'; pressed = {}; two = false
  runner = make()
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('완료 조건의 확인', () => {
  it('조각이 모두 합쳐져도 확인이 끝나기 전에는 마치지 않는다. 다 맞으면 「모두 마침」이고 새 대화를 열지 않는다', async () => {
    await begin(); await land()
    expect((await run())!.hold).toContain('합친 것을 main에서')
    await minutes(8)
    expect((await run())!.hold).toContain('확인이 열리기를')
    checks = [check({})]; await minutes(20)
    expect(await run()).toMatchObject({ hold: expect.stringContaining('확인하는 중'), checked: [{ spec: SPEC, state: 'wait', ok: 0, unread: ['C1', 'C2'] }] })
    answer(); await minutes(20)
    expect(await report()).toMatchObject({ why: '모두 마침', checked: [{ spec: SPEC, state: 'done', ok: 2, short: [], unread: [], user: 0, why: null }] })
    expect(opened()).toEqual(['PR 1'])
  })

  it('못 미친 조건은 이유와 함께 고치는 조각 하나로 묶고, 합치면 다시 확인받는다', async () => {
    await begin(); await land()
    answer(['C1', '시험이 조건을 보지 않음'], ['C2', '그림이 없음']); await minutes(20)
    expect(opened()).toEqual(['PR 1', '조건 수정 1'])
    const first = chats.get('c2')!.first
    for (const x of ['C1. 조건 1', '시험이 조건을 보지 않음', 'C2. 조건 2', '그림이 없음', '글은 고치지 않습니다', '실제 기기']) expect(first).toContain(x)
    expect((await run())!.now).toMatchObject({ unit: '조건 수정 1', name: 'C1 · C2' })
    expect((await run())!.checked).toMatchObject([{ state: 'wait', short: [{ id: 'C1', why: '시험이 조건을 보지 않음' }, { id: 'C2' }] }])
    fixed('c2', 901, mark(mark(text, 'C1'), 'C2')); await minutes(10)
    // 앞의 확인 줄(끝남)이 있어도 새 글의 확인을 기다린다
    expect((await run())!.hold).toContain('확인이 열리기를')
    answer(); await minutes(20)
    expect(await report()).toMatchObject({ why: '모두 마침', merged: [{ unit: 'PR 1' }, { unit: '조건 수정 1', pr: 901 }] })
  })

  it('고치기는 두 번까지다. 그래도 남으면 이유와 함께 남긴다', async () => {
    await begin(); await land()
    for (const [id, pr] of [['c2', 901], ['c3', 902]] as const) {
      answer(['C2', '아직 다름']); await minutes(20)
      expect(chats.has(id)).toBe(true)
      fixed(id, pr, mark(text, 'C2')); await minutes(10)
    }
    answer(['C2', '아직 다름']); await minutes(20)
    expect(opened()).toEqual(['PR 1', '조건 수정 1', '조건 수정 2'])
    expect(await report()).toMatchObject({ why: expect.stringContaining('명세 1개의 완료 조건이 남음'), checked: [{ state: 'left', ok: 1, short: [{ id: 'C2', why: '아직 다름' }], why: expect.stringContaining('2번 고친 뒤에도') }] })
    expect((await report()).why).not.toContain('모두 마침')
  })

  it('근거를 적지 않은 조건도 못 미친 것이다. 고치는 조각이 막히면 더 고치지 않는다', async () => {
    text = textOf([{ x: true, proof: GOOD }, {}])
    await begin(); await land(); await minutes(20)
    expect(chats.get('c2')!.first).toContain('근거가 적혀 있지 않음')
    Object.assign(chats.get('c2')!, { state: 'gone' }); await minutes(20)
    expect(opened()).toEqual(['PR 1', '조건 수정 1'])
    expect(await report()).toMatchObject({ why: expect.stringContaining('1개를 남기고 끝남'), checked: [{ state: 'left', why: expect.stringContaining('더 고치지 않음'), unread: ['C1'] }] })
  })

  it('사용자 확인만 남으면 그렇게 적고 고치려 들지 않는다. 사용자가 확인하면 남지 않는다', async () => {
    text = textOf([{ x: true, proof: GOOD }, { user: true }])
    await begin(); await land(); answer(); await minutes(20)
    expect(opened()).toEqual(['PR 1'])
    expect(await report()).toMatchObject({ why: '사용자 확인 1개만 남음', checked: [{ state: 'user', ok: 1, user: 1 }] })
    const c = readSpecDoc(text, { file: SPEC }).conditions.list[1]!
    text = confirmCondition(text, c, '2026-01-06')!; pressed = { ...pressed, C2: { sum: c.sum, date: '2026-01-06' } }
    expect(readSpecDoc(text, { file: SPEC, pressed }).state).toBe('완료')
  })

  it('「확인 못 함」은 고치려고 대화를 열지 않고 이유와 함께 사용자의 확인으로 남긴다', async () => {
    await begin(); await land()
    const [one, second] = readSpecDoc(text, { file: SPEC }).conditions.list
    text = reviewSpec(text, [{ ...one!, ok: true, text: '' }], [{ ...second!, text: '', unsure: '실제 휴대폰이 필요함' }], '2026-01-05')!; passed(one!); checks = [check({ state: 'done' })]; await minutes(30)
    expect(opened()).toEqual(['PR 1'])
    expect(await report()).toMatchObject({ why: '사용자 확인 1개만 남음', checked: [{ state: 'user', ok: 1, short: [], unread: [], unsure: [{ id: 'C2', why: '실제 휴대폰이 필요함' }], user: 1 }] })
  })

  it('확인이 한도가 풀리기를 기다리는 시간은 2시간에 세지 않는다. 풀리면 이어서 센다', async () => {
    await begin(); await land(); checks = [check({})]
    chats.set('k', { spec: SPEC, unit: 'k', first: '', state: 'limit' }); await minutes(300)
    expect(await run()).toMatchObject({ checked: [{ state: 'wait' }] })
    chats.get('k')!.state = 'live'; await minutes(125)
    expect((await report()).checked).toMatchObject([{ state: 'left', why: '확인이 2시간 안에 끝나지 않음' }])
  })

  it('다른 명세의 확인이 한도를 기다려도 이 명세의 시간은 흐른다. 맡긴 명세끼리도, 맡기지 않은 명세도 같다', async () => {
    await begin(); await land(); checks = [check({ id: 'z', path: '.agents/specs/9-s.md', chat: 'k' })]
    chats.set('k', { spec: SPEC, unit: 'k', first: '', state: 'limit' }); await minutes(100)
    expect(await run()).not.toBeNull()
    await minutes(25)
    expect((await report()).checked).toMatchObject([{ state: 'left', why: expect.stringContaining('다른 명세의 확인이 끝나지 않아') }])
  })

  it('사용자가 「아님」으로 답한 조건은 사용자의 말로 남긴다', async () => {
    text = textOf([{ x: true, proof: GOOD }]).replace(/(근거: .*)/, '$1\n  - 아님: 2026-01-05 · 느림')
    await begin(); await land(); await minutes(20)
    expect(opened()).toEqual(['PR 1'])
    expect((await report()).checked).toMatchObject([{ state: 'left', short: [{ id: 'C1', why: expect.stringMatching(/「아님」으로 답함: .*느림/) }] }])
  })

  it('확인이 실패하면 다시 시키지 않고 「확인하지 못함」으로 남긴다. 다른 명세를 확인하는 동안에는 앞의 실패를 믿지 않는다', async () => {
    await begin(); await land()
    checks = [check({ state: 'failed', error: '답이 끝까지 오지 않음' }), check({ id: 'z', path: OTHER, chat: 'z' })]; await minutes(40)
    expect(await run()).not.toBeNull()
    checks = [checks[0]!]; await minutes(20)
    expect(await report()).toMatchObject({ checked: [{ state: 'left', unread: ['C1', 'C2'], why: '확인하지 못함: 답이 끝까지 오지 않음' }] })
    expect(opened()).toEqual(['PR 1'])
  })

  it('확인이 2시간 안에 끝나지 않으면 남긴다. 앱이 꺼져 있던 시간은 세지 않는다', async () => {
    await begin(); await land(); checks = [check({})]
    at += 10 * 60 * MIN; runner = make(); await minutes(30)
    expect(await run()).not.toBeNull()
    await minutes(110)
    expect((await report()).checked).toMatchObject([{ state: 'left', why: '확인이 2시간 안에 끝나지 않음' }])
  })

  it('결과를 적는 PR이 합쳐지기 전에는 고치는 조각을 열지 않는다', async () => {
    await begin(); await land(); answer(['C1', '다름'])
    writes = [{ path: SPEC, files: [SPEC], did: ['review'], state: 'waiting' } as unknown as AppDocWrite]; await minutes(20)
    expect(opened()).toEqual(['PR 1'])
    expect((await run())!.hold).toContain('결과를 적는 PR')
    writes = []; await minutes(20)
    expect(opened()).toEqual(['PR 1', '조건 수정 1'])
  })

  it('번호가 적힌 완료 조건이 없으면 「모두 마침」이 아니다', async () => {
    text = text.replace(/C\d\. /g, '')
    await begin(); await land(); await minutes(5)
    expect(await report()).toMatchObject({ why: expect.stringContaining('완료 조건이 남음'), checked: [{ state: 'left', why: expect.stringContaining('번호가 적힌') }] })
  })
})

describe('다른 조각과 같은 한도', () => {
  it('확인하는 대화의 계정이 돈을 낼 수 있으면 멈추고 남긴다. 아직 읽는 중이면 멈추지 않는다', async () => {
    await begin(); await land(); checks = [check({})]
    paid.set('k', { why: '읽는 중', asking: true }); await minutes(3)
    expect(quiet.filter(([id]) => id === 'k')).toEqual([])
    paid.set('k', { why: '추가 사용량이 켜짐' }); await minutes(1)
    expect(quiet.filter(([id]) => id === 'k')).toEqual([['k', 'turn']])
    checks = [check({ state: 'failed', error: 'x' })]; await minutes(20)
    expect((await report()).checked).toMatchObject([{ state: 'left', why: expect.stringContaining('추가 사용량이 켜짐') }])
  })

  it('오래 멈춰 있는 동안에는 앱 문서를 분마다 읽지 않는다', async () => {
    await runner.set([SPEC]); await runner.start(); let n = 0
    const slow = new Entrust({ file: path.join(dir, 'e.json'), chats: () => port, now: () => at, mainCi: async () => 'fail', docs: async () => { n++; return facts() }, fresh: facts })
    for (let i = 0; i < 130; i++) { at += MIN; await slow.tick() }
    n = 0
    for (let i = 0; i < 60; i++) { at += MIN; await slow.tick() }
    expect(n).toBe(0)
  })

  it('「모두 멈추기」는 도는 확인도 멈춘다', async () => {
    await begin(); await land(); checks = [check({})]; await minutes(6)
    await runner.stop()
    expect(quiet).toContainEqual(['k', 'user'])
    expect(await report()).toMatchObject({ why: expect.stringContaining('사용자가 모두 멈춤'), checked: [{ state: 'wait' }] })
  })

  it('고치는 조각이 고위험 파일을 고치면 합치기를 사용자에게 남기고, 사용자가 합치면 다시 확인받는다', async () => {
    await begin(); await land(); answer(['C1', '다름']); await minutes(20)
    risk = 'yes'; fixPrs = [{ pr: 901, state: 'open' }]; Object.assign(chats.get('c2')!, { state: 'idle', pr: 901, ci: 'passed', head: 'h' }); await minutes(10)
    expect(await run()).toMatchObject({ now: null, left: [{ unit: '조건 수정 1', kind: 'merge', pr: 901 }], hold: expect.stringContaining('PR #901을 직접 합치기') })
    fixPrs = [{ pr: 901, state: 'merged' }]; text = mark(text, 'C1'); await minutes(20)
    expect(await run()).toMatchObject({ left: [], merged: [{ unit: 'PR 1' }, { unit: '조건 수정 1', pr: 901 }] })
    answer(); await minutes(20)
    expect((await report()).why).toBe('모두 마침')
  })

  it('확인을 기다리는 동안 겹치지 않는 다음 명세의 조각을 맡는다', async () => {
    two = true
    await begin(); await land(); await minutes(1)
    expect([...chats.values()].map((c) => [c.spec, c.unit])).toEqual([[SPEC, 'PR 1'], [OTHER, 'PR 1']])
  })
})
