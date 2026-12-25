import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PROTECTED_LIST_FILE, protectedPaths } from './chat-protected.js'
import { denyWritePaths, editProtected, FIXED_PROTECTED, okProtectedLabel, okProtectedPath, protectedGroups } from './protected-edit.js'

const md = fs.readFileSync(new URL(`../../../${PROTECTED_LIST_FILE}`, import.meta.url), 'utf8')
const paths = () => protectedGroups(md).map((g) => [...g.paths])

describe('보호 목록 고치기 (할 일 33)', () => {
  it('지금 소개 절을 묶음으로 읽고, 그대로 쓰면 글이 같다', () => {
    expect(paths().flat()).toEqual(protectedPaths(md))
    expect(editProtected(md, paths())).toBe(md)
  })
  it('정본(영어만, 12/12)의 그 줄만 바꾸고 다른 줄은 그대로 둔다', () => {
    const g = paths()
    g[1]!.push('test-only/x.md')
    const out = editProtected(md, g)
    expect(out.split('`test-only/x.md`').length - 1).toBe(1)
    const [a, b] = [md.split('\n'), out.split('\n')]
    expect(a.filter((l, i) => l !== b[i])).toHaveLength(1)
    expect(protectedGroups(md).every((x) => x.en === x.ko)).toBe(true)
  })
  it('영어 줄이 있으면 한국어와 함께 바꾼다', () => {
    // 정본은 영어뿐이다(12/12): 한국어 머리줄 · 설명을 앞에 붙인 소개 절 꼴(한국어 위, <!-- en --> 아래 영어)을 만든다
    const ko = md.replace('- **Never changed without permission.**', '- **허락 없이 고치지 않는 것.**').replace(/: `/g, ' (ko): `')
    const both = `${ko.trimEnd()}\n<!-- en -->\n${md.replace(/: `/g, ' (en): `')}`
    const g = protectedGroups(both).map((x) => [...x.paths])
    expect(protectedGroups(both)[0]!.ko).toMatch(/\(ko\)$/)
    expect(protectedGroups(both)[0]!.en).toMatch(/\(en\)$/)
    g[1]!.push('test-only/x.md')
    expect(editProtected(both, g).split('`test-only/x.md`').length - 1).toBe(2)
  })
  it('묶음 설명을 고치면 그 줄의 설명만 바뀌고, 영어 줄 설명은 그대로 둔다 (12/8)', () => {
    const labels = protectedGroups(md).map((g) => g.ko)
    labels[1] = '목표와 지침 파일'
    const out = editProtected(md, paths(), labels)
    expect(protectedGroups(out).map((g) => g.ko)).toEqual(labels)
    expect(protectedPaths(out)).toEqual(protectedPaths(md))
    expect(md.split('\n').filter((l, i) => l !== out.split('\n')[i])).toHaveLength(1)
    expect(editProtected(md, paths(), protectedGroups(md).map((g) => g.ko))).toBe(md)
    for (const l of ['', ' 앞 공백', 'a: b', 'a`b', '한\n줄', 'x'.repeat(121)]) expect(okProtectedLabel(l), l).toBe(false)
    expect(() => editProtected(md, paths(), labels.map((l, i) => (i ? l : 'a: b')))).toThrow(/설명/)
    expect(() => editProtected(md, paths(), labels.slice(1))).toThrow(/설명/)
  })
  it('양식의 자물쇠는 글마다 끌 수 있다: 빼지 못하는 목록에 없다 (12/25 사용자 결정)', () => {
    expect(FIXED_PROTECTED.filter((p) => p.startsWith('.agents/forms'))).toEqual([])
    const out = editProtected(md, paths().map((g) => g.filter((p) => p !== '.agents/forms/answer.md')))
    expect(protectedPaths(out)).toEqual(protectedPaths(md).filter((p) => p !== '.agents/forms/answer.md'))
  })
  it('셸 쓰기 막기는 고친 목록을 따르고, 목록에서 만들지 않은 줄은 둔다', () => {
    expect(denyWritePaths(['a/', 'c.md'], ['a/', 'b.md'], ['a/', 'b.md', 'mine/'])).toEqual(['a', 'c.md', 'mine/'])
  })
  it('비운 묶음 · 같은 경로 · 틀린 꼴은 거절한다', () => {
    const g = paths()
    expect(() => editProtected(md, g.map((x, i) => (i ? x : [])))).toThrow()
    expect(() => editProtected(md, g.slice(1))).toThrow()
    expect(() => editProtected(md, g.map((x) => [...x, 'test-only/']))).toThrow()
    expect(() => editProtected(md, g.map((x) => x.filter((p) => p !== '.agents/goals/')))).toThrow(/goals/)
    for (const p of ['/etc/', '../x/', 'a/../b/', 'src', 'a b/', 'a`b/', '~', '~/', 'a//b/', '**/', 'a,b/', 'a<!--/', '@a/']) expect(okProtectedPath(p), p).toBe(false)
    for (const p of ['.github/', 'a/b.ts', '~/.config/x/', 'AGENTS.md']) expect(okProtectedPath(p), p).toBe(true)
  })
})
