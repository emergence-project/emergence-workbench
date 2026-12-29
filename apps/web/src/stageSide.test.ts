// 오른쪽 사이드바의 폭을 쓰는 본문 격자는 사이드바가 열렸을 때(with-side)만 칸을 둔다
// (12/26: 그림 · 논문을 연 화면은 사이드바를 접어도 그 폭이 빈 칸으로 남았고, 폰에서는 본문이 55px만 남았다)
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const dir = path.join(import.meta.dirname, 'styles')
/** 열을 정하는 규칙마다 [고르개, 열] */
const columns = fs.readdirSync(dir).filter((f) => f.endsWith('.css')).flatMap((f) =>
  [...fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*grid-template-columns:([^;}]*)/g)].map((m) => [m[1]!.trim(), m[2]!.trim()] as const))

it('사이드바를 접으면 본문 격자에 빈 칸이 남지 않는다', () => {
  const rules = columns.filter(([sel, cols]) => sel.includes('.stage') && cols.includes('var(--right-w')).map(([sel]) => sel)
  expect(rules.length).toBeGreaterThan(0)
  expect(rules.filter((r) => !r.includes('with-side'))).toEqual([])
})

// 12/27: 개념노트의 넓은 화면 규칙만 폭을 고정값으로 다시 적어, 경계를 끌어도 폭이 그대로였다
it('오른쪽 사이드바를 두는 격자는 모두 끌어서 바꾼 폭을 쓴다', () => {
  const rules = columns.filter(([sel, cols]) => sel.includes('with-side') && cols !== 'minmax(0, 1fr)')
  expect(rules.map(([sel]) => sel)).toContain('.cn-with-side > .pane')
  expect(rules.filter(([, cols]) => !cols.includes('var(--right-w')).map(([sel]) => sel)).toEqual([])
})
