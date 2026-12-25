import { describe, expect, it } from 'vitest'
import { bodyHits } from './bodyHits'

describe('body search inside one note (bodyHits)', () => {
  const body = ['## List', '- item a1', '- item a2', '- item a3', '## Rest', 'b42 is an item', '- item b42'].join('\n')
  it('puts the line with the whole phrase first, then lines with more of the words', () => {
    expect(bodyHits('note', body, ['item', 'b42'], 3)).toEqual([
      { line: 7, heading: 'Rest', text: '- item b42' },
      { line: 6, heading: 'Rest', text: 'b42 is an item' },
      { line: 2, heading: 'List', text: '- item a1' },
    ])
  })
  it('keeps the order of the text for one word, and answers null when a word is missing', () => {
    expect(bodyHits('note', body, ['item'], 2)!.map((h) => h.line)).toEqual([2, 3])
    expect(bodyHits('note', body, ['item', 'zzz'], 3)).toBeNull()
    expect(bodyHits('item note', 'no match here', ['item'], 3)).toEqual([])
  })
})
