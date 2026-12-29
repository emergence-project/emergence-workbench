import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NARROW_QUERY, PHONE_LANDSCAPE, PHONE_QUERY } from './phoneLayout'

// CSS는 @media의 조건을 변수로 받지 못해, 폰의 조건이 스타일 파일마다 글자 그대로 있다.
// 한 곳이라도 다르면 폰을 가로로 돌렸을 때 반은 폰, 반은 맥 화면이 된다. 정본은 phoneLayout.ts다
const SRC = path.dirname(new URL(import.meta.url).pathname)
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.(css|tsx?)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
})
export const wrongPhone = (css: string): string[] => [...css.matchAll(/@media ([^{]*)\{/g)].map((m) => m[1]!.trim())
  .filter((q) => (/600px|500px|1000px\) and/.test(q) && ![PHONE_QUERY, PHONE_LANDSCAPE, NARROW_QUERY].includes(q)))

describe('폰의 조건은 하나', () => {
  it('폭만 적은 조건을 찾는다', () => {
    expect(wrongPhone(`@media (max-width: 600px) { a {} } @media ${PHONE_QUERY} { a {} }`)).toEqual(['(max-width: 600px)'])
  })
  it('스타일 파일은 모두 phoneLayout.ts의 조건을 쓴다', () => {
    const bad = files(SRC).filter((f) => f.endsWith('.css')).flatMap((f) => wrongPhone(fs.readFileSync(f, 'utf8')).map((q) => `${path.relative(SRC, f)}: ${q}`))
    expect(bad, `이 조건을 쓴다: ${PHONE_QUERY}`).toEqual([])
  })
  it('화면 코드는 조건을 다시 적지 않고 phoneLayout.ts에서 읽는다', () => {
    const bad = files(SRC).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('phoneLayout.ts') && /['"`]\(max-width: 600px\)/.test(fs.readFileSync(f, 'utf8')))
    expect(bad.map((f) => path.relative(SRC, f))).toEqual([])
  })
  it('대화 옆 칸을 숨기는 조건에 가로로 돌린 폰이 든다 (styles/agent-chats.css와 같은 값)', () => {
    expect(NARROW_QUERY).toContain(PHONE_LANDSCAPE)
    expect(fs.readFileSync(path.join(SRC, 'styles/agent-chats.css'), 'utf8')).toContain(`@media ${NARROW_QUERY} { .ac-work,`)
  })
})
