import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MemoText } from './memo'
import { repoPathFrom } from '@rw/core'
import { fileTip, looksLikeRepoPath, movedNote, replaceRecordPath, splitOpening } from './repoPaths'

describe('저장소 글 속 상대 경로', () => {
  it('그 글의 폴더를 기준으로 풀고, /로 시작하면 저장소 맨 위부터', () => {
    expect(repoPathFrom('docs/report/note.md', 'a.png')).toBe('docs/report/a.png')
    expect(repoPathFrom('docs/report/note.md', './figs/a%20b.png?v=1#x')).toBe('docs/report/figs/a b.png')
    expect(repoPathFrom('docs/report/note.md', '../../top.png')).toBe('top.png')
    expect(repoPathFrom('README.md', 'docs/a.png')).toBe('docs/a.png')
    expect(repoPathFrom('docs/report/note.md', '/figs/a.png')).toBe('figs/a.png')
  })
  it('저장소 밖으로 나가는 경로는 없다', () => {
    for (const s of ['../../../x.png', '%2e%2e/%2e%2e/%2e%2e/x.png', '..\\..\\..\\x.png', '/../x.png', '../../../report/x.png', '%zz.png', '', '../..'])
      expect(repoPathFrom('docs/report/note.md', s), s).toBeUndefined()
  })
})

describe('기록 글 속 저장소 경로 (10/19)', () => {
  it('슬래시와 확장자가 있는 상대 경로만 링크로 본다', () => {
    expect(looksLikeRepoPath('GOVERNMENT/Working-Pad/project-review/2026-10-02-batch-review-guide.md')).toBe(true)
    expect(looksLikeRepoPath('./docs/x.tex')).toBe(true)
    for (const s of ['README.md', 'docs/reviews', '/etc/hosts.conf', 'https://a.b/c.md', 'a b/c.md', 'pnpm agent:records', 'x/y.']) expect(looksLikeRepoPath(s)).toBe(false)
  })
})

describe('파일 칩의 옆 말 · 툴팁 · 앞 괄호 (12/23 피드백 15:20)', () => {
  it('줄여 적은 경로는 「옮김」 없이 전체 경로를 툴팁에, 옮긴 파일은 그대로', () => {
    const short = { status: 'moved' as const, path: 'apps/server/src/routes/a.ts', short: true }
    expect(movedNote(short)).toBeNull()
    expect(fileTip(short, 'routes/a.ts', '엽니다')).toBe('apps/server/src/routes/a.ts · 엽니다')
    const moved = { status: 'moved' as const, path: 'new/a.ts', at: '2026-12-01T10:00:00Z' }
    expect(movedNote(moved)).toMatch(/^옮김 /)
    expect(fileTip(moved, 'old/a.ts', '엽니다')).toBe('old/a.ts · 옮긴 파일 · 지금 자리 new/a.ts')
  })
  it('글 끝의 여는 괄호만 뗀다', () => {
    expect(splitOpening('바뀐 파일(')).toEqual(['바뀐 파일', '('])
    expect(splitOpening('파일(a) ')).toEqual(['파일(a) ', ''])
  })
  it('백틱 경로 앞의 괄호는 칩과 묶이고 글자는 그대로다', () => {
    const html = renderToStaticMarkup(createElement(MemoText, { text: '바뀐 파일(`routes/a.ts`)과 (`x`)' }))
    expect(html).toContain('<span class="chip-hold">(<code class="memo-code">routes/a.ts</code></span>')
    expect(html.replace(/<[^>]+>/g, '')).toBe('바뀐 파일(routes/a.ts)과 (x)')
  })
})

describe('기록의 경로를 새 자리로 고치기', () => {
  it('`…`로 감싼 그 경로만 바꾸고, 그 경로를 품은 다른 경로는 그대로 둔다', () => {
    const body = '`notes/a.md`와 `old-notes/a.md`, 그리고 `./notes/a.md`를 본다. notes/a.md는 글'
    expect(replaceRecordPath(body, 'notes/a.md', 'topics/x/a.md')).toBe('`topics/x/a.md`와 `old-notes/a.md`, 그리고 `topics/x/a.md`를 본다. notes/a.md는 글')
    expect(replaceRecordPath('`old-notes/a.md`', 'notes/a.md', 'b.md')).toBeNull()
  })
})
