/** 두 프로젝트가 Lean 코드를 함께 쓸 수 있는지 (명세 123): Lean의 판과 mathlib의 커밋이 같아야 한다 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { CheckStatus } from '@rw/core/contract/verification'
import { readCheck } from './checkConfig.js'

const Manifest = z.object({ packages: z.array(z.object({ name: z.string(), rev: z.string().optional() })) })
/** 검증 코드 폴더가 없거나 Lean의 판을 적지 않았으면 undefined */
function versionsOf(repo: string): { lean: string; mathlib?: string | undefined } | undefined {
  const read = readCheck(repo)
  if (read.config !== 'ready') return undefined
  const text = (f: string) => { try { return fs.readFileSync(path.join(repo, read.setup.lean, f), 'utf8') } catch { return '' } }
  const lean = text('lean-toolchain').trim().replace(/^leanprover\/lean4:/, '')
  if (!lean) return undefined
  try { return { lean, mathlib: Manifest.parse(JSON.parse(text('lake-manifest.json'))).packages.find((p) => p.name === 'mathlib')?.rev } } catch { return { lean } }
}
export function comparePair(repo: string, pair: { project: string; repo: string }): CheckStatus['pair'] {
  const a = versionsOf(repo), b = versionsOf(pair.repo)
  // 한쪽이 mathlib을 쓰지 않으면 부딪히지 않는다
  const mathlib = !!a?.mathlib && !!b?.mathlib && a.mathlib !== b.mathlib
  return a && b && { project: pair.project, same: a.lean === b.lean && !mathlib, lean: a.lean, theirs: b.lean, ...(a.lean === b.lean && mathlib && { mathlib }) }
}
