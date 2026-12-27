// 노트 본문의 상대 경로 링크 (12/28 피드백 02:22): 노트의 폴더에서 풀어 그 노트 · 작업 · 파일의 화면으로
import { describe, expect, it } from 'vitest'
import type { PlacedBlock } from '@rw/core'
import { noteLinkRoute } from './noteLinks'
import { renderObsidian } from './ObsidianMarkdown'
import { href } from './router'

const A = 'workbench/notes/a/note.md', B = 'workbench/notes/b-/note.md', C = 'workbench/topics/t/c/note.md'
const to = (link: string, from = A) => noteLinkRoute('p', from, link, [A, B, C])

describe('노트의 상대 경로 링크가 여는 화면', () => {
  it('다른 노트는 노트 화면으로, 절(#)은 떼고, 주제 폴더를 옮긴 노트도 찾는다', () => {
    expect(to('../b-/note.md')).toEqual({ page: 'part', rid: 'p', file: B })
    expect(to('../b-/note.md#sec')).toEqual({ page: 'part', rid: 'p', file: B })
    expect(to('../c/note.md')).toEqual({ page: 'part', rid: 'p', file: C })
    expect(to('../b-/note.md', C)).toEqual({ page: 'part', rid: 'p', file: B })
  })
  it('작업은 작업 화면으로, 나머지는 파일 탭으로', () => {
    expect(to('../../tasks/2026-12-01-x.md')).toEqual({ page: 'task', rid: 'p', task: '2026-12-01-x' })
    expect(to('../../../code/%ED%95%9C%20a.py')).toEqual({ page: 'file', rid: 'p', path: 'code/한 a.py' })
  })
  it('웹 · 메일 주소와 이 쪽 안의 #은 바꾸지 않는다', () => {
    for (const x of ['https://a.b/c.md', '//a.b/c', 'mailto:a@b.c', '#c']) expect(to(x), x).toBeUndefined()
  })
  it('저장소 밖 경로는 열지 않고, 링크가 아닌 글로 그린다', () => {
    for (const x of ['../../../../x.md', '%2e%2e/../../../x.md', '%zz.md']) expect(to(x), x).toBeNull()
    const h = renderObsidian('[밖 $x$](../../../../x.md) [웹](https://example.org)', { href: (x) => { const r = to(x); return r && href(r) } })
    expect(h).toMatch(/<span title="[^"]+">밖 /)
    expect(h.match(/<a /g)).toHaveLength(1)
    expect(h).toContain('<a href="https://example.org">웹</a>')
  })
  it('그린 글의 주소가 바뀌고, 끼워 넣은 블록의 링크는 원래 노트의 폴더에서 센다', () => {
    const link = (x: string, doc = A) => { const r = noteLinkRoute('p', doc, x, [A, B, C]); return r && href(r) }
    expect(renderObsidian('[b](../b-/note.md) [밖](https://example.org)', { href: link })).toContain(`<a href="${href({ page: 'part', rid: 'p', file: B })}">b</a> <a href="https://example.org">`)
    const block: PlacedBlock = { doc: 'docs/x/note.md', note: 'x', n: 0, kind: 'theorem', title: '', body: '[y](../y.md)', refs: [], from: 0, to: 0 } as never
    expect(renderObsidian('![[x#^abcde]]', { href: link, block: () => block })).toContain(`<a href="${href({ page: 'file', rid: 'p', path: 'docs/y.md' })}">y</a>`)
  })
})
