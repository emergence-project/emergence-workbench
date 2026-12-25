// 맡긴 명세를 사용자가 없는 동안 하는 일 (명세 137 PR 2, C4 · C14 · C5 · C6 · C7 · C8): 가짜 대화 · 앱 문서 · 시계로 1분씩 돌린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppDoc } from '@rw/core/contract/appDocs'
import { Entrust, LIMITS, nextHour, STOP_HOUR, type EntrustChats, type UnitLook } from './entrust.js'

const MIN = 60_000, P = (n: number) => `.agents/specs/${n}-s.md`
type State = 'wait' | 'open' | 'merged'
interface Spec { units: Record<string, State>; paths?: string[]; asks?: string[]; judged?: string[] }
interface Look extends Partial<Omit<UnitLook, 'chat'>> { spec: string; unit: string }

let dir: string, at: number, specs: Record<number, Spec>, chats: Map<string, Look>, said: [string, string][], quiet: [string, string | undefined][], reviews: Map<string, { running: boolean; found: string[]; error?: string }>
let bad: { approved?: boolean; changedSections?: string[] }, github: boolean, main: 'ok' | 'fail' | 'unknown', account: { id: string } | { why: string }, risk: 'yes' | 'no' | 'unread', openFails: number, runner: Entrust, used: number, marks: Map<string, string>, paid: Map<string | undefined, { why: string; asking?: true }>, sayFails: number, refreshed: number, stopHour: number | null | undefined
const opened = () => [...chats.values()].map((c) => `${c.spec.match(/\d+/)![0]} ${c.unit}`)
const port: EntrustChats = {
  open: async ({ spec, unit }, _text, _account, run) => {
    if (openFails > 0) { openFails--; throw new Error('gh failed') }
    const had = [...chats].find(([, c]) => c.spec === spec && c.unit === unit)
    if (had) return { chat: had[0], opened: false }
    const id = `c${chats.size + 1}`
    chats.set(id, { spec, unit, state: 'live' }); marks.set(id, run)
    return { chat: id, opened: true }
  },
  mine: ({ spec, unit }, run) => [...chats].find(([id, c]) => c.spec === spec && c.unit === unit && marks.get(id) === run)?.[0],
  paid: (id) => paid.get(id),
  refresh: () => { refreshed++ },
  look: async (id) => { const { spec: _s, unit: _u, ...l } = chats.get(id)!; return { chat: id, state: 'idle', ...l } },
  say: (id, _line, prompt) => { if (sayFails > 0) { sayFails--; throw new Error('보내지 못함') } said.push([id, prompt]) },
  risk: async () => risk,
  review: async (id) => { reviews.set(id, { running: true, found: [] }) },
  reviewed: (id) => reviews.get(id),
  quiet: (id, stop) => { quiet.push([id, stop]) },
  account: () => account,
  usage: () => [{ id: 'default', name: '계정', used }],
}
const docs = () => Object.entries(specs).map(([n, s]) => ({
  path: P(Number(n)), title: { ko: `${n} 명세` }, risk: [],
  spec: { file: P(Number(n)), kind: 'spec', approved: true, archived: false, design: false, changedSections: [], state: '진행 중', ...bad, paths: s.paths ?? [`src/${n}/`], questions: (s.asks ?? []).map((text) => ({ id: 'Q1', text, answer: null })) },
  course: { units: Object.entries(s.units).map(([u, state]) => ({ units: [u], name: null, title: null, pr: state === 'wait' ? null : 900, state })), judgments: (s.judged ?? []).map((id) => ({ id, text: `물음 ${id}`, decided: '이렇게', grounds: [] })), lost: [], branches: [] },
} as unknown as AppDoc))
const make = () => new Entrust({
  file: path.join(dir, 'entrusted.json'), chats: () => port, now: () => at, ...(stopHour !== undefined && { stopHour }), mainCi: async () => main,
  docs: async () => ({ docs: docs(), overlaps: () => ({ mine: [], rows: [] }) }),
  fresh: async () => { if (!github) throw new Error('no network'); return { docs: docs(), overlaps: () => ({ mine: [], rows: [] }) } },
})
const minutes = async (n: number) => { for (let i = 0; i < n; i++) { at += MIN; await runner.tick() } }
/** 그 조각이 합쳐졌다: 대화와 main의 명세가 함께 바뀐다 */
const merge = (id: string, number = 900) => { const c = chats.get(id)!; c.merged = { number, sha: `sha${number}` }; specs[Number(c.spec.match(/\d+/)![0])]!.units[c.unit.slice(3)] = 'merged' }
const set = (id: string, l: Partial<UnitLook>) => Object.assign(chats.get(id)!, l)
const begin = async (...n: number[]) => { await runner.set(n.map(P)); await runner.start(); await minutes(1) }
const run = async () => (await runner.state()).run!
const report = async () => (await runner.state()).report!

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrust-'))
  at = new Date(2026, 0, 5, 23, 0).getTime()
  specs = { 1: { units: { 1: 'wait', 2: 'wait' } }, 2: { units: { 1: 'wait' } } }
  chats = new Map(); said = []; quiet = []; reviews = new Map(); github = true; main = 'ok'; account = { id: 'default' }; risk = 'no'; openFails = 0; used = 10; marks = new Map(); paid = new Map(); sayFails = 0; refreshed = 0; stopHour = undefined; bad = {}
  runner = make()
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('차례대로 맡기기', () => {
  it('조각이 합쳐지면 다음 조각을, 명세를 마치면 다음 명세를 새 대화로 연다. 한 번에 하나다 (C5)', async () => {
    await begin(1, 2)
    await minutes(3)
    expect(opened()).toEqual(['1 PR 1'])
    merge('c1'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
    merge('c2'); await minutes(1); merge('c3'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2', '2 PR 1'])
    // 남은 조각이 없으면 스스로 멈추고 보고한다 (C7)
    expect(await run()).toBeNull()
    expect(await report()).toMatchObject({ why: '고른 명세를 모두 마침', read: false, left: [] })
    expect((await report()).merged.map((m) => [m.unit, m.pr, m.sha])).toEqual([['PR 1', 900, 'sha900'], ['PR 2', 900, 'sha900'], ['PR 1', 900, 'sha900']])
    await minutes(5)
    expect(chats.size).toBe(3)
  })

  it('도는 중에 차례를 바꾸거나 빼면 다음 조각부터 따른다 (C14)', async () => {
    specs[3] = { units: { 1: 'wait' } }
    await begin(1, 2, 3)
    await runner.set([P(3), P(1)])
    expect(opened()).toEqual(['1 PR 1'])
    merge('c1'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '3 PR 1'])
  })

  it('맡길 조각이 없는 명세는 넣지 못하고 이유를 알린다 (C4)', async () => {
    specs[3] = { units: {} }; specs[4] = { units: { 1: 'merged' } }
    await expect(runner.set([P(3)])).rejects.toThrow('조각이 적혀 있지')
    await expect(runner.set([P(4)])).rejects.toThrow('남은 조각이 없')
    await expect(runner.set([P(1), P(1)])).rejects.toThrow('두 번')
    await expect(runner.start()).rejects.toThrow('맡긴 명세가 없')
  })

  it('GitHub를 읽지 못하거나 main의 검사가 실패했거나 쓸 계정이 없으면 새 조각을 열지 않고, 풀리면 연다 (C4 · C6)', async () => {
    github = false
    await begin(1)
    await minutes(5)
    expect(chats.size).toBe(0)
    expect((await run()).hold).toContain('GitHub를 읽지 못함')
    github = true; main = 'fail'; await minutes(5)
    expect((await run()).hold).toContain('main의 검사가 실패')
    main = 'ok'; account = { why: '쓸 수 있는 계정이 없음' }; await minutes(5)
    expect(chats.size).toBe(0)
    account = { id: 'default' }; await minutes(1)
    expect(opened()).toEqual(['1 PR 1'])
    expect(await run()).toMatchObject({ hold: null })
    expect((await run()).pauses.map((p) => [p.why.slice(0, 6), !!p.to])).toEqual([['GitHub', true], ['main의 ', true], ['쓸 수 있는', true]])
  })

  /** 여는 중(opening)에 앱이 꺼졌다 */
  const cut = () => {
    const file = path.join(dir, 'entrusted.json'), kept = JSON.parse(fs.readFileSync(file, 'utf8')) as { run: Record<string, unknown> }
    kept.run['opening'] = { spec: P(1), unit: 'PR 1', name: null, fails: 0 }
    delete kept.run['doing']
    fs.writeFileSync(file, JSON.stringify(kept))
    runner = make()
  }
  it('여는 사이에 앱이 꺼졌으면 그때 만든 대화를 잇는다', async () => {
    await begin(1)
    specs[1]!.units[1] = 'open'
    cut(); await minutes(1)
    expect(chats.size).toBe(1)
    expect((await run()).now).toMatchObject({ chat: 'c1', unit: 'PR 1' })
  })

  it('여는 사이에 꺼졌고 만든 대화가 없으면, 지금 고른 조각과 같을 때만 연다 (H3)', async () => {
    const change: (() => void)[] = [() => { bad = { approved: false } }, () => { bad = { changedSections: ['목표'] } }, () => { specs[1]!.asks = ['PR 1을 어느 쪽으로?'] }, () => { specs[1]!.units[1] = 'merged' }, () => { specs[1]!.units[1] = 'open' }]
    for (const f of change) {
      specs = { 1: { units: { 1: 'wait' } } }; bad = {}; chats = new Map()
      await begin(1)
      chats.clear(); f(); cut(); await minutes(3)
      expect(chats.size).toBe(0)
      if ((await runner.state()).run) await runner.stop()
    }
    // 그대로면 다시 연다
    specs = { 1: { units: { 1: 'wait' } } }; bad = {}
    await begin(1)
    chats.clear(); cut(); await minutes(1)
    expect(opened()).toEqual(['1 PR 1'])
  })

  it('사용자가 맡긴 대화는 여는 중에 꺼졌다 켜져도 맡지 않고 건드리지 않는다 (H3)', async () => {
    await begin(1, 2)
    marks.clear(); cut(); await minutes(3)
    expect((await run()).now).toBeNull()
    expect((await run()).hold).toContain('다른 대화가 이 조각을')
    expect(quiet).toEqual([]); expect(said).toEqual([])
  })

  it('시작한 뒤에 더해지거나 이름이 바뀐 조각은 열지 않는다. 승인 줄과 승인 칸을 함께 고쳐 승인된 것으로 보여도 같다 (M1)', async () => {
    await begin(1)
    specs[1]!.units = { 1: 'merged', 2: 'wait', 9: 'wait' }; bad = { approved: true, changedSections: [] }
    chats.get('c1')!.merged = { number: 900, sha: 's' }; await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
    merge('c2'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
    expect(await report()).toMatchObject({ why: expect.stringContaining('사용자를 기다림') })
    // 사용자가 다시 시작하면 맡긴다
    await runner.start(); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2', '1 PR 9'])
  })

  it('도는 중에 사용자가 넣은 명세는 넣을 때의 조각을 맡는다 (M1)', async () => {
    await begin(1)
    await runner.set([P(1), P(2)])
    specs[2]!.units['7'] = 'wait'
    merge('c1'); await minutes(1); merge('c2'); await minutes(1); merge('c3'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2', '2 PR 1'])
  })

  it('하던 조각의 명세가 승인을 잃으면 정리하게 하고 남긴다. 한도를 기다리면 이어 가기를 지우고 바로 남긴다 (L1)', async () => {
    await begin(1, 2)
    set('c1', { state: 'idle' }); bad = { approved: false }; await minutes(1)
    expect(said).toHaveLength(1)
    expect(said[0]![1]).toContain('what is done, why it stopped')
    bad = {}; await minutes(1)
    expect((await run()).left).toMatchObject([{ why: expect.stringContaining('승인하지 않은') }])
    set('c2', { state: 'limit' }); bad = { changedSections: ['목표'] }; await minutes(1)
    expect(quiet).toContainEqual(['c2', undefined])
    expect(said).toHaveLength(1)
  })
})

describe('돈 (H1 · M3)', () => {
  it('독립 검토가 도는 계정이 돈이 들 수 있으면 검토하지 않고 합치기만 남긴다', async () => {
    risk = 'yes'; paid.set(undefined, { why: '콘솔 계정입니다' })
    await begin(1)
    set('c1', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(1)
    expect(reviews.size).toBe(0)
    expect((await report()).left).toMatchObject([{ kind: 'merge', why: expect.stringMatching(/검토를 하지 못함: 콘솔/) }])
  })
  it('확인하지 못했으면 새로 읽기를 기다렸다가, 그래도 모르면 검토하지 않는다. 읽으면 검토한다', async () => {
    risk = 'yes'; paid.set(undefined, { why: '확인하지 못함', asking: true })
    await begin(1, 2)
    set('c1', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(5)
    expect((await run()).left).toEqual([])
    await minutes(7)
    expect((await run()).left).toMatchObject([{ kind: 'merge', why: expect.stringContaining('확인하지 못함') }])
    set('c2', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(3)
    paid.clear(); await minutes(1)
    expect([...reviews.keys()]).toEqual(['c2'])
  })
  it('앱이 다시 켜질 때마다 다시 하는 검토도 두 번까지다', async () => {
    risk = 'yes'
    await begin(1, 2)
    set('c1', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(1)
    let n = 1
    for (let i = 0; i < 3; i++) { reviews.clear(); runner = make(); await minutes(1); if (reviews.has('c1')) n++ }
    expect(n).toBe(LIMITS.reviews)
    expect((await run()).left).toMatchObject([{ kind: 'merge', why: expect.stringContaining('결과를 모름') }])
  })
  it('대화의 계정이 돈이 들 수 있으면 이어서 하라 · 합쳐라 · 정리하라는 말을 보내지 않고 남긴다', async () => {
    specs = { 1: { units: { 1: 'wait' } }, 2: { units: { 1: 'wait' } }, 3: { units: { 1: 'wait' } } }
    paid.set('c1', { why: '추가 사용량이 켜져 있음' })
    await begin(1, 2, 3)
    set('c1', { state: 'idle' }); await minutes(1)
    expect((await run()).left).toMatchObject([{ kind: 'stuck', why: expect.stringContaining('추가 사용량') }])
    merge('c2'); await minutes(1)
    paid.set('c3', { why: '콘솔' }); set('c3', { state: 'live' })
    at = new Date(2026, 0, 6, 0, 0).getTime(); await minutes(LIMITS.work / 60_000 + 1)
    expect(said).toEqual([])
    expect(quiet).toContainEqual(['c3', 'turn'])
  })
  it('도는 동안 계정을 새로 읽는다. 돌지 않으면 읽지 않는다 (H2)', async () => {
    await minutes(3)
    expect(refreshed).toBe(0)
    await begin(1); await minutes(2)
    expect(refreshed).toBe(4)
  })
})

describe('한도 (C6)', () => {
  it('새 커밋이나 검사 결과 없이 세 번 이어 가면 정리하게 하고 남긴다. 커밋이 생기면 다시 센다', async () => {
    await begin(1, 2)
    set('c1', { state: 'idle', head: 'a', last: '도구가 없습니다' })
    await minutes(2)
    set('c1', { head: 'b' }); await minutes(3)
    expect(said).toHaveLength(5)
    await minutes(1)
    expect(said.at(-1)![1]).toContain('what is done, why it stopped, and what to do next')
    await minutes(1)
    expect((await run()).left).toMatchObject([{ unit: 'PR 1', kind: 'stuck', why: expect.stringContaining('도구가 없습니다') }])
    // 막힌 명세의 뒤 조각이 아니라 다음 명세로 간다 (C14)
    expect(opened()).toEqual(['1 PR 1', '2 PR 1'])
  })

  it('일한 시간만 센다: 사용량 한도를 기다린 시간은 빼고 네 시간이면 정리하게 한다', async () => {
    at = new Date(2026, 0, 5, 9, 0).getTime()
    await begin(1)
    await minutes(200)
    set('c1', { state: 'limit' }); await minutes(300)
    expect(await run()).toMatchObject({ hold: '계정의 사용량 한도' })
    set('c1', { state: 'live' }); await minutes(30)
    expect(said).toEqual([])
    await minutes(15)
    expect(said).toHaveLength(1)
    set('c1', { state: 'idle' }); await minutes(1)
    expect((await report()).left[0]!.why).toContain('4시간')
  })

  it('정리하라고 해도 멈추지 않으면 30분 뒤에 차례를 멈춘다', async () => {
    at = new Date(2026, 0, 5, 9, 0).getTime()
    await begin(1)
    await minutes(LIMITS.work / MIN + LIMITS.wrap / MIN + 2)
    expect(quiet).toContainEqual(['c1', 'turn'])
    expect((await report()).left).toHaveLength(1)
  })

  it('조각 둘이 잇달아 막히면 모두 멈춘다. 사이에 합친 것이 있으면 다시 센다', async () => {
    specs = { 1: { units: { 1: 'wait' } }, 2: { units: { 1: 'wait' } }, 3: { units: { 1: 'wait' } }, 4: { units: { 1: 'wait' } }, 5: { units: { 1: 'wait' } } }
    await begin(1, 2, 3, 4, 5)
    set('c1', { state: 'stuck', last: '한도' }); await minutes(1)
    merge('c2'); await minutes(1)
    set('c3', { state: 'card', last: '파일을 지울까요?' }); await minutes(12)
    expect(opened()).toHaveLength(4)
    set('c4', { state: 'stuck' }); await minutes(1)
    expect(opened()).toHaveLength(4)
    expect(await report()).toMatchObject({ why: expect.stringContaining('잇달아 막혀'), left: [{ why: expect.stringContaining('거듭 걸림') }, { why: expect.stringContaining('파일을 지울까요?') }, {}] })
  })

  it('아침 8시가 지나면 새 조각을 열지 않고, 하던 조각은 마친다', async () => {
    expect(STOP_HOUR).toBe(8)
    expect(new Date(nextHour(at, 8)).getHours()).toBe(8)
    await begin(1)
    at = new Date(2026, 0, 6, 8, 5).getTime()
    await minutes(10)
    expect((await run()).now).toMatchObject({ chat: 'c1' })
    merge('c1'); await minutes(1)
    expect(chats.size).toBe(1)
    expect(await report()).toMatchObject({ why: expect.stringContaining('8시가 지나'), merged: [{ unit: 'PR 1' }] })
  })

  it('끝나는 때를 두지 않으면 아침이 지나도 돌고, 한도도 계속 기다린다', async () => {
    stopHour = null; runner = make()
    await begin(1)
    expect((await run()).until).toBeUndefined()
    expect((await runner.state()).stopHour).toBeNull()
    set('c1', { state: 'limit' })
    at = new Date(2026, 0, 6, 9, 0).getTime(); await minutes(5)
    expect((await run()).left).toEqual([])
    merge('c1'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
  })

  it('말을 보내지 못한 것도 세 번에 센다 (L6)', async () => {
    await begin(1, 2)
    sayFails = 9; set('c1', { state: 'idle', head: 'a' }); await minutes(3)
    expect((await run()).left).toMatchObject([{ kind: 'stuck', why: expect.stringContaining('보내지 못함') }])
    expect(sayFails).toBe(6)
  })

  it('사용자가 직접 연 차례는 정리시키거나 멈추지 않고, 일한 시간으로 세지 않는다 (L4)', async () => {
    at = new Date(2026, 0, 5, 9, 0).getTime()
    await begin(1)
    set('c1', { byUser: true }); await minutes(300)
    expect(said).toEqual([])
    bad = { approved: false }; await minutes(1)
    expect(quiet.filter(([, stop]) => stop)).toEqual([])
    expect((await report()).left).toHaveLength(1)
  })

  it('보관한 대화와 다른 컴퓨터의 대화를 사용자가 멈췄다고 적지 않는다 (L2)', async () => {
    await begin(1, 2)
    set('c1', { state: 'user', away: 'archived' }); await minutes(1)
    set('c2', { state: 'user', away: 'machine' }); await minutes(1)
    expect((await report()).left.map((x) => x.why)).toEqual(['대화가 보관됨', '다른 컴퓨터가 이 대화를 이어 함'])
  })

  it('조각을 세 번 열지 못하면 남긴다', async () => {
    openFails = 3
    await begin(1, 2)
    await minutes(3)
    expect((await run()).left).toMatchObject([{ spec: P(1), chat: null, why: expect.stringContaining('gh failed') }])
    expect(opened()).toEqual(['2 PR 1'])
  })

  it('CI를 두 시간 넘게 기다리면 정리하게 한다', async () => {
    await begin(1)
    set('c1', { state: 'rest', ci: 'pending' }); await minutes(119)
    expect(said).toEqual([])
    await minutes(3)
    expect(said).toHaveLength(1)
  })

  it('사용자가 대화를 멈추면 막힌 것으로 세지 않고 다음 명세로 간다', async () => {
    await begin(1, 2)
    set('c1', { state: 'user' }); await minutes(1)
    expect((await run()).left).toMatchObject([{ kind: 'user' }])
    expect(opened()).toEqual(['1 PR 1', '2 PR 1'])
  })
})

describe('합치기', () => {
  it('CI가 통과했고 고위험이 아니면 그 대화에 합치라고 한다', async () => {
    await begin(1)
    set('c1', { state: 'idle', ci: 'passed', head: 'a', pr: 7 }); await minutes(1)
    expect(said[0]![1]).toContain('app_merge')
    expect((await run()).now).toMatchObject({ pr: 7 })
  })

  it('고위험이면 독립 검토를 하고 지적을 고치게 한 뒤, 합치기를 남기고 다음 명세로 간다. 막힌 것으로 세지 않는다', async () => {
    risk = 'yes'
    await begin(1, 2)
    set('c1', { state: 'idle', ci: 'passed', head: 'a', pr: 7 }); await minutes(2)
    expect(reviews.get('c1')).toMatchObject({ running: true })
    reviews.set('c1', { running: false, found: ['src/a.ts:3 틀림'] }); await minutes(1)
    expect(said).toHaveLength(1)
    expect(said[0]![1]).toContain('src/a.ts:3 틀림')
    set('c1', { head: 'b' }); await minutes(1)
    reviews.set('c1', { running: false, found: [] }); await minutes(1)
    expect((await run()).left).toMatchObject([{ kind: 'merge', pr: 7, why: expect.stringContaining('지적 없음') }])
    expect(opened()).toEqual(['1 PR 1', '2 PR 1'])
  })

  it('고위험 PR의 합치기를 묻는 카드에는 답하지 않는다: 검토한 뒤 카드를 둔 채 남긴다', async () => {
    risk = 'yes'
    await begin(1)
    set('c1', { state: 'card', mergeCard: true, ci: 'passed', head: 'a', pr: 7 }); await minutes(1)
    reviews.set('c1', { running: false, found: [] }); await minutes(1)
    expect((await report()).left).toMatchObject([{ kind: 'merge' }])
    expect(quiet.filter(([, stop]) => stop)).toEqual([])
  })

  it('검토의 지적을 두 번 고쳤는데도 남으면 그것을 적고 남긴다. 실패한 검토도 적는다', async () => {
    risk = 'yes'
    await begin(1, 2)
    set('c1', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(1)
    reviews.set('c1', { running: false, found: ['하나'] }); await minutes(1)
    set('c1', { head: 'b' }); await minutes(1)
    reviews.set('c1', { running: false, found: ['둘'] }); await minutes(1)
    expect((await run()).left[0]!.why).toContain('둘')
    set('c2', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(1)
    reviews.set('c2', { running: false, found: [], error: '모델 오류' }); await minutes(1)
    expect((await report()).left[1]!.why).toContain('모델 오류')
  })
})

describe('모두 멈추기와 보고', () => {
  it('집기와 이번에 연 대화를 함께 끄고, 앱이 다시 켜져도 꺼진 채다 (C8)', async () => {
    await begin(1, 2)
    await runner.stop()
    expect(quiet).toContainEqual(['c1', 'user'])
    await minutes(3)
    runner = make(); await minutes(3)
    expect(opened()).toEqual(['1 PR 1'])
    expect(await runner.state()).toMatchObject({ run: null, report: { why: '사용자가 모두 멈춤', left: [{ kind: 'user' }] } })
    await expect(runner.stop()).rejects.toThrow('돌고 있지')
  })

  it('여는 사이에 멈추면 새로 연 대화도 멈춘다', async () => {
    await runner.set([P(1)]); await runner.start()
    const open = port.open
    port.open = async (...a) => { const got = await open(...a); await runner.stop(); return got }
    try { await minutes(1) } finally { port.open = open }
    expect(quiet).toContainEqual(['c1', 'user'])
    expect((await runner.state()).run).toBeNull()
  })

  it('상태 파일을 읽지 못하면 꺼진 채로 두고, 파일을 남기고, 보고에 적는다 (L7)', async () => {
    const file = path.join(dir, 'entrusted.json')
    fs.writeFileSync(file, JSON.stringify({ list: [P(1)], run: { from: 1 } }))
    runner = make(); await minutes(2)
    expect(await runner.state()).toMatchObject({ run: null, list: [{ path: P(1) }], report: { why: expect.stringContaining('읽지 못함'), read: false } })
    expect(fs.readFileSync(`${file}.unread`, 'utf8')).toContain('"from":1')
    expect(chats.size).toBe(0)
    await runner.readReport()
    expect(make().unread).toBeUndefined()
  })

  it('도는 중에도 스스로 정한 것까지 지금의 보고를 준다', async () => {
    await begin(1)
    specs[1]!.judged = ['J1']
    expect(await run()).toMatchObject({ judged: [{ id: 'J1' }], usage: [{ from: 10 }] })
  })

  it('앱이 다시 켜져도 이어 간다. 보고에는 스스로 정한 것과 쓴 한도가 든다 (C7)', async () => {
    specs[1]!.judged = ['J1']
    await begin(1)
    runner = make()
    specs[1]!.judged = ['J1', 'J2']; used = 42
    merge('c1'); await minutes(1)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
    merge('c2'); await minutes(1)
    expect(await report()).toMatchObject({ judged: [{ spec: P(1), id: 'J2', decided: '이렇게' }], usage: [{ name: '계정', from: 10, to: 42 }] })
    expect(runner.unread).toBe((await report()).to)
    await runner.readReport()
    expect(make().unread).toBeUndefined()
  })
})
