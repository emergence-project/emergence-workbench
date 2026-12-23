import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { filePicture } from './chatOpen'

const go = vi.hoisted(() => vi.fn())
vi.mock('./router', async (orig) => ({ ...(await orig<typeof import('./router')>()), go }))

const { openRef, RefPeek } = await import('./RefsField')
const peek = (text: string) => renderToStaticMarkup(createElement(RefPeek, { text, rid: 'r' }))

describe('참고 자료 칩의 「열기」', () => {
  beforeEach(() => go.mockClear())
  const el = {} as HTMLElement
  it('대화 안에서는 노트 · 파일을 대화를 옆에 둔 채 연다 (글 속 경로와 같은 길)', () => {
    const open = vi.fn()
    for (const path of ['scripts/five_color.py', 'workbench/notes/five/note.md']) {
      openRef(path, 'r', { open, el })
      expect(open).toHaveBeenLastCalledWith(filePicture('r', path), el)
    }
    expect(go).not.toHaveBeenCalled()
  })
  it('대화 밖에서는 파일 탭으로 연다', () => {
    openRef('scripts/five_color.py', 'r')
    expect(go).toHaveBeenCalledWith({ page: 'file', rid: 'r', path: 'scripts/five_color.py' })
  })
  it('문헌은 대화 안에서도 문헌 화면으로 가고, 아는 꼴이 아닌 글은 아무것도 열지 않는다', () => {
    const open = vi.fn()
    openRef('[@heawood1890]', 'r', { open, el })
    expect(go).toHaveBeenCalledWith({ page: 'shelf', open: 'heawood1890' })
    openRef('어제 회의', 'r', { open, el })
    expect(open).not.toHaveBeenCalled()
    expect(go).toHaveBeenCalledTimes(1)
  })
})

describe('참고 자료 칩을 펼친 줄의 웹 주소', () => {
  it('http · https 주소는 새 창으로 여는 링크가 있다', () => {
    for (const url of ['https://arxiv.org/abs/2401.01234', 'http://a.b/c.pdf']) {
      const h = peek(url)
      expect(h).toContain(`href="${url}"`)
      expect(h).toContain('target="_blank"')
      expect(h).toMatch(/rel="noreferrer noopener"/)
      expect(h).toContain('ext-link')
    }
  })
  it('다른 꼴의 주소와 글은 링크가 되지 않는다', () => {
    for (const text of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://a.b/c', 'https://a.b/c 3절만', '어제 회의']) {
      const h = peek(text)
      expect(h).not.toContain('<a')
      expect(h).not.toContain('href=')
    }
  })
  it('앱이 아는 참고 자료는 전처럼 「열기 ›」 단추다', () => {
    const h = peek('scripts/five_color.py')
    expect(h).toContain('열기 ›')
    expect(h).not.toContain('href=')
  })
})
