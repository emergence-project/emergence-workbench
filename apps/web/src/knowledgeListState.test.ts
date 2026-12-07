import { describe, expect, it, vi } from 'vitest'

const gone: unknown[] = []
vi.mock('./router', () => ({ go: (r: unknown) => { gone.push(r) } }))
vi.mock('./store', () => ({ store: { get: (_k: string, d: unknown) => d, set: () => {} } }))

const { knowledgeListQuery, setKnowledgeListQuery, showKnowledgeList } = await import('./knowledgeListState')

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
