import { afterEach, expect, it, vi } from 'vitest'
import { lastRecordSelection, watchPageSelection } from './RecordContext'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('입력칸 안에서 고른 글은 「고른 글」로 남기지 않는다. 화면의 글은 남긴다', () => {
  vi.useFakeTimers()
  class FakeElement { constructor(private inside: string) {} closest(q: string) { return q.split(', ').includes(this.inside) ? this : null } }
  const on: Record<string, (e: unknown) => void> = {}
  const page = new FakeElement('body')
  let active = new FakeElement('input')
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('KeyboardEvent', class {})
  vi.stubGlobal('location', { hash: '#/agent' })
  // 크롬처럼: 입력칸 안의 고름도 글은 나오고 anchorNode는 그 칸의 바깥 요소다
  vi.stubGlobal('window', { getSelection: () => ({ toString: () => '고른 말', anchorNode: page }) })
  vi.stubGlobal('document', { title: '에이전트', get activeElement() { return active }, addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f } })
  watchPageSelection()
  on.mouseup!({}); vi.runAllTimers()
  expect(lastRecordSelection()).toBeNull()
  active = page
  on.mouseup!({}); vi.runAllTimers()
  expect(lastRecordSelection()?.quote).toBe('고른 말')
})
