import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CommentEntry, RecordFile } from './api/comments'
import { INSTRUCTION_KIND, matchView, RecordBoard, useBoardState, type RecordView } from './RecordBoard'
import { SIDE_KINDS } from './recordsPanelHelpers'

// 기록 카드 속(답 · 입력란)은 RecordList가 맡는다: 여기서는 어느 기록이 어느 차례로 놓이는지만 본다
vi.mock('./RecordList', async (load) => ({ ...await load<object>(), RecordList: ({ items }: { items: CommentEntry[] }) => items.map((c) => <p key={c.id}>{c.body}</p>) }))
vi.mock('./Comments', async (load) => ({ ...await load<object>(), useAskTick: () => undefined }))

const entry = (id: string, more: Partial<CommentEntry> = {}): CommentEntry => ({ id, kind: '메모', body: `글 ${id}`, where: '전체', rects: [], state: null, answers: [], ...more })
const ask = (id: string, more: Partial<CommentEntry> = {}) => entry(id, { kind: '질문', state: '대기', ...more })
const file = (target: string, title: string, comments: CommentEntry[]): RecordFile => ({ target, title, hash: target, comments })
const files = [
  file('note-a', '노트 가', [entry('c-20261012-0900'), ask('c-20261011-0900', { by: 'claude' })]),
  file('project', '연구', [entry('c-20261013-0900')]),
]
function Board({ view, group, list = files, wide = true }: { view?: RecordView; group?: 'new'; list?: RecordFile[]; wide?: boolean }) {
  const state = useBoardState(view && (() => view))
  return <RecordBoard rid="sample" state={group ? { ...state, group } : state} files={list} allKinds={[...SIDE_KINDS, ...(wide ? [INSTRUCTION_KIND] as const : [])]} showSource wide={wide} onOpen={() => undefined} listUi="작업 기록 목록" ready emptyText="아직 기록이 없습니다." />
}
const html = (p: Parameters<typeof Board>[0] = {}) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><Board {...p} /></QueryClientProvider>)

describe('메모 · 할 일 · 질문 화면 (명세 108 C4)', () => {
  it('머릿줄은 목록 페이지 머리 하나: 수 · 내 차례 · 보기 · 묶기', () => {
    const h = html()
    expect(h).toContain('메모 · 할 일 · 질문 3')
    expect(h).toContain('내 차례 1')
    expect(h).toContain('data-ui="기록 보기"')
    expect(h).toContain('data-ui="기록 묶기"')
  })
  it('문서별 묶음 머리는 「완료」 접기 줄을 그대로 쓰고, 이름 · 수 · 내 차례를 보인다', () => {
    const h = html()
    expect(h.match(/class="record-done-fold" data-ui="기록 묶음"/g)).toHaveLength(2)
    expect(h.indexOf('data-ui-item="연구"')).toBeLessThan(h.indexOf('data-ui-item="노트 가"'))
    expect(h).toMatch(/노트 가 <span class="n">2<\/span> <span class="rail-count"/)
  })
  it('최근 것 먼저는 묶음 없이 한 목록', () => {
    const h = html({ group: 'new' })
    expect(h).not.toContain('data-ui="기록 묶음"')
    expect(h.indexOf('글 c-20261013-0900')).toBeLessThan(h.indexOf('글 c-20261012-0900'))
  })
  it('곳을 고르면 그 문서의 기록만 보이고, 머릿줄의 수는 전체 그대로', () => {
    const h = html({ view: 'place:note-a' })
    expect(h).not.toContain('글 c-20261013-0900')
    expect(h).toContain('메모 · 할 일 · 질문 3')
  })
  it('고른 것이 없으면 그렇게 말한다', () => {
    expect(html({ view: 'kind:할 일' })).toContain('고른 기록이 없습니다.')
    expect(html({ list: [] })).toContain('아직 기록이 없습니다.')
  })
  it('오른쪽 기록 칸은 예전 둘째 줄과 한 목록 그대로', () => {
    const h = html({ wide: false })
    expect(h).toContain('class="records-second"')
    expect(h).not.toContain('data-ui="기록 묶음"')
  })
})

describe('메모 화면의 보기', () => {
  const now = new Date(2026, 9, 20, 12)
  const is = (c: CommentEntry, view: RecordView, working = false) => matchView({ file: files[0]!, c }, view, () => working, now)
  it('7일 넘게 열린 질문: 닫지 않은 질문만, 7일이 지난 것만', () => {
    expect(is(ask('c-20261012-0900'), 'old')).toBe(true)
    expect(is(ask('c-20261013-0900'), 'old')).toBe(false)
    expect(is(ask('c-20261001-0900', { state: '끝냄' }), 'old')).toBe(false)
    expect(is(entry('c-20261001-0900'), 'old')).toBe(false)
  })
  it('일하는 중은 받은 판정을 쓰고, 질문을 고르면 옛 지시도 함께', () => {
    expect(is(ask('c-20261012-0900'), 'working', true)).toBe(true)
    expect(is(ask('c-20261012-0900'), 'working')).toBe(false)
    expect(is(ask('c-20261012-0900', { kind: '지시' }), 'kind:질문')).toBe(true)
    expect(is(entry('c-20261012-0900'), 'kind:질문')).toBe(false)
  })
})
