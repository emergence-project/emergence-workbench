import { describe, expect, it } from 'vitest'
import { embedAlone } from './conceptCommands'

/** 고른 뒤의 줄 */
const picked = (before: string, after: string) => {
  const a = embedAlone(before, after)
  return `${before.slice(0, before.length - a.cut)}${a.lead}![[N#^a]]${a.tail}${after.slice(a.skip)}`
}

describe('choosing a block after ![[', () => {
  it('puts the block on a line of its own, since only there its text is shown', () => {
    expect(picked('Next. ', '')).toBe('Next.\n\n![[N#^a]]')
    expect(picked('Next. ', ' and more')).toBe('Next.\n\n![[N#^a]]\n\nand more')
    expect(picked('', 'and more')).toBe('![[N#^a]]\n\nand more')
  })
  it('leaves an empty line, and a list or quote mark, as they are', () => {
    expect(picked('', '')).toBe('![[N#^a]]')
    expect(picked('  ', '  ')).toBe('  ![[N#^a]]')
    expect(picked('- ', '')).toBe('- ![[N#^a]]')
    expect(picked('> ', '')).toBe('> ![[N#^a]]')
  })
})
