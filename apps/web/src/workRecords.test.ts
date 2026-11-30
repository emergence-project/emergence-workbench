import { describe, expect, it } from 'vitest'
import type { CommentEntry, RecordFile } from './api/comments'
import { filterKinds, placeKind, placesOf, recordLine, userTurnRecords } from './workRecords'

const record = (id: string, kind: CommentEntry['kind'] = '메모', rest: Partial<CommentEntry> = {}): CommentEntry => ({ id, kind, body: id, where: '전체', rects: [], state: null, answers: [], ...rest })
const file = (target: string, comments: CommentEntry[]): RecordFile => ({ target, title: `${target} 제목`, hash: `${target}-hash`, comments })

describe('filterKinds (기록 화면을 종류 하나로 열기)', () => {
  const side = ['메모', '할 일', '질문'] as const
  // 넓은 기록 화면 (11/30 안 A): 맡긴 일이 기록 종류 지시로 합쳐 지시가 따로 있다
  const all = [...side, '지시'] as const
  it('one kind opens with only that kind; all, empty or unknown values open every kind', () => {
    expect(filterKinds('할 일', all)).toEqual(['할 일'])
    expect(filterKinds('지시', all)).toEqual(['지시'])
    for (const value of [null, '', '전체', '판단', '맡긴 일', ' 메모']) expect(filterKinds(value, all)).toEqual([...all])
  })
  it('지시 종류가 없는 목록(오른쪽 기록 칸)에서는 지시가 질문으로 열린다', () => {
    expect(filterKinds('지시', side)).toEqual(['질문'])
  })
  it('넓은 화면에서 질문만 고르면 지시도 함께 (오른쪽 칸의 질문은 지시를 담는다)', () => {
    expect(filterKinds('질문', all)).toEqual(['질문', '지시'])
    expect(filterKinds('질문', side)).toEqual(['질문'])
  })
})

describe('records across targets', () => {
  const files = [
    file('project', [
      record('c-20261010-0900', '질문', { body: '에이전트가 물은 나중 것', by: 'claude', state: '대기' }),
      record('c-20261009-0900', '지시', { body: '에이전트가 묻는 먼저 지시', by: 'claude', state: '대기' }),
      record('c-20261009-1000', '질문', { body: '답한 에이전트 질문', by: 'claude', state: '끝냄' }),
      record('c-20261009-1100', '질문', { body: '내가 쓴 질문\n둘째 줄', state: '대기' }),
      record('c-20261009-1200', '지시', { body: '내가 쓴 끝난 지시', state: '끝냄' }),
      record('c-20261009-1300', '할 일', { body: '10/10 할 일', state: '대기' }),
      record('c-20261009-1400', '할 일', { body: '끝낸 할 일', state: '끝냄' }),
      record('c-20261009-1500', '메모'),
    ]),
    file('note-a', [record('c-20261008-0900', '질문', { body: '노트의 내 질문', state: '대기' })]),
  ]
  const ids = (list: { entry: CommentEntry }[]) => list.map((x) => x.entry.id)
  it('your turn: questions and instructions agents wrote that wait, oldest first', () => {
    expect(ids(userTurnRecords(files))).toEqual(['c-20261009-0900', 'c-20261010-0900'])
  })
  it('a row shows the first line of the body, or of the quote when the body is empty', () => {
    expect(recordLine(record('x', '질문', { body: ' 첫 줄\n둘째 ' }))).toBe('첫 줄')
    expect(recordLine(record('x', '메모', { body: '', quote: '인용\n뒤' }))).toBe('인용')
    expect(recordLine(record('x', '메모', { body: '' }))).toBe('')
  })
})

describe('placesOf (필터의 곳)', () => {
  const at = (target: string, title: string, c: CommentEntry) => ({ file: { ...file(target, [c]), title }, c })
  it('갈래 차례로 묶고, 갈래 안에서는 최근 기록이 있는 곳이 위로, 끝나지 않은 기록과 내 차례를 센다', () => {
    const places = placesOf({
      open: [
        at('note-a', 'A', record('c-20261001-1000')),
        at('project', '연구 제목', record('c-20260901-1000')),
        at('note-b', 'B', record('c-20261020-1000')),
        at('note-b', 'B', record('c-20261021-1000', '질문', { by: 'claude', state: '대기' })),
        at('topic-t', 'T', record('c-20261002-1000')),
        at('flow-x', 'X', record('c-20261003-1000')),
      ],
      done: [at('note-a', 'A', record('c-20261025-1000', '할 일', { state: '끝냄' }))],
    })
    expect(places.map((p) => p.target)).toEqual(['project', 'topic-t', 'note-a', 'note-b', 'flow-x'])
    expect(places.find((p) => p.target === 'note-b')).toMatchObject({ count: 2, turn: 1, kind: 'note' })
    expect(places.find((p) => p.target === 'note-a')).toMatchObject({ count: 1, turn: 0 })
    expect(places[0]!.title).toBe('이 프로젝트')
  })
  it('원고 · 그 밖', () => {
    expect(placeKind('manuscript')).toBe('manuscript')
    expect(placeKind('02-five-color')).toBe('manuscript')
    expect(placeKind('statement-s1')).toBe('other')
  })
})
