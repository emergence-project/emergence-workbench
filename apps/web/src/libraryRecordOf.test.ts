import { expect, test } from 'vitest'
import { libraryRecordOf } from './commentStore'

test('a changed library record file names its target, in the present folder and the old one (stability review #19)', () => {
  expect(libraryRecordOf('.workbench/comments/paper-a.md')).toBe('paper-a')
  expect(libraryRecordOf('.workbench/comments/concept-Plane graph.md')).toBe('concept-Plane graph')
  expect(libraryRecordOf('workbench/comments/paper-a.md')).toBe('paper-a')
  expect(libraryRecordOf('.workbench/comments/archive/paper-a.md')).toBeNull()
  expect(libraryRecordOf('concepts/paper-a.md')).toBeNull()
})
