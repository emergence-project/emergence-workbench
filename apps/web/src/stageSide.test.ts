// 오른쪽 사이드바의 폭을 쓰는 본문 격자는 사이드바가 열렸을 때(with-side)만 칸을 둔다
// (12/26: 그림 · 논문을 연 화면은 사이드바를 접어도 그 폭이 빈 칸으로 남았고, 폰에서는 본문이 55px만 남았다)
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

it('사이드바를 접으면 본문 격자에 빈 칸이 남지 않는다', () => {
  const dir = path.join(import.meta.dirname, 'styles')
  const rules = fs.readdirSync(dir).filter((f) => f.endsWith('.css')).flatMap((f) =>
    [...fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(\.stage[^{}]*)\{[^}]*grid-template-columns:[^;}]*var\(--right-w/g)].map((m) => m[1]!.trim()))
  expect(rules.length).toBeGreaterThan(0)
  expect(rules.filter((r) => !r.includes('.with-side'))).toEqual([])
})
