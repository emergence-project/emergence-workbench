// 노트의 오른쪽 사이드바 (12/28): 버전 기록을 여닫는 길과, 문헌노트의 기록 칸이 그 논문의 기록인지
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const press = vi.hoisted(() => new Map<string, () => void>())
// 함께 읽히는 지식 그래프는 읽을 때부터 브라우저를 찾는다 (Node에는 없다)
vi.mock('sigma', () => ({ default: class {} }))
vi.mock('@sigma/node-image', () => ({ createNodeImageProgram: () => class {} }))
vi.mock('react', async (load) => ({ ...await load<object>(), useSyncExternalStore: (_: unknown, get: () => unknown) => get() }))
vi.mock('./noteScreen', async (load) => ({ ...await load<object>(), useInfoTools: () => ({ history: true, edit: true }) }))
// 서버 그리기에는 누르기가 없다: 단추의 이름과 할 일을 모아 두고 부른다
vi.mock('./parts/Button', async (load) => {
  const real = await load<typeof import('./parts/Button')>()
  const keep = (p: object) => { const b = p as { 'data-ui'?: string; onClick?: () => void }; if (b['data-ui'] && b.onClick) press.set(b['data-ui'], b.onClick) }
  return { ...real,
    IconButton: (p: Parameters<typeof real.IconButton>[0]) => { keep(p); return <real.IconButton {...p} /> },
    TextButton: (p: Parameters<typeof real.TextButton>[0]) => { keep(p); return <real.TextButton {...p} /> } }
})

import type { LibraryInfo } from './api'
import { renderRightPane, type AppRightDeps } from './appRightPane'
import { changedLink, setNoteHistory } from './NoteHistory'
import { setRightMode } from './noteScreen'
import { RightSidebar } from './RightSidebar'

const draw = (n: ReactNode) => { press.clear(); return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>) }
const head = (html: string) => /<span class="rs-name-t">(.*?)<\/span>/.exec(html)?.[1]
const side = () => draw(<RightSidebar info={<p>칸의 글</p>} views records={null} ownSlots={false} />)

beforeEach(() => setNoteHistory(false))

describe('버전 기록', () => {
  it('「고친 때」를 누르면 열리고, 머리줄의 ×를 누르면 정보로 돌아간다', () => {
    draw(changedLink({ commit: { at: '2026-12-01T00:00:00Z', authors: [{ name: 'a' }] } } as Parameters<typeof changedLink>[0]))
    press.get('버전 기록')!()
    expect(head(side())).toBe('버전 기록')
    press.get('버전 기록 닫기')!()
    const back = side()
    expect(head(back)).toBe('정보')
    expect(back).not.toContain('버전 기록 닫기')
  })
  it('마지막 고침을 읽지 못해도 여는 길이 남는다', () => {
    expect(draw(changedLink(null))).toContain('버전 기록 보기')
    press.get('버전 기록')!()
    expect(head(side())).toBe('버전 기록')
  })
})

const library = { notes: [{ kind: 'paper', id: 'doe2004', format: 'md', title: 'Planar' }], usedBy: {} } as unknown as LibraryInfo
const paperPane = { tabs: [{ k: 'paper', id: 'doe2004' }], active: 'paper:doe2004' }, emptyPane = { tabs: [], active: '' }
const pane = (more: object = {}) => (renderRightPane({
  rid: 'p', summary: { research: { title: '연구' }, statements: [] }, route: { page: 'paper', rid: 'p', id: 'doe2004' }, version: 0, manuscripts: [], topics: [], notes: [], library,
  layout: { panes: [paperPane, emptyPane], split: false, focus: 0 }, docTask: null, outputsHere: false,
  msOfFile: () => null, firstPartOfRecord: () => undefined, openRecordPdf: () => false, ...more,
} as unknown as AppRightDeps) as ReactElement<{ views: boolean | 'links'; name?: string; records: ReactElement<{ rid: string; target: object }> }>).props

describe('문헌노트의 기록 칸', () => {
  it('프로젝트의 기록이 아니라 라이브러리에 있는 그 논문의 기록이다', () => {
    expect(pane().views).toBe(true)
    expect(pane().records.props).toMatchObject({ rid: '_library', target: { target: 'paper-doe2004', title: '논문 Planar', source: 'doe2004.pdf' } })
  })
})

describe('두 패널이 보일 때 머리줄의 문서 이름 (12/28)', () => {
  const task = { tabs: [{ k: 'task', task: 't' }], active: 'task:t' }
  it('패널이 하나면 붙이지 않고, 둘이면 누른 쪽 문서의 이름을 붙인다', () => {
    expect(pane().name).toBeUndefined()
    const two = (focus: 0 | 1) => pane({ layout: { panes: [paperPane, task], split: true, focus, showBothPanes: true } }).name
    expect(two(0)).toContain('Planar')
    expect(two(1)).toBeTruthy()
    expect(two(1)).not.toContain('Planar')
  })
  it('머리줄에서 칸 이름 뒤에 온다', () => {
    const html = draw(<RightSidebar info={<p />} name="Planar" views records={null} ownSlots={false} />)
    expect(html).toMatch(/정보\s*<span class="rs-name-doc"[^>]*title="Planar">· Planar<\/span>/)
  })
})

describe('작업 문서의 칸', () => {
  it('형식 2 작업에는 링크 칸만 더 있고, 인용한 논문을 고르고 와도 정보를 보인다', () => {
    expect(pane({ library: { notes: [], usedBy: {} }, docTask: { id: 't' } }).views).toBe('links')
    setRightMode('cites')
    expect(head(draw(<RightSidebar info={<p />} views="links" records={null} ownSlots={false} />))).toBe('정보')
    setRightMode('links')
    expect(head(draw(<RightSidebar info={<p />} views="links" records={null} ownSlots={false} />))).toContain('링크')
    setRightMode('info')
  })
})
