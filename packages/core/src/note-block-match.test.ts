import { describe, expect, it } from 'vitest'
import { matchBlock, parseNoteBlocks } from './note-blocks.js'

const blocks = parseNoteBlocks('> [!lemma] A\n> 1.\n\n> [!lemma] A\n> 2.\n<!-- rw-claim: aa111 -->\n\n> [!theorem]\n> 3.\n\n> [!definition] D\n> 4.\n')
const at = (b: Parameters<typeof matchBlock>[1]) => { const x = matchBlock(blocks, b); return x && blocks.indexOf(x) }

describe('다른 판의 노트에서 같은 블록 찾기 (버전 기록)', () => {
  it('이름표가 같으면 제목과 종류가 바뀌어도 그 블록이다', () => expect(at({ n: 0, kind: 'theorem', title: 'Z', label: 'aa111' })).toBe(1))
  it('이름표가 아직 없던 판에서는 제목으로 찾는다. 다른 이름표가 붙은 블록은 아니다', () => {
    expect(at({ n: 1, kind: 'lemma', title: 'A', label: 'bb222' })).toBe(0)
    expect(at({ n: 5, kind: 'theorem', title: 'D' })).toBe(3)
  })
  it('제목이 같은 것이 여럿이면 가까운 것', () => expect(at({ n: 1, kind: 'lemma', title: 'A' })).toBe(1))
  it('제목이 없으면 같은 자리의 같은 종류만', () => {
    expect(at({ n: 2, kind: 'theorem', title: '' })).toBe(2)
    expect(at({ n: 1, kind: 'theorem', title: '' })).toBeNull()
  })
  it('없으면 null', () => expect(at({ n: 0, kind: 'lemma', title: 'New' })).toBeNull())
})
