import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AskTextDialog, closeOnNavigate } from './askText'

it('주소가 연 때와 달라지면 창을 닫고, 막 바꾼 주소의 늦은 hashchange에는 닫지 않는다', () => {
  const win = new EventTarget(), close = vi.fn()
  let hash = '#/library'
  const off = closeOnNavigate(() => hash, close, win)
  win.dispatchEvent(new Event('hashchange'))
  expect(close).not.toHaveBeenCalled()
  hash = '#/papers'
  win.dispatchEvent(new Event('hashchange'))
  expect(close).toHaveBeenCalledTimes(1)
  off()
  win.dispatchEvent(new Event('hashchange'))
  expect(close).toHaveBeenCalledTimes(1)
})

it('빈칸이면 확인 버튼을 끄고, 비워도 되는 글은 켠다', () => {
  // Dialog는 연 곳의 초점을 처음 그릴 때 읽는다
  vi.stubGlobal('document', { activeElement: null })
  const html = (p: { optional?: boolean; initial?: string }) => renderToStaticMarkup(<AskTextDialog p={{ title: '새 주제', ...p }} done={() => {}} />)
  expect(html({})).toContain('disabled=""')
  expect(html({ initial: '  ' })).toContain('disabled=""')
  expect(html({ initial: '첫 주제' })).not.toContain('disabled=""')
  expect(html({ optional: true })).not.toContain('disabled=""')
  vi.unstubAllGlobals()
})
