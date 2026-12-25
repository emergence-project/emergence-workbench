// 중앙에 주는 git · gh 안내와 실제 판정이 한 표에서 나온다 (12/1 중앙 판정 점검): 안내문이 「막힌다」고 적은 명령을 판정이 물으면, 또는 그 반대면 실패한다
import { describe, expect, it } from 'vitest'
import { TREE_GH, TREE_GIT, treeGits } from '@rw/core'
import { CENTRAL_BRIEF } from './agentCentral.js'
import { judge, MCP, type PolicyCtx } from './agentPolicy.js'
import { CENTRAL_FOLDER, CENTRAL_GIT, centralDenied, centralGitGuide, GH_TOOL, PULL_TOOL, treeExample } from './centralGuide.js'

const base = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, readable: [], claimedBy: () => undefined } satisfies Partial<PolicyCtx>
const one: PolicyCtx = { ...base, repo: '/w/app', appRoot: '/w/app' }
const split: PolicyCtx = { ...base, repo: '/w/work', appRoot: '/w/app' }
const kind = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command }).kind

describe('중앙의 git 안내 표', () => {
  it('표의 줄마다 보기 명령의 판정이 그 줄이 말하는 것과 같다 (앱 폴더에서)', () => {
    expect(CENTRAL_GIT.map((r) => r.verdict)).toEqual(['allow', 'ask', 'deny'])
    for (const row of CENTRAL_GIT) {
      expect(row.examples.length).toBeGreaterThan(0)
      for (const c of row.examples) expect(kind(one, c), `${row.verdict}: ${c}`).toBe(row.verdict)
    }
  })
  it('작업 트리를 바꾸는 하위 명령은 판정의 목록 그대로이고, 하나하나 막힌다: 앱 폴더에서, 작업 폴더에서 앱 폴더를 겨눠도', () => {
    const refused = CENTRAL_GIT.find((r) => r.verdict === 'deny')!
    for (const sub of TREE_GIT) {
      const c = treeExample(sub)
      expect(c.startsWith(`git ${sub}`), c).toBe(true)
      expect(refused.examples, sub).toContain(c)
      expect(refused.en, sub).toMatch(new RegExp(`[ (]${sub}[,;]`))
      // 판정이 그 보기를 작업 트리를 바꾸는 git 으로 읽는다
      expect(treeGits(c).gits.map((g) => g.sub), c).toEqual([sub])
      expect(kind(one, c), c).toBe('deny')
      expect(kind(split, c.replace(/^git /, 'git -C /w/app ')), c).toBe('deny')
      expect(kind(split, `cd /w/app && ${c}`), c).toBe('deny')
      // 작업 폴더에서의 같은 명령은 전과 같이 묻는다
      expect(kind(split, c), c).toBe('ask')
    }
    for (const sub of TREE_GH) {
      expect(refused.en).toContain(`gh ${sub}`)
      expect(refused.examples.some((c) => treeGits(c).gits.some((g) => g.sub === `gh ${sub}`)), sub).toBe(true)
    }
  })
  it('안내문 두 곳(첫 안내 · 막힌 도구에 돌려주는 말)이 표의 글을 그대로 쓴다', () => {
    for (const row of CENTRAL_GIT.filter((r) => r.verdict === 'deny')) expect(CENTRAL_BRIEF).toContain(row.en)
    expect(CENTRAL_BRIEF).toContain(CENTRAL_FOLDER)
    const v = judge(one, 'Write', { file_path: '/w/app/a.ts', content: 'x' })
    expect(v.kind === 'deny' && v.message).toBe(centralDenied(MCP))
    for (const row of CENTRAL_GIT) expect(centralDenied(MCP)).toContain(row.en)
    expect(centralGitGuide()).toBe(CENTRAL_GIT.map((r) => r.en).join(' '))
  })
  it('OS 격리 안의 중앙 (12/2): 반드시 실패하는 gh · 이 컴퓨터로 가는 curl · git fetch 는 돌리기 전에 거절하고 대신 쓸 도구를 알린다. 그 밖의 판정은 격리 밖과 같다', () => {
    const boxed: PolicyCtx = { ...split, sandboxed: () => true }
    const out: PolicyCtx = { ...split, sandboxed: () => false }
    const said = (c: string) => { const v = judge(boxed, 'Bash', { command: c }); return v.kind === 'deny' ? v.message : v.kind }
    for (const c of ['gh pr view 3', 'gh pr checks 3', 'gh run view 9 --log', 'gh pr merge 3 --squash', 'gh pr comment 3 --body ok', 'git log -1 && gh pr list', 'cd /w/other; gh repo view', 'gh auth token']) {
      expect(said(c), c).toContain(`${MCP}${GH_TOOL}`)
      expect(said(c), c).toContain('Do not retry')
    }
    for (const c of ['git fetch', 'git fetch origin', 'git -C /w/other fetch --prune origin main', 'git fetch origin && git log -1 origin/main']) expect(said(c), c).toContain(`${MCP}${PULL_TOOL}`)
    expect(said('curl -s localhost:5174/api/app/version')).toContain('localhost')
    // gh 가 인자로 선 줄 · 읽기 · 그 밖의 판정은 그대로
    for (const c of ['grep -rn gh docs', 'git log -1', 'ls', 'cat a.md | grep gh', 'git status', 'git commit -m x', 'git push origin x', 'git reset --hard', 'tee src/a.ts < x', 'git fetch origin x:victim', 'curl https://example.com', ...TREE_GIT.map(treeExample)]) {
      expect(judge(boxed, 'Bash', { command: c }), c).toEqual(judge(out, 'Bash', { command: c }))
    }
    // 격리 밖(격리를 띄우지 못한 컴퓨터 · 알림이 없는 실행기)은 전과 같다
    for (const row of CENTRAL_GIT) for (const c of row.examples) expect(kind(out, c), c).toBe(kind(split, c))
    // 무거워지기만 한다: 격리 안에서 달라진 보기는 모두 거절이다
    for (const row of CENTRAL_GIT) for (const c of row.examples) if (kind(boxed, c) !== kind(split, c)) expect(kind(boxed, c), c).toBe('deny')
    // 도구는 묻지 않는다
    expect(judge(boxed, `${MCP}${GH_TOOL}`, { what: 'pr-view', number: 3 }).kind).toBe('allow')
  })
  it('옛 글은 없다: 중앙의 폴더를 도는 앱의 checkout 이라고 못박지 않고, 묻는 명령을 막힌다고 적지 않는다', () => {
    for (const text of [CENTRAL_BRIEF, centralDenied(MCP)]) {
      expect(text).not.toContain("your folder is the running app's checkout")
      expect(text).not.toMatch(/Blocked: force pushes, deleting remote branches, git branch -D/)
      expect(text).not.toContain('the app blocks the rest')
    }
    const w = judge(one, 'Bash', { command: 'tee src/a.ts < x' })
    expect(w.kind === 'deny' && w.message).not.toContain("your folder is the running app's checkout")
  })
})
