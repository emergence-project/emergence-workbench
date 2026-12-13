// 논문 PDF 본문 읽기 (명세 87 PR 2, read_paper_text): 쪽 머리 · 쪽 범위 · 6만 자 끊기 · PDF가 없는 키의 까닭
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pagesText } from './paperText.js'
import { pdfPages } from './pdfText.js'
import { app, useSampleApp } from './testkit.js'

useSampleApp()

describe('paper text', () => {
  it('쪽 머리와 함께 고른 쪽만 돌려준다', () => {
    const r = pagesText('k', ['first', 'second', 'third'], 2, 3)
    expect(r).toEqual({ key: 'k', pages: 3, from: 2, to: 3, text: '[page 2]\nsecond\n\n[page 3]\nthird' })
    // 범위를 넘는 쪽은 끝 쪽으로 줄인다
    expect(pagesText('k', ['a', 'b'], 5).from).toBe(2)
  })

  it('한도를 넘으면 앞 쪽에서 끊고 next로 이어 읽을 쪽을 알린다. 한 쪽이 한도를 넘으면 그 쪽을 자른다', () => {
    const pages = ['x'.repeat(40), 'y'.repeat(40), 'z'.repeat(40)]
    const r = pagesText('k', pages, 1, 3, 100)
    expect(r.to).toBe(2)
    expect(r.next).toBe(3)
    expect(r.text.length).toBeLessThanOrEqual(100)
    const one = pagesText('k', ['w'.repeat(500), 'v'], 1, 2, 100)
    expect(one).toMatchObject({ from: 1, to: 1, next: 2 })
    expect(one.text).toContain('(page 1 cut)')
  })

  it('글이 없는 PDF는 까닭을 알린다', () => {
    expect(() => pagesText('k', [])).toThrow(/No text|글을 뽑지/)
  })

  it('실제 PDF에서 쪽마다 글을 뽑는다', async () => {
    const pages = await pdfPages(path.join(import.meta.dirname, '../../../fixtures/sandbox-papers/pdf/readerGraph2010.pdf'))
    expect(pages.length).toBeGreaterThan(0)
    expect(pages.join(' ').trim().length).toBeGreaterThan(0)
  })

  it('라이브러리에 없거나 PDF가 없는 키는 404와 까닭을 돌려준다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/papers/noSuchKey2099/text' })
    expect(r.statusCode).toBe(404)
    expect(r.json().error).toMatch(/noSuchKey2099|No such paper|논문이 없습니다/)
  })
})
