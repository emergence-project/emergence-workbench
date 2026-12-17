import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hiddenParts } from './check-hidden-parts.mjs'

test('화면 파일이 내보내고 셋 이상이 쓰는 컴포넌트를 짚고, parts/ · KEEP은 빼고, 같은 이름을 찾는다', () => {
  const files = {
    'Badge.tsx': 'export function Badge() {}',
    'parts\\Tag.tsx': 'export function Tag() {}\nfunction Tag() {}',
    'Keep.tsx': 'export function Kept() {}',
    'A.tsx': '<Badge /> <Tag/> <Kept/>\nfunction Row() {}',
    'B.tsx': '<Badge x={1}/> <Tag/> <Kept/>\nfunction Row() {}',
    'C.tsx': '<Badge>a</Badge> <Tag/> <Kept/>',
    'D.tsx': '<BadgeLike />',
  }
  const r = hiddenParts(files, { Kept: '까닭' })
  assert.deepEqual(r.shared, [{ name: 'Badge', file: 'Badge.tsx', users: 3 }])
  assert.deepEqual(r.same, [{ name: 'Row', files: ['A.tsx', 'B.tsx'] }])
})
