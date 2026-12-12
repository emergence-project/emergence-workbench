// 새 workbench의 preamble.tex: kotex와 한글 글꼴은 화면 말이 한국어일 때만 (12/12 공개 준비 5번)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { withLang } from './i18n.js'
import { defaultPreamble, Workbench } from './workbench.js'

const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('defaultPreamble', () => {
  it('한국어면 kotex와 한글 글꼴을 넣는다', () => {
    const p = defaultPreamble('ko')
    expect(p).toContain('\\usepackage{kotex}')
    expect(p).toContain('\\setmainhangulfont')
  })

  it('영어면 kotex를 부르지 않고, 더하는 방법만 주석으로 적는다', () => {
    const p = defaultPreamble('en')
    const lines = p.split('\n').filter((l) => !l.startsWith('%'))
    expect(lines.join('\n')).not.toMatch(/kotex|hangul/)
    expect(p).toMatch(/^% For Korean text, add \\usepackage\{kotex\}/m)
    expect(p).toContain('\\usepackage{amsmath,amssymb}')
  })

  it('scaffold는 화면 말을 따른다 (서식을 고르지 않았을 때)', () => {
    const prev = process.env.RW_LANG
    delete process.env.RW_LANG
    try {
      for (const lang of ['ko', 'en'] as const) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), `rw-pre-${lang}-`))
        dirs.push(root)
        withLang(lang, () => Workbench.scaffold(root, { title: 't' }))
        const tex = fs.readFileSync(path.join(root, 'preamble.tex'), 'utf8')
        expect(/^\\usepackage\{kotex\}/m.test(tex)).toBe(lang === 'ko')
      }
    } finally {
      process.env.RW_LANG = prev
    }
  })
})
