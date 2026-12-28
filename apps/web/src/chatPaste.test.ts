import { describe, expect, it } from 'vitest'
import { pastedText } from './chatPaste'

// 실제로 복사해 붙이는 차례는 브라우저 검사가 본다: scripts/shots/chat-links.mjs
const BASE = 'http://127.0.0.1:5174/#/home'
const paste = (plain: string, links: { name: string; to: string }[] = []) => pastedText(plain, links, (r) => (r.page === 'outputs' ? '작업물' : undefined), BASE)
const link = { name: '작업물', to: '#/r/demo/outputs' }

describe('pasting a copied in-app link into the agent input', () => {
  it('keeps the address of a link copied alone', () => {
    expect(paste('\u2060작업물', [link])).toBe('[작업물](#/r/demo/outputs)')
    expect(paste('작업물\n', [link])).toBe('[작업물](#/r/demo/outputs)')
  })

  it('changes the link in a sentence, not the same plain word before it', () => {
    expect(paste('작업물은 \u2060작업물에 있고 \u2060기록도 보세요', [link, { name: '기록', to: '#/r/demo/records' }]))
      .toBe('작업물은 [작업물](#/r/demo/outputs)에 있고 [기록](#/r/demo/records)도 보세요')
  })

  it('names a copied address of this app and leaves other addresses alone', () => {
    expect(paste('http://127.0.0.1:5174/#/r/demo/outputs')).toBe('[작업물](#/r/demo/outputs)')
    expect(paste('https://example.org/#/r/demo/outputs')).toBe('https://example.org/#/r/demo/outputs')
    expect(paste('보통 글 https://example.org')).toBe('보통 글 https://example.org')
  })

  it('names a copied address by the title copied with it, not by an address used as the name', () => {
    const url = 'http://127.0.0.1:5174/#/r/demo/outputs'
    expect(paste(url, [{ name: '메뉴 잘림 수정', to: link.to }])).toBe('[메뉴 잘림 수정](#/r/demo/outputs)')
    expect(paste(url, [{ name: url, to: link.to }])).toBe('[작업물](#/r/demo/outputs)')
  })

  it('drops the invisible joiner and keeps the markdown whole', () => {
    expect(paste('\u2060a.md')).toBe('a.md')
    expect(paste('\u2060그림 [1]', [{ name: '그림 [1]', to: '#/r/demo/f/a(1).png' }])).toBe('[그림 1](#/r/demo/f/a%281%29.png)')
  })
})
