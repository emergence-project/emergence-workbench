import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { notEnglish, titlesInEnglish } from './conceptTitles.js'

describe('영어가 아닌 제목', () => {
  it('한글 · 한자 · 가나 · 키릴 글자가 든 제목만 짚는다', () => {
    for (const s of ['오일러 지표', 'Euler characteristic (오일러 지표)', '群論', 'カオス', 'Группа']) expect(notEnglish(s), s).toBe(true)
    for (const s of ['Euler characteristic', 'Rényi entropy', 'Schrödinger equation', 'σ-algebra', '$\\phi^4$ theory', 'ℤ₂ ℵ₀ – 1/N', '']) expect(notEnglish(s), s).toBe(false)
  })

  it('앱의 기본 규칙은 「정의는 한 곳에만」과 「출처」뿐이고 제목의 언어를 정하지 않는다 (명세 136)', () => {
    const template = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/shared-library/README.md')
    const text = fs.readFileSync(template, 'utf8')
    const rules = text.slice(text.indexOf('## concepts/'), text.indexOf('## preamble/'))
    expect(rules.match(/^- /gm)).toHaveLength(2)
    expect(rules).toContain('- 정의는 한 곳에만 씁니다.')
    expect(rules).toContain('- 출처를 적습니다.')
    expect(titlesInEnglish(rules)).toBe(false)
  })

  it.each([
    '제목은 영어로 쓰고 한글 이름은 별칭에 둡니다.', '- 제목(`title`)은 영어로 씁니다. 한글 이름은 별칭에 둡니다.', 'Write titles in English, Korean names go in aliases.',
  ])('영어로 정함: %s', (rules) => { expect(titlesInEnglish(rules)).toBe(true) })

  it.each([
    '', '정의는 한 곳에만 씁니다.', '제목은 짧게 씁니다. 본문은 한국어로 씁니다.', '제목은 짧게 쓰고 한글 이름은 별칭에 둡니다.', '절 제목은 영어로 씁니다.', 'Section titles in English.',
  ])('정하지 않음: %s', (rules) => { expect(titlesInEnglish(rules)).toBe(false) })

  it.each([
    '제목은 한국어로 씁니다. 영어 이름은 별칭입니다.', '- 제목(`title`)은 한글로 씁니다.', '제목은 영어나 한국어로 씁니다.', '제목은 원문 언어로 씁니다.',
    'Titles are in Korean.', 'Write titles in English or Korean.', 'Titles may use any language.',
  ])('다른 언어를 정함: %s', (rules) => { expect(titlesInEnglish(rules)).toBe(false) })
})
