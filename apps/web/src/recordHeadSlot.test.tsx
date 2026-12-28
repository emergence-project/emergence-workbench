import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CommentEntry, RecordFile } from './api/comments'
import { RecordBoard, useBoardState } from './RecordBoard'
import { RecordHeadSlot } from './recordHeadSlot'
import { SIDE_KINDS } from './recordsPanelHelpers'
import { RightSidebar } from './RightSidebar'

// 서버 그리기에는 portal이 없다: 어느 자리로 보냈는지를 감싼 칸으로 보인다. 실제 브라우저에서는 그림 knowledge-records가 머리줄 안의 줄을 기다린다 (scripts/shots/screens.mjs)
vi.mock('react-dom', async (load) => ({ ...await load<object>(), createPortal: (row: ReactNode, to: { id: string }) => <div data-slot={to.id}>{row}</div> }))
// 사이드바의 상태 저장소 가운데 몇은 서버 그리기 값을 주지 않는다: 지금 값을 그대로 쓴다
vi.mock('react', async (load) => ({ ...await load<object>(), useSyncExternalStore: (_: unknown, get: () => unknown) => get() }))
vi.mock('./Comments', async (load) => ({ ...await load<object>(), useAskTick: () => undefined }))

const c: CommentEntry = { id: 'c-20261012-0900', kind: '메모', body: '글', where: '전체', rects: [], state: null, answers: [] }
const files: RecordFile[] = [{ target: 'project', title: '연구', hash: 'h', comments: [c] }]
function Board({ wide = false, picking = false }: { wide?: boolean; picking?: boolean }) {
  const state = useBoardState(undefined, () => null)
  return <RecordBoard rid="sample" state={picking ? { ...state, picked: new Set() } : state} files={files} allKinds={[...SIDE_KINDS]} showSource={wide} wide={wide} onOpen={() => undefined} listUi="적기 목록" ready emptyText="없음" />
}
const html = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)
const inSlot = (node: ReactNode) => html(<RecordHeadSlot.Provider value={{ id: 'head' } as HTMLElement}>{node}</RecordHeadSlot.Provider>)

describe('기록 칸의 단추 줄이 서는 자리 (12/28 「제목 줄로」)', () => {
  it('오른쪽 사이드바는 머리줄 안에, 칸 이름 다음으로 자리를 낸다', () => {
    const h = html(<RightSidebar info={null} records={<p>목록</p>} />)
    expect(h).toMatch(/data-ui="오른쪽 사이드바 머리줄"><span class="rs-name-t">[^<]*<\/span><div class="rs-records">/)
  })
  it('자리가 있으면 수 · 필터 · 정렬 · 선택이 그 자리에 한 번만 그려진다', () => {
    const h = inSlot(<Board />)
    expect(h).toContain('<div data-slot="head"><div class="records-second" data-ui="기록 둘째 줄">')
    const row = h.slice(h.indexOf('data-slot="head"'), h.indexOf('data-ui="작은 기록 카드"'))
    for (const ui of ['기록 수', '기록 필터', '기록 정렬', '기록 선택 켜기']) {
      expect(row).toContain(`data-ui="${ui}"`)
      expect(h.split(`data-ui="${ui}"`)).toHaveLength(2)
    }
  })
  it('여럿 선택 중의 줄도 같은 자리에 선다', () => {
    expect(inSlot(<Board picking />)).toContain('<div data-slot="head"><div class="records-second picking" data-ui="기록 여럿 선택"')
  })
  it('자리가 없거나(폰) 넓은 화면이면 목록 위에 그대로 있다', () => {
    expect(html(<Board />)).toContain('data-ui="기록 둘째 줄"')
    expect(html(<Board />)).not.toContain('data-slot')
    expect(inSlot(<Board wide />)).not.toContain('data-slot')
  })
})
