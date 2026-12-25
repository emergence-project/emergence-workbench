// 맡긴 명세의 화면 (명세 137 PR 2, C4 · C14 · C7)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readSpecDoc } from '@rw/core'
import { ABOUT_INDEX } from '../about/pages'
import type { AppDocs, EntrustRow, EntrustState } from '../api'
import { qk } from '../queries'
import { EntrustButton, EntrustSec, rowNote } from './Entrust'
import { docsModel } from './model'
import { CALM, PLAIN } from './sample.fixture'
import { docTurns } from './turns'

const P = (n: number) => `.agents/specs/${n}-x.md`
const doc = (n: number, units: unknown[], ok = true) => {
  const text = `---\narea: [가]\n---\n# ${n} 명세\n\n**목표.** 글.\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**승인.** ${ok ? '2026-01-01 「승인」' : '승인 전.'}\n`
  return { path: P(n), title: { ko: `${n} 명세` }, summary: null, updated: null, locked: false, spec: readSpecDoc(text, { file: P(n) }), ...PLAIN, course: { units, judgments: [], lost: [], branches: [] } }
}
const wait = (id: string) => ({ units: [id], name: null, title: null, pr: null, state: 'wait' })
const list = { source: 'main', admin: true, commit: 'c', fetchedAt: null, locks: [], prs: { at: null, error: null }, drafts: [], ...CALM, editable: true, docs: [doc(1, [wait('1')]), doc(2, []), doc(3, [wait('1')], false)], todo: { mine: [], asks: [] } } as unknown as AppDocs
const model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
const row = (o: Partial<EntrustRow> = {}): EntrustRow => ({ path: P(1), title: '1 명세', state: 'ready', next: { spec: P(1), unit: 'PR 1', name: '첫 조각' }, why: null, left: 2, risk: [], loose: [], overlaps: [], ...o })
const span = { from: '2026-01-01T14:00:00Z', until: '2026-01-01T23:00:00Z', merged: [], left: [], judged: [], pauses: [], usage: [] }
const draw = (v: EntrustState, node: ReactNode) => {
  const client = new QueryClient()
  client.setQueryData(qk.entrust, v)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}
const off: EntrustState = { list: [], run: null, report: null, stopHour: 8 }

describe('끝까지 맡기기', () => {
  const button = (n: number, v = off) => draw(v, <EntrustButton model={model} row={model.row(P(n))} />)
  it('승인한 명세에만 보이고, 조각이 없으면 누르지 못하며 이유를 보인다. 이미 넣었으면 그리로 간다', () => {
    expect(button(1)).toContain('끝까지 맡기기')
    expect(button(1)).not.toContain('disabled')
    expect(button(2)).toMatch(/disabled=""[^>]*조각이 적혀 있지 않습니다/)
    expect(button(3)).toBe('')
    expect(button(1, { ...off, list: [row()] })).toContain('맡긴 명세에 있음')
  })
})

describe('맡긴 명세', () => {
  it('명세마다 남은 조각 · 고위험 · 겹치는 파일을 보인다', () => {
    expect(rowNote(row({ risk: ['a', 'b'], overlaps: [{ path: P(2), title: '2 명세', files: ['src/a.ts'] }], loose: [9] }))).toBe('남은 조각 2개 · 다음 PR 1 · 첫 조각 · 고위험 파일 2개: 고치는 조각은 직접 합침 · 「2 명세」와 겹침: src/a.ts · 조각을 적지 않은 PR #9: 남은 수가 틀릴 수 있음')
    expect(rowNote(row({ state: 'stop', next: null, why: '이유' }))).toBe('남은 조각 2개 · 이유')
  })
  it('시작하기 전에는 「시작」, 도는 중에는 「모두 멈추기」와 하는 조각 · 멈춘 이유를 보인다', () => {
    expect(draw({ ...off, list: [row()] }, <EntrustSec model={model} />)).toContain('시작</button>')
    const html = draw({ ...off, list: [row()], run: { ...span, now: { spec: P(1), unit: 'PR 1', name: null, chat: 'c', pr: null }, hold: '한도' } }, <EntrustSec model={model} />)
    expect(html).toContain('모두 멈추기')
    expect(html).toMatch(/하는 중: .*PR 1.*멈춤: 한도/)
    expect(html).not.toContain('맡긴 명세의 보고')
  })
  it('도는 중에도 지금까지의 보고를 보인다. 앞의 보고를 읽지 않았으면 그것도 남는다', () => {
    const merged = [{ spec: P(1), unit: 'PR 1', name: null, chat: 'c', pr: 7, sha: 'abcdef1234', at: span.from }], run = { ...span, merged, now: null, hold: null }
    const html = draw({ ...off, list: [row()], run }, <EntrustSec model={model} />)
    expect(html).toContain('부터 지금까지')
    expect(html).toContain('#7')
    expect(html).not.toContain('읽음')
    expect(draw({ ...off, run, report: { ...span, to: span.until, why: '앞의 것', read: false } }, <EntrustSec model={model} />)).toMatch(/지금까지.*읽음.*앞의 것/s)
  })
  it('끝나는 때를 두지 않으면 아침 8시를 말하지 않는다', () => {
    expect(draw(off, <EntrustSec model={model} />)).toContain('아침 8시가 지나면')
    const { until: _, ...rest } = span
    expect(draw({ ...off, stopHour: null }, <EntrustSec model={model} />)).not.toContain('8시')
    expect(draw({ ...off, stopHour: null, run: { ...rest, now: null, hold: null } }, <EntrustSec model={model} />)).not.toContain('까지 새 조각을')
  })
  it('끝나면 한 장으로 보고하고, 읽기 전에는 내 차례다 (C7)', () => {
    const report = { ...span, to: '2026-01-01T22:00:00Z', why: '모두 마침', read: false,
      merged: [{ spec: P(1), unit: 'PR 1', name: null, chat: 'c', pr: 7, sha: 'abcdef1234', at: span.from }], left: [{ spec: P(2), unit: 'PR 1', name: null, chat: null, pr: 8, why: '도구가 없음', kind: 'stuck' as const, at: span.from }],
      judged: [{ spec: P(1), id: 'J1', text: '무엇이 부딪힘', decided: '옛 모양' }], pauses: [{ from: span.from, to: span.until, why: '한도' }], usage: [{ id: 'default', name: '계정', from: 10, to: 60 }] }
    const html = draw({ ...off, report }, <EntrustSec model={model} />)
    for (const x of ['모두 마침', '#7', 'abcdef12', 'Revert', '도구가 없음', '옛 모양', '한도', '10% → 60%', '읽음']) expect(html).toContain(x)
    expect(docTurns({ ...list, report: report.to }).filter((x) => x.kind === 'report')).toHaveLength(1)
    expect(docTurns(list).filter((x) => x.kind === 'report')).toEqual([])
  })
})
