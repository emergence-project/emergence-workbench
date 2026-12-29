// 격리가 실제로 걸린 대화의 명령 (12/2 사용자 결정 「최소 · 필수 안전장치만, 일반 앱과 같게」, agentSandbox.ts boxedBash).
// 판정 함수만 부른다 (명령을 돌리지 않는다)
import { NO_LOCAL_BRIEF } from './researchBrief.js'
import { describe, expect, it } from 'vitest'
import { CENTRAL_RID, type ChatMode, type ChatWrite } from '@rw/core/contract/agentChats'
import { LIBRARY_RID, type ChatAutoValues } from '@rw/core'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { appBriefFor, briefFor } from './agentPrompts.js'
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
    // 파일 쓰기 도구만 다르다 (명세 136): 격리가 걸린 프로젝트 대화는 폴더 안의 파일을 고친다 (agentResearchWrite.test.ts)
    expect(judge({ ...ask, shut: () => [] }, 'Edit', { file_path: 'a.md' })).toMatchObject({ kind: 'ask', key: 'edit:a.md' })
    // 격리가 막는 자리를 받지 못했으면 열지 않는다
    expect(judge(ask, 'Edit', { file_path: 'a.md' })).toMatchObject({ kind: 'deny' })
    expect(judge(plain, 'Edit', { file_path: 'a.md' })).toMatchObject({ kind: 'deny' })
    for (const [tool, input] of [['Read', { file_path: '/etc/hosts' }], ['WebFetch', { url: 'https://example.org' }], ['SandboxNetworkAccess', { host: 'example.org' }], ['SandboxNetworkAccess', { host: '127.0.0.1' }], ['mcp__workbench__note_edit', { file: 'a.md' }]] as const) {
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
  it('격리에 넣지 않은 앱 고치기 대화도 전과 같다 (명세 58: 스위치가 꺼졌거나 옛 worktree 대화)', () => {
    for (const extra of [{}, { sandboxed: () => false, sandboxUp: () => true }]) expect(bash({ ...appOf('ask'), ...extra }, 'python3 run.py').kind).toBe('ask')
  })
})

const appOf = (mode: ChatMode, o: { write?: ChatWrite; planOk?: boolean } = {}): PolicyCtx => ({ ...ctxOf({ mode, ...o }), rid: '_app', scope: { kind: 'app' } })
describe('격리가 걸린 앱 고치기 대화 (명세 58)', () => {
  const walled = { ...up, wall: () => ({ open: ['/w/p'], write: ['/w/p'], denyWrite: [] }) }
  const boxed = (['ask', 'edit', 'auto'] as const).map((mode) => ({ ...appOf(mode), ...walled }))
  it('폴더 안의 명령과 이 컴퓨터의 포트로 가는 curl은 어느 단계든 묻지 않는다', () => {
    for (const ctx of boxed) for (const c of ['python3 run.py', 'pnpm test', 'rm -rf build', 'node -e "1"', 'git commit -m x', 'git rebase origin/main', 'curl -s http://127.0.0.1:8200/']) expect(bash(ctx, c).kind, `${ctx.mode} ${c}`).toBe('allow')
  })
  // git worktree는 로그인 없이 도는 로컬 명령이라 격리가 로그인 정보를 가리는 것으로는 막히지 않는다
  const WORKTREE = ['git worktree add ../x', 'git worktree remove --force ../x', 'git worktree prune', 'git worktree move ../x ../y', 'git worktree list && git worktree prune', 'git -C . worktree remove ../x', 'git -c a.b=c --no-pager worktree prune', 'ls && git worktree add ../x']
  // 로컬 원격으로 올리기는 로그인이 필요 없다: 다른 대화의 브랜치를 옮길 수 있다. 원격이 로컬인지는 글로 가리지 않고 git push 를 모두 거절한다
  const PUSH = ['git push . HEAD:refs/heads/other', 'git push ../x HEAD:other', 'git push /w/x HEAD:other', 'git push file:///w/x HEAD:other', 'git push mirror HEAD:other', 'git -C . push . HEAD:other', 'git -c a.b=c push . HEAD:other', 'git --no-pager push .',
    'git push origin x', 'ls && git push .', 'git log -1; git push .', 'git log | git push .', 'echo $(git push .)', 'echo "`git push .`"', 'echo "git push ." | sh', 'bash -c "git push ."', 'eval "git push ."', 'find . -name a -exec git push . \\;', 'ls | xargs git push .', 'git log\ngit push .', 'git push . & ls',
    // 따옴표 안이거나 쪼갠 글자여도 내장 명령이 수식으로 읽으며 돌린다 (zsh 의 printf · test)
    "printf -v 'b[$(git push .)]' x", "printf '%d' 'a[$(git push .)]'", "test 'a[$(git push .)]' -eq 0", "[ 'a[`git push .`]' -eq 0 ]",
    ...["printf -v 'b['$\\('git push .)]' x", "printf '%d' 'path['$\\('git push .)]'", "[ 'path['$\\('git push .)]' -eq 0 ]", "test -v 'path['$\\('git push .)]'", "printf -v \"b[\\$(git push .)]\" x", "printf -v 'b[$''(git push .)]' x"]
      .flatMap((c) => [c, `ls && ${c}`, `echo a; ${c}`, `echo a\n${c}`, `ls | ${c}`, `for i in 1; do ${c}; done`, `ls # it's\n${c} # '`]),
    // $ 가 든 줄은 따옴표 안이어도 받지 않는다: 떨어져 적힌 글이 zsh 의 첨자 안에서 이어질 수 있다 (12/27 검토)
    // 공용 목록이 놓치는 꼴: 하위 명령까지 정한 것만 받는다 (12/27 검토)
    'git grep -n5O "git push"', "git grep -5Osh 'git push'", 'git grep "git push"', "find . -exec git grep -5Osh 'git push' \\;", 'find . -name x -exec cat "git push" \\;', 'echo "git push"; git -C p* log HEAD:x', 'echo "git push"; git -C .\f-C push log', 'gh api repos/a/b/pulls/1/merge -H "X-HTTP-Method-Override: PUT"', 'git add -p && git commit -m "git push"', `echo git push ${'/.codex'.repeat(30000)}`,
    "echo 'a['\\$\\('git push .)]' ; echo $PWD[_]", 'echo "git push" $PWD', "grep 'git push$' a.md", "echo 'git push' *(e:'git push .':)", "echo 'git push' =(git push .)",
    "'printf' -v 'b['$\\('git push .)]' x", "pri\\ntf -v 'b['$\\('git push .)]' x", "pri\\\nntf -v 'b['$\\('git push .)]' x", "2>/dev/null printf -v 'b['$\\('git push .)]' x", "for x in '$'; do printf -v \"b[$x(git push .)]\" y; done"]
  const GH = ['gh pr merge 1', 'gh pr merge 1 --admin --squash', 'gh pr create --fill', 'gh api -X DELETE repos/a/b/git/refs/heads/main', 'gh repo clone a/b', 'gh release create v1', 'gh workflow run x']
  // 글이 셸에서 돌 수 있거나 다른 명령이 붙은 커밋
  const COMMIT = ['git commit -m "$(git push .)"', 'git commit -m "`git push .`"', 'git commit -m x && git push .', 'git commit -m "x" -m "y"; git push .', 'git commit -m "x"\ngit push .', "git commit -m 'a' 'b' | git push .", 'git commit -m "a\\" && git push . "', 'git add $(git push .) && git commit -m x', "git commit -m 'it'\\''s' && git push ."]
  it('실행되는 올리기 · gh · git worktree · 앱 서비스 · 격리 스위치와 금지 목록은 여전히 거절한다', () => {
    for (const ctx of boxed) for (const c of [...PUSH, ...GH, ...COMMIT, ...WORKTREE, 'pnpm service:restart', 'pnpm app:box off', 'launchctl list', ...NEVER]) expect(bash(ctx, c).kind, `${ctx.mode} ${c}`).toBe('deny')
  })
  // 12/26: 낱말만 보면 올리지 않는 명령까지 거절했다. 상태만 보는 명령의 닫힌 목록과 글을 적은 커밋만 푼다 (agentOnlyMentions.ts)
  const PUSH_WORDS = ['grep -rn "git push" docs', 'rg "gh pr merge" .agents', 'git log --grep="git push"', 'git commit -m "docs: git push fails in the sandbox"', 'echo "gh pr create"', 'cat docs/launchctl.md', 'grep \'"service:\' package.json | head -3', "git add -A && git commit -q -m 'git push 글' -m '둘째 줄\ngh pr'", 'git commit -am "git worktree 거절"', 'git worktree list', 'gh pr view 3']
  // 실행되지 않는지 분명하지 않으면 거절한다: 코드 · 파일에 적는 글 · 따옴표 밖
  const UNSURE = [`python3 - <<'E'\nprint("git push origin x")\nE`, 'node -e "console.log(\'git push\')"', 'git commit -m "$X git push"', 'git commit --amend -m "git push"', "git commit -F - <<'E'\ngit push\nE", 'echo "git push" > a.sh', 'sed -n "/git push/p" a.md']
  it('그 낱말을 말하기만 하는 것이 분명한 줄은 거절하지 않고, 분명하지 않은 줄은 거절한다', () => {
    for (const ctx of boxed) for (const c of UNSURE) expect(bash(ctx, c).kind, `${ctx.mode} ${c}`).toBe('deny')
    for (const ctx of [...boxed, { ...appOf('plan', { planOk: true }), ...walled }]) for (const c of PUSH_WORDS) expect(bash(ctx, c).kind, `${ctx.mode} ${c}`).toBe('allow')
  })
  it('격리가 걸리지 않았거나 읽기 벽이 없거나(리눅스) 읽기 전용 · 계획 승인 전이면 그 낱말은 전처럼 거절한다', () => {
    const ctxs = (['ask', 'edit', 'auto'] as const).flatMap((mode) => [{}, up, { ...walled, sandboxUp: () => false }, { sandboxed: () => true, sandboxUp: () => false }, { sandboxed: () => false, sandboxUp: () => true }].map((x) => ({ ...appOf(mode), ...x })))
    for (const ctx of [...ctxs, { ...appOf('auto', { write: 'read' }), ...walled }, { ...appOf('plan'), ...walled }]) for (const c of PUSH_WORDS) expect(bash(ctx, c).kind, `${ctx.mode} ${c}`).toBe('deny')
  })
  it('읽기 전용 · 계획 승인 전은 여전히 거절한다. app_sync도 같다', () => {
    const sync = (ctx: PolicyCtx) => judge(ctx, 'mcp__workbench__app_sync', {}).kind
    for (const ctx of [{ ...appOf('ask', { write: 'read' }), ...up }, { ...appOf('plan'), ...up }]) { expect(bash(ctx, 'python3 run.py').kind).toBe('deny'); expect(sync(ctx)).toBe('deny') }
    expect(sync({ ...appOf('ask'), ...up })).toBe('allow')
  })
  it('파일 고치기 도구 · 새 인터넷 주소의 판정은 격리 밖과 같다', () => {
    for (const mode of ['ask', 'edit', 'auto'] as const) for (const [tool, input] of [['Edit', { file_path: '/w/p/a.ts' }], ['SandboxNetworkAccess', { host: 'example.org' }], ['WebFetch', { url: 'https://example.org' }]] as const) {
      expect(judge({ ...appOf(mode), ...up }, tool, input), `${mode} ${tool}`).toEqual(judge(appOf(mode), tool, input))
    }
  })
})

describe('첫 안내', () => {
  const o = { rid: 'p', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [] }
  it('격리가 걸리면 짧은 한 줄로, 토글 · 늘 묻는 것 설명은 빼고', () => {
    const boxed = briefFor({ ...o, boxed: true })
    expect(boxed).toContain(sandboxBrief())
    expect(boxed).not.toContain('permission switches')
    expect(boxed).not.toContain(NO_LOCAL_BRIEF)
    expect(briefFor({ ...o, write: 'read', boxed: true })).toContain(sandboxBrief({ readOnly: true }))
    expect(briefFor(o)).toContain(NO_LOCAL_BRIEF)
    expect(briefFor({ ...o, agent: 'codex', boxed: true })).not.toContain(sandboxBrief())
    expect(boxed.length).toBeLessThan(briefFor(o).length)
  })
  it('앱 고치기: 임시 폴더에는 셸로 쓰라고 알리고, 판정도 그렇다 (12/28 피드백: 쓸 수 있다고만 알려 쓰기 도구가 거절됐다)', () => {
    const app: PolicyCtx = { ...ctxOf({ rid: '_app', mode: 'auto' }), ...up, scope: { kind: 'app' }, wall: () => ({ open: ['/w/p', '/tmp/rw-x'], write: [], denyWrite: [] }) }
    for (const tool of ['Write', 'Edit']) expect(judge(app, tool, { file_path: '/tmp/rw-x/brief.md' }).kind, tool).toBe('deny')
    expect(bash(app, 'cat > "$TMPDIR/brief.md" <<\'EOF\'\nmemo\nEOF').kind).toBe('allow')
    const said = 'write there with shell commands, heredocs included, because Edit and Write refuse it'
    expect(appBriefFor({ branch: 'b', write: 'notes', boxed: true })).toContain(said)
    expect(appBriefFor({ branch: 'b', write: 'notes' })).not.toContain(said)
  })
  it('중앙: 격리가 걸리면 읽기 명령 목록 · git 표 없이 짧게', () => {
    const boxed = centralBrief(true)
    expect(boxed).toContain(sandboxBrief({ central: true }))
    expect(boxed).not.toContain('for … in …; do')
    expect(boxed.length).toBeLessThan(CENTRAL_BRIEF.length)
    expect(boxed.split('\n')[0]).toBe(CENTRAL_BRIEF.split('\n')[0])
  })
})
