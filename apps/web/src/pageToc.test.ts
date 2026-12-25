import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')

describe('the outline of a list screen (pageToc.tsx)', () => {
  // 지식 첫 화면의 목차에 카드 미리보기 안의 절 제목(「성질」 「예」)이 섞였다
  it('leaves out the headings drawn inside a card preview', () => {
    expect(read('pageToc.tsx')).toMatch(/const SKIP = '[^\n]*\[data-toc-off\]/)
    expect(read('DocCard.tsx')).toMatch(/className="doc-pv doc"[^>]*data-toc-off/)
  })
})
