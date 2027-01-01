// 맡긴 명세를 사용자가 없는 동안 하는 일 (명세 137 PR 2, C4 · C14 · C5 · C6 · C7 · C8): 가짜 대화 · 앱 문서 · 시계로 1분씩 돌린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppDoc } from '@rw/core/contract/appDocs'
import { Entrust, LIMITS, type EntrustChats, type UnitLook } from './entrust.js'

const MIN = 60_000, P = (n: number) => `.agents/specs/${n}-s.md`
type State = 'wait' | 'open' | 'merged'
interface Spec { units: Record<string, State>; paths?: string[]; asks?: string[]; judged?: string[] }
interface Look extends Partial<Omit<UnitLook, 'chat'>> { spec: string; unit: string }

let dir: string, at: number, specs: Record<number, Spec>, chats: Map<string, Look>, said: [string, string][], quiet: [string, string | undefined][], reviews: Map<string, { running: boolean; found: string[]; error?: string; unseen?: string[]; doubt?: string }>
let bad: { approved?: boolean; changedSections?: string[]; state?: string }, github: boolean, main: 'ok' | 'fail' | 'unknown', account: ReturnType<EntrustChats['account']>, risk: 'yes' | 'no' | 'unread', openFails: number, runner: Entrust, used: number, marks: Map<string, string>, paid: Map<string | undefined, { why: string; asking?: true }>, sayFails: number, refreshed: unknown[], released: string[], all: number, reads: number
const overs: string[] = []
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
  refresh: (who) => { refreshed.push(who) },
  release: (id) => { released.push(id) },
  quietAll: () => { all++ },
  look: async (id) => { const { spec: _s, unit: _u, ...l } = chats.get(id)!; return { chat: id, state: 'idle', ...l } },
  say: (id, _line, prompt) => { if (sayFails > 0) { sayFails--; throw new Error('보내지 못함') } said.push([id, prompt]) },
  risk: async () => risk,
  review: async (id) => { reviews.set(id, { running: true, found: [] }) },
  reviewed: (id) => reviews.get(id),
  quiet: (id, stop) => { quiet.push([id, stop]) },
  over: (run) => { overs.push(run) },
  account: () => account,
  usage: () => [{ id: 'default', name: '계정', used }],
}
/** 조건은 모두 확인된 것으로 둔다: 확인과 고치기는 entrustDone.test.ts */
const MET = { list: [{ id: 'C1', built: true, reviewed: true, user: false, review: { ok: true, text: '' } }], countable: true }, NONE = { checks: [], writes: [] }
const docs = () => Object.entries(specs).map(([n, s]) => ({
  path: P(Number(n)), title: { ko: `${n} 명세` }, risk: [],
  spec: { conditions: MET, file: P(Number(n)), kind: 'spec', meets: [], approved: true, archived: false, design: false, changedSections: [], state: '진행 중', ...bad, paths: s.paths ?? [`src/${n}/`], questions: (s.asks ?? []).map((text) => ({ id: 'Q1', text, answer: null })) },
  course: { units: Object.entries(s.units).map(([u, state]) => ({ units: [u], name: null, title: null, pr: state === 'wait' ? null : 900, state })), judgments: (s.judged ?? []).map((id) => ({ id, text: `물음 ${id}`, decided: '이렇게', grounds: [] })), lost: [], branches: [] },
} as unknown as AppDoc))
const make = () => new Entrust({
  file: path.join(dir, 'entrusted.json'), chats: () => port, now: () => at, mainCi: async () => main,
  docs: async () => ({ ...NONE, docs: docs(), overlaps: () => ({ mine: [], rows: [] }) }),
  fresh: async () => { reads++; if (!github) throw new Error('no network'); return { ...NONE, docs: docs(), overlaps: () => ({ mine: [], rows: [] }) } },
})
const minutes = async (n: number) => { for (let i = 0; i < n; i++) { at += MIN; await runner.tick() } }
/** 그 조각이 합쳐졌다: 대화와 main의 명세가 함께 바뀐다 */
const merge = (id: string, number = 900) => { const c = chats.get(id)!; c.merged = { number, sha: `sha${number}` }; specs[Number(c.spec.match(/\d+/)![0])]!.units[c.unit.slice(3)] = 'merged' }
const set = (id: string, l: Partial<UnitLook>) => Object.assign(chats.get(id)!, l)
const begin = async (...n: number[]) => { await runner.set(n.map(P)); await runner.start(); await minutes(1) }
const until = (hours: number) => new Date(at + hours * 60 * MIN).toISOString()
const run = async () => (await runner.state()).run!
const report = async () => (await runner.state()).report!

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrust-'))
  at = new Date(2026, 0, 5, 23, 0).getTime()
  specs = { 1: { units: { 1: 'wait', 2: 'wait' } }, 2: { units: { 1: 'wait' } } }
  chats = new Map(); said = []; quiet = []; reviews = new Map(); github = true; main = 'ok'; account = { id: 'default' }; risk = 'no'; openFails = 0; used = 10; marks = new Map(); paid = new Map(); sayFails = 0; refreshed = []; released = []; all = 0; reads = 0; bad = {}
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
    expect(await report()).toMatchObject({ why: '모두 마침', read: false, left: [] })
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
    github = true; main = 'fail'; await minutes(11)
    expect((await run()).hold).toContain('main의 검사가 실패')
    main = 'ok'; account = { why: '쓸 수 있는 계정이 없음' }; await minutes(20)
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
    expect(await report()).toMatchObject({ why: '1개를 남기고 끝남 · 더 열 수 있는 조각이 없음' })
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
  it('필요한 계정만 새로 읽는다: 조각을 열기 앞, 도는 대화, 검토 앞. 돌지 않거나 한도를 기다리면 읽지 않는다 (H2)', async () => {
    await minutes(3)
    expect(refreshed).toEqual([])
    await begin(1)
    expect(refreshed).toEqual(['open', 'open'])
    await minutes(1)
    expect(refreshed.splice(0)).toEqual(['open', 'open', { chat: 'c1' }])
    set('c1', { state: 'limit' }); await minutes(5)
    expect(refreshed).toEqual([])
    risk = 'yes'; set('c1', { state: 'idle', ci: 'passed', head: 'a' }); await minutes(1)
    expect(refreshed).toEqual([{ chat: 'c1' }, 'review'])
  })
  it('도는 차례 중에 계정이 과금될 수 있게 되면 멈추고 남긴다. 확인하지 못한 것과 사용자가 연 차례는 멈추지 않는다', async () => {
    specs = { 1: { units: { 1: 'wait' } }, 2: { units: { 1: 'wait' } }, 3: { units: { 1: 'wait' } } }
    await begin(1, 2, 3)
    paid.set('c1', { why: '확인하지 못함', asking: true }); await minutes(20)
    set('c1', { byUser: true }); paid.set('c1', { why: '추가 사용량이 켜져 있음' }); await minutes(5)
    expect((await run()).left).toEqual([])
    chats.get('c1')!.byUser = undefined; await minutes(1)
    expect(quiet).toContainEqual(['c1', 'turn'])
    expect((await run()).left).toMatchObject([{ kind: 'stuck', why: expect.stringContaining('추가 사용량') }])
    // 확인 예약을 기다리는 대화는 예약을 지운다
    merge('c2'); await minutes(1)
    set('c3', { state: 'rest' }); paid.set('c3', { why: '콘솔' }); await minutes(1)
    expect(quiet).toContainEqual(['c3', undefined])
    expect(said).toEqual([])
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

  it('커밋이 자꾸 바뀌어도 한 조각에 스무 번까지만 이어서 하라고 한다', async () => {
    await begin(1, 2)
    set('c1', { state: 'idle' })
    for (let i = 0; i < 30 && opened().length < 2; i++) { set('c1', { head: `h${i}` }); await minutes(1) }
    expect(said).toHaveLength(LIMITS.says + 1) // 끝의 하나는 정리하라는 말
    expect((await run()).left).toMatchObject([{ kind: 'stuck', why: expect.stringContaining('20번') }])
  })

  it('연 뒤 24시간이 지나면 정리하게 한다. 한도와 사용자를 기다린 시간은 뺀다', async () => {
    await begin(1)
    const hours = async (n: number, l: Partial<UnitLook>) => { for (let i = 0; i < n; i++) { set('c1', { ...l, head: `${at}` }); await minutes(60) } }
    set('c1', { state: 'limit' }); await minutes(30 * 60)
    set('c1', { state: 'live', byUser: true }); await minutes(30 * 60)
    chats.get('c1')!.byUser = undefined
    // CI를 한 시간씩 기다리고 잠깐 고치기를 되풀이한다
    for (let i = 0; i < 23; i++) { await hours(1, { state: 'rest' }); set('c1', { state: 'live' }); await minutes(1) }
    expect(said).toEqual([])
    await hours(1, { state: 'rest' })
    expect(said).toHaveLength(1)
    set('c1', { state: 'idle' }); await minutes(1)
    expect((await report()).left[0]!.why).toContain('24시간')
  })

  it('멈춘 동안은 GitHub를 5분에서 15분까지 뜸하게 읽고, 24시간이 지나면 보고를 내고 끝낸다', async () => {
    main = 'fail'
    await begin(1)
    await minutes(60)
    expect(reads).toBe(6) // 0 · 5 · 15 · 30 · 45 · 60분
    await minutes(12 * 60)
    github = false; await minutes(11 * 60 + 20) // 이유가 바뀌어도 이어서 센다
    expect(await run()).toBeNull()
    expect(await report()).toMatchObject({ why: expect.stringMatching(/24시간 동안.*GitHub/), merged: [], left: [] })
  })

  it('앞의 일이 합쳐지기를 기다리는 동안에도 뜸하게 보고, 차례를 바꾸면 바로 본다. 그 시간은 24시간에 세지 않는다', async () => {
    specs[1]!.units[1] = 'open'
    await begin(1)
    await minutes(20 * 60)
    expect(reads).toBeLessThan(20 * 4 + 5)
    expect((await run()).hold).toContain('합쳐지기를')
    await runner.set([P(1), P(2)]); await minutes(1)
    expect(opened()).toEqual(['2 PR 1'])
    merge('c1'); await minutes(50 * 60)
    expect((await run()).hold).toContain('합쳐지기를')
    expect(runner.waiting?.why).toContain('#900')
    // 사용자를 기다린 뒤에 다른 이유로 멈추면 그때부터 24시간을 센다
    main = 'fail'; specs[1]!.units[1] = 'merged'; await minutes(23 * 60)
    expect(await run()).not.toBeNull()
    expect(runner.waiting).toBeUndefined()
    await minutes(2 * 60)
    expect((await report()).why).toMatch(/^1개를 남기고 끝남 · 24시간 동안.*main/)
  })

  it('쓸 계정이 없어 멈췄으면 GitHub를 다시 읽지 않고 계정만 보다가, 풀리면 바로 연다', async () => {
    account = { why: '확인하지 못함', asking: true }
    await begin(1); await minutes(2)
    expect(reads).toBe(1)
    expect(refreshed.length).toBeGreaterThan(3)
    account = { id: 'default' }; await minutes(1)
    expect(opened()).toEqual(['1 PR 1'])
  })

  it('사용자가 대화에서 말한 뒤 10분은 이어서 하라고 하지 않는다', async () => {
    await begin(1)
    set('c1', { state: 'idle', talked: at }); await minutes(9)
    expect(said).toEqual([])
    await minutes(1)
    expect(said).toHaveLength(1)
  })

  it('하던 조각은 다음 조각의 물음이나 겹침 때문에 남기지 않는다', async () => {
    await begin(1)
    specs[1]!.asks = ['PR 2를 어느 쪽으로?', '어느 조각인지 말하지 않은 물음']; await minutes(3)
    expect((await run()).now).toMatchObject({ chat: 'c1' })
    expect((await run()).left).toEqual([])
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

  it('「시각까지」: 그 시각이 지나면 새 조각을 열지 않고, 하던 조각은 한도를 기다려서라도 마친다', async () => {
    await runner.set([P(1)])
    await expect(runner.start(until(-1))).rejects.toThrow('이미 지났')
    await runner.start(until(2)); await minutes(1)
    expect((await run()).until).toBe(new Date(at - MIN + 120 * MIN).toISOString())
    set('c1', { state: 'limit' }); await minutes(180)
    expect((await run()).now).toMatchObject({ chat: 'c1' })
    merge('c1'); await minutes(1)
    expect(chats.size).toBe(1)
    expect(await report()).toMatchObject({ why: '1개를 남기고 끝남 · 정한 시각이 됨', merged: [{ unit: 'PR 1' }], left: [] })
  })

  it('「시각까지」여도 모두 마치면 먼저 끝난다. 마지막 조각을 마친 때가 그 시각 뒤여도 「모두 마침」이다', async () => {
    await runner.set([P(2)]); await runner.start(until(9)); await minutes(1)
    merge('c1'); await minutes(1)
    expect(await report()).toMatchObject({ why: '모두 마침' })
    specs[1] = { units: { 1: 'wait' } }
    await runner.set([P(1)]); await runner.start(until(1)); await minutes(90)
    merge('c2'); await minutes(1)
    expect(await report()).toMatchObject({ why: '모두 마침', merged: [{ spec: P(1) }] })
  })

  it('처음 값은 「모두 마치면」이다: 며칠이 지나도 돌고, 막힌 조각은 남기고 나머지를 마친 뒤 남긴 수와 함께 끝난다', async () => {
    await begin(1, 2)
    expect((await run()).until).toBeUndefined()
    set('c1', { state: 'limit' }); await minutes(50 * 60)
    expect((await run()).left).toEqual([])
    set('c1', { state: 'stuck' }); await minutes(1)
    merge('c2'); await minutes(1)
    // 남긴 PR 1과 그 뒤의 PR 2
    expect(await report()).toMatchObject({ why: '2개를 남기고 끝남 · 더 열 수 있는 조각이 없음', merged: [{ spec: P(2) }], left: [{ spec: P(1), unit: 'PR 1' }] })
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
    await minutes(16)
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
    reviews.set('c1', { running: false, found: [], unseen: ['big.ts'] }); await minutes(1)
    expect((await run()).left).toMatchObject([{ kind: 'merge', pr: 7, why: expect.stringContaining('지적 없음 · 검토자가 전부 보지 못한 파일: "big.ts"') }])
    expect(opened()).toEqual(['1 PR 1', '2 PR 1'])
  })

  it('판정을 읽지 못한 독립 검토는 「지적 없음」으로 남기지 않는다 (12/27)', async () => {
    risk = 'yes'
    await begin(1)
    set('c1', { state: 'idle', ci: 'passed', head: 'a', pr: 7 }); await minutes(2)
    reviews.set('c1', { running: false, found: [], doubt: '판정을 읽지 못함' }); await minutes(1)
    expect((await report()).left).toMatchObject([{ kind: 'merge', why: expect.stringContaining('깨끗하다고 볼 수 없음 · 판정을 읽지 못함') }])
  })

  it('고위험 PR의 합치기를 묻는 카드에는 답하지 않는다: 검토한 뒤 카드를 둔 채 남긴다', async () => {
    risk = 'yes'
    await begin(1)
    set('c1', { state: 'card', mergeCard: true, ci: 'passed', head: 'a', pr: 7 }); await minutes(1)
    reviews.set('c1', { running: false, found: [] }); await minutes(1)
    expect((await report()).left).toMatchObject([{ kind: 'merge' }])
    expect(quiet.filter(([, stop]) => stop)).toEqual([])
  })

  it('검토가 두 시간 안에 끝나지 않으면 합치기를 막는 보류를 풀고 남긴다', async () => {
    risk = 'yes'
    await begin(1)
    set('c1', { state: 'idle', ci: 'passed', head: 'a', pr: 7 }); await minutes(100)
    expect(released).toEqual([])
    await minutes(25)
    expect(released).toEqual(['c1'])
    expect((await report()).left).toMatchObject([{ kind: 'merge', why: expect.stringContaining('끝나지 않음') }])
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

describe('사용자를 기다림 (12/25 「지정한 것을 완수하면 끝」)', () => {
  /** 고위험 조각을 검토까지 하고 합치기만 남긴다 */
  const left = async (id: string, pr: number) => {
    risk = 'yes'
    set(id, { state: 'idle', ci: 'passed', head: 'a', pr }); specs[1]!.units[1] = 'open'; await minutes(1)
    reviews.set(id, { running: false, found: [] }); await minutes(1)
  }
  it('고위험 조각의 합치기만 남으면 끝내지 않고 멈춰 기다리고, 사용자가 합치면 합친 것으로 옮기고 다음 조각을 연다', async () => {
    await begin(1); await left('c1', 900)
    const n = said.length, fresh = refreshed.length, read = reads
    await minutes(3 * 24 * 60)
    expect(await run()).toMatchObject({ now: null, hold: expect.stringContaining('PR 1의 PR #900을 직접 합치기를'), left: [{ kind: 'merge' }] })
    expect(runner.waiting?.why).toContain('#900')
    expect([said.length, refreshed.length, chats.size]).toEqual([n, fresh, 1])
    expect(reads - read).toBeLessThan(3 * 24 * 4 + 5)
    specs[1]!.units[1] = 'merged'; await minutes(15)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
    expect(await run()).toMatchObject({ left: [], merged: [{ unit: 'PR 1', chat: 'c1', pr: 900 }], hold: null })
    merge('c2'); await minutes(1)
    expect(await report()).toMatchObject({ why: '모두 마침', left: [] })
  })

  it('기다리는 동안 「시각까지」의 시각이 지나면 끝낸다. 합치지 않고 PR을 닫아도 끝낸다', async () => {
    await runner.set([P(1)]); await runner.start(until(5)); await minutes(1); await left('c1', 900)
    await minutes(6 * 60)
    expect(await report()).toMatchObject({ why: '2개를 남기고 끝남 · 정한 시각이 됨', left: [{ kind: 'merge' }] })
    specs[1] = { units: { 1: 'wait' } }; chats.clear(); reviews.clear(); await begin(1); await left('c1', 900)
    specs[1]!.units[1] = 'wait'; await minutes(20)
    expect((await report()).why).toBe('1개를 남기고 끝남 · 더 열 수 있는 조각이 없음')
  })

  it('답할 「정할 것」만 남아도 기다린다. 그 글이 이미 내 차례에 있어 따로 알리지 않는다', async () => {
    await begin(1); specs[1]!.asks = ['PR 2에서 무엇을?']; merge('c1'); await minutes(30 * 60)
    expect((await run()).hold).toContain('정할 것')
    expect(runner.waiting).toBeUndefined()
    specs[1]!.asks = []; await minutes(15)
    expect(opened()).toEqual(['1 PR 1', '1 PR 2'])
  })

  it('막혀 남긴 조각이 있으면 그 명세의 상태가 바뀌어도 「모두 마침」이 아니다', async () => {
    await begin(2); set('c1', { state: 'stuck' }); bad = { state: '확인 기다림' }; await minutes(1)
    expect(await report()).toMatchObject({ why: '1개를 남기고 끝남 · 더 열 수 있는 조각이 없음', left: [{ kind: 'stuck' }] })
  })
})

describe('모두 멈추기와 보고', () => {
  it('집기와 이번에 연 대화를 함께 끄고, 앱이 다시 켜져도 꺼진 채다 (C8)', async () => {
    await begin(1, 2)
    overs.length = 0
    await runner.stop()
    expect(quiet).toContainEqual(['c1', 'user'])
    expect(overs).toEqual([marks.get('c1')]) // 이번 실행이 연 쉬는 대화까지
    await minutes(3)
    runner = make(); await minutes(3)
    expect(opened()).toEqual(['1 PR 1'])
    expect(await runner.state()).toMatchObject({ run: null, report: { why: '3개를 남기고 끝남 · 사용자가 모두 멈춤', left: [{ kind: 'user' }] } })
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
    expect(all).toBe(1) // 맡긴 대화의 이어 가기와 확인 예약을 한 번 끈다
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
