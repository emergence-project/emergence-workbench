import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { PHONE_QUERY } from './phoneLayout'
import { fitKeyboard, watchOffline } from './phoneStart'

const src = import.meta.dirname
const styles = fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))

describe('폰 화면', () => {
  it('스타일의 폰 화면 조건은 화면 코드와 같다: 눕힌 폰에서 한쪽만 폰 화면이 되지 않게', () => {
    const other = styles.flatMap((f) => [...fs.readFileSync(path.join(src, f), 'utf8').matchAll(/@media\s*([^{]*\bmax-width: 600px[^{]*?)\s*\{/g)]
      .map((m) => m[1] ?? '').filter((q) => q !== PHONE_QUERY && !q.includes('min-aspect-ratio')).map((q) => `${f}: ${q}`))
    expect(other).toEqual([])
  })

  it('자판에 맞춰 화면을 줄이는 것은 폰에서만 한다', () => {
    const of = (width: number, height: number) => { const m = { content: 'width=device-width' }; fitKeyboard(m, { width, height }); fitKeyboard(m, { width, height }); return m.content }
    expect(of(390, 844)).toBe('width=device-width, interactive-widget=resizes-content')
    expect(of(844, 390)).toBe('width=device-width, interactive-widget=resizes-content')
    expect(of(744, 1133)).toBe('width=device-width')
  })

  it('다시 잇는 쪽은 다른 기기에서 연 화면에만 둔다', () => {
    const register = vi.fn().mockResolvedValue(undefined)
    for (const host of ['localhost', '127.0.0.1', 'tauri.localhost']) watchOffline(host, { register })
    expect(register).not.toHaveBeenCalled()
    watchOffline('mac.tail0000.ts.net', { register })
    expect(register).toHaveBeenCalledWith('/offline-worker.js')
  })
})
