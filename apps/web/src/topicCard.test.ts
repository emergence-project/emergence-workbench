// 주제 제안 카드의 저장 (12/25 피드백 18:59): 제안한 칸만 쓰고, 카드가 열린 뒤 바뀐 칸이 있으면 아무것도 쓰지 않는다
import { describe, expect, it, vi } from 'vitest'
import type { TopicsOverview } from '@rw/core/contract/notes'
import { applyTopic, topicMovedText, type TopicStore } from './topicCard'

function setup(topic: { id?: string; title?: string; description?: string } = {}) {
  const row = { id: 't1', title: '평면 지도', description: '옛 설명', ...topic } as TopicsOverview['topics'][number]
  const patchTopic = vi.fn<TopicStore['patchTopic']>().mockResolvedValue({ topic: row, hash: 'h2' })
  const store: TopicStore = { topicsOverview: async () => ({ topics: [row], hash: 'h1' }) as unknown as TopicsOverview, patchTopic }
  return { store, patchTopic }
}
const now = { title: '평면 지도', description: '옛 설명' }
const card = { topic: 't1', now, next: { title: '새 이름', description: '새 설명' } }

describe('주제 카드의 바꾸기', () => {
  it('제안한 칸만 주제 수정 창과 같은 길로 쓴다', async () => {
    const s = setup()
    expect(await applyTopic({ ...card, next: { description: '새 설명' } }, s.store)).toEqual([])
    expect(s.patchTopic).toHaveBeenCalledExactlyOnceWith('t1', { description: '새 설명' }, 'h1')
  })

  it('카드가 열린 뒤 한 칸이라도 다른 곳에서 바뀌었으면 아무 칸도 쓰지 않고 그 칸을 알린다', async () => {
    const s = setup({ description: '남이 고친 설명' })
    expect(await applyTopic(card, s.store)).toEqual(['description'])
    expect(s.patchTopic).not.toHaveBeenCalled()
    expect(topicMovedText(['title', 'description'])).toContain('이름 · 설명')
  })

  it('제안에 없는 칸이 바뀐 것은 막지 않고, 그 칸을 되돌리지도 않는다', async () => {
    const s = setup({ description: '남이 고친 설명' })
    expect(await applyTopic({ ...card, next: { title: '새 이름' } }, s.store)).toEqual([])
    expect(s.patchTopic).toHaveBeenCalledExactlyOnceWith('t1', { title: '새 이름' }, 'h1')
  })

  it('이미 제안과 같으면 쓰지 않고, 주제가 지워졌으면 알린다', async () => {
    const same = setup(card.next), gone = setup({ id: 't2' })
    expect(await applyTopic(card, same.store)).toEqual([])
    expect(await applyTopic(card, gone.store)).toBe('gone')
    expect(same.patchTopic).not.toHaveBeenCalled()
    expect(gone.patchTopic).not.toHaveBeenCalled()
  })
})
