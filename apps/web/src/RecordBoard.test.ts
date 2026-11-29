import { describe, expect, it } from 'vitest'
import type { CommentEntry, RecordFile } from './api/comments'
import { merge, stampOf } from './RecordBoard'

const file: RecordFile = { target: 'project', title: '연구', hash: 'h', comments: [] }
const entry = (id: string): CommentEntry => ({ id, kind: '메모', body: id, where: '전체', rects: [], state: null, answers: [] })
const at = (id: string) => ({ file, c: entry(id) })
const row = (key: string, created: string) => ({ key, stamp: stampOf(created), node: key })
const keys = (list: ReturnType<typeof merge>) => list.map((it) => 'r' in it ? it.r.c.id : it.x.key)

describe('기록 화면의 나머지: 기록과 맡긴 일을 시간 순으로 한 목록에 (11/29)', () => {
  const records = [at('c-20261012-0900'), at('c-20261005-1430')]
  const tasks = [row('task/a', '2026-10-01T10:00:00+09:00'), row('task/b', '2026-10-10T08:00')]
  it('최근 것 먼저', () => {
    expect(keys(merge(records, tasks, 'new'))).toEqual(['c-20261012-0900', 'task/b', 'c-20261005-1430', 'task/a'])
  })
  it('오래된 것 먼저', () => {
    expect(keys(merge([...records].reverse(), tasks, 'old'))).toEqual(['task/a', 'c-20261005-1430', 'task/b', 'c-20261012-0900'])
  })
  it('시각은 숫자 앞 14자리', () => {
    expect(stampOf('2026-10-10T08:00')).toBe('20261010080000')
    expect(stampOf('2026-10-01T10:00:00+09:00')).toBe('20261001100000')
  })
})
