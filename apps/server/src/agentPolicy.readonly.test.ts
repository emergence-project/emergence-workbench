// 읽기 전용 대화: 실행 · 웹 보기 · 외부와 섞인 줄의 편집 · 삭제도 막는다 (12/2). 판정 함수만 부른다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import type { ChatAutoValues } from '@rw/core'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { rid: 'p', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined } satisfies Partial<PolicyCtx>
const ALL: ChatAutoValues = { read: true, run: true, web: true }
const ctx = (write: PolicyCtx['write'], mode: PolicyCtx['mode'], auto?: ChatAutoValues, always = false): PolicyCtx => ({ ...base, write, mode, always: () => always, ...(auto && { auto: () => auto }) })
const kind = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command }).kind
const readOnly = [ctx('read', 'ask'), ctx('read', 'ask', { read: true, run: true, web: false }), ctx('read', 'ask', ALL), ctx('read', 'edit', ALL), ctx('read', 'auto', ALL), ctx('read', 'plan', ALL), ctx('read', 'ask', undefined, true)]

const MIXED = [
  'echo x >> old.txt; node a.js', 'node a.js; echo x >> old.txt', 'node a.js > out.txt', 'node a.js 2>&1 | tee run.log', "sed -i '' s/a/b/ a.md && pnpm test", 'cp a.txt b.txt; python3 run.py', 'mv a.txt b.txt\nmake',
  "cat > a.py <<'EOF'\nprint(1)\nEOF\npython3 a.py", 'mkdir -p out && node a.js', 'sh -c "echo x > a.txt"; node a.js', 'if node a.js; then touch ok; fi', 'git -c user.name=a commit -m x', 'git add -A && pnpm test',
  'cp a b; gh pr view 1', 'rm a.txt; curl -s https://example.com', 'git add -A && git push', 'rm -rf build; pnpm test', 'echo x > /tmp/a.txt; node a.js',
]

describe('읽기 전용 대화의 섞인 줄', () => {
  it('재현: 실행을 켠 읽기 전용 대화에서 편집이 든 줄이 지나가지 않는다', () => {
    const run = ctx('read', 'ask', { read: true, run: true, web: false })
    expect(judge(run, 'Bash', { command: 'echo x >> old.txt; node a.js' })).toMatchObject({ kind: 'deny', reason: '읽기만 하는 대화라 고치지 않습니다' })
    // 편집이 홀로 왔을 때와 같은 판정이다
    expect(judge(run, 'Bash', { command: 'echo x >> old.txt; node a.js' })).toEqual(judge(run, 'Bash', { command: 'echo x >> old.txt' }))
  })
  it('토글 · 맡기는 정도 · 「늘」이 무엇이든 막는다', () => {
    for (const c of readOnly) for (const line of MIXED) expect(kind(c, line), `${c.mode} ${JSON.stringify(c.auto?.())} ${line}`).toBe('deny')
  })
  it('경계: 편집 · 삭제가 없는 줄은 전과 같다 (버리는 돌려보내기 · 읽기 · 실행 · 웹 보기 · 외부)', () => {
    const run = ctx('read', 'ask', ALL)
    for (const line of ['node a.js', 'node a.js 2>/dev/null', 'python3 run.py > /dev/null 2>&1', 'pnpm test 2>&1 | tail -5', 'ls -la', 'cat a.md | grep x', 'git log --oneline | head', 'gh pr view 1', "python3 - <<'EOF'\nprint(1)\nEOF", 'echo "cp a b"; node a.js'])
      expect(kind(run, line), line).toBe('allow')
    const off = ctx('read', 'ask')
    expect(judge(off, 'Bash', { command: 'node a.js 2>/dev/null' })).toMatchObject({ kind: 'ask', key: 'run:node' })
    for (const line of ['curl -s https://example.com', 'git push', 'cat a.md; curl -s https://example.com']) expect(judge(run, 'Bash', { command: line }), line).toMatchObject({ kind: 'ask', does: 'outside' })
  })
  it('경계: 폴더 밖으로 쓰는 것은 홀로 왔을 때처럼 외부로 한 번 묻는다', () => {
    const run = ctx('read', 'ask', ALL)
    for (const line of ['cp a.txt ~/b.txt', 'echo x > ~/a.txt', 'node a.js > ~/out.txt', 'cp a ~/b; node a.js']) expect(judge(run, 'Bash', { command: line }), line).toMatchObject({ kind: 'ask', does: 'outside', once: true })
    // 그 줄에 폴더 안 편집이 함께 있으면 막는다
    expect(kind(run, 'echo x > ~/a.txt; echo y > b.txt')).toBe('deny')
  })
  it('바뀌면 안 되는 것: 고칠 수 있는 대화의 판정', () => {
    expect(judge(ctx('notes', 'ask'), 'Bash', { command: 'echo x >> old.txt; node a.js' })).toMatchObject({ kind: 'ask', key: 'run:node' })
    expect(kind(ctx('notes', 'ask', { read: true, run: true, web: false }), 'echo x >> old.txt; node a.js')).toBe('allow')
    expect(kind(ctx('notes', 'edit', { read: true, run: true, web: false }), 'node a.js > out.txt')).toBe('allow')
    expect(kind(ctx('notes', 'auto'), 'cp a b; node a.js')).toBe('allow')
    expect(judge(ctx('notes', 'ask', ALL), 'Bash', { command: 'cp a b; gh pr view 1' })).toMatchObject({ kind: 'ask', does: 'outside' })
    expect(judge(ctx('notes', 'ask'), 'Bash', { command: 'echo x >> old.txt' })).toMatchObject({ kind: 'ask', key: 'edit' })
  })
})
