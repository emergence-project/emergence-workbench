// 고위험 영역과 합치기 관문 (12/1 피드백 「피드백 처리 대화」): 목록은 한 곳이고 CLAUDE.md와 같다, 고위험 PR은 사용자가 허락한 커밋만 합쳐진다,
// 파일 목록을 다 읽지 못하면 막는다, app_merge 판정은 무거워지기만 한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { appWorktrees, otherApps, THIS_APP, type AppProfile } from './appWorktree.js'
import { HIGH_RISK as RULES_TEXT } from './centralRules.js'
import { criticalCard } from './critical.js'
import { HIGH_RISK, HIGH_RISK_AREAS, highRiskFiles, mergeGuard, prRisk, RISK_KEY, riskAreaOf, riskAsk, type MergeRisk } from './highRisk.js'

const HEAD = 'a'.repeat(40)
/** 가짜 gh: PR 하나(#7)의 끝 커밋과 바뀐 파일. calls = 부른 인자, merged = 합치기를 부른 인자 */
function fakeGh(o: { files: [string, string | null][]; changedFiles?: number; head?: string; filesFail?: boolean; raw?: string }) {
  const calls: string[][] = []
  const merged: string[][] = []
  const gh = async (_dir: string, args: string[]): Promise<string> => {
    calls.push(args)
    if (args[0] === 'pr' && args[1] === 'list') return JSON.stringify([{ number: 7, url: 'u' }])
    if (args[0] === 'pr' && args[1] === 'view' && args.includes('mergeCommit')) return JSON.stringify({ mergeCommit: { oid: 'f'.repeat(40) } })
    if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ title: '고침', headRefOid: o.head ?? HEAD, ...(args.at(-1)!.includes('changedFiles') && { changedFiles: o.changedFiles ?? o.files.length }) })
    if (args[0] === 'api') {
      if (o.filesFail) throw new Error('HTTP 502')
      return o.raw ?? o.files.map((f) => JSON.stringify(f)).join('\n')
    }
    if (args[0] === 'pr' && args[1] === 'merge') { merged.push(args); return '' }
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls, merged }
}
const work = (gh: ReturnType<typeof fakeGh>['gh'], profile: AppProfile = THIS_APP) => appWorktrees(path.join(os.tmpdir(), 'rw-no-such-root'), path.join(os.tmpdir(), 'rw-no-such-base'), undefined, profile, gh)
const DIR = path.join(os.tmpdir(), 'rw-no-such-dir')

describe('고위험 영역 목록', () => {
  const md = fs.readFileSync(fileURLToPath(new URL('../../../CLAUDE.md', import.meta.url)), 'utf8')
  const section = md.slice(md.indexOf('**고위험 영역'), md.indexOf('**내려받는 앱'))
  const lines = section.split('\n').filter((l) => l.startsWith('- '))
  const inMd = lines.flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!))

  it('CLAUDE.md의 목록과 코드의 목록이 같다: 줄 수 · 경로가 어느 쪽에도 빠지지 않는다 (앱이 더 막는 줄은 따로)', () => {
    const own = HIGH_RISK_AREAS.filter((a) => !a.extra)
    expect(lines).toHaveLength(own.length)
    expect(inMd.length).toBeGreaterThanOrEqual(10)
    expect([...own.flatMap((a) => a.paths)].sort()).toEqual([...inMd].sort())
    // 줄마다 같은 경로 (차례도 CLAUDE.md 그대로)
    own.forEach((a, i) => expect([...lines[i]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]), a.key).toEqual(a.paths))
    // 더 막는 줄의 경로는 CLAUDE.md 목록에 없는 것만: 있으면 그 줄로 옮긴다
    for (const p of HIGH_RISK_AREAS.filter((a) => a.extra).flatMap((a) => a.paths)) expect(inMd, p).not.toContain(p)
  })

  it('안내 글(중앙의 표 · 하위 대화 몫)은 이 목록에서 만든다', () => {
    expect(RULES_TEXT).toBe(HIGH_RISK)
    for (const a of HIGH_RISK_AREAS) for (const p of a.paths) expect(HIGH_RISK, p).toContain(p)
    expect(HIGH_RISK).toContain('code that deletes files or branches by itself (agentTidy.ts, appWorktreeTidy.ts, and new code that does so)')
  })

  it('경로 판별: 폴더 아래 전부 · 저장소 기준 경로의 * · 어느 폴더든 그 파일 이름', () => {
    const risky = ['packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.test.ts', 'apps/server/src/agentPolicy.ts', 'apps/server/src/agentTidy.ts', 'apps/server/src/appWorktreeTidy.ts',
      'apps/server/src/feedbackMerge.ts', 'apps/server/src/gitsync.ts', 'apps/server/src/gitSyncState.ts', 'apps/server/src/secretStore.ts', '.github/workflows/ci.yml', '.github/pull_request_template.md',
      'scripts/ci/check-about.mjs', 'scripts/ci/ratchet.json', 'apps/server/src/critical.ts', 'apps/server/src/agentLoopback.ts', 'apps/server/src/agentOutside.ts', 'apps/server/src/agentSandbox.ts', 'apps/server/src/highRisk.ts',
      // 다른 폴더로 옮긴 같은 이름 · 대소문자만 다른 이름도 막는다
      'apps/server/src/sync/gitsync.ts', 'apps/server/src/AgentPolicy.ts', '.GitHub/workflows/ci.yml']
    for (const f of risky) expect(riskAreaOf(f)?.key, f).toBeTruthy()
    const plain = ['apps/server/src/fsutil.ts', 'apps/web/src/about/agents/central-rules.md', 'packages/core/src/chat.ts', 'packages/core/src/sub/chat-x.ts', 'packages/core/src/contract/agentChats.ts',
      'apps/server/src/agentPolicy.test.ts', 'apps/server/src/appWorktree.ts', 'scripts/shots/screens.mjs', 'docs/rules/registry.json', 'README.md', 'scripts/ci.mjs', 'x.github/a']
    for (const f of plain) expect(riskAreaOf(f), f).toBeUndefined()
    expect(highRiskFiles([...plain, 'scripts/ci/x.mjs', 'apps/server/src/agentPolicy.ts', 'scripts/ci/x.mjs'])).toEqual(['apps/server/src/agentPolicy.ts', 'scripts/ci/x.mjs'])
  })

  it('이번 사례(#932: agentPolicy.ts · chat-auto.ts · chat-cleanup.ts)는 고위험으로 판별된다', () => {
    const files = ['apps/server/src/agentPolicy.cleanup.test.ts', 'apps/server/src/agentPolicy.ts', 'apps/server/src/fsutil.ts', 'apps/web/src/about/prs/932.json', 'packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.ts', 'packages/core/src/index.ts']
    expect(highRiskFiles(files)).toEqual(['apps/server/src/agentPolicy.ts', 'packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.ts'])
  })
})

describe('합치는 순간의 PR 읽기 (prRisk)', () => {
  it('끝 커밋을 먼저 읽고 파일 목록을 읽는다. 고위험 파일이 없으면 까닭이 없다', async () => {
    const f = fakeGh({ files: [['apps/web/src/App.tsx', null], ['docs/a.md', null]] })
    expect(await prRisk(f.gh, DIR, 7, HIGH_RISK_AREAS)).toEqual({ title: '고침', head: HEAD })
    expect(f.calls.map((c) => c.slice(0, 2).join(' '))).toEqual(['pr view', 'api --paginate'])
    expect(f.calls[1]!.join(' ')).toContain('repos/{owner}/{repo}/pulls/7/files')
  })
  it('고위험 파일이 있으면 그 파일과 끝 커밋을 돌려준다. 이름을 바꾼 파일은 옛 이름도 본다', async () => {
    expect((await prRisk(fakeGh({ files: [['apps/server/src/agentPolicy.ts', null], ['docs/a.md', null]] }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual({ number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] })
    expect((await prRisk(fakeGh({ files: [['apps/server/src/policy/judge.ts', 'apps/server/src/agentPolicy.ts']] }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual({ number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] })
  })
  it('목록을 다 읽지 못하면 고위험으로 본다: 오류 · 읽은 수가 PR의 바뀐 파일 수와 다름 · 모양이 다른 줄 · 수를 모름', async () => {
    const unread = { number: 7, head: HEAD, files: [], unread: true }
    expect((await prRisk(fakeGh({ files: [], filesFail: true }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [['docs/a.md', null]], changedFiles: 3001 }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [], changedFiles: 1, raw: '{"message":"Not Found"}' }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [], changedFiles: 1, raw: 'not json' }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    const noCount = async (_d: string, args: string[]) => (args[0] === 'api' ? '' : JSON.stringify({ title: 't', headRefOid: HEAD }))
    expect((await prRisk(noCount, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    // 끝 커밋도 못 읽으면 던진다: 합치지 않는다
    await expect(prRisk(async () => { throw new Error('gh down') }, DIR, 7, HIGH_RISK_AREAS)).rejects.toThrow('gh down')
  })
})

describe('관문 (appWorktree merge: 합치는 모든 길이 지난다)', () => {
  it('고위험이 아닌 PR은 전처럼 합친다 (승인 없이, 읽은 끝 커밋으로만)', async () => {
    const f = fakeGh({ files: [['apps/web/src/App.tsx', null]] })
    expect(await work(f.gh).merge(DIR, 'claude/app-x')).toEqual({ number: 7, sha: 'f'.repeat(40) })
    expect(f.merged).toEqual([['pr', 'merge', '7', '--squash', '--subject', '고침 (#7)', '--match-head-commit', HEAD]])
  })
  it('고위험 PR은 사용자 승인 없이 합치지 않는다. 사용자가 허락한 커밋이 지금 끝 커밋일 때만 합친다', async () => {
    const f = fakeGh({ files: [['packages/core/src/chat-auto.ts', null], ['apps/web/src/App.tsx', null]] })
    const w = work(f.gh)
    await expect(w.merge(DIR, 'claude/app-x')).rejects.toThrow(/사용자 승인 없이 합치지 않습니다 \(#7: packages\/core\/src\/chat-auto\.ts\)|not merged without the user's approval/)
    await expect(w.merge(DIR, 'claude/app-x', {})).rejects.toMatchObject({ status: 409 })
    // 앞 커밋에 한 허락은 쓰지 않는다
    await expect(w.merge(DIR, 'claude/app-x', { riskOk: 'b'.repeat(40) })).rejects.toThrow(/커밋이 바뀌었습니다|changed after the approval/)
    await expect(w.merge(DIR, 'claude/app-x', { riskOk: '' })).rejects.toMatchObject({ status: 409 })
    expect(f.merged).toEqual([])
    expect((await w.merge(DIR, 'claude/app-x', { riskOk: HEAD })).number).toBe(7)
    expect(f.merged).toEqual([['pr', 'merge', '7', '--squash', '--subject', '고침 (#7)', '--match-head-commit', HEAD]])
    expect(await w.risk!(DIR, 'claude/app-x')).toEqual({ number: 7, head: HEAD, files: ['packages/core/src/chat-auto.ts'] })
  })
  it('파일 목록을 읽지 못하면 막는다', async () => {
    const f = fakeGh({ files: [], filesFail: true })
    await expect(work(f.gh).merge(DIR, 'claude/app-x')).rejects.toThrow(/다 읽지 못함|could not be read/)
    expect(f.merged).toEqual([])
  })
  it('끝 커밋을 모르는 허락(빈 값)은 어떤 PR도 지나가지 못한다', () => {
    const r: MergeRisk = { number: 7, head: '', files: [], unread: true }
    expect(() => mergeGuard(r, '')).toThrow()
    expect(() => mergeGuard(r, undefined)).toThrow()
    expect(() => mergeGuard(undefined, undefined)).not.toThrow()
  })
  it('관문이 없는 다른 앱은 전과 같은 gh 호출로 합친다 (파일 목록을 읽지 않는다)', async () => {
    const f = fakeGh({ files: [['.github/workflows/x.yml', null]] })
    const other: AppProfile = { id: 'other', name: 'Other', checks: [], about: false }
    await work(f.gh, other).merge(DIR, 'claude/app-x')
    expect(f.calls.map((c) => c.join(' '))).toEqual(['pr list --state open --head claude/app-x --json number,url', 'pr view 7 --json title,headRefOid', `pr merge 7 --squash --subject 고침 (#7) --match-head-commit ${HEAD}`, 'pr view 7 --json mergeCommit'])
    expect(await work(f.gh, other).risk!(DIR, 'claude/app-x')).toBeUndefined()
    expect(THIS_APP.highRisk).toBe(HIGH_RISK_AREAS)
    for (const a of otherApps(path.join(os.tmpdir(), 'rw-no-such-root'))) expect(a.highRisk).toBeUndefined()
  })
})

describe('app_merge 판정 (main과 견준 표: 무거워지기만 한다)', () => {
  const W = 'mcp__workbench__'
  const risk: MergeRisk = { number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] }
  const ctx = (o: Partial<PolicyCtx>): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: '/nowhere', readable: [], claimedBy: () => undefined, ...o })
  const MODES = ['ask', 'plan', 'edit', 'auto'] as const

  it('고위험이 아닌 PR(까닭 없음)의 판정은 전과 같다: 자동 · 편집은 허락, 하나씩 묻기는 중앙도 답하는 물음, 계획 전 · 읽기 전용은 막음', () => {
    for (const mergeRisk of [undefined, () => undefined]) {
      const c = (o: Partial<PolicyCtx>) => ctx({ ...o, ...(mergeRisk && { mergeRisk }) })
      expect(judge(c({ mode: 'auto' }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'edit' }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'plan', planOk: true }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'ask' }), `${W}app_merge`, {})).toEqual({ kind: 'ask', summary: 'PR 합치기 (squash)', key: 'app_merge', label: 'PR 합치기' })
      expect(judge(c({ mode: 'plan' }), `${W}app_merge`, {}).kind).toBe('deny')
      expect(judge(c({ write: 'read' }), `${W}app_merge`, {}).kind).toBe('deny')
    }
  })

  it('고위험 PR: 어느 맡기는 정도든 사용자만 답하는 카드(크리티컬 · 「늘」 없음 · 커밋마다 다른 열쇠)이고, 막던 것은 그대로 막는다', () => {
    for (const mode of MODES) for (const write of ['notes', 'read'] as const) for (const planOk of [false, true]) {
      const before = judge(ctx({ mode, write, planOk }), `${W}app_merge`, {})
      const v = judge(ctx({ mode, write, planOk, mergeRisk: () => risk }), `${W}app_merge`, {})
      if (before.kind === 'deny') { expect(v, `${mode} ${write} ${planOk}`).toEqual(before); continue }
      expect(v, `${mode} ${write} ${planOk}`).toMatchObject({ kind: 'ask', key: `${RISK_KEY}${HEAD}`, once: true, critical: 'merge' })
      if (v.kind !== 'ask') continue
      expect(v.summary).toContain('#7')
      expect(v.summary).toContain('apps/server/src/agentPolicy.ts')
      expect(v.summary).toMatch(/독립 검토 결과와 브리핑/)
      // 중앙의 chat_answer 거르기와 같은 함수: 크리티컬이라 중앙이 답하지 못한다
      expect(criticalCard({ tool: 'app_merge', summary: v.summary, critical: v.critical }, '_app')?.key).toBe('merge')
    }
    // 다른 도구의 판정은 까닭이 있어도 바뀌지 않는다
    for (const tool of ['app_submit', 'app_checks', 'feedback_answer']) for (const mode of MODES) {
      expect(judge(ctx({ mode, mergeRisk: () => risk }), `${W}${tool}`, {}), `${tool} ${mode}`).toEqual(judge(ctx({ mode }), `${W}${tool}`, {}))
    }
  })

  it('파일 목록을 읽지 못한 PR의 카드는 그렇게 적는다', () => {
    const v = riskAsk({ number: 7, head: '', files: [], unread: true })
    expect(v.summary).toMatch(/바뀐 파일 목록을 다 읽지 못함/)
    expect(v).toMatchObject({ once: true, critical: 'merge' })
  })
})
