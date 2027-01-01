// 정본으로 옮기기의 화면 (명세 156 PR 3): 「읽을 글」의 두 길, 여럿 고르는 창, 후보 카드
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CanonCard, NoteCanonCard } from './AgentCanonCard'
import { ConflictError, type CanonCard as Card, type NoteRow } from './api'
import { canMoveToCanon, moveAll } from './canon'
import { MoveNotesDialog } from './MoveNotes'
import { qk } from './queries'
import { readingOf, TaskReading } from './TaskNotes'

vi.mock('sigma', () => ({ default: class {} }))
vi.mock('@sigma/node-image', () => ({ createNodeImageProgram: () => class {} }))
// 창은 body에 그린다(createPortal): 서버 렌더에서는 그 자리에 그린다
vi.mock('react-dom', async (load) => ({ ...await load<object>(), createPortal: (node: ReactNode) => node }))
vi.stubGlobal('document', { body: {}, documentElement: { lang: 'ko' } })

const note = (id: string, more: Partial<NoteRow> = {}): NoteRow => ({ id, type: 'note', file: `workbench/notes/${id}/note.md`, title: id, topics: [], status: 'in-progress', star: false, mtime: 1, hash: 'h', kind: null, format: 'md', ...more }) as NoteRow
const draw = (node: ReactNode, fill?: (q: QueryClient) => void) => { const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } }); fill?.(q); return renderToStaticMarkup(<QueryClientProvider client={q}>{node}</QueryClientProvider>) }
const topics = (q: QueryClient) => q.setQueryData(qk.topicsOverview('r'), { topics: [{ id: 't', title: '차수' }] })

describe('읽을 글 (C20)', () => {
  const rows = [note('a', { task: 'w', mtime: 3 }), note('tex', { task: 'w', mtime: 2, format: 'tex' }), note('report', { task: 'w', kind: 'summary', topics: ['t'], review: 'ok' }), note('moved', { task: 'w', topics: ['t'], review: 'ok' })]
  it('정본으로 옮긴 보고 노트는 ✓와 함께 맨 위에 남고, 옮긴 다른 노트는 빠진다', () => {
    const { reports, used, rest } = readingOf(rows, 'w')
    expect([reports, used, rest].map((x) => x.map((n) => n.id))).toEqual([['report'], [], ['tex', 'a']])
  })
  it('「정본으로 옮기기」는 작업 노트에만 있고 정본과 LaTeX 노트에는 없다', () => {
    expect(rows.filter(canMoveToCanon).map((n) => n.id)).toEqual(['a'])
    const h = draw(<TaskReading rid="r" task="w" />, (q) => q.setQueryData(qk.notes('r'), rows))
    expect(h.match(/data-ui="정본으로 옮기기"/g)).toHaveLength(1)
    expect(h).not.toContain('여럿 골라')
    const two = draw(<TaskReading rid="r" task="w" />, (q) => q.setQueryData(qk.notes('r'), [...rows, note('b', { task: 'w' })]))
    expect(two).toContain('data-ui="여럿 골라 정본으로 옮기기"')
  })
})

describe('옮기는 창 (C29)', () => {
  const rows = [note('a', { task: 'w' }), note('b', { task: 'w' }), note('tex', { task: 'w', format: 'tex' })]
  it('여럿이면 처음에 고른 노트가 없고, 옮길 수 없는 노트는 고르지 못한다', () => {
    const h = draw(<MoveNotesDialog rid="r" notes={rows} from="작업" onClose={() => {}} />, topics)
    expect(h.match(/type="checkbox"/g)).toHaveLength(3)
    expect(h).not.toContain('checked')
    expect(h.match(/type="checkbox" disabled/g)).toHaveLength(1)
    expect(h).toContain('LaTeX · 확인함이 없음')
    expect(h).toMatch(/disabled=""[^>]*>옮기고 확인함|옮기고 확인함<\/button>/)
  })
  it('하나가 막혀도 나머지는 옮기고, 막힌 까닭을 남긴다', async () => {
    const calls: string[] = []
    const r = await moveAll('r', 't', rows.slice(0, 2).map((n) => ({ file: n.file, title: n.title, body: 'x' })), (_rid, b) => {
      calls.push(b.topic)
      return b.file.includes('/a/') ? Promise.reject(new ConflictError('바뀜')) : Promise.resolve({ file: b.file, title: 'b', undo: 'u' })
    })
    expect(calls).toEqual(['t', 't'])
    expect(r.moved.map((x) => x.title)).toEqual(['b'])
    expect(r.left).toEqual([{ file: rows[0]!.file, title: 'a', why: '창을 연 뒤 본문이 바뀜' }])
  })
})

describe('정본 후보 카드 (C7)', () => {
  const card: Card = { kind: 'canon', at: '2026-12-29T00:00:00Z', id: 'c', rid: 'r', project: 'P', file: 'workbench/notes/a/note.md', title: '세는 법', body: 'h', task: 'w', topic: 't', why: { stable: '정해짐', complete: '표와 같음', alone: '따로 읽힘' } }
  const show = (it: Card) => draw(<CanonCard chat="x" it={it} />, topics)
  it('근거 넷과 받을 주제를 보이고, 같은 내용의 정본이 있을 때만 합치기를 둔다', () => {
    const h = show(card)
    for (const s of ['정본으로 옮길까요?', '정해짐', '표와 같음', '따로 읽힘', '찾지 못함', '차수', '옮기고 확인함', '옮기지 않기']) expect(h).toContain(s)
    expect(h).not.toContain('있는 정본에 합치기')
    const same = show({ ...card, same: { file: 'workbench/topics/t/b/note.md', title: '표', why: '표만 겹침' } })
    expect(same).toContain('있는 정본에 합치기'); expect(same).toContain('표만 겹침')
  })
  it('답한 카드는 한 줄이다', () => {
    const h = show({ ...card, answer: 'moved', to: '차수' })
    expect(h).toContain('「차수」의 정본으로 옮김'); expect(h).not.toContain('옮기지 않기')
  })
  it('노트 위에는 그 노트의 카드만 보인다', () => {
    const at = (file: string) => draw(<NoteCanonCard rid="r" file={file} />, (q) => { topics(q); q.setQueryData(qk.canonCards('r'), [{ chat: 'x', card }]) })
    expect(at(card.file)).toContain('data-ui="정본 후보 카드"')
    expect(at('workbench/notes/b/note.md')).toBe('')
  })
})
