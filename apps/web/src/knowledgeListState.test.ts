import { describe, expect, it, vi } from 'vitest'

const gone: unknown[] = []
const kept: Record<string, unknown> = {}
vi.mock('./router', () => ({ go: (r: unknown) => { gone.push(r) } }))
vi.mock('./store', () => ({ obj: (v: unknown) => v, store: { get: (k: string, d: unknown) => kept[k] ?? d, set: () => {} } }))

const { knowledgeListQuery, savedKnowledgeLayout, setKnowledgeListQuery, showKnowledgeList } = await import('./knowledgeListState')

describe('지식 목록의 열 설정', () => {
  const old = { order: ['title', 'subject', 'projects', 'sources', 'links', 'issues', 'mtime', 'aliases', 'checked'], hidden: ['aliases', 'checked'], shown: [] }
  it('사용자가 고친 옛 설정은 이어받고, 손대지 않은 옛 기본값이나 새 설정이 있으면 읽지 않는다', () => {
    expect(savedKnowledgeLayout()).toBeNull()
    kept['rw-knowledge-columns'] = old
    expect(savedKnowledgeLayout()).toBeNull()
    const mine = { ...old, hidden: ['aliases', 'links'] }
    kept['rw-knowledge-columns'] = mine
    expect(savedKnowledgeLayout()).toBe(mine)
    const now = { order: ['title'], hidden: [], shown: [] }
    kept['rw-knowledge-columns-2'] = now
    expect(savedKnowledgeLayout()).toBe(now)
    for (const k of Object.keys(kept)) delete kept[k]
  })
})

describe('지식 목록 찾기 글', () => {
  it('목록을 다시 열면 찾던 글이 남는다 (#1060)', () => {
    setKnowledgeListQuery('kempe')
    showKnowledgeList()
    showKnowledgeList({ subjectPrefix: '그래프' })
    expect(knowledgeListQuery()).toBe('kempe')
  })

  it('지식 첫 화면의 점검 · 통계 줄에서 오면 그 줄의 거르기만 남고 찾던 글은 비운다 (12/7)', () => {
    setKnowledgeListQuery('kempe')
    showKnowledgeList({ check: 'unchecked', showEmpty: true }, { fresh: true })
    expect(knowledgeListQuery()).toBe('')
    expect(gone.at(-1)).toEqual({ page: 'library', list: true, check: 'unchecked', showEmpty: true })
    setKnowledgeListQuery('kempe')
    showKnowledgeList({ issue: 'noSource', showEmpty: true }, { fresh: true })
    expect(knowledgeListQuery()).toBe('')
  })
})
