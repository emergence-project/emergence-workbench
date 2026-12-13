// 새 tikz 그림 틀과 원본 수정 단추 (명세 92 PR 2)
import { describe, expect, it } from 'vitest'
import { canEditSource, tikzFileName, tikzTemplate } from './FigureSourceEdit'

describe('새 tikz 그림', () => {
  it('틀은 맨 위에 이름 붙인 값(모양 · 색 · 간격)과 tikzpicture 하나, \\documentclass 없이', () => {
    const s = tikzTemplate()
    expect(s.indexOf('\\tikzset{')).toBeLessThan(s.indexOf('\\begin{tikzpicture}'))
    expect(s).toContain('\\colorlet{main}')
    expect(s).toContain('\\def\\gap')
    expect(s.match(/\\begin\{tikzpicture\}/g)).toHaveLength(1)
    expect(s).not.toContain('\\documentclass')
  })
  it('파일 이름은 적은 이름 + .tikz, 경로 글자는 바꾼다', () => {
    expect(tikzFileName(' 흐름도 ')).toBe('흐름도.tikz')
    expect(tikzFileName('a/b.tikz')).toBe('a-b.tikz')
  })
  it('원본 수정은 tikz · svg만 앱 안에서', () => {
    expect(canEditSource({ kind: 'tikz' })).toBe(true)
    expect(canEditSource({ kind: 'svg' })).toBe(true)
    expect(canEditSource({ kind: 'png' })).toBe(false)
  })
})
