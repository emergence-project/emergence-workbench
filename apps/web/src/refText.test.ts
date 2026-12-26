import { describe, expect, it } from 'vitest'
import { calledAgent, parseInline } from '@rw/core'
import { addRefs, agentRefs, readRef, refAt, refLink, refsOf, refString, webRef, type RefItem } from './refText'
import { linkedPath, looksLikeRepoPath } from './repoPaths'

const at = (s: string) => { const caret = s.indexOf('|'); return refAt(s.replace('|', ''), caret) }

describe('@ · [[ 참조', () => {
  it('커서 앞의 @낱말과 [[이름을 찾는다', () => {
    expect(at('@|')).toEqual({ start: 0, end: 1, query: '' })
    expect(at('먼저 @five_c| 읽기')).toEqual({ start: 3, end: 10, query: 'five_c' })
    expect(at('- @notes/five|')).toEqual({ start: 2, end: 13, query: 'notes/five' })
    expect(at('이것은 [[다섯 색 정|')).toEqual({ start: 4, end: 12, query: '다섯 색 정' })
    expect(at('[[다섯|]] 뒤')).toEqual({ start: 0, end: 6, query: '다섯' })
  })
  it('메일 주소 · 닫힌 링크 · 다른 줄은 찾지 않는다', () => {
    for (const s of ['a@b|', '@다섯 색|', '[[다섯]]|', '[[다섯\n|', '글|']) expect(at(s)).toBeNull()
  })
  const note: RefItem = { kind: 'note', key: 'workbench/notes/five/note.md', title: '다섯 색 [정리]' }
  it('고른 것을 글 속 링크로 바꾼다', () => {
    expect(refLink(note, 'r')).toBe('[다섯 색 (정리)](workbench/notes/five/note.md)')
    expect(refLink({ kind: 'concept', key: 'graph/Planar graph (1)', title: '평면 그래프' }, 'r')).toBe('[평면 그래프](#/r/r/c/graph%2FPlanar%20graph%20%281%29)')
    expect(refLink({ kind: 'paper', key: 'heawood1890', title: 'Map colour theorem' })).toBe('[Map colour theorem](#/papers/open/heawood1890)')
    // A top-level file (no folder) cannot be opened as a link, so it stays code
    expect(refLink({ kind: 'file', key: 'README.md', title: 'README.md' })).toBe('`README.md`')
  })
  it('에이전트를 부르는 입력란에서는 @ 뒤에 맞는 에이전트를 찾는다. [[ 뒤와 이름을 다 적은 뒤에는 없다', () => {
    const names = (typed: string) => agentRefs(typed).map((x) => x.title)
    expect(names('@')).toEqual(['@Claude', '@Codex', '@Gemini'])
    expect(names('@C')).toEqual(['@Claude', '@Codex'])
    for (const s of ['@claude', '@다섯', '[[c', '']) expect(names(s)).toEqual([])
    // 고르면 서버가 부른 것으로 읽는 글이 된다
    expect(agentRefs('@').map((x) => calledAgent(`${refLink(x)}이 줄 뜻?`))).toEqual(['claude-code', 'codex', 'gemini'])
  })
  it('빈칸 · 괄호 · %가 든 경로도 링크가 되고, 그린 글이 그 경로로 되돌린다', () => {
    expect(refLink({ kind: 'file', key: 'a b/c.md', title: 'c.md' })).toBe('[c.md](a%20b/c.md)')
    expect(refLink({ kind: 'file', key: 'a/c(1).md', title: 'c(1).md' })).toBe('[c(1).md](a/c%281%29.md)')
    for (const key of ['notes/a.md', 'notes/my note (1).md', 'notes/100%.md']) {
      const [link] = parseInline(refLink({ kind: 'note', key, title: '이름 [1]' }))
      expect(link).toMatchObject({ kind: 'link', text: '이름 (1)' })
      const to = link!.kind === 'link' ? link!.href : ''
      expect(looksLikeRepoPath(to)).toBe(true)
      expect(linkedPath(to)).toBe(key)
    }
  })
  it('참고 자료 한 줄로 적고 다시 읽는다', () => {
    expect(refString(note)).toBe(note.key)
    expect(readRef(note.key)).toEqual({ kind: 'note', key: note.key })
    const concept = refString({ kind: 'concept', key: 'graph/planar', title: '평면 그래프', link: 'planar' })
    expect(concept).toBe('[[planar]]')
    expect(readRef(concept)).toEqual({ kind: 'concept', key: 'planar' })
    expect(readRef(refString({ kind: 'paper', key: 'heawood1890', title: 'x' }))).toEqual({ kind: 'paper', key: 'heawood1890' })
    expect(readRef('scripts/five_color.py')).toEqual({ kind: 'file', key: 'scripts/five_color.py' })
    for (const s of ['old-notes/', 'https://a.b/c.pdf', 'notes/a.md (3절만)', '어제 회의']) expect(readRef(s)).toBeNull()
  })
  it('http · https 주소 하나만 웹 주소로 읽고, 다른 꼴은 글로 둔다', () => {
    for (const s of ['https://arxiv.org/abs/2401.01234', 'http://a.b/c.pdf', 'HTTPS://a.b/c?x=1#y', ' https://a.b/c ']) expect(webRef(s)).toBe(s.trim())
    for (const s of [
      'javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', 'ftp://a.b/c', 'blob:https://a.b/1',
      '//a.b/c', 'a.b/c', 'https://', 'https:///c', 'https://a.b/c 3절만', '읽기 https://a.b/c', 'https://a.b/c\njavascript:alert(1)', 'notes/a.md', '[[planar]]', '',
    ]) expect(webRef(s)).toBeNull()
  })
  it('적던 글도 참고 자료로 치고, 참조를 부르던 글자만 남았으면 버린다', () => {
    expect(refsOf({ list: ['a'], typed: ' b ' })).toEqual(['a', 'b'])
    for (const typed of ['', '@', '[[', 'a']) expect(refsOf({ list: ['a'], typed })).toEqual(['a'])
    expect(addRefs(['a'], 'b\n\n c \na')).toEqual(['a', 'b', 'c'])
  })
})
