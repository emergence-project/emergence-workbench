import { describe, expect, it } from 'vitest'
import { newTitle } from './noteEdit'

describe('the name when an edit ends', () => {
  it('is saved only when the user changed it, so a name changed outside meanwhile is not turned back', () => {
    expect(newTitle('Graph', 'Graph')).toBeNull()
    expect(newTitle('Planar graph', 'Graph')).toBe('Planar graph')
    expect(newTitle(null, 'Graph')).toBeNull() // 고침을 버리고 파일을 다시 읽은 뒤
  })
})
