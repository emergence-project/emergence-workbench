import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PillBar, PillOff } from './PillBar'

describe('알약 막대의 못 쓰는 도구 (12/28)', () => {
  it('「댓글」을 옅게 두고 까닭을 툴팁과 이름으로 준다', () => {
    const html = renderToStaticMarkup(<PillBar comment={{ on: false, off: true, count: 0, tip: '추가하면 씁니다', onToggle: () => undefined }} />)
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('data-tip="추가하면 씁니다"')
    expect(html).not.toContain('aria-pressed')
  })
  it('글이 숨어도 이름이 남고, disabled가 아니라 초점이 간다', () => {
    const html = renderToStaticMarkup(<PillOff ui="코멘트 단추" name="기록" tip="추가하면 씁니다">기록</PillOff>)
    expect(html).toContain('aria-label="기록: 추가하면 씁니다"')
    expect(html).not.toMatch(/ disabled/)
  })
})
