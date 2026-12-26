import { expect, it } from 'vitest'
import { notedParts, partKey } from './AgentChanges'

const edit = (at: string, file: string) => ({ kind: 'edit' as const, at, file, parts: [{ old: 'a', new: 'b' }, { old: 'c', new: 'd' }], added: 2, removed: 2 })

it('앞의 고침이 되돌리기로 빠져도 코멘트는 단 문단에 남고, 빠진 고침의 코멘트는 보내지 않는다', () => {
  const [first, second] = [edit('2026-12-26T01:00:00Z', 'a.md'), edit('2026-12-26T02:00:00Z', 'b.md')]
  const notes = { [partKey(first, 0)]: '첫 말', [partKey(second, 1)]: ' 둘째 말 ', [partKey(second, 0)]: '  ' }
  expect(notedParts([first, second], notes).map((n) => [n.file, n.text])).toEqual([['a.md', '첫 말'], ['b.md', '둘째 말']])
  expect(notedParts([second], notes)).toEqual([{ file: 'b.md', old: 'c', new: 'd', text: '둘째 말' }])
})
