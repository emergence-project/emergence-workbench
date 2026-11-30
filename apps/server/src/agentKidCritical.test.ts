// 「외부」 카드 가운데 무엇이 크리티컬(사용자만 답함)인지 (11/30 사용자 결정 「네트워크만 크리티컬」):
// 네트워크 · 시스템 프로그램 · git 내부 · 합치기 · 다시 시작 · 돈 · 계정은 사용자에게, 작업 폴더 밖 경로 · 값을 모르는 변수 · 깊은 감싸기뿐이면 중앙이 답한다.
// 묻는 판정은 그대로다 (누가 답하는지만 바뀐다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { judge, type PolicyCtx, type Verdict } from './agentPolicy.js'
import { criticalOf, type Ask } from './agentKid.js'

let root = ''
let auto: PolicyCtx
let edit: PolicyCtx
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-outside-crit-'))
  const repo = path.join(root, 'p')
  fs.mkdirSync(path.join(repo, '.git', 'hooks'), { recursive: true })
  fs.mkdirSync(path.join(root, 'other'))
  const base = { planOk: true, readable: [] as string[], claimedBy: () => undefined, rid: 'p', write: 'notes' as const, scope: { kind: 'project' as const }, repo }
  auto = { ...base, mode: 'auto' }
  edit = { ...base, mode: 'edit' }
})
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

/** 판정이 만든 카드를 앱이 적는 모양으로 (agentChatsRun) 바꿔 중앙의 크리티컬 가르기에 넣는다 */
const card = (v: Verdict): Ask => {
  if (v.kind !== 'ask') throw new Error(`묻지 않음: ${v.kind}`)
  return { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: v.summary, ...(v.does && { does: v.does }), ...(v.once && { once: true }), ...(v.critical && { critical: v.critical }) }
}
const crit = (command: string, c: PolicyCtx = auto) => criticalOf(card(judge(c, 'Bash', { command })), { rid: c.rid })?.key

describe('「외부」 카드의 크리티컬 가르기', () => {
  it('작업 폴더 밖 경로 · 값을 모르는 변수뿐이면 여전히 묻지만 중앙이 답한다', () => {
    for (const cmd of ['cd ../other && touch y', 'echo hi > ../other/x.txt', 'F=$(ls node_modules | head -1); sed -n 1p "$F"']) {
      const v = judge(auto, 'Bash', { command: cmd })
      expect(v.kind, cmd).toBe('ask')
      expect(crit(cmd), cmd).toBeUndefined()
    }
    expect(crit('echo hi > ../other/x.txt', edit)).toBeUndefined()
  })
  it('네트워크 · 시스템 프로그램은 외부로 내보내기 (폴더 밖과 섞여도)', () => {
    for (const cmd of ['curl -s https://example.com -d @f', 'git push origin feature', 'cd ../other && curl https://example.com', 'sudo ls', 'kill 123', 'gh pr create --fill'])
      expect(crit(cmd), cmd).toBe('outside')
    expect(crit('cd ../other && curl https://example.com', edit)).toBe('outside')
  })
  it('git 내부(훅 · 설정)는 git 내부로 크리티컬', () => {
    expect(crit('echo x > .git/hooks/pre-commit')).toBe('git')
    expect(crit('echo x > .git/hooks/pre-commit', edit)).toBe('git')
  })
  it('합치기 · 다시 시작 · 계정은 제 이름으로', () => {
    expect(crit('gh pr merge 3 --merge')).toBe('merge')
    expect(crit('pnpm service:restart')).toBe('restart')
    expect(crit('gh auth token')).toBe('money')
  })
  it('까닭이 없는 옛 「외부」 카드는 전처럼 외부로 내보내기', () => {
    expect(criticalOf({ kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: 'cd ../x', does: 'outside' }, { rid: 'p' })?.key).toBe('outside')
  })
})
