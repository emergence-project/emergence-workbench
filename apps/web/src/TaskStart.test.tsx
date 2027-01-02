// 명세 108 PR 2의 화면: 기록의 작업 줄(C8), 4절 다음 일 줄(C5), 맡은 대화 없는 작업(C6). 누르는 차례는 진짜 서버에 대고 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { convertedText, LIBRARY_RID } from '@rw/core'
import type { CommentEntry, Task } from './api'
import { chatLink, chatProject } from './ChatQuote'
import { qk } from './queries'
import { hasNewAnswer } from './recordsPanelHelpers'
import { NextStart, RecordTask } from './TaskStart'
import { refsOf } from './refText'
import { nextGoal, nextRefs, taskTitleOf } from './taskStartText'

const TASK = { id: '2026-12-22-table', title: '표 정리', format: 2 } as unknown as Task
const rec = (x: Partial<CommentEntry> = {}) => ({ id: '2026-12-15 10:00', kind: '지시', body: '표로 정리해 줘', state: '대기', answers: [], ...x }) as unknown as CommentEntry
const draw = (node: ReactNode, o: { format2?: boolean; tasks?: Task[]; rid?: string } = {}) => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  q.setQueryData(qk.tasks(o.rid ?? 'r'), { tasks: o.tasks ?? [TASK], diagnostics: [], rules: '', format2: o.format2 ?? true })
  return renderToStaticMarkup(<QueryClientProvider client={q}>{node}</QueryClientProvider>)
}
const row = (c: CommentEntry, o: Parameters<typeof draw>[1] & { live?: boolean } = {}) => draw(<RecordTask rid={o.rid ?? 'r'} target="project" record={c} live={o.live ?? false} />, o)
const converted = { state: '답함', answers: [{ by: 'claude', at: '', body: '기준은?' }, { by: '앱', at: '', body: convertedText(TASK.id) }] } as Partial<CommentEntry>

describe('기록의 작업 줄 (C8)', () => {
  it('내가 쓴 열린 질문 · 지시에만 「작업으로 전환 ›」이 있다', () => {
    expect(row(rec())).toContain('작업으로 전환 ›')
    expect(row(rec())).toContain('새 지시는 만들 수 없음')
    expect(row(rec({ kind: '질문' }))).toContain('작업으로 전환 ›')
    for (const x of [{ kind: '메모' }, { by: 'claude' }, { state: '끝냄' }] as Partial<CommentEntry>[]) expect(row(rec(x))).toBe('')
    expect(row(rec(), { format2: false })).toBe('')
    expect(row(rec(), { live: true })).toBe('')
    expect(row(rec(), { rid: LIBRARY_RID })).toBe('')
  })
  it('전환한 뒤에는 작업 링크와 멈춤 표시이고, 내 차례로 세지 않는다. 작업 파일이 지워졌으면 다시 전환할 수 있다', () => {
    const h = row(rec(converted))
    expect(h).toContain('작업 「표 정리」 ›')
    expect(h).toContain('전환함 · 자동 처리 멈춤')
    expect(h).not.toContain('작업으로 전환 ›')
    expect(hasNewAnswer(rec(converted))).toBe(false)
    expect(row(rec(converted), { tasks: [] })).toContain('작업으로 전환 ›')
  })
})

describe('4절 다음 일 (C5)', () => {
  const next = (x: object, canStart = true) => draw(<NextStart rid="r" task={TASK} index={1} next={{ task: 'L=64를 잰다', ...x }} canStart={canStart} />)
  it('시작 전에는 「새 작업으로 ›」, 시작했으면 그 작업, 버렸거나 읽기만이면 없음', () => {
    expect(next({})).toContain('새 작업으로 ›')
    expect(next({ started: 'x' })).toContain('시작한 작업 ›')
    expect(next({ dropped: true })).toBe('')
    expect(next({}, false)).toBe('')
  })
  it('주제 후보의 네 칸은 새 작업의 목표에 남고, 제목은 첫 줄 80자까지다', () => {
    expect(nextGoal({ task: '하나' })).toBe('하나')
    expect(nextGoal({ task: '후보', near: 'N', gap: 'G', rests: ['C-01', 'C-02'], first: 'F' })).toBe('후보\n\n- 가까운 연구: N\n- 빈자리: G\n- 기대는 주장: C-01, C-02\n- 첫 걸음: F')
    expect(taskTitleOf(`## ${'가'.repeat(100)}\n둘째`)).toBe('가'.repeat(80))
  })
  it('새 작업의 참고 자료는 이 다음 일을 낸 작업의 보고서로 시작한다', () => {
    const file = 'workbench/tasks/2026-12-22-table.md'
    expect(nextRefs({ file })).toEqual({ list: [file], typed: '' })
    expect(refsOf(nextRefs({ file }))).toEqual([file])
  })
})

it('주장으로 남기기와 기록은 프로젝트 대화에서만: 토론 · 중앙 · 앱 고치기 · 라이브러리 · 다른 컴퓨터의 대화에는 없다 (C7)', () => {
  expect(chatProject({ rid: 'r' })).toBe('r')
  for (const rid of ['_debate', '_central', '_app', LIBRARY_RID]) expect(chatProject({ rid })).toBeUndefined()
  expect(chatProject({ rid: 'r', machine: 'other' })).toBeUndefined()
})

it('기록에 붙는 대화 링크는 제목의 기호로 깨지지 않는다', () => {
  expect(chatLink({ id: 'a1', title: '인용 [1]과 $x$ `code`\n확인' })).toBe('[대화 · 인용 1 과 x code 확인](#/agent/a1)')
  expect(chatLink({ id: 'a1', title: '[]' })).toBe('[대화 · a1](#/agent/a1)')
})
