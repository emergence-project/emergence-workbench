// 블록 하나의 버전 기록 (명세 123): ⋯ 메뉴에서 열고, 이 블록을 고친 커밋만 보인다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseNoteBlocks } from '@rw/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BlockMenuBody } from './BlockMenu'
import { blockAt, blockFor, NoteHistorySide, openBlockHistory, pickedFor, setNoteHistory, useNoteHistory } from './NoteHistory'

vi.mock('./noteScreen', async (load) => ({ ...await load<typeof import('./noteScreen')>(), openRight: () => {} }))
const blocks = parseNoteBlocks('> [!lemma] L\n> 1.\n\n> [!theorem] SSA\n> 2.\n<!-- rw-claim: aa111 -->\n')
const mark = { n: 1, kind: 'theorem' as const, title: 'SSA', label: 'aa111' }
let state: ReturnType<typeof useNoteHistory>
const Read = () => { state = useNoteHistory(); return null }
const now = () => { renderToStaticMarkup(<Read />); return state }
const side = (file: string, seed: unknown) => {
  const client = new QueryClient()
  client.setQueryData(['file-history', 'p', file, mark], seed)
  return renderToStaticMarkup(<QueryClientProvider client={client}><NoteHistorySide rid="p" file={file} /></QueryClientProvider>)
}
afterEach(() => setNoteHistory(false))

describe('블록의 버전 기록', () => {
  it('⋯ 메뉴의 맨 아래에 있고, 열 곳이 없으면 없다', () => {
    const menu = (history?: () => void) => renderToStaticMarkup(<BlockMenuBody blocks={blocks} n={1} page="main" setPage={() => {}} close={() => {}} edit={() => {}} canLabel history={history} />)
    expect(menu(() => {}).lastIndexOf('버전 기록')).toBeGreaterThan(menu(() => {}).indexOf('하이라이트'))
    expect(menu()).not.toContain('버전 기록')
  })
  it('열면 그 노트에서만 그 블록으로 고른다', () => {
    openBlockHistory('p', 'a.md', mark)
    expect(now().on).toBe(true)
    expect(blockFor(now(), 'p/a.md')).toEqual(mark)
    expect(blockFor(now(), 'p/b.md')).toBeUndefined()
    expect(pickedFor(now(), 'p/a.md')).toEqual([])
    setNoteHistory(true)
    expect(blockFor(now(), 'p/a.md')).toBeUndefined()
  })
  it('칸의 머리에 블록 이름과 노트 전체로 가는 단추를, 카드에 그 블록에서 바뀐 것을 보인다', () => {
    openBlockHistory('p', 'a.md', mark)
    const html = side('a.md', { commits: [{ hash: 'a'.repeat(40), short: 'aaaaaaa', at: '2026-12-22T01:00:00Z', subject: '조건', authors: [{ name: 'Claude', agent: true }], path: 'a.md', change: { added: 2, removed: 1, places: [{ where: 'section', section: 'Theorem', kind: 'edit', text: 'Let A.' }], more: 0 } }] })
    expect(html).toMatch(/버전 기록[\s\S]*Theorem · SSA[\s\S]*노트 전체 보기[\s\S]*조건[\s\S]*Let A\.[\s\S]*\+2 −1/)
    expect(side('a.md', { commits: [] })).toContain('이 블록을 고친 커밋이 아직 없습니다')
  })
  it('에이전트가 작은 실수를 고친 커밋은 이유와 되돌리기를 보이고, 되돌린 것은 단추가 없다', () => {
    openBlockHistory('p', 'a.md', mark)
    const card = (fix: object) => side('a.md', { commits: [{ hash: 'b'.repeat(40), short: 'bbbbbbb', at: '2026-12-26T01:00:00Z', subject: 'Claude: 철자', authors: [{ name: 'Claude', agent: true }], path: 'a.md', fix, change: { added: 1, removed: 1, places: [], more: 0 } }] })
    expect(card({ reasons: ['철자'] })).toMatch(/aria-label="되돌리기"[\s\S]*이유: 철자[\s\S]*\+1 −1/)
    expect(card({ reasons: ['철자'], reverted: true })).toContain('되돌림')
    expect(card({ reasons: ['철자'], reverted: true })).not.toContain('aria-label="되돌리기"')
  })
  it('고른 판의 본문에서 그 블록이 몇째인지 찾는다', () => {
    expect(blockAt('---\ntitle: x\n---\n> [!theorem] Old\n> 2.\n<!-- rw-claim: aa111 -->\n', mark)).toBe(0)
    expect(blockAt('글\n', mark)).toBe(-1)
  })
})
