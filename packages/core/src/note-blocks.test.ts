import { describe, expect, it } from 'vitest'
import { blocksBehind, blockTextKey, editNoteBlock, isTagName, newBlockLabel, parseNoteBlocks, setNoteBlock, stripBlockMeta, toggleBlockRef } from './note-blocks.js'

const THEOREM = [
  '앞 글.', '',
  '> [!theorem|yellow] Strong subadditivity',
  '> Let $\\rho$ be a state. Then',
  '> $$', '> S(AB)+S(BC) \\ge S(B)+S(ABC)', '> $$',
  '> Uses: [[#^k7m2q]], [[Entropy#^aa111]]',
  '> #strong-subadditivity #entropy',
  '<!-- rw-claim: x3f9a -->', '', '뒤 글.', '',
].join('\n')

describe('노트 블록 읽기', () => {
  it('종류 · 제목 · 하이라이트 · 이름표 · 태그 · 참조 · 글을 읽는다', () => {
    const [b, ...rest] = parseNoteBlocks(THEOREM)
    expect(rest).toEqual([])
    expect(b).toMatchObject({ kind: 'theorem', title: 'Strong subadditivity', color: 'yellow', label: 'x3f9a', tags: ['strong-subadditivity', 'entropy'], refs: ['#^k7m2q', 'Entropy#^aa111'] })
    expect(b!.body).toBe('Let $\\rho$ be a state. Then\n$$\nS(AB)+S(BC) \\ge S(B)+S(ABC)\n$$')
    expect(THEOREM.slice(b!.from, b!.to)).toMatch(/^> \[!theorem[^]*#entropy$/)
  })
  it('다른 콜아웃 · 코드 · 숨긴 메모 안의 것은 블록이 아니다', () => {
    expect(parseNoteBlocks('> [!note] 메모\n> 글\n\n```\n> [!theorem] 예\n```\n\n<!--\n> [!lemma] 숨김\n-->\n\n> 인용\n> [!lemma] 가운데')).toEqual([])
  })
  it('이름표가 없거나 꼴이 다르면 이름표 없는 블록이다', () => {
    expect(parseNoteBlocks('> [!Lemma]\n> 글\n\n<!-- rw-claim: TOOLONG -->')[0]).toMatchObject({ kind: 'lemma', title: '', label: undefined })
  })
  it('마지막 줄이 아닌 # 글과 "# 제목"은 태그가 아니다', () => {
    const [b] = parseNoteBlocks('> [!definition] D\n> #first\n> 글')
    expect(b).toMatchObject({ tags: [], body: '#first\n글' })
    expect(parseNoteBlocks('> [!definition] D\n> # 제목')[0]!.tags).toEqual([])
  })
  it('줄바꿈이 CRLF여도 자리가 맞는다', () => {
    const src = THEOREM.replace(/\n/g, '\r\n')
    const [b] = parseNoteBlocks(src)
    expect(b).toMatchObject({ label: 'x3f9a', tags: ['strong-subadditivity', 'entropy'] })
    expect(src.slice(b!.from, b!.to).endsWith('#entropy')).toBe(true)
  })
})

describe('노트 블록 고치기', () => {
  const at = (s: string, n = 0) => parseNoteBlocks(s)[n]!
  it('종류와 하이라이트를 바꿔도 다른 글자는 그대로다', () => {
    expect(setNoteBlock(THEOREM, at(THEOREM), { kind: 'lemma', color: null })).toBe(THEOREM.replace('[!theorem|yellow]', '[!lemma]'))
    expect(setNoteBlock(THEOREM, at(THEOREM), { color: 'blue' })).toBe(THEOREM.replace('|yellow', '|blue'))
  })
  it('태그 · 참조 · 이름표를 더하고 지운다', () => {
    const plain = '> [!theorem] T\n> 글\n\n뒤'
    const next = setNoteBlock(plain, at(plain), { tags: ['a-b'], refs: ['#^k7m2q'], label: 'x3f9a' })
    expect(next).toBe('> [!theorem] T\n> 글\n> Uses: [[#^k7m2q]]\n> #a-b\n<!-- rw-claim: x3f9a -->\n\n뒤')
    expect(setNoteBlock(next, at(next), { tags: [], refs: [] })).toBe('> [!theorem] T\n> 글\n<!-- rw-claim: x3f9a -->\n\n뒤')
  })
  it('이미 있는 이름표는 바꾸지 않는다', () => {
    expect(setNoteBlock(THEOREM, at(THEOREM), { label: 'zzzzz' })).toBe(THEOREM)
  })
  it('제목을 바꾸거나 자리를 옮겨도 이름표가 남는다', () => {
    const moved = `머리\n\n${THEOREM.replace('Strong subadditivity', 'SSA')}`
    expect(at(moved)).toMatchObject({ title: 'SSA', label: 'x3f9a' })
  })
  it('CRLF 파일은 CRLF로 적는다', () => {
    const src = '> [!theorem] T\r\n> 글\r\n'
    expect(setNoteBlock(src, at(src), { tags: ['a'] })).toBe('> [!theorem] T\r\n> 글\r\n> #a\r\n')
  })
})

it('이름표는 소문자와 숫자 다섯 글자이고 쓴 것과 겹치지 않는다', () => {
  let n = 0
  const label = newBlockLabel(new Set(['aaaaa']), () => (n++ < 5 ? 0 : 0.5))
  expect(label).toMatch(/^[a-z0-9]{5}$/)
  expect(label).not.toBe('aaaaa')
})

it('보이지 않을 줄(참조 · 태그 · 이름표)만 빼고, 붙은 두 블록은 합치지 않는다', () => {
  const out = stripBlockMeta(`${THEOREM.trimEnd().replace('\n\n뒤 글.', '')}\n> [!lemma] L\n> 글`)
  expect(out).not.toMatch(/Uses|#entropy|rw-claim/)
  expect(parseNoteBlocks(out).map((b) => b.kind)).toEqual(['theorem', 'lemma'])
})

it('태그 이름', () => {
  expect(['modular-commutator', 'α', '얽힘'].every(isTagName)).toBe(true)
  expect(['a b', '#a', '', '-a'].some(isTagName)).toBe(false)
})

describe('⋯ 메뉴의 고침 (명세 123)', () => {
  const src = '# 노트\n\n> [!definition] State\n> A state.\n\n> [!theorem] SSA\n> Text.\n> #entropy\n'
  const at = (s: string, n: number) => parseNoteBlocks(s)[n]!

  it('n째 블록만 고치고 나머지 글자는 그대로 둔다', () => {
    expect(editNoteBlock(src, 1, at(src, 1), { kind: 'lemma', color: 'blue', tags: ['entropy', 'state'] }))
      .toBe('# 노트\n\n> [!definition] State\n> A state.\n\n> [!lemma|blue] SSA\n> Text.\n> #entropy #state\n')
  })

  it('화면이 본 블록과 다르면 고치지 않는다', () => {
    const seen = at(src, 1)
    expect(editNoteBlock(src.replace('Text.', 'Other.'), 1, seen, { color: 'blue' })).toBeNull()
    expect(editNoteBlock('> [!lemma] 새 블록\n\n' + src, 1, seen, { color: 'blue' })).toBeNull()
    expect(editNoteBlock('# 노트\n', 1, seen, { color: 'blue' })).toBeNull()
  })

  it('참조를 고르면 그 블록에 이름표를 붙이고, 다시 고르면 참조만 뺀다', () => {
    const on = toggleBlockRef(src, 1, at(src, 1), 0, () => 0)!
    expect(on).toBe('# 노트\n\n> [!definition] State\n> A state.\n<!-- rw-claim: aaaaa -->\n\n> [!theorem] SSA\n> Text.\n> Uses: [[#^aaaaa]]\n> #entropy\n')
    const off = toggleBlockRef(on, 1, at(on, 1), 0)!
    expect(parseNoteBlocks(off).map((b) => [b.label, b.refs])).toEqual([['aaaaa', []], [undefined, []]])
  })

  it('뒤에 있는 블록도 고를 수 있고, 자기 자신은 고르지 못한다', () => {
    const on = toggleBlockRef(src, 0, at(src, 0), 1, () => 0)!
    expect(parseNoteBlocks(on).map((b) => [b.label, b.refs])).toEqual([[undefined, ['#^aaaaa']], ['aaaaa', []]])
    expect(toggleBlockRef(src, 1, at(src, 1), 1)).toBeNull()
  })
})

describe('블록의 뜻이 기대는 블록', () => {
  const b = (label: string, kind: 'definition' | 'lemma', ...refs: string[]) => ({ doc: 'a.md', note: 'A', label, kind, refs: refs.map((r) => `#^${r}`) })
  const labels = (blocks: ReturnType<typeof b>[]) => blocksBehind(blocks, blocks[0]!).map((x) => `${x.label}${x.block ? '' : '?'}`)

  it('바로 참조한 것과 거기서 정의로 이어지는 것만 모은다', () => {
    expect(labels([b('aaaaa', 'lemma', 'bbbbb', 'ddddd'), b('bbbbb', 'lemma', 'ccccc', 'eeeee'), b('ccccc', 'lemma'), b('ddddd', 'definition'), b('eeeee', 'definition', 'fffff'), b('fffff', 'definition')])).toEqual(['bbbbb', 'eeeee', 'fffff', 'ddddd'])
  })
  it('서로 참조해도 끝나고 자기 자신은 넣지 않는다', () => {
    expect(labels([b('aaaaa', 'definition', 'bbbbb'), b('bbbbb', 'definition', 'aaaaa', 'bbbbb')])).toEqual(['bbbbb'])
  })
  it('찾지 못한 참조도 알린다', () => {
    expect(labels([b('aaaaa', 'lemma', 'zzzzz')])).toEqual(['zzzzz?'])
  })
  it('빈칸과 줄바꿈의 차이는 같은 글이다', () => {
    expect(blockTextKey(' A  state\n$x$ ')).toBe(blockTextKey('A state $x$'))
  })
})
