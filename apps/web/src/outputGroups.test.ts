// 작업물 화면의 작업별 묶음 (명세 114 결정 5 · 7 · 8)
import { describe, expect, it } from 'vitest'
import type { OutputRow } from './api'
import { cutMiddle, groupByTask, handedBy } from './outputGroups'

const row = (id: string, x: Partial<OutputRow> = {}): OutputRow => ({
  id, folder: `workbench/outputs/${id}/`, name: `${id}.md`, kind: 'report', group: 'file', ext: 'md', state: 'checked', stored: 'checked', size: 1, total: 1, outsideGit: false,
  versions: [{ n: 1, at: '2026-12-01T10:00', by: 'chat-a', title: '세는 대화', size: 1, kept: true }], uses: [], created: '2026-12-01T10:00', updated: '2026-12-01T10:00', preview: 'text', hash: 'h', ...x,
})
const task = (ref: string) => ({ kind: 'task' as const, label: `작업 ${ref}`, ref, task: 'open' as const })
const closed = (ref: string) => ({ ...task(ref), task: 'closed' as const })

describe('작업별 묶음', () => {
  it('여러 작업이 쓰면 공통에 한 번만 넣고 작업마다 그 id를 적는다. 공통만 쓰는 작업도 남는다. 노트의 쓰임은 묶음을 정하지 않는다', () => {
    const g = groupByTask([row('a', { uses: [{ kind: 'note', label: 'n', ref: 'n' }, task('new'), task('old')] }), row('b', { uses: [task('old')] }), row('c', { uses: [task('old'), task('only')] })], [])
    expect(g.tasks.map((x) => [x.task?.id, x.outputs.map((o) => o.id), x.common])).toEqual([['new', [], ['a']], ['old', ['b'], ['a', 'c']], ['only', [], ['c']]])
    expect(g.shared.map((o) => o.id)).toEqual(['a', 'c'])
    expect(g.rest).toEqual([])
    // 작업을 아직 못 읽었으면 쓰임의 이름을 쓰고 상태는 비운다
    expect([g.tasks[0]?.title, g.tasks[0]?.task?.row]).toEqual(['작업 new', undefined])
  })
  it('버리거나 멈춘 작업은 공통으로 세지 않는다. 그런 작업만 가리키면 그 작업에 둔다', () => {
    const g = groupByTask([row('a', { uses: [closed('dropped'), task('live')] }), row('b', { uses: [closed('dropped')] })], [])
    expect(g.shared).toEqual([])
    expect(g.tasks.map((x) => [x.task?.id, x.outputs.map((o) => o.id)])).toEqual([['live', ['a']], ['dropped', ['b']]])
  })
  it('작업에 적히지 않은 것은 건넨 대화별로 나눈다', () => {
    const g = groupByTask([row('a'), row('b', { versions: [{ n: 1, at: '2026-12-01T10:00', by: 'me', size: 1, kept: true }] }), row('c')], [])
    expect(g.rest.map((x) => [x.title, x.chat, x.outputs.map((o) => o.id)])).toEqual([['세는 대화', 'chat-a', ['a', 'c']], ['나', null, ['b']]])
  })
  it('마지막 버전을 건넨 대화가 묶음을 정한다', () => {
    expect(handedBy(row('a', { versions: [{ n: 1, at: '', by: 'chat-a', title: '앞', size: 1, kept: true }, { n: 2, at: '', by: 'chat-b', title: '뒤', size: 1, kept: true }] }))).toEqual({ by: 'chat-b', title: '뒤', chat: 'chat-b' })
  })
})

describe('긴 이름은 가운데를 줄인다', () => {
  it('끝(번호 · 확장자)이 남고, 짧으면 그대로다', () => {
    expect(cutMiddle('kempe_swap_boundary_table_v12.csv', 16)).toBe('kempe_s…e_v12.csv')
    expect(cutMiddle('a.csv', 16)).toBe('a.csv')
    expect([...cutMiddle('가나다라마바사아자차카타파하.pdf', 8)]).toHaveLength(9)
  })
})
