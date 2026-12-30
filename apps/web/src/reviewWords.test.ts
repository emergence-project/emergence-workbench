import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

/** 앱은 어느 주제에나 쓴다: 검토를 물리나 수학의 일로만 적지 않는다 (명세 171 C8) */
it('names the review by content, not by one field', () => {
  const src = __dirname
  const files = fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|json)$/.test(f) && !/\.test\./.test(f))
  const found = files.filter((f) => /물리\s*[·와]\s*수학\s*검토|physics and math(?:ematics)? review/i.test(fs.readFileSync(path.join(src, f), 'utf8')))
  expect(found).toEqual([])
})
