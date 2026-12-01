// 같은 줄이 새로 만든 임시 파일을 치우는 rm 은 「지우기」 허락을 묻지 않는다 (12/1 피드백 「허락 카드」, core chat-cleanup.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'

const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cleanup-')))
fs.mkdirSync(path.join(repo, 'packages/core/src'), { recursive: true })
fs.writeFileSync(path.join(repo, 'packages/core/src/memo.ts'), 'export {}\n')
afterAll(() => fs.rmSync(repo, { recursive: true, force: true }))

const base = { planOk: false, readable: [] as string[], claimedBy: () => undefined, rid: '_app', write: 'notes' as const, scope: { kind: 'app' as const }, repo }
const appEdit: PolicyCtx = { ...base, mode: 'edit' }
const appAuto: PolicyCtx = { ...base, mode: 'auto' }
const bash = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command })
const line = (file: string, tail: string) => `cd ${repo}/packages/core; cat > ${file} <<'EOF'\nimport { test } from 'vitest'\ntest('x', () => {})\nEOF\n${tail}`

describe('작업 폴더에 임시 테스트 파일을 쓰고 돌리고 치우기', () => {
  it('새 파일이면 묻지 않는다 (편집 자동 수락 · 자동)', () => {
    for (const ctx of [appEdit, appAuto]) {
      expect(bash(ctx, line('src/zz-tmp.test.ts', '')).kind, ctx.mode).toBe('allow')
      expect(bash(ctx, line('src/zz-tmp.test.ts', 'pnpm vitest run src/zz-tmp.test.ts; rm -f src/zz-tmp.test.ts')).kind, ctx.mode).toBe('allow')
    }
  })
  it('이미 있던 파일을 덮어쓰고 지우면 전처럼 지우기를 한 번 묻는다', () => {
    for (const ctx of [appEdit, appAuto]) {
      expect(bash(ctx, line('src/memo.ts', 'pnpm vitest run; rm src/memo.ts')), ctx.mode).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    }
  })
})
