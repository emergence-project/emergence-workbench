// 지식 색인을 한 번 읽지 못해도 다음에 다시 읽는다 (안정성 검토 #26)
import { afterEach, expect, test, vi } from 'vitest'
import { knowledgeApi } from './api'
import { loadKnowledge } from './ConceptNotes'

afterEach(() => { vi.restoreAllMocks() })

test('a failed index read is not remembered, a good one is shared', async () => {
  const good = { topics: [] } as unknown as Awaited<ReturnType<typeof knowledgeApi.index>>
  const read = vi.spyOn(knowledgeApi, 'index').mockRejectedValueOnce(new Error('down')).mockResolvedValue(good)
  await expect(loadKnowledge(null)).rejects.toThrow('down')
  expect(await loadKnowledge(null)).toBe(good)
  expect(await loadKnowledge(null)).toBe(good)
  expect(read).toHaveBeenCalledTimes(2)
})
