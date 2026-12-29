// 맡긴 명세의 다음 조각 고르기 (명세 137 PR 2, C4 · C14 · C5 · C7). 앱 문서의 목록과 같은 꼴의 값만 넣는다
import { describe, expect, it } from 'vitest'
import type { SpecOverlaps } from '@rw/core'
import type { AppDoc } from '@rw/core/contract/appDocs'
import { entrustRows, unitKey, type PickInput } from './entrustPick.js'

type Unit = AppDoc['course'] extends infer C | null ? (C extends { units: (infer U)[] } ? U : never) : never
const P = (n: number) => `.agents/specs/${n}-s.md`
const u = (id: string | null, state: Unit['state'], pr: number | null = null): Unit => ({ units: id ? [id] : [], name: id && `조각 ${id}`, title: null, did: [], pr, state })
interface O { units?: Unit[]; approved?: boolean; changed?: string[]; state?: string; paths?: string[]; asks?: string[]; branchAsks?: string[]; risk?: string[]; archived?: boolean }
const doc = (n: number, o: O = {}): AppDoc => ({
  path: P(n), title: { ko: `${n} 명세` }, risk: o.risk ?? [],
  spec: { file: P(n), kind: 'spec', meets: [], approved: o.approved ?? true, archived: o.archived ?? false, design: false, changedSections: o.changed ?? [], state: o.state ?? '진행 중', paths: o.paths ?? [`src/${n}/`], questions: (o.asks ?? []).map((text) => ({ id: 'Q1', text, answer: null, background: null, options: [] })) },
  course: { units: o.units ?? [u('1', 'wait'), u('2', 'wait')], judgments: [], lost: [], branches: o.branchAsks ? [{ source: {}, pr: 9, questions: o.branchAsks.map((text) => ({ id: 'Q9', text, answer: null })), judgments: [], changed: [] }] : [] },
} as unknown as AppDoc)
const rows = (docs: AppDoc[], o: Partial<PickInput> & { queue?: string[] } = {}) => entrustRows(o.queue ?? docs.map((d) => d.path), { docs, past: o.past ?? new Map(), overlaps: o.overlaps ?? (() => ({ mine: [], rows: [] })) })
const first = (...a: Parameters<typeof rows>) => rows(...a).find((r) => r.state === 'ready')?.next

describe('맡긴 명세의 다음 조각', () => {
  it('명세에 적힌 차례에서 합쳐지지 않았고 PR이 없는 첫 조각을 고른다. 고르지 않은 명세는 보지 않는다 (C4)', () => {
    const docs = [doc(1), doc(2, { units: [u('1', 'merged', 5), u('2a', 'wait'), u('3', 'wait')] })]
    expect(first(docs, { queue: [P(2)] })).toEqual({ spec: P(2), unit: 'PR 2a', name: '조각 2a' })
    expect(rows(docs, { queue: [P(2)] })[0]).toMatchObject({ state: 'ready', left: 2 })
  })

  it('승인 전 · 승인한 뒤 바뀐 명세, 조각이 적히지 않은 명세, 없는 명세는 이유와 함께 고르지 않는다 (C4)', () => {
    const r = rows([doc(1, { approved: false }), doc(2, { changed: ['바꿀 것'] }), doc(3, { units: [] }), doc(4, { units: [u(null, 'merged', 3)] })], { queue: [P(1), P(2), P(3), P(4), P(5)] })
    expect(r.map((x) => x.state)).toEqual(['stop', 'stop', 'stop', 'stop', 'stop'])
    expect(r.map((x) => x.why)).toEqual([expect.stringContaining('승인'), expect.stringContaining('승인한 뒤'), expect.stringContaining('조각이 적혀 있지'), expect.stringContaining('조각이 적혀 있지'), expect.stringContaining('찾지 못')])
    expect(r.every((x) => x.next === null)).toBe(true)
  })

  it('답이 없는 「정할 것」이 걸린 조각은 고르지 않는다. 다른 조각의 물음이면 고른다 (C4)', () => {
    expect(rows([doc(1, { asks: ['PR 1에서 어느 쪽으로?'] })])[0]).toMatchObject({ state: 'stop', why: expect.stringContaining('정할 것') })
    expect(rows([doc(1, { asks: ['색을 무엇으로?'] })])[0]!.state).toBe('stop')
    expect(rows([doc(1, { branchAsks: ['PR 1의 이름은?'] })])[0]!.state).toBe('stop')
    expect(rows([doc(1, { asks: ['PR 2에서 어느 쪽으로?'] })])[0]!.state).toBe('ready')
  })

  it('고른 차례를 따르고, 앞 명세가 막히면 기대지 않는 다음 명세로 간다 (C14)', () => {
    expect(first([doc(2), doc(1)])!.spec).toBe(P(2))
    expect(first([doc(1), doc(2)], { queue: [P(2), P(1)] })!.spec).toBe(P(2))
    expect(first([doc(1, { asks: ['무엇?'] }), doc(2)])!.spec).toBe(P(2))
    const past = new Map([[unitKey(P(1), 'PR 1'), 'left' as const]])
    expect(rows([doc(1), doc(2)], { past })[0]).toMatchObject({ state: 'stop', next: null })
    expect(first([doc(1), doc(2)], { past })!.spec).toBe(P(2))
  })

  it('앞 명세와 같은 파일을 고치는 명세는 앞의 것을 다 합칠 때까지 고르지 않는다. 파일을 적지 않았으면 겹친다고 본다 (C14)', () => {
    const same = { paths: ['src/a.ts'] }
    const r = rows([doc(1, { ...same, units: [u('1', 'open', 7)] }), doc(2, { paths: ['src/'] }), doc(3, { paths: ['lib/'] })])
    expect(r.map((x) => x.state)).toEqual(['wait', 'wait', 'ready'])
    expect(r[1]).toMatchObject({ why: expect.stringContaining('src/a.ts'), overlaps: [{ path: P(1), title: '1 명세', files: ['src/a.ts'] }] })
    // 앞의 것이 사용자를 기다리면 이번에는 풀리지 않는다
    expect(rows([doc(1, { ...same, asks: ['무엇?'] }), doc(2, same)])[1]!.state).toBe('stop')
    // 앞의 것을 모두 합쳤으면 고른다
    expect(rows([doc(1, { ...same, units: [u('1', 'merged', 7)] }), doc(2, same)]).map((x) => x.state)).toEqual(['done', 'ready'])
    expect(rows([doc(1), doc(2, { paths: [] })])[1]).toMatchObject({ state: 'wait', why: expect.stringContaining('건드릴 영역') })
  })

  it('하고 있는 일과 파일이 부딪히면 기다린다. 이번에 남긴 PR과 부딪히면 사용자가 볼 때까지 풀리지 않는다', () => {
    const overlaps = (): SpecOverlaps => ({ mine: [], rows: [{ name: { ko: 'PR #44 다른 일', en: 'PR #44' }, files: ['src/1/a.ts'] }] })
    expect(rows([doc(1)], { overlaps })[0]).toMatchObject({ state: 'wait', why: expect.stringContaining('PR #44') })
  })

  it('같은 명세에 열린 PR이 있으면 합쳐질 때까지 다음 조각을 열지 않는다. 방금 합친 조각은 다시 고르지 않는다 (C5)', () => {
    expect(rows([doc(1, { units: [u('1', 'open', 7), u('2', 'wait')] })])[0]).toMatchObject({ state: 'wait', why: expect.stringContaining('#7'), next: null })
    expect(rows([doc(1)], { past: new Map([[unitKey(P(1), 'PR 1'), 'merged']]) })[0]!.state).toBe('wait')
  })

  it('남은 조각이 없으면 끝난 것이다 (C7). 어느 조각인지 적지 않은 PR은 알린다', () => {
    expect(rows([doc(1, { units: [u('1', 'merged', 7)] })])[0]).toMatchObject({ state: 'done', left: 0, next: null })
    expect(rows([doc(1, { state: '확인 기다림' })])[0]!.state).toBe('done')
    expect(rows([doc(1, { units: [u('1', 'wait'), u(null, 'merged', 8)], risk: ['src/x.ts'] })])[0]).toMatchObject({ state: 'ready', loose: [8], risk: ['src/x.ts'] })
  })
})
