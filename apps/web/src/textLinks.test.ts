import { describe, expect, it } from 'vitest'
import { textLinks } from './textLinks'

describe('textLinks', () => {
  it('splits addresses out of text', () => {
    expect(textLinks('시안: https://claude.ai/artifact/ML85 「3. 자리」')).toEqual([
      { kind: 'text', text: '시안: ' },
      { kind: 'url', text: 'https://claude.ai/artifact/ML85' },
      { kind: 'text', text: ' 「3. 자리」' },
    ])
  })
  it('leaves trailing punctuation and unmatched brackets outside', () => {
    expect(textLinks('(https://github.com/a/b/pull/3).')).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'url', text: 'https://github.com/a/b/pull/3' },
      { kind: 'text', text: ').' },
    ])
    expect(textLinks('https://en.wikipedia.org/wiki/A_(b)')[0]).toEqual({ kind: 'url', text: 'https://en.wikipedia.org/wiki/A_(b)' })
  })
  it('keeps only the closing brackets the address itself opened', () => {
    // An old DOI with brackets, written inside brackets: the outer one is not part of the id
    expect(textLinks('(https://doi.org/10.1016/0012-365X(93)90340-Y)')).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'url', text: 'https://doi.org/10.1016/0012-365X(93)90340-Y' },
      { kind: 'text', text: ')' },
    ])
    expect(textLinks('(https://en.wikipedia.org/wiki/A_(b)).')[1]).toEqual({ kind: 'url', text: 'https://en.wikipedia.org/wiki/A_(b)' })
    expect(textLinks('[https://example.com/a[1]]')[1]).toEqual({ kind: 'url', text: 'https://example.com/a[1]' })
    expect(textLinks('https://doi.org/10.1016/0012-365X(93)90340-Y.')[0]).toEqual({ kind: 'url', text: 'https://doi.org/10.1016/0012-365X(93)90340-Y' })
  })
  it('leaves a Korean particle glued to the address outside', () => {
    expect(textLinks('https://example.com/mockups/a1B2를 보세요')).toEqual([
      { kind: 'url', text: 'https://example.com/mockups/a1B2' },
      { kind: 'text', text: '를 보세요' },
    ])
    expect(textLinks('(https://example.com/pull/3)입니다.')).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'url', text: 'https://example.com/pull/3' },
      { kind: 'text', text: ')입니다.' },
    ])
    // 한글 경로는 주소의 것
    expect(textLinks('https://ko.wikipedia.org/wiki/한글')).toEqual([{ kind: 'url', text: 'https://ko.wikipedia.org/wiki/한글' }])
  })
  it('keeps plain text whole', () => {
    expect(textLinks('주소 없음')).toEqual([{ kind: 'text', text: '주소 없음' }])
    expect(textLinks('https:// 만')).toEqual([{ kind: 'text', text: 'https:// 만' }])
  })
})
