import fs from 'node:fs'
import path from 'node:path'
import { expect, it, vi } from 'vitest'

const SRC = path.dirname(new URL(import.meta.url).pathname)
const resolve = (dir: string, spec: string) => ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((e) => path.resolve(dir, spec) + e).find((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile())

/** main.tsx에서 바로 import(동적 import 말고)로 닿는 파일 → 그 파일을 부른 파일 */
function firstBundle(): Map<string, string> {
  const main = path.join(SRC, 'main.tsx')
  const from = new Map([[main, '']])
  for (const file of from.keys()) {
    if (!/\.tsx?$/.test(file)) continue
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'"]*?from\s+)?['"](\.[^'"]+)['"]/gm)) {
      const to = resolve(path.dirname(file), m[1]!)
      if (to && !from.has(to)) from.set(to, file)
    }
  }
  return from
}

it('첫 묶음은 소개와 규칙의 글을 담지 않는다 (aboutLazy.ts로 받는다)', () => {
  const from = firstBundle()
  expect(from.size).toBeGreaterThan(200)
  const heavy = ['about/md.tsx', 'about/pages.ts', 'aboutContent.tsx', 'aboutSearch.ts', 'docsScreens.ts'].map((f) => path.join(SRC, f))
  for (const f of heavy) expect(fs.existsSync(f), f).toBe(true)
  expect(heavy.filter((f) => from.has(f)).map((f) => `${path.relative(SRC, f)} ← ${path.relative(SRC, from.get(f)!)}`)).toEqual([])
})

it('영어 화면에서 표에 없는 이름이 보이면 소개 글을 한 번만 부른다 (이름이 먼저 보였어도)', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined })
  vi.resetModules()
  vi.doMock('./i18n', async (orig) => ({ ...(await orig<object>()), lang: 'en' }))
  const { onUnknownName, uiName, addUiNames } = await import('./uiNames')
  expect(uiName('표에 없는 절 제목')).toBe('표에 없는 절 제목')
  const ask = vi.fn(() => addUiNames({ '표에 없는 절 제목': 'A section' }))
  onUnknownName(ask)
  expect(ask).toHaveBeenCalledTimes(1)
  expect(uiName('표에 없는 절 제목')).toBe('A section')
  uiName('또 없는 이름')
  expect(ask).toHaveBeenCalledTimes(1)
  vi.doUnmock('./i18n'); vi.unstubAllGlobals()
})
