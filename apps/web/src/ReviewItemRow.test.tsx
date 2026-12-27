// 「수정 검토」 칸의 제안 하나: 에이전트가 다시 고치는 중에는 적던 글을 저장하지 못한다 (12/27 #1914 검토)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditSuggestion } from './api'
import { draftAt, writeHunkDraft } from './hunkEdit'
import type { Button as ButtonPart } from './parts/Button'
import { hunkAt, type ReviewItem } from './reviewItems'
import { ReviewItemRow } from './ReviewItemRow'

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
const row = (x: ReviewItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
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
  it('에이전트가 다시 고치는 중이면 단추도 ⌘↵의 저장도 듣지 않고, 적던 글은 남는다', () => {
    const x = item({ revising: true }), html = row(x)
    expect(saveTag(html)).toContain('disabled')
    seen.save!()
    expect(onDecide).not.toHaveBeenCalled()
    expect(html).toContain('My text</textarea>')
    expect(typed(x)).toBe('My text')
  })
})

it('접은 답변의 영어는 수에 맞는다', () => {
  const say = (text: string) => ({ by: 'claude', at, text })
  expect(row(item({ talk: [say('why'), say('a')] }))).toContain('1 reply ›')
  expect(row(item({ talk: [say('why'), say('a'), say('b')] }))).toContain('2 replies ›')
})
