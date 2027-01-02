// 노트 본문의 상대 경로 링크 (12/28 피드백 02:22): 노트의 폴더에서 풀어 그 노트 · 작업 · 파일의 화면으로
import { describe, expect, it } from 'vitest'
import type { PlacedBlock } from '@rw/core'
import { noteLinkRoute, taskLinkRoute } from './noteLinks'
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

describe('작업 글의 링크가 여는 화면 (2027-01-02: 보고의 `../notes/…` 링크가 「저장소 안의 파일 경로가 아닙니다」를 열었다)', () => {
  const T = 'workbench/tasks/2027-01-02-x.md'
  const open = (link: string) => taskLinkRoute('p', T, link, [A, B, C])
  it('작업 파일에서 센 노트 경로는 노트 화면으로, 절(#)은 떼고, 주제 폴더로 옮긴 노트도 찾는다', () => {
    expect(open('../notes/a/note.md')).toEqual({ page: 'part', rid: 'p', file: A })
    expect(open('../notes/a/note.md#절')).toEqual({ page: 'part', rid: 'p', file: A })
    expect(open('../notes/c/note.md')).toEqual({ page: 'part', rid: 'p', file: C })
  })
  it('입력란의 @가 넣는 맨 위에서 센 경로도 같은 노트 · 작업 · 파일로 간다', () => {
    expect(open('workbench/notes/a/note.md')).toEqual({ page: 'part', rid: 'p', file: A })
    expect(open('workbench/tasks/2026-12-01-y.md')).toEqual({ page: 'task', rid: 'p', task: '2026-12-01-y' })
    expect(open('./scripts/five_color.py')).toEqual({ page: 'file', rid: 'p', path: 'scripts/five_color.py' })
  })
  it('같은 폴더의 다른 작업은 작업 문서로 간다', () => {
    expect(open('2026-12-01-y.md')).toEqual({ page: 'task', rid: 'p', task: '2026-12-01-y' })
  })
  it('없는 노트의 경로는 작업 파일에서 센 그 파일을 파일 탭으로 연다', () => {
    expect(open('../notes/z/note.md')).toEqual({ page: 'file', rid: 'p', path: 'workbench/notes/z/note.md' })
  })
  it('저장소 밖을 가리키는 경로는 지금처럼 파일 탭이 까닭을 말한다', () => {
    expect(open('../../../x/y.md')).toEqual({ page: 'file', rid: 'p', path: '../../../x/y.md' })
  })
  it('웹 주소와 앱 주소(#/…)는 브라우저에 맡긴다', () => {
    for (const x of ['https://a.b/c.md', 'mailto:a@b.c', '#/r/p/k/near', '#절']) expect(open(x), x).toBeUndefined()
  })
})
