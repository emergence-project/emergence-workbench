// 설정 › 작업물 (명세 163): 형식의 묶음마다 여는 곳
import { DEFAULT_UI, OPEN_GROUP_KEYS, type UiSettings } from '@rw/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OutputFormatSettings } from './OutputFormatSettings'

const html = (ua: string, ui: Partial<UiSettings> = {}) => {
  vi.stubGlobal('navigator', { userAgent: ua })
  return renderToStaticMarkup(<OutputFormatSettings ui={{ ...DEFAULT_UI, ...ui }} onChange={() => {}} />)
}
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
afterEach(() => vi.unstubAllGlobals())

describe('작업물 여는 곳', () => {
  it('묶음마다 둘 가운데 고르고, 처음 값은 모두 「앱에서 열기」다', () => {
    const s = html(MAC)
    expect(s.match(/role="radiogroup"/g)).toHaveLength(OPEN_GROUP_KEYS.length)
    expect(s.match(/aria-checked="true"[^>]*>앱에서 열기/g)).toHaveLength(OPEN_GROUP_KEYS.length)
    expect(s).toContain('표 · csv, tsv'); expect(s).not.toContain('PDF · pdf')
  })
  it('고른 값을 보이고, 코드와 나머지는 고르지 않는다', () => {
    const s = html(MAC, { openTable: 'system' })
    expect(s.match(/aria-checked="true"[^>]*>다른 앱으로 열기/g)).toHaveLength(1)
    expect(s).toContain('코드와 기록 · py, js, ts, log'); expect(s).toContain('나머지 · xlsx')
  })
  it('다른 앱을 열 수 없는 기기에서는 고르는 단추가 없다', () => {
    for (const ua of ['Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)']) expect(html(ua)).not.toContain('role="radio"')
  })
})
