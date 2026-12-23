import { describe, expect, it } from 'vitest'
import { cutNoteBlock, moveBlockRefs, parseNoteBlocks } from './index.js'

const SRC = '# N\n\nBefore.\n\n> [!lemma] One\n> $a$\n<!-- rw-claim: aa111 -->\n\n> [!theorem] Two\n> $b$\n> Uses: [[#^aa111]], [[#^zz999]]\n> #tag\n<!-- rw-claim: bb222 -->\nAfter.\n\n![[#^aa111]]\n'

describe('블록을 다른 노트로 옮기기', () => {
  it('블록과 이름표를 들어내고, 그 자리에 준 줄을 둔다', () => {
    const got = cutNoteBlock(SRC, 'bb222', '![[C#^bb222]]')!
    expect(got.text).toBe('> [!theorem] Two\n> $b$\n> Uses: [[#^aa111]], [[#^zz999]]\n> #tag\n<!-- rw-claim: bb222 -->')
    expect(got.rest).toContain('<!-- rw-claim: aa111 -->\n\n![[C#^bb222]]\nAfter.')
    expect(parseNoteBlocks(got.rest).map((b) => b.label)).toEqual(['aa111'])
    expect(cutNoteBlock(SRC, 'none0', 'x')).toBeNull()
  })
  it('고른 이름표를 가리키는 참조와 끼워 넣기만 고친다', () => {
    const out = moveBlockRefs(SRC, (label) => (label === 'aa111' ? 'C#^aa111' : null))
    expect(out).toBe(SRC.replace('[[#^aa111]], ', '[[C#^aa111]], ').replace('![[#^aa111]]', '![[C#^aa111]]'))
  })
})
