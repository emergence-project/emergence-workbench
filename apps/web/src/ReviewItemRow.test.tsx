// 「수정 검토」 칸의 제안 하나: 에이전트가 답을 쓰는 중에도 고친 글은 저장한다 (12/28 피드백)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import type { CommentEntry, EditHunk, EditReview, EditSuggestion } from './api'
import { draftAt, writeHunkDraft } from './hunkEdit'
import type { Button as ButtonPart } from './parts/Button'
import { qk } from './queries'
import { hunkAt, type ReviewItem } from './reviewItems'
import { ReviewItemRow, type PageRow } from './ReviewItemRow'

/** 마지막으로 그린 「저장하고 승인」의 onClick: ⌘↵와 같은 save다 */
const seen = vi.hoisted(() => ({ save: undefined as undefined | (() => void) }))
vi.mock('./i18n', async (orig) => ({ ...(await orig<typeof import('./i18n')>()), t: (_ko: string, en: string) => en }))
vi.mock('./parts/Button', async (orig) => {
  const real = await orig<typeof import('./parts/Button')>()
  return { ...real, Button: (p: ComponentProps<typeof ButtonPart>) => { if (p.primary) seen.save = p.onClick as () => void; return <real.Button {...p} /> } }
})

const at = '2026-12-27T01:00:00.000Z'
const item = (more: Partial<EditSuggestion> = {}): ReviewItem => {
  const s: EditSuggestion = { id: 's1', key: 'k', target: { kind: 'note', rid: 'p', file: 'workbench/notes/talk/note.md' }, title: 'Talk', before: 'Old text', after: 'New text', at, ...more }
  return { id: s.id, title: s.title, target: s.target, before: s.before, after: s.after, at, s }
}
const onDecide = vi.fn(async () => null)
const row = (x: ReviewItem, client = new QueryClient()) => renderToStaticMarkup(<QueryClientProvider client={client}>
  <ReviewItemRow x={x} n={1} scope="p" on applied={false} draw={() => { throw new Error('not drawn on the server') }} inBody={false} bodyShown={false} busy={false} onPick={() => {}} onDecide={onDecide} onSent={() => {}} itemRef={null} />
</QueryClientProvider>)
const saveTag = (html: string) => /<button[^>]*>Save and approve<\/button>/.exec(html)?.[0]
const typed = (x: ReviewItem) => { const d = hunkAt(x); return draftAt(d.rv, d.h, 'edit')?.text }

describe('「저장하고 승인」', () => {
  beforeEach(() => {
    onDecide.mockClear()
    const d = hunkAt(item())
    writeHunkDraft(d.rv, d.h, 'edit', 'My text')
  })
  it('고친 글로 승인한다', () => {
    expect(saveTag(row(item()))).not.toContain('disabled')
    seen.save!()
    expect(onDecide).toHaveBeenCalledWith(true, 'My text')
  })
  it('에이전트가 답을 쓰는 중이어도 고친 글은 저장하고, 답을 볼 곳을 알린다 (12/28)', () => {
    const html = row(item({ revising: true, reviseChat: { id: 'c1', rid: 'p' } }))
    expect(saveTag(html)).not.toContain('disabled')
    expect(html).toContain('answer is in the conversation')
    // 고치지 않은 제안의 승인은 그대로 막는다. 거절과 수정은 된다
    const off = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]).filter((b) => b.includes('disabled=""')).map((b) => /aria-label="([^"]+)"/.exec(b)?.[1])
    expect(off).toEqual(['Approve'])
    seen.save!()
    expect(onDecide).toHaveBeenCalledWith(true, 'My text')
    expect(row(item({ revising: true }))).toContain('records')
  })
  it('답을 쓰는 중에 고치지 않은 글이면 단추도 ⌘↵의 저장도 듣지 않는다', () => {
    const x = item({ revising: true }), d = hunkAt(x)
    writeHunkDraft(d.rv, d.h, 'edit', 'New text\n')
    const html = row(x)
    expect(saveTag(html)).toContain('disabled')
    expect(html).toContain('once you change the text')
    seen.save!()
    expect(onDecide).not.toHaveBeenCalled()
    expect(typed(x)).toBe('New text\n')
  })
})

describe('개념노트에 이미 들어간 제안의 댓글 (12/28)', () => {
  const h: EditHunk = { id: 'h1', b0: 0, b1: 1, c0: 0, c1: 1, base: 'Old text', current: 'New text' }
  const applied = (record?: EditReview['record']): ReviewItem => {
    const target = { kind: 'concept' as const, id: 'rough' }
    const rv: EditReview = { key: 'concept:rough', target, title: 'Rough', hash: 'x', since: at, updated: at, agents: ['claude'], notes: [], hunks: [h], bundles: [], ...(record && { record }) }
    return { id: 'h1', title: 'Rough', target, before: h.base, after: h.current, at, edit: { rv, h } }
  }
  const place = { rid: LIBRARY_RID, target: 'concept-rough', title: '개념노트 Rough' }
  it('「댓글」이 수정 · 거절 · 승인 앞에 있고, 그 기록의 물음과 답이 아래에 이어진다', () => {
    const client = new QueryClient()
    const c: CommentEntry = { id: 'c-20261228-0214', kind: '질문', where: '전체', rects: [], body: 'Why?', state: '답함', edit: '수정', quote: 'New text', answers: [{ by: 'claude', at: '2026-12-28 02:15', body: 'Because.' }] }
    client.setQueryData(qk.editTalk(LIBRARY_RID, 'concept-rough'), [c])
    const html = row(applied(place), client)
    const labels = [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1])
    expect(labels.slice(0, 4)).toEqual(['Comment', 'Edit', 'Reject', 'Approve'])
    expect(html).toContain('2 replies ›')
  })
  const made = { id: 'c-1', rid: LIBRARY_RID, title: 'Coloring notes', agent: 'claude-code', scope: { kind: 'project' }, write: 'review', state: 'running', archived: false, updated: at }
  const talked = (c: Partial<CommentEntry>, waiting?: true) => {
    const client = new QueryClient(), x = applied(place)
    client.setQueryData(qk.agentChatList(), { chats: [made] })
    client.setQueryData(qk.editTalk(LIBRARY_RID, 'concept-rough'), [{ id: 'c-20261228-0214', kind: '질문', where: '전체', rects: [], body: 'Why?', state: '대기', edit: '수정', quote: 'New text', answers: [], ...c }])
    x.edit!.rv.asked = [{ id: 'c-20261228-0214', chat: { id: 'c-1', rid: LIBRARY_RID }, ...(waiting && { waiting }) }]
    writeHunkDraft(x.edit!.rv, h, 'ask', 'And this?')
    return row(x, client)
  }
  it('일하는 중인 대화가 아직 읽지 않은 댓글은 기다린다고 알리고, 새 대화로 바꾸기와 이어 쓰는 입력란이 있다', () => {
    const html = talked({}, true)
    expect(html).toContain('Waiting: “Coloring notes” answers when its turn ends.')
    expect(html).toContain('data-ui="새 대화로 바꾸기"')
    expect(html).toContain('And this?</textarea>')
  })
  it('답에는 답한 대화의 이름이 링크로 붙는다', () => {
    const html = talked({ state: '답함', answers: [{ by: 'claude-code', at: '2026-12-28 02:15', body: 'Because.' }] })
    expect(html).toMatch(/data-ui="댓글의 대화"[^>]*>.*Coloring notes/)
    expect(html).not.toContain('Waiting:')
  })
  it('기록을 붙일 수 없으면 「댓글」이 없다', () => {
    expect(row(applied())).not.toContain('data-ui="제안 의견"')
  })
})

describe('왼쪽 「수정 검토」 화면의 줄 (12/28)', () => {
  const page = (x: ReviewItem, more: Partial<PageRow> = {}) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
    <ReviewItemRow x={x} page={{ head: 'Goal', body: 'The paragraph', sameReason: false, ...more }} scope="p" on={false} applied draw={() => { throw new Error('not drawn on the server') }} inBody bodyShown={false} busy={false} onPick={() => {}} onDecide={onDecide} onSent={() => {}} itemRef={null} />
  </QueryClientProvider>)
  it('번호 없이 절 이름과 문단이 있고, 이유는 옆에 한 번만 있다', () => {
    const html = page({ ...item({ id: 's9' }), reason: 'Too short' })
    expect(html).not.toMatch(/Suggestion \d/)
    expect(html.indexOf('Goal')).toBeLessThan(html.indexOf('The paragraph'))
    expect(html).toContain('Too short')
    expect(html).toContain('In the note')
  })
  it('바로 위와 이유가 같으면 되풀이하지 않는다', () => {
    const html = page({ ...item({ id: 's9' }), reason: 'Too short' }, { sameReason: true })
    expect(html).toContain('Same reason as above')
    expect(html).not.toContain('Too short')
  })
  it('이유가 없으면 에이전트와 시각만 적는다', () => {
    const target = { kind: 'note' as const, rid: 'p', file: 'workbench/notes/talk/note.md' }, h: EditHunk = { id: 'h9', b0: 0, b1: 1, c0: 0, c1: 1, base: 'Old', current: 'New' }
    const rv: EditReview = { key: 'n', target, title: 'Talk', hash: 'x', since: at, updated: at, agents: ['codex'], notes: [], hunks: [h], bundles: [] }
    const html = page({ id: 'h9', title: 'Talk', target, before: 'Old', after: 'New', edit: { rv, h } }, { by: 'codex', at })
    expect(html).toContain('Codex')
    expect(html).not.toContain('data-ui="고친 이유"')
  })
})

it('접은 답변의 영어는 수에 맞는다', () => {
  const say = (text: string) => ({ by: 'claude', at, text })
  expect(row(item({ talk: [say('why'), say('a')] }))).toContain('1 reply ›')
  expect(row(item({ talk: [say('why'), say('a'), say('b')] }))).toContain('2 replies ›')
})
