// :has() 뒤의 요소를 태그 이름만으로 고르지 않는다: `.a:has(> .b) > span`처럼 쓰면 화면이 조금 바뀔 때마다 브라우저가 화면의 모든 span을 다시 본다
// (12/26: 탭 이름 규칙 하나 때문에 수식이 많은 긴 대화에서 글자 하나에 200ms가 넘게 걸렸다). 고를 요소에 클래스를 준다
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

/** 재 보니 느려지지 않은 것: 전화 폭에서만 쓰는 저장 공간 줄 */
const MEASURED = ['.set-row:has(> .set-size) > div:first-child']

/** 괄호 묶음을 지운다 (`:has(…)`은 `:has`로 남는다) */
function flat(sel: string): string {
  let depth = 0
  return [...sel].filter((c) => { if (c === ')') { depth--; return false } if (c === '(') depth++; return depth === 0 }).join('')
}

/** 괄호 밖의 쉼표로 가른 선택자 */
function selectors(list: string): string[] {
  const out = ['']
  let depth = 0
  for (const c of list) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((s) => s.trim())
}

/** :has()를 가진 요소의 아래 · 옆 요소를 클래스 · id · 속성 없이 고르는가 */
export function broadAfterHas(sel: string): boolean {
  // :is(.a, .b)는 모두 클래스로 고르면 클래스로 본다
  const named = sel.replace(/:(?:is|where)\(([^()]*)\)/g, (_, list: string) => (list.split(',').every((s) => /[.#[]/.test(s)) ? '.is' : '*'))
  const parts = flat(named.replace(/:not\((?=:has\()/g, ':has(')).split(/\s*[>+~]\s*|\s+/).filter(Boolean)
  const at = parts.findIndex((p) => p.includes(':has'))
  return at >= 0 && at < parts.length - 1 && !/[.#[]/.test(parts[parts.length - 1]!)
}

const cssFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? cssFiles(path.join(dir, e.name)) : e.name.endsWith('.css') ? [path.join(dir, e.name)] : [])

it('느린 모양과 괜찮은 모양을 가른다', () => {
  expect(broadAfterHas('.ws-tab:has(> .tab-dir) > span:not(.nk-tag, .tab-dir)')).toBe(true)
  expect(broadAfterHas('.a:not(:has(> .b)) span')).toBe(true)
  expect(broadAfterHas('.ws-tab:has(> .tab-dir)')).toBe(false)
  expect(broadAfterHas('.a:has(> .b) > .c')).toBe(false)
  expect(broadAfterHas('.a:has(.b) > :is(.c, .d)')).toBe(false)
  expect(broadAfterHas('.a:has(.b) > :is(.c, span)')).toBe(true)
  expect(broadAfterHas('details > summary:not(:has(.chev))::before')).toBe(false)
})

it(':has() 뒤의 요소는 클래스로 고른다', () => {
  const dir = import.meta.dirname
  const broad = cssFiles(dir).flatMap((f) =>
    [...fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)]
      .flatMap((m) => selectors(m[1]!)).filter(broadAfterHas).map((sel) => ({ file: path.relative(dir, f), sel })))
  expect(broad.filter((b) => !MEASURED.includes(b.sel))).toEqual([])
})
