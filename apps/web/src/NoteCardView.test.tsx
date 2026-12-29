// 노트 카드의 확인 표시 (명세 156 C1 · C26)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { NoteRow } from './api'
import { NoteCardView } from './NoteCardView'
import { cardDay, cardTime } from './parts/cardParts'

const row: NoteRow = { id: 'n', type: 'note', file: 'workbench/notes/n/note.md', format: 'md', title: 'N', status: 'in-progress', topics: [], star: false, mtime: new Date(2025, 4, 6, 7, 8).getTime(), hash: '' }
const draw = (p: Partial<NoteRow>) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><NoteCardView rid="r" row={{ ...row, ...p }} topicTitle={() => undefined} onOpen={() => {}} onStar={() => {}} /></QueryClientProvider>)
const time = cardTime(row.mtime).split(' ')[0]!

describe('노트 카드의 확인', () => {
  it('확인 전인 노트는 표시 없이 고친 때를 보인다', () => {
    const html = draw({})
    expect(html).toContain(time)
    expect(html).not.toContain('확인')
  })
  it('확인한 노트는 고친 때의 자리에 확인한 날을 보인다', () => {
    const html = draw({ review: 'ok', reviewedAt: '2025-03-04' })
    expect(html).toContain('data-ui="확인한 날"')
    expect(html).toContain(cardDay('2025-03-04'))
    expect(html).not.toContain(time)
  })
  it('확인한 뒤 바뀐 노트는 「확인 뒤 고침」을 보인다', () => {
    const html = draw({ review: 'changed', reviewedAt: '2025-03-04' })
    expect(html).toContain('data-ui="확인 뒤 고침"')
    expect(html).not.toContain('data-ui="확인한 날"')
  })
})
