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
import { RightSidebar } from './RightSidebar'

const draw = (n: ReactNode) => { press.clear(); return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>) }
const head = (html: string) => /<span class="rs-name-t">(.*?)<\/span>/.exec(html)?.[1]
const side = () => draw(<RightSidebar info={<p>칸의 글</p>} views records={null} ownSlots={false} />)

describe('버전 기록', () => {
  beforeEach(() => setNoteHistory(false))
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

describe('문헌노트의 기록 칸', () => {
  it('프로젝트의 기록이 아니라 라이브러리에 있는 그 논문의 기록이다', () => {
    const library = { notes: [{ kind: 'paper', id: 'doe2004', format: 'md', title: 'Planar' }], usedBy: {} } as unknown as LibraryInfo
    const tab = { k: 'paper', id: 'doe2004' }
    const pane = renderRightPane({
      rid: 'p', summary: { research: { title: '연구' }, statements: [] }, route: { page: 'paper', rid: 'p', id: 'doe2004' }, version: 0, manuscripts: [], topics: [], notes: [], library,
      layout: { panes: [{ tabs: [tab], active: 'paper:doe2004' }, { tabs: [], active: '' }], split: false, focus: 0 }, docTask: null, outputsHere: false,
      msOfFile: () => null, firstPartOfRecord: () => undefined, openRecordPdf: () => false,
    } as unknown as AppRightDeps) as ReactElement<{ views: boolean; records: ReactElement<{ rid: string; target: object }> }>
    expect(pane.props.views).toBe(true)
    expect(pane.props.records.props).toMatchObject({ rid: '_library', target: { target: 'paper-doe2004', title: '논문 Planar', source: 'doe2004.pdf' } })
  })
})
