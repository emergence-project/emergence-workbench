import { specPrs } from '@rw/core'
import type { AppDoc } from '@rw/core/contract/appDocs'
import type { SpecPr } from '@rw/core'
import { expect, it, vi } from 'vitest'
import { docMemo, prsBySpec } from './appDocs.js'

const F = '.agents/specs/7-a.md'
const pr = (number: number, o: Partial<SpecPr> = {}): SpecPr => ({ number, title: `PR ${number}`, body: '', branch: 'b', state: 'open', files: [], ...o })
const base = () => ({ updated: '2026-12-01', locked: false, prs: [pr(1)], locks: ['a'], branches: [], pressed: { C1: null }, opened: null, judged: {}, seen: { approvedText: 'x', comparedText: null } })

it('gives the same result only while everything the document is made from is the same', () => {
  const make = vi.fn((file: string) => ({ path: file }) as AppDoc)
  const read = docMemo(make)
  const first = read(F, 'text', base())
  // 새로 만든, 내용이 같은 값
  expect(read(F, 'text', base())).toBe(first)
  expect(make).toHaveBeenCalledTimes(1)
  const changes: ((b: ReturnType<typeof base>) => object)[] = [
    (b) => ({ ...b, updated: null }), (b) => ({ ...b, locked: true }), (b) => ({ ...b, prs: [pr(1, { state: 'merged' })] }), (b) => ({ ...b, prs: [] }), (b) => ({ ...b, locks: null }),
    (b) => ({ ...b, branches: [{ source: {}, pr: 1 }] }), (b) => ({ ...b, opened: '.agents/specs/7-a.md' }), (b) => ({ ...b, judged: { J1: [] } }),
    // 기록을 읽지 못한 것(null) · 없는 것 · 빈 것은 서로 다르다
    (b) => ({ ...b, pressed: null }), (b) => ({ ...b, pressed: undefined }), (b) => ({ ...b, pressed: {} }),
    (b) => ({ ...b, seen: { approvedText: 'y', comparedText: null } }), (b) => ({ ...b, seen: { approvedText: 'x', comparedText: 'x' } }), (b) => ({ ...b, seen: undefined }),
    (b) => ({ ...b, real: { points: () => true } }),
  ]
  let n = 1
  for (const c of changes) {
    read(F, 'text', c(base()) as never)
    expect(make, String(c)).toHaveBeenCalledTimes(++n)
    read(F, 'text', base())
    expect(make, String(c)).toHaveBeenCalledTimes(++n)
  }
  read(F, 'other text', base())
  expect(make).toHaveBeenCalledTimes(n + 1)
})

it('leaves out only pull requests that the spec could not take', () => {
  const archived = '.agents/specs/archive/7-a.md', other = '.agents/specs/8-b.md', code = 'apps/x.ts'
  const some = [undefined, F, archived, other]
  const prs: SpecPr[] = []
  for (const claim of some) for (const spec of some) for (const file of some) for (const state of ['open', 'merged'] as const) for (const trusted of [true, false]) {
    prs.push(pr(prs.length, { state, trusted, files: [...(file ? [file] : []), code], ...(claim && { claim }), ...(spec && { specs: [spec] }), date: '2026-12-02' } as Partial<SpecPr>))
  }
  const pick = prsBySpec(prs)
  for (const f of [F, archived, other, '.agents/specs/9-c.md']) expect(specPrs(f, pick(f), '2026-12-01')).toEqual(specPrs(f, prs, '2026-12-01'))
  expect(specPrs(F, pick(F), null).length).toBeGreaterThan(10)
  expect(pick('.agents/specs/9-c.md')).toEqual([])
})
