import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hiddenParts } from './check-hidden-parts.mjs'

test('화면 파일이 내보내고 셋 이상이 쓰는 컴포넌트를 짚고, parts/ · KEEP은 빼고, 같은 이름을 찾는다', () => {
  const files = {
    'Badge.tsx': 'export function Badge() {}',
    'parts\\Tag.tsx': 'export function Tag() {}\nfunction Tag() {}',
    'Keep.tsx': 'export function Kept() {}',
    'Chip.tsx': 'export const Chip = () => null',
    'A.tsx': "import { Badge } from './Badge'\nimport { Chip } from './Chip'\n<Badge /> <Tag/> <Kept/> <Chip/>\nfunction Row() {}",
    'B.tsx': "import { Badge } from './Badge'\nimport { Chip } from './Chip'\n<Badge x={1}/> <Tag/> <Kept/> <Chip/>\nfunction Row() {}",
    'C.tsx': "import {\n  Badge,\n} from './Badge'\nimport { Chip } from './Chip'\n<Badge>a</Badge> <Tag/> <Kept/> <Chip/>",
    'D.tsx': '<BadgeLike />',
    'E.tsx': 'function Chip() {}\n<Chip/>',
  }
  const r = hiddenParts(files, { Kept: '까닭' })
  assert.deepEqual(r.shared, [{ name: 'Badge', file: 'Badge.tsx', users: 3 }, { name: 'Chip', file: 'Chip.tsx', users: 3 }])
  assert.deepEqual(r.same, [{ name: 'Row', files: ['A.tsx', 'B.tsx'] }])
})
