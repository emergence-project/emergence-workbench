// 맡긴 명세를 모두 한 뒤 목표의 조건을 다른 에이전트가 본다 (명세 143 PR 3: C2 · C4 · C5). 대화와 시계는 가짜고, 확인하는 대화를 열고 읽는 것은 진짜 appDocsCheck.ts다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDoc } from '@rw/core/contract/appDocs'
import type { EntrustGoal } from '@rw/core/contract/entrust'
import { fixture, type Fixture } from './appDocsWrite.fixture.js'
import { CHECK_LIMITS } from './entrustDone.js'
import { Entrust, type EntrustChats, type UnitLook } from './entrust.js'
import { goalFailed, readGoal } from './entrustGoal.js'

vi.setConfig({ testTimeout: 30_000 })
const G = '.agents/goals/2026-12-29-lists.md', CONDS = [{ id: 'G1', text: '1초 안에 열린다', how: '측정' }, { id: 'G2', text: '표로 받는다', how: null }]

describe('답을 읽기', () => {
  const read = (s: string) => readGoal(s, CONDS)
  it('조건마다 결과와 근거를 읽고, 조건에 없는 생각은 따로 모은다', () => {
    expect(read('- **G1**: 채워짐 — 0.6초. PR #41\nG2: 확인 못 함 — 휴대폰에서 본다\nNEXT: 여러 장으로 받기\nNEXT: 없음')).toEqual({ conditions: [{ id: 'G1', text: '1초 안에 열린다', result: 'met', why: '0.6초. PR #41' }, { id: 'G2', text: '표로 받는다', result: 'unsure', why: '휴대폰에서 본다' }], next: ['여러 장으로 받기'] })
  })
  it.each([['빠진 조건', 'G1: 채워짐 — 근거'], ['근거 없는 채워짐', 'G1: 채워짐\nG2: 채워짐 — 근거'], ['한 조건에 두 결과', 'G1: 채워짐 — 근거\nG1: 모자람 — 없다\nG2: 채워짐 — 근거'], ['다른 말', 'G1: 채워짐으로 봄\nG2: 채워짐 — 근거'], ['아니라고 한 채워짐', 'G1: 채워짐 아님 — 시험이 없다\nG2: 채워짐 — 근거'], ['토를 단 채워짐', 'G1: 채워짐 (조건부) 보지 못함\nG2: 채워짐 — 근거']])('%s이 있으면 읽지 못한 것이다', (_n, s) => { expect(read(s)).toBeNull() })
})

describe('명세를 모두 한 뒤', () => {
  const P = (n: number) => `.agents/specs/${n}-s.md`, MIN = 60_000
  let dir: string, at: number, units: Record<number, 'wait' | 'merged'>, goal: { approved: boolean; changedSections: string[]; archived: boolean }, meets: Record<number, string[]>, chats: Map<string, { spec: string } & Partial<UnitLook>>, asked: string[], result: EntrustGoal | Error, runner: Entrust, quiet: string[], checking: boolean
  const look = (state: EntrustGoal['state'], ...r: EntrustGoal['conditions'][number]['result'][]): EntrustGoal => ({ path: G, title: '목록', state, why: null, chat: 'k', conditions: CONDS.map((c, i) => ({ id: c.id, text: c.text, result: r[i] ?? 'none', why: 'ㄱ' })), next: [] })
  const port: EntrustChats = {
    open: async ({ spec }) => { const id = `c${chats.size + 1}`; chats.set(id, { spec, state: 'live' }); return { chat: id, opened: true } },
    mine: () => undefined, paid: () => undefined, refresh: () => {}, release: () => {}, quietAll: () => {}, say: () => {}, risk: async () => 'no', review: async () => {}, reviewed: () => undefined,
    look: async (id) => { const { spec: _s, ...l } = chats.get(id) ?? { spec: '' }; return { chat: id, state: 'live', ...l } },
    quiet: (id) => { quiet.push(id) }, over: () => {}, account: () => ({ id: 'a' }), usage: () => [],
  }
  const MET = { list: [{ id: 'C1', built: true, reviewed: true, user: false, review: { ok: true, text: '' } }], countable: true }
  const facts = async () => ({ writes: [], checks: checking ? [{ kind: 'goal', state: 'running', path: G, chat: 'k' }] : [], overlaps: () => ({ mine: [], rows: [] }), docs: [
    { path: G, title: { ko: '목록' }, risk: [], course: null, spec: { kind: 'goal', meets: [], paths: [], ...goal } },
    ...Object.entries(units).map(([n, state]) => ({ path: P(Number(n)), title: { ko: `${n} 명세` }, risk: [], spec: { conditions: MET, kind: 'spec', goal: '2026-12-29-lists', meets: meets[Number(n)], approved: true, archived: false, design: false, changedSections: [], state: '진행 중', paths: [`src/${n}/`], questions: [] }, course: { units: [{ units: ['1'], name: null, title: null, pr: state === 'wait' ? null : 900, state }], judgments: [], lost: [], branches: [] } })),
  ] as unknown as AppDoc[] }) as unknown as Awaited<ReturnType<ConstructorParameters<typeof Entrust>[0]['docs']>>
  const make = () => new Entrust({ file: path.join(dir, 'e.json'), chats: () => port, now: () => at, mainCi: async () => 'ok', docs: facts, fresh: facts, goal: async (p, run) => { asked.push(`${p} ${run}`); if (result instanceof Error) throw result; return result } })
  const minutes = async (n: number) => { for (let i = 0; i < n; i++) { at += MIN; await runner.tick() } }
  const land = async (id: string) => { const c = chats.get(id)!; c.merged = { number: 900, sha: 's' }; units[Number(/\d+/.exec(c.spec)![0])] = 'merged'; await minutes(1) }
  const state = () => runner.state(), opened = () => [...chats.values()].map((c) => c.spec)
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrust-goal-')); at = new Date(2026, 0, 5, 12).getTime(); units = { 1: 'wait', 2: 'wait', 3: 'wait' }; meets = { 1: ['G1'], 2: ['G2'], 3: ['G1', 'G2'] }
    goal = { approved: true, changedSections: [], archived: false }; chats = new Map(); asked = []; quiet = []; checking = false; result = look('wait'); runner = make()
    await runner.set([1, 2, 3].map(P)); await runner.start(); await minutes(1)
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('명세 셋을 묻지 않고 차례로 하고, 다 합친 뒤에만 조건을 본다. 다 채워지면 새 일을 열지 않고 끝난다 (C2 · C5)', async () => {
    await land('c1'); await land('c2')
    expect(opened()).toEqual([P(1), P(2), P(3)]); expect(asked).toEqual([])
    await land('c3')
    expect(asked).toHaveLength(1)
    expect((await state()).run).toMatchObject({ hold: expect.stringContaining('목표의 조건을 보는 중'), goals: [{ state: 'wait' }] })
    // 앱을 다시 켜도 이어서 본다
    runner = make(); result = look('done', 'met', 'met'); await minutes(20)
    const s = await state()
    expect(s.run).toBeNull(); expect(chats.size).toBe(3)
    expect(s.report).toMatchObject({ why: '목표의 조건이 모두 채워져 끝남', goals: [{ path: G, conditions: [{ result: 'met' }, { result: 'met' }] }] })
    expect(s.goals).toMatchObject([{ path: G, to: s.report!.to, merged: 3 }])
  })
  it('모자란 조건이 있으면 모두 마쳤다고 말하지 않는다', async () => {
    result = look('done', 'short', 'unsure'); for (const c of ['c1', 'c2', 'c3']) await land(c)
    expect((await state()).report!.why).toBe('조각은 모두 합침 · 목표의 조건 1개가 모자람 · 목표의 조건 1개는 사용자가 확인')
  })
  it('확인이 실패하거나 보는 사이 사용자가 멈추면, 보지 않은 조건은 「확인 전」이고 까닭이 남는다', async () => {
    result = goalFailed(look('wait'), CONDS, '한도'); for (const c of ['c1', 'c2', 'c3']) await land(c)
    expect((await state()).report).toMatchObject({ why: expect.stringContaining('목표의 조건을 확인하지 못함'), goals: [{ state: 'failed', why: '한도' }] })
    units[3] = 'wait'; result = look('wait'); await runner.start(); await minutes(1); await land('c4')
    checking = true; await runner.stop()
    expect((await state()).goals).toMatchObject([{ state: 'failed', why: '사용자가 모두 멈춤', conditions: [{ result: 'none' }, { result: 'none' }] }]); expect(quiet).toContain('k')
  })
  it('목표가 승인한 뒤 바뀌면 조건을 보지 않고 다시 승인을 기다리고, 끝난 목표는 기다리지 않는다', async () => {
    for (const c of ['c1', 'c2']) await land(c)
    chats.get('c3')!.merged = { number: 900, sha: 's' }; units[3] = 'merged'; goal.changedSections = ['목표']; await minutes(1)
    expect(asked).toEqual([]); expect((await state()).run!.hold).toContain('목표가 승인한 뒤 바뀌어')
    goal.archived = true; await minutes(20)
    expect(asked).toEqual([]); expect((await state()).report!.goals).toMatchObject([{ state: 'failed', why: expect.stringContaining('승인한 그대로가 아니') }])
  })
  it('시작한 뒤에 채우는 조건을 지워도 목표의 멈춤에서 빠져나가지 못한다 (C3)', async () => {
    meets[2] = []; await land('c1')
    expect(opened()).toEqual([P(1), P(3)])
    expect((await state()).list[1]).toMatchObject({ state: 'stop', why: expect.stringContaining('시작한 뒤에 채우는 목표나 조건이 바뀌었습니다') })
  })
})

describe('확인하는 대화 (C4)', () => {
  const text = (one = '1초 안에 열린다') => `---\narea: [가]\n---\n# 목록\n\n**목표.** 바로 열린다.\n\n**배경.** 4초 걸렸다.\n\n**이유.** 자주 연다.\n\n**고르지 않은 방향.** 없음\n\n**다시 볼 때.** 만 장일 때.\n\n**이룬 것으로 볼 조건.**\n- G1. ${one} (측정)\n- G2. 표로 받는다\n\n**승인.** 2026-12-29, 사용자: 「승인」\n`
  const ANSWER = 'G1: 채워짐 — 0.6초. PR #41\nG2: 모자람 — 여는 일이 없다\nEND OF ANSWER'
  let f: Fixture, a: ReturnType<Fixture['start']>
  beforeEach(() => { f = fixture({ [G]: text() }); a = f.start() })
  afterEach(async () => { await a.writer.idle(); f.clean() })
  const see = (run = 'r1') => a.checker.goal(G, run)
  it('읽기만인 새 대화에 조건을 주고, 그 답에서만 결과를 읽는다. 같은 실행에서는 한 번만 연다', async () => {
    const wait = await see()
    expect(wait).toMatchObject({ state: 'wait', conditions: [{ result: 'none' }, { result: 'none' }] })
    expect(f.made).toHaveLength(1); expect(f.made[0]).toMatchObject({ write: 'read' }); expect(f.made[0]!.text).toContain('G1. 1초 안에 열린다'); expect(f.made[0]!.text).toContain('You did not build any of it')
    await see(); expect(f.made).toHaveLength(1)
    f.answer(wait!.chat!, ANSWER)
    expect(await see()).toMatchObject({ state: 'done', conditions: [{ id: 'G1', result: 'met', why: '0.6초. PR #41' }, { id: 'G2', result: 'short' }] })
    expect(f.made).toHaveLength(1)
    // 다음 실행은 새로 본다
    expect(await see('r2')).toMatchObject({ state: 'wait' }); expect(f.made).toHaveLength(2)
  })
  it('화면이나 대화가 이 확인을 여는 길은 없다: 받는 몸통에 goal이 없다', async () => {
    const { AppDocCheckBody } = await import('@rw/core/contract/appDocs')
    expect(AppDocCheckBody.safeParse({ kind: 'goal', path: G }).success).toBe(false); expect(AppDocCheckBody.safeParse({ kind: 'bundle', path: G }).success).toBe(true)
  })
  it('읽지 못한 답은 한 번만 다시 묻고, 그래도 못 읽으면 실패다', async () => {
    f.answer((await see())!.chat!, 'G1: 채워짐 — 근거\nEND OF ANSWER')
    const again = await see(); expect(again!.state).toBe('wait'); expect(f.made).toHaveLength(2)
    f.answer(again!.chat!, '모르겠다')
    expect(await see()).toMatchObject({ state: 'failed', conditions: [{ result: 'none' }, { result: 'none' }] }); expect(f.made).toHaveLength(2)
  })
  it('두 시간 안에 끝나지 않으면 더 기다리지 않는다', async () => {
    await see(); f.st.later = CHECK_LIMITS.check * 2
    await see(); f.st.later *= 3
    expect(await see()).toMatchObject({ state: 'failed', why: expect.stringContaining('2시간') })
  })
  it('앱이 꺼진 사이 끝난 답은 두 시간이 지났어도 읽는다', async () => {
    f.answer((await see())!.chat!, ANSWER); f.st.later = CHECK_LIMITS.check * 3
    expect(await see()).toMatchObject({ state: 'done' }); expect(f.made).toHaveLength(1)
  })
  it('읽는 사이 사용자가 멈췄으면 대화를 열지 않는다', async () => { await a.checker.goal(G, 'r1', () => false); expect(f.made).toHaveLength(0) })
  it('조건을 적지 않은 옛 목표는 보지 않는다', async () => { expect(await a.checker.goal('.agents/goals/2026-12-24-vision.md', 'r1')).toBeNull(); expect(f.made).toHaveLength(0) })
})
