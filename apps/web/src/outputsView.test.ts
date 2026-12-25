import { describe, expect, it } from 'vitest'
import type { OutputRow } from './api'
import { bytes, deletable, filterOutputs, NO_FILTER, repoFigures, sortOutputs, splitArchived, stateCounts, whenShort } from './outputsView'
import { pageText, tableOf } from './OutputPreview'

const row = (id: string, x: Partial<OutputRow> = {}): OutputRow => ({
  id, folder: `workbench/outputs/${id}/`, name: `${id}.md`, kind: 'report', group: 'file', ext: 'md', state: 'checked', stored: 'checked', size: 10, total: 10, outsideGit: false,
  versions: [{ n: 1, at: '2026-12-01T10:00', by: 'chat-a', size: 10, kept: true }], uses: [], created: '2026-12-01T10:00', updated: '2026-12-01T10:00', preview: 'text', hash: 'h', ...x,
})

describe('저장소에 이미 있는 그림 (빈 작업물 화면)', () => {
  const at = (...paths: string[]) => repoFigures(paths.map((path) => ({ path })))
  it('그림 파일과 그림 폴더의 PDF를 세고, 가장 많은 폴더의 첫 그림을 연다', () => {
    expect(at('README.md', 'logo.png', 'manuscript/figs/a.pdf', 'manuscript/figs/b.pdf', 'manuscript/main.pdf')).toEqual({ count: 3, first: 'manuscript/figs/a.pdf' })
  })
  it('논문 PDF · 작업물 폴더 · 숨은 폴더는 세지 않는다', () => {
    expect(at('papers/x.pdf', 'workbench/outputs/2026-12-01-a/a.svg', '.cache/figs/b.png')).toEqual({ count: 0, first: null })
  })
})

describe('작업물 화면 계산', () => {
  it('기다림이 먼저, 그다음 최근 판부터 · 이름 · 크기', () => {
    const list = [row('a', { updated: '2026-12-01T09:00' }), row('b', { updated: '2026-12-02T09:00', total: 1 }), row('c', { state: 'waiting', updated: '2026-11-01T09:00', total: 5 })]
    expect(sortOutputs(list, 'recent').map((o) => o.id)).toEqual(['c', 'b', 'a'])
    expect(sortOutputs(list, 'name').map((o) => o.id)).toEqual(['c', 'a', 'b'])
    expect(sortOutputs(list, 'size').map((o) => o.id)).toEqual(['c', 'a', 'b'])
  })
  it('거르기 · 보관 나누기 · 상태 수', () => {
    const list = [row('a', { group: 'data', ext: 'csv' }), row('b', { state: 'archived' }), row('c', { state: 'used', uses: [{ kind: 'note', label: 'n', ref: 'x' }] })]
    expect(filterOutputs(list, { ...NO_FILTER, groups: ['data'] }).map((o) => o.id)).toEqual(['a'])
    expect(filterOutputs(list, { groups: [], states: ['used', 'archived'] }).map((o) => o.id)).toEqual(['b', 'c'])
    expect(splitArchived(list).archived.map((o) => o.id)).toEqual(['b'])
    expect(stateCounts(list)).toEqual({ waiting: 0, used: 1, checked: 1, archived: 1 })
    const d = deletable(list, new Set(['a', 'c']))
    expect([d.ok.map((o) => o.id), d.used.map((o) => o.id)]).toEqual([['a'], ['c']])
    // 닫은 작업만 가리키면 지울 수 있고, 진행 중 · 끝난 작업이 가리키면 지우지 못한다 (명세 114 C8)
    const by = (id: string, task: 'open' | 'done' | 'closed') => row(id, { uses: [{ kind: 'task', label: 'T', ref: 't', task }] })
    const tasks = deletable([by('o', 'open'), by('d', 'done'), by('x', 'closed')], new Set(['o', 'd', 'x']))
    expect([tasks.ok.map((o) => o.id), tasks.used.map((o) => o.id)]).toEqual([['x'], ['o', 'd']])
  })
  it('크기와 시각의 짧은 글', () => {
    expect([bytes(900), bytes(6 * 1024), bytes(1.1 * 1024 * 1024), bytes(1.3 * 1024 ** 3)]).toEqual(['900B', '6KB', '1.1MB', '1.3GB'])
    expect(whenShort('2026-12-02T15:48', new Date(2026, 11, 2, 18))).toBe('15:48')
    expect(whenShort('2026-12-01T15:48', new Date(2026, 11, 2, 18))).toBe('12/1')
  })
  it('표 미리보기는 따옴표 안 쉼표를 나누지 않는다', () => {
    expect(tableOf('id,name\n1,"a, b"\n\n2,c', 'csv')).toEqual([['id', 'name'], ['1', 'a, b'], ['2', 'c']])
    expect(tableOf('x\ty', 'tsv')).toEqual([['x', 'y']])
  })
  it('웹 쪽 미리보기는 스크립트 · 스타일 · 태그를 뺀 글만', () => {
    expect(pageText('<!doctype html><title>시안</title><style>p{}</style><script>alert(1)</script><header><h3>다시 칠하기</h3></header><p>꼭짓점을 &lt;고르면&gt;</p>')).toBe('# 시안\n# 다시 칠하기\n꼭짓점을 <고르면>')
  })
})
