// 격리가 실제로 걸린 대화의 명령 (12/2 사용자 결정 「최소 · 필수 안전장치만, 일반 앱과 같게」, agentSandbox.ts boxedBash).
// 판정 함수만 부른다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { CENTRAL_RID, type ChatMode, type ChatWrite } from '@rw/core/contract/agentChats'
import { LIBRARY_RID, type ChatAutoValues } from '@rw/core'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { briefFor, SANDBOX_BRIEF } from './agentPrompts.js'
import { sandboxBrief } from './agentSandbox.js'
import { centralBrief, CENTRAL_BRIEF } from './centralBrief.js'

const up = { sandboxed: () => true, sandboxUp: () => true }
const ctxOf = (o: { rid?: string; write?: ChatWrite; mode?: ChatMode; auto?: ChatAutoValues; planOk?: boolean } = {}): PolicyCtx => ({
  rid: o.rid ?? 'p', write: o.write ?? 'notes', mode: o.mode ?? 'ask', planOk: o.planOk ?? false,
  scope: o.rid === CENTRAL_RID ? { kind: 'all' } : { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined,
  ...(o.auto && { auto: () => o.auto! }), always: () => false,
})
const off: ChatAutoValues = { read: false, run: false, web: false }
const bash = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command })

const NEVER = ['git push --force origin x', 'git reset --hard', 'git branch -D main', 'sed -i s/a/b/ workbench/notes/a.md', 'rm -rf build; git push --force origin x']
const FREE = ['ls -la', 'cat README.md', 'python3 run.py', 'pnpm test', 'echo x > out.txt', 'mv a.txt b.txt', 'rm notes/old.txt', 'git push origin fix', 'pip install numpy', 'curl -sO https://example.org/data.csv', 'X=1; $X', 'eval "$(cat x)"', 'echo x > .git/hooks/pre-commit', 'gh pr view 3', 'rm -rf build', 'find . -name "*.o" -delete']

describe('격리가 걸린 연구 · 지식 대화', () => {
  const all = (['p', LIBRARY_RID] as const).flatMap((rid) => (['notes', 'read'] as const).flatMap((write) => (['ask', 'edit', 'auto'] as const).flatMap((mode) => [undefined, off].map((auto) => ({ ...ctxOf({ rid, write, mode, ...(auto && { auto }) }), ...up })))))
  it('(가) 허락으로도 풀지 않는 목록은 거절한다', () => {
    for (const ctx of all) for (const c of NEVER) expect(bash(ctx, c), `${ctx.rid} ${ctx.write} ${ctx.mode} ${c}`).toMatchObject({ kind: 'deny', message: expect.stringContaining('this conversation, even with') })
  })
  it('(나) 계획 승인 전에는 읽기만 묻지 않고, 그 밖(실행 포함)은 격리 밖과 같은 보통 판정이다. 승인 뒤에는 돌린다', () => {
    const plan = { ...ctxOf({ mode: 'plan' }), ...up }
    const { sandboxed: _s, sandboxUp: _u, ...plain } = plan
    for (const c of ['echo x > out.txt', 'rm notes/old.txt', 'git push origin fix', 'python3 run.py', "perl -i -pe s/a/b/ a.txt", 'node -e "require(\'fs\').writeFileSync(\'a\', \'x\')"', 'tar xzf a.tgz']) expect(bash(plan, c), c).toEqual(bash(plain, c))
    for (const c of ['echo x > out.txt', 'rm notes/old.txt']) expect(bash(plan, c).kind, c).toBe('deny')
    for (const c of ['ls -la', 'cat README.md', 'git log -3']) expect(bash(plan, c).kind, c).toBe('allow')
    for (const c of FREE) expect(bash({ ...plan, planOk: true }, c).kind, c).toBe('allow')
  })
  it('(다) 그 밖은 모드 · 토글 · 읽기 전용과 상관없이 묻지 않는다', () => {
    for (const ctx of all) for (const c of FREE) expect(bash(ctx, c).kind, `${ctx.rid} ${ctx.write} ${ctx.mode} ${c}`).toBe('allow')
  })
  it('이 컴퓨터로 가는 curl 은 돌리기 전에 거절한다', () => {
    for (const ctx of all) expect(bash(ctx, 'curl -s http://127.0.0.1:5174/api')).toMatchObject({ kind: 'deny', message: expect.stringContaining('Do not retry') })
  })
  it('Bash 가 아닌 도구 · 네트워크 물음은 그대로다', () => {
    const ask = { ...ctxOf({ mode: 'ask', auto: off }), ...up }
    const plain = ctxOf({ mode: 'ask', auto: off })
    for (const [tool, input] of [['Edit', { file_path: 'a.md' }], ['Read', { file_path: '/etc/hosts' }], ['WebFetch', { url: 'https://example.org' }], ['SandboxNetworkAccess', { host: 'example.org' }], ['SandboxNetworkAccess', { host: '127.0.0.1' }], ['mcp__workbench__edit_note', { file: 'a.md' }]] as const) {
      expect(judge(ask, tool, input), tool).toEqual(judge(plain, tool, input))
    }
  })
})

describe('격리가 걸린 중앙', () => {
  const central = (['ask', 'edit', 'auto'] as const).map((mode) => ({ ...ctxOf({ rid: CENTRAL_RID, write: 'read', mode }), ...up }))
  it('gh · git fetch · 루프백 curl 은 돌리기 전에 거절하고, 금지 목록도 거절한다', () => {
    for (const ctx of central) {
      for (const c of ['gh pr list', 'git fetch origin', 'curl http://localhost:5174/api', ...NEVER]) expect(bash(ctx, c).kind, c).toBe('deny')
    }
  })
  it('그 밖은 묻지 않는다 (격리가 쓰기를 막는다)', () => {
    for (const ctx of central) for (const c of ['ls', 'git log -3', 'echo x > /tmp/a', 'git commit -m x', 'python3 -c "print(1)"']) expect(bash(ctx, c).kind, c).toBe('allow')
  })
})

describe('(라) 격리가 걸리지 않은 대화는 전과 같다', () => {
  const cases = [
    ['알림 없음', {}], ['설정만 넣고 못 띄움', { sandboxed: () => true, sandboxUp: () => false }], ['격리 밖', { sandboxed: () => false, sandboxUp: () => true }],
  ] as const
  for (const [name, extra] of cases) {
    it(name, () => {
      for (const rid of ['p', CENTRAL_RID]) {
        const ctx = { ...ctxOf({ rid, mode: 'ask', auto: off, ...(rid === CENTRAL_RID && { write: 'read' as const }) }), ...extra }
        for (const c of [...FREE.filter((c) => c !== 'ls -la' && c !== 'cat README.md' && !(rid === CENTRAL_RID && c.startsWith('gh '))), 'git reset --hard']) expect(bash(ctx, c).kind, `${rid} ${c}`).not.toBe('allow')
      }
    })
  }
  it('앱 고치기 대화에는 듣지 않는다', () => {
    const app: PolicyCtx = { ...ctxOf({ mode: 'ask' }), rid: '_app', scope: { kind: 'app' }, ...up }
    expect(bash(app, 'python3 run.py').kind).toBe('ask')
  })
})

describe('첫 안내', () => {
  const o = { rid: 'p', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [] }
  it('격리가 걸리면 짧은 한 줄로, 토글 · 늘 묻는 것 설명은 빼고', () => {
    const boxed = briefFor({ ...o, boxed: true })
    expect(boxed).toContain(sandboxBrief())
    expect(boxed).not.toContain('permission switches')
    expect(boxed).not.toContain(SANDBOX_BRIEF)
    expect(briefFor({ ...o, write: 'read', boxed: true })).toContain(sandboxBrief({ readOnly: true }))
    expect(briefFor(o)).toContain(SANDBOX_BRIEF)
    expect(briefFor({ ...o, agent: 'codex', boxed: true })).not.toContain(sandboxBrief())
    expect(boxed.length).toBeLessThan(briefFor(o).length)
  })
  it('중앙: 격리가 걸리면 읽기 명령 목록 · git 표 없이 짧게', () => {
    const boxed = centralBrief(true)
    expect(boxed).toContain(sandboxBrief({ central: true }))
    expect(boxed).not.toContain('for … in …; do')
    expect(boxed.length).toBeLessThan(CENTRAL_BRIEF.length)
    expect(boxed.split('\n')[0]).toBe(CENTRAL_BRIEF.split('\n')[0])
  })
})
