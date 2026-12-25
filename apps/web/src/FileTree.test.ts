import { describe, expect, it } from 'vitest'
import { findFiles } from './FileTree'

describe('finding a file in the tree', () => {
  const files = ['docs/kempe/readme.md', 'code/kempe_swap.py', 'refs.bib', 'Kempe.md'].map((path) => ({ path }))
  it('lists files whose name matches before files that match by folder only', () => {
    expect(findFiles(files, ' KEMPE ').map((f) => f.path)).toEqual(['code/kempe_swap.py', 'Kempe.md', 'docs/kempe/readme.md'])
    expect(findFiles(files, 'docs/kempe').map((f) => f.path)).toEqual(['docs/kempe/readme.md'])
    expect(findFiles(files, 'e', 1)).toHaveLength(1)
  })
})
