// 작업 현황의 「작업 설명」 절 (명세 127 PR 2): 머리줄의 최신 표시, 정리 전인 말, 끝난 요청 접기, 사용자가 정하는 차례
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { WorkBoard, WorkRow } from './api'
import { WorkSection } from './WorkNote'
import { freshness, looseAttach, movedOrder, staleLines, steppedOrder, workAttach, workGroups, workShown } from './workNoteRows'

const at = '2026-12-24T00:00:00.000Z', now = Date.parse(at) + 3 * 60_000
const row = (id: string, more: Partial<WorkRow> = {}): WorkRow => ({ id, title: `작업 ${id}`, stage: 'todo', said: [], ...more })
const board = (more: Partial<WorkBoard> = {}): WorkBoard => ({ rows: [], loose: [], turns: 0, stale: 0, ...more })
const html = (work: WorkBoard | undefined) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WorkSection chat="c1" work={work} /></QueryClientProvider>)

describe('작업 설명 절', () => {
  it('보일 것이 없으면 절이 없다 (칸이 없는 옛 대화 · 빈 목록)', () => {
    expect(html(undefined)).toBe('')
    expect(html(board())).toBe('')
    expect(workShown(board({ checked: at }))).toBe(false)
  })

  it('하나라도 걸리면 「반영 전 n ›」, 없으면 「최신 · n분 전 확인」', () => {
    expect(freshness(board({ stale: 2 }), now)).toEqual({ stale: true, text: '반영 전 2' })
    expect(freshness(board({ checked: at }), now)).toEqual({ stale: false, text: '최신 · 3분 전 확인' })
    expect(freshness(board(), now)).toBeUndefined()
    const stale = html(board({ rows: [row('w1')], loose: [{ at, text: '이것도 해 줘' }], stale: 1 }))
    expect(stale).toContain('data-ui="작업 설명 반영 전"')
    expect(stale).toContain('반영 전 1 ›')
    expect(html(board({ rows: [row('w1')], checked: at }))).toContain('data-ui="작업 설명 최신"')
  })

  it('펼친 까닭은 걸린 것마다 한 줄이다', () => {
    const w = board({ rows: [row('w1', { title: '표', stale: [{ kind: 'source', why: '확인한 뒤에 명세가 바뀌었습니다' }] })], loose: [{ at, text: '응' }], turns: 2, stale: 4 })
    expect(staleLines(w)).toEqual(['어느 작업에도 들지 않은 내 말 1개 (아래 「정리 전」)', '표: 확인한 뒤에 명세가 바뀌었습니다', '에이전트가 설명을 확인하지 않고 끝낸 차례 2번'])
  })

  it('줄은 제목 · 단계 · 요청 요약 · 지금을 보이고, 정리 전인 말은 원문 그대로, 끝난 작업은 「끝난 요청 n ›」에 접는다', () => {
    const w = board({ rows: [row('w1', { title: '표 고치기', stage: 'doing', brief: '열을 맞춘다', now: '시험 중' }), row('w2', { title: '옛 일', stage: 'done' })], loose: [{ at, text: '이것도 <해> 줘' }], stale: 1 })
    const out = html(w)
    for (const x of ['작업 설명', '표 고치기', '진행 중', '열을 맞춘다', '시험 중', '이것도 &lt;해&gt; 줘', '정리 전', '끝난 요청 1 ›']) expect(out).toContain(x)
    expect(out).not.toContain('옛 일')
    expect(workGroups(w)).toMatchObject({ open: [{ id: 'w1' }], done: [{ id: 'w2' }] })
    // 줄이 하나뿐이면 끌 것이 없다
    expect(out).not.toContain('draggable')
  })

  it('작업이 둘 이상이면 줄을 끌어 차례를 정한다. 다른 컴퓨터의 대화는 읽기만 한다', () => {
    const rows = [row('w1'), row('w2')]
    expect(html(board({ rows }))).toContain('draggable="true"')
    expect(html(board({ rows, readonly: true }))).not.toContain('draggable')
  })

  it('차례: 아직 하는 작업 사이에서만 옮기고 끝난 작업은 뒤에 둔다', () => {
    const w = board({ rows: [row('w1'), row('w2', { stage: 'doing' }), row('w3'), row('w4', { stage: 'done' })] })
    expect(movedOrder(w, 'w3', 'w1')).toEqual(['w3', 'w1', 'w2', 'w4'])
    expect(movedOrder(w, 'w1', 'w3')).toEqual(['w2', 'w3', 'w1', 'w4'])
    expect(steppedOrder(w, 'w2', -1)).toEqual(['w2', 'w1', 'w3', 'w4'])
    expect(steppedOrder(w, 'w1', -1)).toBeUndefined()
    expect(steppedOrder(w, 'w3', 1)).toBeUndefined()
    expect(steppedOrder(w, 'w4', -1)).toBeUndefined()
  })

  it('물어보기는 새 칩 종류 없이 「고른 글」 칩으로 그 작업 · 그 말을 붙인다', () => {
    const a = workAttach(row('w1', { title: '표 고치기', stage: 'doing', brief: '열을 맞춘다', now: '시험 중', pr: { number: 7 }, said: [{ at, text: '표를 고쳐 줘' }] }))
    expect(a).toMatchObject({ kind: 'selection', ref: '작업 현황', label: '작업 · 표 고치기' })
    expect(a.text).toBe('표 고치기\n요청: 열을 맞춘다\n단계: 진행 중\n지금: 시험 중\nPR #7\n내 말: 표를 고쳐 줘')
    expect(looseAttach({ at, text: '이것도 해 줘\n둘째 줄' })).toMatchObject({ kind: 'selection', label: '정리 전 · 이것도 해 줘' })
  })
})
