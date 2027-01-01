import { describe, expect, it } from 'vitest'
import { appAddressOf, appLinkTarget, linksInOrder, markdownHrefs, pathLinkTarget, rewriteNoteLinks } from './note-links.js'

describe('노트 글의 링크 바꾸기 (노트 옮기기 · 제목 바꾸기, 12/28)', () => {
  const swap = (body: string) => rewriteNoteLinks(body, {
    wiki: (l) => (l.name === '옛' ? `[[새${l.section}|${l.alias ?? l.name}]]` : null),
    href: (h) => (h === 'old.md' ? 'new (1).md' : null),
  })
  it('고른 링크만 바꾸고 나머지 글자는 그대로 둔다', () => {
    expect(swap('앞 [[옛]] · [[옛|보이는 글]] · [[다른]]  \n[a](old.md) [b](keep.md)\r\n')).toBe('앞 [[새|옛]] · [[새|보이는 글]] · [[다른]]  \n[a](<new (1).md>) [b](keep.md)\r\n')
  })
  it('코드와 숨긴 메모 안은 건드리지 않는다', () => {
    const kept = '`[[옛]]`\n```md\n[[옛]] [a](old.md)\n```\n<!-- [[옛]] -->\n'
    expect(swap(kept)).toBe(kept)
  })
  it('만든 앱 주소는 다시 같은 곳으로 읽힌다', () => {
    for (const to of [{ kind: 'note', rid: 'p', file: 'workbench/notes/a (1)/note.md' }, { kind: 'concept', id: 'concepts/Kempe chain' }] as const) expect(appLinkTarget(appAddressOf(to))).toEqual(to)
  })
})

describe('노트 글의 링크가 가리키는 것', () => {
  it('[이름](주소)만 읽는다: 그림 · 코드 · 숨긴 메모는 뺀다', () => {
    expect(markdownHrefs('[a](../a/note.md) ![b](b.png) `[c](c.md)` ``x ` [c2](c2.md)`` [d [1]](<d e.md>) [f](f(1).md "제목")\n```md\n[g](g.md)\n```\n~~~\n[g2](g2.md)\n~~~\n<!-- [h](h.md) -->\n[i](#/r/p/k/x)'))
      .toEqual(['../a/note.md', 'd e.md', 'f(1).md', '#/r/p/k/x'])
    expect(markdownHrefs('앞 [a](a.md)\n```\n[b](b.md)')).toEqual(['a.md'])
  })
  it('[[이름]]과 [이름](주소)를 나온 순서로 읽고 그림과 코드 안은 뺀다', () => {
    expect(linksInOrder('[b](b.md) `[[x]]` [[폴더/a.md|가]] ![그림](p.png)\n```\n[[y]]\n```\n![[c]] <!-- [[z]] --> [d](<d 1.md>)')).toEqual([{ href: 'b.md' }, { name: 'a' }, { name: 'c' }, { href: 'd 1.md' }])
  })
  it('앱 주소의 노트 · 작업 · 개념노트', () => {
    expect(appLinkTarget('#/r/p/w/workbench%2Fnotes%2Fa%2Fnote.md?at=x')).toEqual({ kind: 'note', rid: 'p', file: 'workbench/notes/a/note.md' })
    expect(appLinkTarget('#/r/p/k/2026-12-01-x#C-01')).toEqual({ kind: 'task', rid: 'p', task: '2026-12-01-x' })
    expect(appLinkTarget('#/r/p/c/euler')).toEqual({ kind: 'concept', id: 'euler' })
    expect(appLinkTarget('#/library/t/euler#sec')).toEqual({ kind: 'concept', id: 'euler' })
    for (const x of ['#절', '#/r/p', '#/r/p/w', '#/feedback/x', '#/r/%zz/w/a', '../a.md', 'https://a.b/#/r/p/w/a']) expect(appLinkTarget(x), x).toBeUndefined()
  })
  it('상대 경로는 노트의 폴더에서 푼다', () => {
    const notes = ['workbench/notes/b/note.md', 'workbench/topics/t/c/note.md']
    const to = (x: string) => pathLinkTarget('p', 'workbench/notes/a/note.md', x, notes)
    expect(to('../b/note.md#sec')).toEqual({ kind: 'note', rid: 'p', file: notes[0] })
    expect(to('../c/note.md')).toEqual({ kind: 'note', rid: 'p', file: notes[1] })
    expect(to('../../tasks/t.md')).toEqual({ kind: 'task', rid: 'p', task: 't' })
    expect(to('x.py')).toEqual({ kind: 'file', rid: 'p', path: 'workbench/notes/a/x.py' })
    expect(to('../../../../x')).toBeNull()
    expect(to('#/r/p/k/x')).toBeUndefined()
  })
})
