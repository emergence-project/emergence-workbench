import { afterEach, describe, expect, it, vi } from 'vitest'
import { conceptsApi } from './api'
import { afterConceptRename } from './ConceptTitle'
import { flash } from './flash'

vi.mock('./flash', () => ({ flash: vi.fn() }))

afterEach(() => { vi.restoreAllMocks(); vi.mocked(flash).mockReset() })

describe('afterConceptRename: 옛 제목 뒤의 은 · 는', () => {
  it.each([
    ['Kempe 사슬', '은'],
    ['평면 그래프', '는'],
    ['Four color theorem', '은'],
    ['Graph coloring', '은'],
    ['Planar graph', '는'],
    ['정리 3', '은'],
    ['정리 2', '는'],
    ['평면 그래프 (planar)', '는'],
  ])('%s → %s', async (title, particle) => {
    vi.spyOn(conceptsApi, 'missing').mockRejectedValue(new Error('no links'))
    await afterConceptRename('concepts/other-file', title)
    expect(vi.mocked(flash).mock.calls[0]?.[0]).toBe(`제목을 바꿨습니다. 옛 이름 「${title}」${particle} 별칭으로 남겼습니다`)
  })
})
