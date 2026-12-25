// 노트 속 파일 칩과 커밋 링크 (12/23 시안 note-links-8): 무엇을 찾나 · 이름 줄이기 · 없는 것은 코드 그대로 · 누르면 어디로
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { RepoFile } from './api'
import { fileChipClass, FileIcon, fileLabel } from './fileIcons'
import { FileLabel, textPaths, TextPathsContext } from './repoPaths'
import { filePressed, noteRefCandidates, noteRefHtml, type NoteRefs } from './noteRefs'
import { renderNote } from './noteRender'

const here = (path: string, over: Partial<RepoFile> = {}): [string, RepoFile] => [path, { asked: path, path, status: 'here', kind: 'text', ...over }]
const WEB = 'https://github.com/example/sample'
const refs: NoteRefs = {
  files: new Map([here('code/lattice.jl'), here('docs/plan/README.md'), here('docs/report/README.md'), here('old/a.csv', { path: 'new/a.csv', status: 'moved' }), here('gone/x.md', { status: 'missing' })]),
  commits: { web: WEB, shas: ['b74b190'] },
}
const draw = (text: string) => renderNote(text, { code: (c) => noteRefHtml(c, refs) })

describe('파일 칩의 이름', () => {
  it('파일 이름만, 긴 이름은 앞 24자와 …로 줄이고 확장자는 남긴다', () => {
    expect(fileLabel('code/src/lattice.jl')).toBe('lattice.jl')
    expect(fileLabel(`docs/${'a'.repeat(26)}.md`)).toBe(`${'a'.repeat(26)}.md`)
    expect(fileLabel(`docs/${'a'.repeat(27)}.md`)).toBe(`${'a'.repeat(24)}….md`)
    // 줄이면 둘이 같아지는 이름은 줄이지 않는다
    const long = ['1', '2'].map((n) => `docs/${'a'.repeat(30)}${n}.md`)
    expect(fileLabel(long[0]!, long)).toBe(`${'a'.repeat(30)}1.md`)
  })
  it('이름이 같은 다른 파일이 있으면 갈릴 때까지 위 폴더를 붙인다', () => {
    const all = ['docs/plan/README.md', 'docs/report/README.md']
    expect(all.map((p) => fileLabel(p, all))).toEqual(['plan/README.md', 'report/README.md'])
    expect(fileLabel('a/x/n.md', ['a/x/n.md', 'b/x/n.md'])).toBe('a/x/n.md')
    // 절대 경로와 저장소 경로로 적은 같은 파일
    expect(fileLabel('src/n.md', ['src/n.md', '/home/me/repo/src/n.md'])).toBe('n.md')
  })
  it('대화 글: 경로인 이름만 줄이고 줄 번호와 사람이 붙인 이름은 남긴다', () => {
    const show = (text: string, name?: string) => renderToStaticMarkup(<TextPathsContext.Provider value={textPaths('`a/x/n.md`와 b/x/n.md를 본다')}><FileLabel text={text}>{name}</FileLabel></TextPathsContext.Provider>)
    expect(show('apps/web/m.tsx:12')).toBe('m.tsx:12')
    expect(show('a/x/n.md')).toBe('a/x/n.md')
    expect(show('계획서')).toBe('계획서')
    expect(show('계획서', '그린 이름')).toBe('그린 이름')
    expect(show('README.md')).toBe('README.md')
    expect(textPaths('`a/x/n.md`와 b/x/m.md를 https://e.org/x.md (c/d.ts:12)')).toEqual(['a/x/n.md', 'b/x/m.md', 'c/d.ts'])
  })
  it('기호 색은 쓰임마다 하나, 파일 목록의 기호는 색 class가 없다', () => {
    const role = (names: string[]) => [...new Set(names.map((n) => fileChipClass(`a/${n}`)))]
    expect(role(['a.jl', 'b.lean', 'c.yaml'])).toEqual(['link-chip lc-file fk-code'])
    expect(role(['a.md', 'b.tex', 'c.pdf'])).toEqual(['link-chip lc-file fk-doc'])
    expect(role(['a.csv', 'b.png'])).toEqual(['link-chip lc-file fk-result'])
    expect(role(['a.zip'])).toEqual(['link-chip lc-file fk-other'])
    expect(renderToStaticMarkup(<FileIcon name="a.jl" />)).toMatch(/^<span class="fv-ic" aria-hidden="true"><svg/)
  })
})

describe('노트에서 찾을 것', () => {
  it('코드 글씨 하나가 통째로 경로나 7자 이상 커밋 번호인 것만', () => {
    const found = noteRefCandidates('`code/a.jl` `./code/b.jl:12` `b74b190` `abc123` `README.md` `code/src` `python code/c.py` code/d.jl `foo()`\n\n```\n`code/e.jl`\n```\n`../../out/f.csv`')
    expect(found).toEqual({ paths: ['code/a.jl', 'code/b.jl'], shas: ['b74b190'] })
  })
})

describe('노트 읽기 화면', () => {
  it('있는 파일은 이름 칩, 전체 경로는 툴팁과 원문 표시에', () => {
    const html = draw('앞 `code/lattice.jl:40` 뒤')
    expect(html).toContain('class="ob-file memo-path link-chip lc-file fk-code" role="link" tabindex="0" data-path="code/lattice.jl" data-source="code/lattice.jl:40" title="code/lattice.jl · ')
    expect(html).toContain('\u2060lattice.jl:40</span>')
    expect(html).not.toContain('<code>')
    expect(draw('`docs/plan/README.md` `docs/report/README.md`')).toMatch(/plan\/README\.md<\/span>.*report\/README\.md<\/span>/)
    expect(draw('`old/a.csv`')).toMatch(/a\.csv<\/span><span class="memo-path-note">/)
  })
  it('있는 커밋은 GitHub 링크', () => {
    expect(draw('`b74b190`')).toContain(`<a class="a ext-link" href="${WEB}/commit/b74b190" target="_blank"`)
  })
  it('없는 경로 · 커밋, 코드 블록, 링크 이름 속, 옵션이 없는 화면은 코드 그대로', () => {
    for (const s of ['gone/x.md', 'never/y.md', 'deadbeef']) expect(draw(`\`${s}\``)).toContain(`<code>${s}</code>`)
    expect(draw('```\ncode/lattice.jl\n```')).not.toContain('ob-file')
    expect(draw('[`code/lattice.jl`](https://example.org)')).toContain('<code>code/lattice.jl</code>')
    expect(renderNote('`code/lattice.jl`', {})).toContain('<code>code/lattice.jl</code>')
  })
  it('누르거나 Enter면 그 파일의 경로', () => {
    // 화면 없이 도는 시험이라 누른 것을 흉내 낸다. 진짜 누르기는 브라우저로 본다
    class Pressed extends EventTarget { closest(s: string) { return s === '.ob-file' ? { getAttribute: (n: string) => (n === 'data-path' ? 'code/lattice.jl' : null) } : null } }
    vi.stubGlobal('Element', Pressed)
    const target = new Pressed()
    expect(filePressed({ target })).toBe('code/lattice.jl')
    expect(filePressed({ target, key: 'Enter' })).toBe('code/lattice.jl')
    expect(filePressed({ target, key: 'a' })).toBeNull()
    expect(filePressed({ target: new EventTarget() })).toBeNull()
    vi.unstubAllGlobals()
  })
})
