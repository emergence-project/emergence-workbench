// 프로젝트 정보 제안 카드의 저장 (12/23 피드백 09:12): 제안한 칸만 쓰고, 카드가 열린 뒤 바뀐 칸이 있으면 아무것도 쓰지 않는다
import { describe, expect, it, vi } from 'vitest'
import type { ProjectInfo, ResearchListItem, ResearchSummary } from './api'
import { applyInfo, movedText, type InfoStore } from './infoCard'

const sources = { canon: [], bib: [], materials: [], reviews: [], manuscripts: [] }
const info: ProjectInfo = { hash: 'h1', sources, agentStatus: false, tasks: null, reviews: [] }
const listed: ResearchListItem = { id: 'p', path: '/p', title: '이름', kind: 'research', fields: [], state: 'paused', rail: false, tags: [], available: true }

function setup(over: { question?: string; listed?: Partial<ResearchListItem> } = {}) {
  const summary: ResearchSummary = { id: 'p', root: '/p', engine: 'xelatex', statements: [], todos: [], research: { title: '이름', question: over.question ?? '옛 설명', started: '2026-10-06', sources, agentStatus: false, concepts: [] } }
  const setInfo = vi.fn<InfoStore['rapi']['setInfo']>().mockResolvedValue({ ok: true, hash: 'h2' })
  const setProfile = vi.fn<InfoStore['setProfile']>().mockResolvedValue(undefined)
  const store: InfoStore = { rapi: { project: async () => info, summary: async () => summary, setInfo }, listed: async () => ({ ...listed, ...over.listed }), setProfile }
  return { store, setInfo, setProfile }
}
const card = { now: { question: '옛 설명', state: 'paused', fields: [] }, next: { question: '새 설명', state: 'active', fields: ['Magnetism'] } } as const
const it1 = { now: { ...card.now, fields: [] }, next: { ...card.next, fields: ['Magnetism'] } }

describe('프로젝트 정보 카드의 바꾸기', () => {
  it('제안한 칸만 수정 창과 같은 두 길로 쓴다', async () => {
    const s = setup()
    expect(await applyInfo(it1, s.store)).toEqual([])
    expect(s.setInfo).toHaveBeenCalledExactlyOnceWith({ question: '새 설명' }, 'h1')
    expect(s.setProfile).toHaveBeenCalledExactlyOnceWith({ state: 'active', fields: ['Magnetism'] })
  })

  it('카드가 열린 뒤 한 칸이라도 다른 곳에서 바뀌었으면 아무 칸도 쓰지 않고 그 칸을 알린다', async () => {
    for (const [s, moved] of [[setup({ question: '남이 고친 설명' }), ['question']], [setup({ listed: { state: 'done' } }), ['state']]] as const) {
      expect(await applyInfo(it1, s.store)).toEqual(moved)
      expect(s.setInfo).not.toHaveBeenCalled()
      expect(s.setProfile).not.toHaveBeenCalled()
    }
    expect(movedText(['question', 'state'])).toContain('설명 · 진행 상태')
  })

  it('이미 제안과 같은 칸은 다시 쓰지 않는다 (한쪽만 저장된 뒤 다시 누름)', async () => {
    const s = setup({ question: '새 설명' })
    expect(await applyInfo(it1, s.store)).toEqual([])
    expect(s.setInfo).not.toHaveBeenCalled()
    expect(s.setProfile).toHaveBeenCalledOnce()
  })

  it('고유 폴더는 research.yaml 쪽 길로 쓴다 (12/28)', async () => {
    const s = setup()
    expect(await applyInfo({ now: { folders: [] }, next: { folders: ['talks — 발표'] } }, s.store)).toEqual([])
    expect(s.setInfo).toHaveBeenCalledExactlyOnceWith({ folders: ['talks — 발표'] }, 'h1')
    expect(s.setProfile).not.toHaveBeenCalled()
  })

  it('짧은 설명도 research.yaml 쪽 길로 쓴다 (명세 171)', async () => {
    const s = setup()
    expect(await applyInfo({ now: { summary: '' }, next: { summary: '무역 품목의 변화' } }, s.store)).toEqual([])
    expect(s.setInfo).toHaveBeenCalledExactlyOnceWith({ summary: '무역 품목의 변화' }, 'h1')
  })

  it('자동 색(null)과 그림 빼기(빈 글)도 쓴다', async () => {
    const s = setup({ listed: { color: 'teal' } })
    expect(await applyInfo({ now: { color: 'teal' }, next: { color: null } }, s.store)).toEqual([])
    expect(s.setProfile).toHaveBeenCalledExactlyOnceWith({ color: null })
  })
})
