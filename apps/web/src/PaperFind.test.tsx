import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PaperFind } from './PaperFind'

describe('논문 찾는 곳 (12/25 시안 papers-find A)', () => {
  const html = renderToStaticMarkup(<PaperFind value="" onChange={() => {}} projects={[]} onSaved={() => {}} />)
  it('찾는 곳은 찾기 칸 안 왼쪽의 고르기 하나이고, 칸 아래 세그먼트 줄은 없다', () => {
    const box = html.slice(html.indexOf('pf-box'), html.indexOf('</label>'))
    expect(box).toMatch(/<select[^>]*data-ui="찾는 곳"/)
    expect(box.indexOf('data-ui="찾는 곳"')).toBeLessThan(box.indexOf('pf-icon'))
    expect(html).not.toContain('segmented')
    expect(html).not.toContain('role="radiogroup"')
    for (const name of ['모두', '라이브러리', 'Google Drive', '인터넷']) expect(box).toContain(`>${name}</option>`)
  })
  it('칸의 빈 곳을 누르면 고르기가 아니라 입력란으로 간다 (label for = 입력란 id)', () => {
    const forId = html.match(/<label[^>]*for="([^"]+)"/)?.[1]
    expect(forId).toBeTruthy()
    expect(html).toMatch(new RegExp(`<input[^>]*id="${forId!.replace(/[:]/g, '\\:')}"[^>]*type="search"`))
  })
})
