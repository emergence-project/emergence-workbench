// 작업 노트의 화면 (명세 156 PR 2): 접은 계획, 읽을 글, 옮기기 창의 작업, 목차에서 빠지는 것
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { DocMovePlaces, DocMovePlan, NoteRow } from './api'
import { crumbsOf } from './appCrumbs'
import { MovePlanView, MoveRoute, opsRows, OpsPlanView, taskRows } from './MoveNote'
import { LOOSE_TOPIC_ID } from './noteKinds'
import { qk } from './queries'
import { readingOf, TaskReading } from './TaskNotes'
import { hasEndCondition, splitPlan, withEndHeading } from './taskPlan'
import { notesOfTopic } from './topicNotes'

// 지도(sigma)는 불러올 때 WebGL을 찾는다: 여기서는 그리지 않는다
vi.mock('sigma', () => ({ default: class {} }))
vi.mock('@sigma/node-image', () => ({ createNodeImageProgram: () => class {} }))

const note = (id: string, more: Partial<NoteRow> = {}): NoteRow => ({ id, type: 'note', file: `workbench/notes/${id}/note.md`, title: id, topics: [], status: 'in-progress', star: false, mtime: 1, hash: 'h', kind: null, format: 'md', ...more }) as NoteRow
const draw = (node: ReactNode, fill?: (q: QueryClient) => void) => { const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } }); fill?.(q); return renderToStaticMarkup(<QueryClientProvider client={q}>{node}</QueryClientProvider>) }

describe('요청과 계획 (C4)', () => {
  it('「계획」 제목부터 접는다. 제목의 크기와 언어는 상관없다', () => {
    expect(splitPlan('### 목표\n\n센다\n\n### 완료 조건\n\n- 표\n\n### 계획\n\n1. 만든다\n\n### 기호표\n\n- n')).toEqual({ ask: '### 목표\n\n센다\n\n### 완료 조건\n\n- 표', plan: '1. 만든다\n\n### 기호표\n\n- n' })
    expect(splitPlan('## Goal\nCount\n## Plan\nBuild').plan).toBe('Build')
    expect(splitPlan('### 계획 · 기호표\n\nx')).toEqual({ ask: '', plan: 'x' })
  })
  it('그 제목이 없으면 접지 않는다. 다른 낱말의 앞부분이나 코드 블록 안의 것은 그 제목이 아니다', () => {
    for (const s of ['그냥 적은 글', '### 계획서의 목표\n\nx', '### Planar graphs\n\nx', '```\n# Plan\n```\n뒤']) expect(splitPlan(s)).toEqual({ ask: s, plan: null })
    expect(splitPlan('```\n# 계획\n```\n\n### 계획\n\n진짜').plan).toBe('진짜')
  })
})

describe('완료 조건 정하기 (명세 156 PR 6)', () => {
  it('완료 조건의 제목을 목표 아래, 계획 위에 넣고 나머지 글은 그대로 둔다', () => {
    expect(withEndHeading('', '완료 조건')).toBe('### 완료 조건\n\n- ')
    expect(withEndHeading('### 목표\n\n센다', '완료 조건')).toBe('### 목표\n\n센다\n\n### 완료 조건\n\n- ')
    expect(withEndHeading('센다\n\n### 계획\n\n1. 만든다', '완료 조건')).toBe('센다\n\n### 완료 조건\n\n- \n\n### 계획\n\n1. 만든다')
    expect(withEndHeading('### 완료 조건\n\n', '완료 조건')).toBe('### 완료 조건\n\n')
  })
})

describe('읽을 글 (C5)', () => {
  const rows = [note('old', { task: 'a', mtime: 1, kind: 'summary' }), note('new', { task: 'a', mtime: 2 }), note('other', { task: 'b' }), note('moved', { task: 'a', topics: ['t'] }), note('loose')]
  it('그 작업에 딸리고 주제가 없는 노트만 보인다. 없으면 절도 없다', () => {
    const at = (task: string) => draw(<TaskReading rid="r" task={task} />, (q) => q.setQueryData(qk.notes('r'), rows))
    const h = at('a')
    expect([...h.matchAll(/data-ui-item="([^"]+)"/g)].map((m) => m[1])).toEqual(['old', 'new'])
    expect(h).toContain('>보고<')
    expect(at('none')).toBe('')
  })
  it('보고는 최근 것이 위고, 나머지는 보고에 링크된 순서로 번호를 붙여 접는다 (C16 · C21)', () => {
    const n = (id: string, madeAt: number, more: Partial<NoteRow> = {}) => note(id, { task: 'a', madeAt, mtime: madeAt, ...more }), file = (id: string) => `workbench/notes/${id}/note.md`
    const all = [n('r2', 9, { kind: 'summary', reads: [file('z'), file('x')] }), n('r1', 5, { kind: 'summary', reads: [file('y'), file('x')] }), n('x', 1), n('y', 2), n('z', 3), n('late', 7), n('early', 4)]
    const r = readingOf(all, 'a')
    expect([r.reports, r.used, r.rest].map((x) => x.map((k) => k.id))).toEqual([['r2', 'r1'], ['y', 'x', 'z'], ['early', 'late']])
    const h = draw(<TaskReading rid="r" task="a" />, (q) => q.setQueryData(qk.notes('r'), all))
    expect(h).toMatch(/<details[^>]*><summary[^>]*>보고에 쓴 노트 3 · 그 밖의 노트 2</)
    expect([...h.matchAll(/td-read-n">(\d*)</g)].map((m) => m[1])).toEqual(['1', '2', '3', '', ''])
    expect(draw(<TaskReading rid="r" task="a" />, (q) => q.setQueryData(qk.notes('r'), all.slice(2)))).not.toContain('<details')
  })
  it('주제와 「주제 없는 노트」에는 나오지 않고, 옮긴 노트는 그 주제에 나온다', () => {
    expect(notesOfTopic(LOOSE_TOPIC_ID, rows, ['t']).map((n) => n.id)).toEqual(['loose'])
    expect(notesOfTopic('t', rows, ['t']).map((n) => n.id)).toEqual(['moved'])
  })
  it('위치 표시는 「작업 › 작업 이름」이다', () => {
    const crumbs = crumbsOf({ current: { title: 'P', path: '/p' }, rid: 'r', route: { page: 'part', rid: 'r', file: rows[0]!.file }, openNote: rows[0], topics: [], library: null, msOfFile: () => null, summary: null, titles: new Map([['a', '세기']]) } as unknown as Parameters<typeof crumbsOf>[0])
    expect(crumbs.map((c) => c.label)).toEqual(['P', '작업', '세기'])
    expect(crumbs[2]?.to).toEqual({ page: 'task', rid: 'r', task: 'a' })
  })
})

describe('옮기기 창의 작업 (C27)', () => {
  const places: DocMovePlaces = { here: { rid: 'p', group: 't' }, library: null, projects: [{ rid: 'p', title: 'P', notes: 1, loose: 0, topics: [{ id: 't', title: 'T', notes: 1 }] }],
    tasks: [...Array.from({ length: 7 }, (_, i) => ({ id: `w${i}`, title: `작업 ${i}`, notes: i })), { id: 'z', title: '닫은 것', notes: 0, closed: true as const }] }
  const titles = (x: ReturnType<typeof taskRows>) => x.rows.map((r) => r.title)
  it('닫지 않은 작업을 다섯까지 보이고, 닫은 작업과 나머지는 찾을 때 나온다', () => {
    const all = taskRows(places)
    expect(titles(all)).toEqual(['작업 0', '작업 1', '작업 2', '작업 3', '작업 4'])
    expect(all.more).toBe(2)
    expect(all.rows[0]?.to).toEqual({ rid: 'p', group: null, task: 'w0' })
    expect(titles(taskRows(places, '작업 6'))).toEqual(['작업 6'])
    expect(titles(taskRows(places, '닫은'))).toEqual(['닫은 것'])
    expect(titles(taskRows({ ...places, here: { rid: 'p', group: null, task: 'w6' } }))[0]).toBe('작업 6')
  })
  it('무엇이 바뀌는지 작업과 주제를 갈라 말한다', () => {
    const plan: DocMovePlan = { plan: 'x', links: [], pictures: [], records: 0, breaks: [] }
    const say = (here: DocMovePlaces['here'], to: DocMovePlaces['here']) => draw(<MovePlanView places={{ ...places, here }} to={to} plan={plan} />)
    const task = { rid: 'p', group: null, task: 'w1' }
    expect(say(places.here, task)).toContain('주제에서 빠집니다')
    expect(say(task, places.here)).toContain('나온 작업은 노트 정보에 남고')
    expect(say(task, { rid: 'p', group: null })).toContain('작업에서 뗍니다')
    const route = draw(<MoveRoute places={places} to={task} title="노트" />)
    expect(route).toContain('P › 작업 1'); expect(route).toContain('작업 노트 · 노트')
  })
})

describe('1절의 완료 조건 (명세 156 PR 5)', () => {
  it('제목 아래에 글이 있을 때만 「저장하고 승인」을 둔다', () => {
    expect(hasEndCondition('### 목표\n\n센다\n\n### 완료 조건\n\n- 표\n\n### 계획\n\n만든다')).toBe(true)
    expect(hasEndCondition('## Goal\nCount\n## Done condition\nA table')).toBe(true)
    for (const x of ['그냥 적은 글', '### 목표\n\n센다\n\n### 완료 조건\n\n-\n\n### 계획\n\n만든다', '### 계획\n\n### 완료 조건\n\n- 표']) expect(hasEndCondition(x)).toBe(false)
  })
})

describe('옮기기 창의 운영 문서 (명세 158 C13)', () => {
  const places: DocMovePlaces = { here: { rid: 'p', group: 't' }, library: null, tasks: [], projects: [{ rid: 'p', title: 'P', notes: 1, loose: 0, topics: [] }] }
  it('맨 위와 폴더를 글의 수와 함께 보이고, 이름으로 찾는다', () => {
    const docs = [{ folder: '방향' }, { folder: null }, { folder: '방향' }]
    expect(opsRows(docs).map((r) => [r.folder, r.docs])).toEqual([[null, 1], ['방향', 2]])
    expect(opsRows(docs, '방향').map((r) => r.folder)).toEqual(['방향'])
    expect(opsRows(docs, '운영').map((r) => r.folder)).toEqual([null, '방향'])
    expect(opsRows([]).map((r) => r.folder)).toEqual([null])
  })
  it('옮기기 전에 없어지는 ✓와 「나온 작업」, 끊기는 링크, 휴지통에 남는 그림을 보인다. 옮기지 못하면 까닭만 보인다', () => {
    const plan = { plan: 'x', checked: true, task: '세기', links: [{ rid: 'p', doc: 'a', title: '가리키는 노트' }], files: ['plot.png'] }
    const h = draw(<OpsPlanView places={places} plan={plan} />)
    for (const s of ['확인함', '나온 작업', '세기', '가리키는 노트', 'plot.png']) expect(h).toContain(s)
    const no = draw(<OpsPlanView places={places} plan={{ ...plan, refuse: '잠긴 노트입니다' }} />)
    expect(no).toContain('잠긴 노트입니다')
    expect(no).not.toContain('확인함')
    expect(draw(<OpsPlanView places={places} plan={{ plan: 'x', checked: false, links: [], files: [] }} />)).not.toContain('없어지는 것')
  })
})
