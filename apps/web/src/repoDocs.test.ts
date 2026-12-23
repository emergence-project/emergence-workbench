import { describe, expect, it } from 'vitest'
import { githubName, repoDocCounts } from './repoDocs'

const files = (...paths: string[]) => paths.map((path) => ({ path, size: 1 }))

describe('repository documents on the project info page', () => {
  it('counts Markdown, TeX and PDF outside workbench/ and leaves out kinds with none', () => {
    expect(repoDocCounts(files('README.md', 'docs/a/note.md', 'docs/paper.PDF', 'code/run.py', 'workbench/notes/x/note.md', 'workbench/a.pdf')))
      .toEqual({ total: 3, kinds: [{ name: 'Markdown', count: 2 }, { name: 'PDF', count: 1 }] })
    expect(repoDocCounts(files('docs/workbench/main.tex'))).toEqual({ total: 1, kinds: [{ name: 'TeX', count: 1 }] })
    expect(repoDocCounts(files('workbench/research.yaml', 'run.py'))).toEqual({ total: 0, kinds: [] })
  })

  it('names only a GitHub remote', () => {
    expect(githubName('https://github.com/example-user/sample-research')).toBe('example-user/sample-research')
    expect(githubName('https://gitlab.com/example-user/sample-research')).toBeNull()
    expect(githubName('https://github.com.example.org/a/b')).toBeNull()
    expect(githubName(null)).toBeNull()
    expect(githubName(undefined)).toBeNull()
  })
})
