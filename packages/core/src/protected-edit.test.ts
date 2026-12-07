import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PROTECTED_LIST_FILE, protectedPaths } from './chat-protected.js'
import { editProtected, okProtectedPath, protectedGroups } from './protected-edit.js'

const md = fs.readFileSync(new URL(`../../../${PROTECTED_LIST_FILE}`, import.meta.url), 'utf8')
const paths = () => protectedGroups(md).map((g) => [...g.paths])

describe('보호 목록 고치기 (할 일 33)', () => {
  it('지금 소개 절을 묶음으로 읽고, 그대로 쓰면 글이 같다', () => {
    expect(paths().flat()).toEqual(protectedPaths(md))
    expect(editProtected(md, paths())).toBe(md)
  })
  it('정본(한국어만)의 그 줄만 바꾸고 다른 줄은 그대로 둔다', () => {
    const g = paths()
    g[1]!.push('test-only/x.md')
    const out = editProtected(md, g)
    expect(out.split('`test-only/x.md`').length - 1).toBe(1)
    const [a, b] = [md.split('\n'), out.split('\n')]
    expect(a.filter((l, i) => l !== b[i])).toHaveLength(1)
    expect(protectedGroups(md).every((x) => x.en === x.ko)).toBe(true)
  })
  it('영어 줄이 있으면 한국어와 함께 바꾼다', () => {
    const both = `${md.trimEnd()}\n<!-- en -->\n${md.replace('- **허락 없이 고치지 않는 것.**', '- **Never changed without permission.**').replace(/: `/g, ' (en): `')}`
    const g = protectedGroups(both).map((x) => [...x.paths])
    expect(protectedGroups(both)[0]!.en).toMatch(/\(en\)$/)
    g[1]!.push('test-only/x.md')
    expect(editProtected(both, g).split('`test-only/x.md`').length - 1).toBe(2)
  })
  it('비운 묶음 · 같은 경로 · 틀린 꼴은 거절한다', () => {
    const g = paths()
    expect(() => editProtected(md, g.map((x, i) => (i ? x : [])))).toThrow()
    expect(() => editProtected(md, g.slice(1))).toThrow()
    expect(() => editProtected(md, g.map((x) => [...x, 'test-only/']))).toThrow()
    expect(() => editProtected(md, g.map((x) => x.filter((p) => p !== 'goals/')))).toThrow(/goals/)
    for (const p of ['/etc/', '../x/', 'a/../b/', 'src', 'a b/', 'a`b/', '~', '~/', 'a//b/', '**/', 'a,b/', 'a<!--/', '@a/']) expect(okProtectedPath(p), p).toBe(false)
    for (const p of ['.github/', 'a/b.ts', '~/.config/x/', 'AGENTS.md']) expect(okProtectedPath(p), p).toBe(true)
  })
})
