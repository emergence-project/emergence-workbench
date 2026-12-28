// 대화의 기록 칸과 접은 댓글 (12/28 사용자 결정)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from './api'
import type { CommentEntry, RecordFile } from './api/comments'
import { ChatOrigin, ChatRecords, hasRecords, recordsOfChat } from './ChatRecords'
import { qk } from './queries'
import { RecordThread } from './RecordThread'

vi.mock('./Comments', async (load) => ({ ...await load<object>(), useAskTick: () => undefined, useSlot: () => ({ active: null }) }))

let n = 0
const entry = (more: Partial<CommentEntry>): CommentEntry => ({ id: `c-20261228-${String(1000 + n++)}`, kind: '질문', body: '부호가 맞나요?', where: '전체', rects: [], state: '대기', answers: [], ...more })
const mine = (more: Partial<CommentEntry> = {}) => entry({ by: 'claude', chat: 'me', ...more })
const file = (comments: CommentEntry[], target = 'note-a'): RecordFile => ({ target, title: '노트 예제', source: 'workbench/notes/a/note.md', hash: 'h', comments })
const chat = (more: Partial<Chat> = {}) => ({ id: 'me', rid: 'p', state: 'idle', agent: 'claude', items: [], changed: [], scope: { kind: 'project' }, ...more }) as unknown as Chat
const draw = (node: React.ReactNode, client = new QueryClient()) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)

describe('이 대화의 기록 찾기', () => {
  it('이 대화의 에이전트가 쓴 것만 남긴 기록이고, 내 차례가 위다', () => {
    const memo = mine({ kind: '메모', state: null }), ask = mine(), done = mine({ state: '답함' })
    const found = recordsOfChat(chat(), [{ rid: 'p', files: [file([ask, memo, done, mine({ chat: 'other' }), entry({ chat: 'me' })])] }])
    expect(found.open.map((r) => r.c.id)).toEqual([ask.id, memo.id])
    expect(found.done.map((r) => r.c.id)).toEqual([done.id])
    expect([found.turns, found.count]).toEqual([1, 3])
  })
  it('맡은 기록은 따로 두고, 답이 와 내 차례면 수에 든다. 닫으면 세지 않는다', () => {
    const q = entry({ state: '답함', answers: [{ by: 'claude', at: '2026-12-28 10:00', body: '맞습니다' }] })
    const at = (c: CommentEntry) => recordsOfChat(chat({ record: { target: 'note-a', id: c.id } }), [{ rid: 'p', files: [file([c])] }])
    expect(at(q)).toMatchObject({ handled: { c: { id: q.id } }, open: [], turns: 1, count: 1 })
    expect(at({ ...q, state: '끝냄' }).turns).toBe(0)
  })
  it('연구 프로젝트와 지식의 대화에만 있다', () => {
    expect(['p', LIBRARY_RID, APP_RID, CENTRAL_RID, DEBATE_RID, undefined].map(hasRecords)).toEqual([true, true, false, false, false, false])
  })
})

describe('기록 칸', () => {
  const pane = (c: Chat, comments: CommentEntry[]) => draw(<ChatRecords chat={c} found={recordsOfChat(c, [{ rid: 'p', files: [file(comments)] }])} />)
  it('남긴 기록이 위, 맡은 기록이 아래, 완료는 접힌다', () => {
    const q = entry({}), html = pane(chat({ record: { target: 'note-a', id: q.id } }), [q, mine(), mine({ state: '답함' })])
    expect(html.indexOf('data-ui="남긴 기록"')).toBeLessThan(html.indexOf('data-ui="맡은 기록"'))
    expect(html.indexOf('data-ui="맡은 기록"')).toBeLessThan(html.indexOf('data-ui="완료한 남긴 기록"'))
    expect(html.match(/data-ui="작은 기록 카드"/g)).toHaveLength(2)
  })
  it('다섯을 넘으면 접고, 없거나 지운 기록은 그렇게 알린다', () => {
    expect(pane(chat(), Array.from({ length: 7 }, () => mine()))).toContain('2개 더 보기')
    expect(pane(chat(), [])).toContain('이 대화 기록 없음')
    expect(pane(chat({ record: { target: 'note-a', id: 'gone' } }), [])).toContain('기록을 찾지 못했습니다')
  })
  it('기본정보의 종류는 시작한 기록과 그 노트다', () => {
    const q = entry({ kind: '지시' }), client = new QueryClient()
    client.setQueryData(qk.records('p'), { files: [file([q])] })
    const html = draw(<ChatOrigin chat={chat({ record: { target: 'note-a', id: q.id } })} />, client)
    expect(html).toContain('기록의 지시 · ')
    expect(html).toMatch(/data-ui="대화가 시작된 기록"[^>]*>예제</)
  })
})

describe('댓글이 많은 기록', () => {
  const thread = (count: number) => draw(<RecordThread full open onOpen={() => undefined} answers={Array.from({ length: count }, (_, i) => ({ by: i % 2 ? '사용자' : 'claude', at: `2026-12-28 10:0${i}`, body: `글${i}` }))} />)
  it('셋까지는 모두, 넷부터는 마지막 둘과 「이전 댓글 n개 더 보기」', () => {
    expect(thread(3)).toContain('글0')
    expect(thread(3)).not.toContain('이전 댓글')
    expect(thread(5)).toContain('이전 댓글 3개 더 보기')
    expect(thread(5)).not.toContain('글2')
    expect(thread(5)).toContain('글3')
  })
})
