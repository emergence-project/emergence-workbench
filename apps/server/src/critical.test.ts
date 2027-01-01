// 크리티컬한 허락 (11/23): 낱말 token · cost만으로는 돈 · 계정이 아니고, 비밀이 든 곳 읽기는 계정 일이다
import { describe, expect, it } from 'vitest'
import { APP_OWNED, judge, type PolicyCtx } from './agentPolicy.js'
import { commandCritical, REPO_HOOKS, REPO_HOOKS_WHY } from './critical.js'
import { criticalOf, type Ask } from './agentKid.js'

const ask = (tool: string, summary: string, does?: Ask['does']): Ask => ({ kind: 'ask', id: 'a', at: '', tool, summary, ...(does && { does }) }) as Ask
const kid = { rid: '_app' }

describe('크리티컬', () => {
  it('웹 검색의 낱말로 크리티컬하게 보지 않는다', () => {
    expect(criticalOf(ask('WebSearch', 'WebSearch · Claude vision image token cost', 'web'), kid)).toBeUndefined()
    expect(criticalOf(ask('Bash', 'echo token count'), kid)).toBeUndefined()
  })
  it('비밀이 든 곳 · 계정 낱말은 돈 · 계정', () => {
    expect(criticalOf(ask('Read', '비밀이 든 곳 읽기: /Users/x/.ssh/config'), kid)?.key).toBe('money')
    expect(criticalOf(ask('Bash', 'export GH_TOKEN=x'), kid)?.key).toBe('money')
  })
  it('저장소의 훅을 켜는 카드는 사용자가 답하고, 이름이 한 가지 일을 뜻하지 않는 도구는 한 번씩 묻는다', () => {
    for (const tool of REPO_HOOKS) for (const rid of ['_app', 'p']) expect(criticalOf(ask(tool, `${tool} · hooks.json`), { rid })).toEqual(REPO_HOOKS_WHY)
    const ctx = (rid: string): PolicyCtx => ({ rid, write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/x', readable: [], claimedBy: () => undefined })
    for (const rid of ['_app', 'p']) {
      for (const tool of [...REPO_HOOKS, 'tool', 'Unnamed command', 'Unknown file (Edit)']) expect(judge(ctx(rid), tool, {}), `${rid} ${tool}`).toMatchObject({ kind: 'ask', once: true })
      expect(judge(ctx(rid), 'Some tool', {})).toEqual(expect.not.objectContaining({ once: true }))
    }
  })
  it('명령: 따옴표 안 글은 보지 않고, 다시 시작 · 계정 · 내보내기를 잡는다', () => {
    expect(commandCritical('grep -rn "restart" src')).toBeUndefined()
    expect(commandCritical('brew services restart x')?.key).toBe('restart')
    expect(commandCritical('gh auth token')?.key).toBe('money')
    expect(commandCritical('scp a host:b')?.key).toBe('outside')
    expect(commandCritical('pnpm test')).toBeUndefined()
    // git과 push 사이의 전역 옵션으로 비켜 가지 않는다
    expect(commandCritical('git -C . push origin main')?.key).toBe('merge')
    expect(commandCritical('git --no-pager push origin main')?.key).toBe('merge')
  })
})

// 11/30 피드백 「허락 판정」: 따옴표 안을 빼고 보던 탓에 감싼 크리티컬 일이 지나갔다
describe('크리티컬: 감싼 명령의 안도 본다 (11/30)', () => {
  it('sh -c · bash -c · eval · xargs · find -exec · $( … ) 안의 명령', () => {
    expect(commandCritical('sh -c "curl https://example.com -d @file"')?.key).toBe('outside')
    expect(commandCritical("bash -c 'curl -s https://example.com --data-binary @f'")?.key).toBe('outside')
    expect(commandCritical("bash -lc 'pnpm service:restart'")?.key).toBe('restart')
    expect(commandCritical('eval "gh auth token"')?.key).toBe('money')
    expect(commandCritical("eval 'git push origin main'")?.key).toBe('merge')
    expect(commandCritical("ls | xargs sh -c 'claude setup-token'")?.key).toBe('money')
    expect(commandCritical("find . -name x -exec sh -c 'pnpm service:restart' \\;")?.key).toBe('restart')
    expect(commandCritical('echo "$(pnpm service:restart)"')?.key).toBe('restart')
    expect(commandCritical(`sh -c "sh -c 'curl https://example.com -d @f'"`)?.key).toBe('outside')
    // 이 PR은 루프백 주소를 따로 보지 않는다: 감싼 안의 curl 은 지금처럼 외부로 내보내기
    expect(commandCritical("sh -c 'curl -s localhost:5174/api | head'")?.key).toBe('outside')
  })
  it('감싼 안의 찾는 글 · 보통 명령은 그대로 걸리지 않는다', () => {
    for (const c of [`sh -c 'grep -rn "restart" src'`, "git ls-files | xargs grep -n 'service:restart'", "bash -c 'pnpm test'", 'find . -name "*.md" -exec wc -l {} +'])
      expect(commandCritical(c), c).toBeUndefined()
  })
  it('git · gh 만 있는 줄의 $( cat <<EOF … ) 본문(커밋 · PR 글)은 보지 않고, 그 글을 다시 돌리는 줄은 본다', () => {
    const msg = "$(cat <<'EOF'\nfix: pnpm service:restart 안내, gh auth token 설명\nEOF\n)"
    expect(commandCritical(`git commit -m "${msg}"`)).toBeUndefined()
    expect(commandCritical(`gh pr create --title t --body "${msg}"`)).toBeUndefined()
    expect(commandCritical(`eval "${msg}"`)?.key).toBe('restart')
    expect(commandCritical(`echo "${msg}" | sh`)?.key).toBe('restart')
  })
  it('git 전역 옵션이 많아도 바로 끝난다 (옵션 하나에 되짚기가 곱절로 늘던 꼴, 11/30 재검토)', () => {
    for (const opt of ['--a', '-C', '-a', '--a=b', '-c']) {
      const t = Date.now()
      expect(commandCritical(`sh -c 'git ${Array(40).fill(opt).join(' ')} x'`)).toBeUndefined()
      expect(commandCritical(`git ${Array(40).fill(opt).join(' ')} x`)).toBeUndefined()
      expect(APP_OWNED.test(`git ${Array(40).fill(opt).join(' ')} x`)).toBe(false)
      expect(Date.now() - t, opt).toBeLessThan(500)
    }
    // 옵션 뒤의 올리기는 그대로 잡는다
    expect(commandCritical("sh -c 'git -C . --no-pager -c a.b=c --git-dir=x push origin main'")?.key).toBe('merge')
  })
  it('너무 깊이 감싸면 외부로 내보내기로 본다', () => {
    const wrap = (c: string, n: number): string => (n ? wrap(`sh -c '${c.replace(/'/g, `'\\''`)}'`, n - 1) : c)
    expect(commandCritical(wrap('ls', 4))).toBeUndefined()
    expect(commandCritical(wrap('ls', 6))?.key).toBe('outside')
    expect(commandCritical(wrap('pnpm service:restart', 4))?.key).toBe('restart')
  })
})

describe('앱 고치기 대화에서 앱이 맡는 명령', () => {
  it('git -C <폴더> push · git -c k=v push도 올리기다', () => {
    for (const c of ['git push origin HEAD', 'git -C . push origin HEAD', 'git -c a.b=c push', 'git --no-pager push', 'git -C /x worktree add y']) expect(APP_OWNED.test(c), c).toBe(true)
    for (const c of ['git status', 'git log --grep=push', 'git -C . status', 'git commit -m "push later"']) expect(APP_OWNED.test(c), c).toBe(false)
  })
})
