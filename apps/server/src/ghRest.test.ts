// GitHub의 GraphQL 호출 한도가 찼을 때 (12/27 피드백 「app_checks」): 전에는 app_checks가 500으로 끝나 CI를 볼 수 없었다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeTaken } from './appTake.js'
import { guardDocs } from './appDocsJob.js'
import { appWorktrees, sampleAppWork, THIS_APP } from './appWorktree.js'
import { savedLine } from './approvedText.mjs'
import { centralGh } from './centralGh.js'
import { GhLimited, isGhLimit, MERGE_WAITS, mergeSteady, orRest, prView, squashMerge } from './ghRest.js'

const GRAPHQL = 'GraphQL: API rate limit already exceeded for user ID 1.'
const REST = 'gh: API rate limit exceeded for user ID 1. (HTTP 403)'
const fail = (stderr: string) => Object.assign(new Error(`Command failed: gh\n${stderr}`), { stdout: '', stderr })
const run = (name: string, o: object = {}) => ({ name, status: 'completed', conclusion: 'success', started_at: '2026-12-27T00:00:00Z', details_url: `https://github.com/o/r/actions/runs/1/job/${name}`, suite: 1, ...o })
const jsonl = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join('\n')

/** 가짜 gh: GraphQL을 쓰는 명령(pr …)은 한도로 실패한다. rest가 false면 REST도 */
function fakeGh(o: { runs?: object[]; flows?: object[]; statuses?: object[]; mergeable?: boolean | null; pulls?: object[]; rest?: boolean; reset?: number }) {
  const calls: string[][] = []
  const own = { number: 7, html_url: 'u', head: { ref: 'claude/x', repo: { full_name: 'o/r' } }, base: { repo: { full_name: 'o/r' } } }
  const gh = async (_dir: string, args: string[]): Promise<string> => {
    calls.push(args)
    if (args[0] === 'pr') throw fail(GRAPHQL)
    const url = args.find((a) => a.startsWith('repos/')) ?? args[1]!
    if (url === 'rate_limit') return JSON.stringify({ resources: { core: { remaining: o.rest === false ? 0 : 10, reset: (o.reset ?? 0) + 60 }, graphql: { remaining: 0, reset: o.reset ?? 0 } } })
    if (o.rest === false) throw fail(REST)
    if (url.includes('/pulls?')) return JSON.stringify(o.pulls ?? [own])
    if (url.endsWith('/pulls/7')) return JSON.stringify({ head: { sha: 'abc' }, mergeable: o.mergeable ?? null })
    if (url.includes('/commits/abc/check-runs')) return jsonl(o.runs ?? [])
    if (url.includes('/actions/runs?head_sha=abc')) return jsonl(o.flows ?? [])
    if (url.includes('/commits/abc/status')) return jsonl(o.statuses ?? [])
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls }
}
const none = path.join(os.tmpdir(), 'rw-no-such-ghrest')
const checks = (gh: ReturnType<typeof fakeGh>['gh']) => appWorktrees(none, none, undefined, { ...THIS_APP, ciPaths: undefined }, gh).checks(none, 'claude/x')

describe('호출 한도가 찼을 때의 합치기 (12/28 피드백 「app_merge」)', () => {
  const H1 = '1'.repeat(40), H2 = '2'.repeat(40), RISKY = 'apps/server/src/agentPolicy.ts'
  /** 가짜 gh: GraphQL 한도가 찼고(graphql: 'merge' = 읽기는 되고 합치기부터 참) REST로 PR #7을 읽고 합친다. GitHub처럼 끝 커밋이 sha와 다르면 합치지 않는다 */
  function mergeGh(o: { file?: string; heads?: string[]; draft?: boolean; fork?: boolean | 'gone'; mergeable?: boolean; atMerge?: string; graphql?: 'merge'; state?: string | null; body?: string; commits?: object[]; mergeOk?: boolean } = {}) {
    const puts: string[][] = [], calls: string[][] = [], heads = [...(o.heads ?? [H1])]
    let merged = false
    const gh = async (_dir: string, args: string[]): Promise<string> => {
      calls.push(args)
      if (args[0] === 'pr') {
        if (o.mergeOk && args[1] === 'merge') { merged = true; return '' }
        if (o.graphql !== 'merge' || args[1] === 'merge') throw fail(GRAPHQL)
        if (args[1] === 'list') return JSON.stringify([{ number: 7, url: 'u', isCrossRepository: false }])
        return JSON.stringify({ title: '고침', headRefOid: H1, changedFiles: 1, isDraft: false, isCrossRepository: false })
      }
      if (args[1] === 'rate_limit') return JSON.stringify({ resources: { core: { remaining: 10, reset: 0 }, graphql: { remaining: 0, reset: new Date(2026, 11, 28, 9, 5).getTime() / 1000 } } })
      if (args.includes('PUT')) {
        puts.push(args)
        if (!args.includes(`sha=${o.atMerge ?? H1}`)) throw fail('gh: Head branch was modified. Review and try the merge again. (HTTP 409)')
        merged = true
        return JSON.stringify({ sha: 'f'.repeat(40), merged: true })
      }
      const url = args.find((a) => a.startsWith('repos/'))!
      if (url.includes('/pulls?')) return JSON.stringify([{ number: 7, html_url: 'u', head: { ref: 'claude/x', repo: { full_name: 'o/r' } }, base: { repo: { full_name: 'o/r' } } }])
      if (url.includes('/pulls/7/files')) return JSON.stringify([o.file ?? 'docs/a.md', null])
      if (url.includes('/pulls/7/commits')) return jsonl(o.commits ?? [{ message: '고침\n\n설명', emails: [], merge: false }])
      if (url.endsWith('/pulls/7')) {
        const sha = heads.length > 1 ? heads.shift()! : heads[0]!
        return JSON.stringify({ title: '고침', body: o.body ?? null, draft: o.draft ?? false, changed_files: 1, mergeable: o.mergeable ?? null, mergeable_state: o.state === undefined ? 'clean' : o.state, merged, merge_commit_sha: 'e'.repeat(40), head: { sha, repo: o.fork === 'gone' ? null : { full_name: o.fork ? 'x/r' : 'o/r' } }, base: { repo: { full_name: 'o/r' } } })
      }
      throw new Error(`unexpected gh ${args.join(' ')}`)
    }
    return { puts, calls, w: appWorktrees(none, none, undefined, THIS_APP, gh), gh }
  }

  it('고위험 PR: 까닭과 끝 커밋을 REST로 읽어 카드를 띄울 수 있고, 허락한 그 커밋만 합친다', async () => {
    const f = mergeGh({ file: RISKY })
    expect(await f.w.risk!(none, 'claude/x')).toEqual({ number: 7, head: H1, files: [RISKY] })
    for (const o of [undefined, { riskOk: H2 }]) await expect(f.w.merge(none, 'claude/x', o)).rejects.toMatchObject({ status: 409 })
    expect(f.puts).toEqual([])
    expect(await f.w.merge(none, 'claude/x', { riskOk: H1 })).toEqual({ number: 7, sha: 'f'.repeat(40) })
    expect(f.puts).toEqual([['api', '--method', 'PUT', 'repos/{owner}/{repo}/pulls/7/merge', '-f', 'merge_method=squash', '-f', `sha=${H1}`, '-f', 'commit_title=고침 (#7)', '-f', 'commit_message=설명']])
  })

  it('옛 커밋에 개인 이메일이 있어도 합친 커밋의 글에는 없다: gh로도 REST로도 앱이 글을 넘긴다 (12/29)', async () => {
    const CLAUDE = 'Co-Authored-By: Claude <noreply@anthropic.com>', emails = ['Person@example.com', 'person@example.com']
    const commits = [
      { message: `첫 고침\n\n근본 원인: 까닭\n\n${CLAUDE}`, emails, merge: false },
      { message: "Merge branch 'main'", emails, merge: true },
      { message: `둘째 고침\n\nperson@example.com 을 씀\n\nSigned-off-by: P <person@example.com>\nCo-authored-by: Q <q@example.org>\n${CLAUDE}`, emails, merge: false },
    ]
    const want = `* 첫 고침\n\n근본 원인: 까닭\n\n* 둘째 고침\n\n(이메일) 을 씀\n\n---------\n\n${CLAUDE}`
    const rest = mergeGh({ commits })
    await rest.w.merge(none, 'claude/x')
    expect(rest.puts[0]!.slice(-1)).toEqual([`commit_message=${want}`])
    const cli = mergeGh({ commits, graphql: 'merge', mergeOk: true })
    await cli.w.merge(none, 'claude/x').catch(() => undefined) // 합친 커밋을 읽는 가짜 gh는 없다
    const sent = cli.calls.find((c) => c[0] === 'pr' && c[1] === 'merge')!
    expect(sent[sent.indexOf('--body') + 1]).toBe(want)
    // 한 주소가 다른 주소의 뒷부분이어도 긴 주소의 앞부분이 남지 않는다
    const nested = mergeGh({ commits: [{ message: '고침\n\nfirst.last@example.com 과 last@example.com', emails: ['last@example.com', 'first.last@example.com'], merge: false }] })
    await nested.w.merge(none, 'claude/x')
    expect(nested.puts[0]!.slice(-1)).toEqual(['commit_message=(이메일) 과 (이메일)'])
    // 빈 글이면 GitHub이 제 글을 쓸 수 있다: 설명이 없는 커밋 하나면 그 제목을 넘긴다
    const bare = mergeGh({ commits: [{ message: '고침', emails, merge: false }] })
    await bare.w.merge(none, 'claude/x')
    expect(bare.puts[0]!.slice(-1)).toEqual(['commit_message=고침'])
  })

  it('확인한 뒤 끝 커밋이 바뀌면 REST로도 합치지 않는다', async () => {
    // 파일 목록을 읽는 사이에 두 번 바뀜: 다 읽지 못한 것으로 본다
    expect(await mergeGh({ heads: [H1, H2, H1, H2] }).w.risk!(none, 'claude/x')).toEqual({ number: 7, head: H2, files: [], unread: true })
    // 관문을 지난 뒤, 합치기 앞에 바뀜
    const a = mergeGh({ heads: [H1, H1, H2] })
    await expect(a.w.merge(none, 'claude/x')).rejects.toMatchObject({ status: 409 })
    expect(a.puts).toEqual([])
    // 합치는 순간에 바뀜: GitHub이 거절한다
    await expect(mergeGh({ atMerge: H2 }).w.merge(none, 'claude/x')).rejects.toThrow('Head branch was modified')
  })

  it('읽은 뒤 합치기에서 한도가 차도 REST로 합친다', async () => {
    const f = mergeGh({ graphql: 'merge' })
    expect(await f.w.merge(none, 'claude/x')).toEqual({ number: 7, sha: 'f'.repeat(40) })
    expect(f.puts).toHaveLength(1)
  })

  it('fork · 초안 · 부딪힌 PR을 막는 것도 그대로다', async () => {
    for (const o of [{ fork: true }, { fork: 'gone' as const }, { draft: true }]) {
      const f = mergeGh(o)
      await expect(f.w.merge(none, 'claude/x')).rejects.toMatchObject({ status: 409 })
      expect(f.puts).toEqual([])
    }
    expect(await mergeGh({ mergeable: false }).w.conflicted!(none, 'claude/x')).toBe(true)
    expect(await mergeGh({ mergeable: true }).w.conflicted!(none, 'claude/x')).toBe(false)
  })

  it('설명을 붙인 합치기도 REST로 같은 글을 보내고, 합치기 전의 시험 커밋은 합친 커밋으로 보지 않는다', async () => {
    const f = mergeGh()
    expect(await prView(f.gh, none, 7, 'mergeCommit')).toMatchObject({ mergeCommit: null })
    expect(await squashMerge(f.gh, none, 7, { subject: '제목', body: '@글', head: H1 })).toBe('f'.repeat(40))
    expect(f.puts[0]!.slice(-4)).toEqual(['-f', 'commit_title=제목', '-f', 'commit_message=@글'])
    expect(await prView(f.gh, none, 7, 'mergeCommit')).toMatchObject({ mergeCommit: { oid: 'e'.repeat(40) } })
  })

  it('GitHub이 합치게 두는 상태일 때만 REST로 합친다: REST에는 gh가 스스로 멈추는 것이 없다 (12/28 독립 검토)', async () => {
    for (const state of ['blocked', 'behind', 'dirty', 'draft', 'unknown', null, 'something_new']) {
      const f = mergeGh({ file: RISKY, state })
      await expect(f.w.merge(none, 'claude/x', { riskOk: H1 }), String(state)).rejects.toMatchObject({ status: 409, message: expect.stringContaining(state === 'unknown' || state === null ? '잠시 뒤 다시' : `(${state})`) })
      expect(f.puts, String(state)).toEqual([])
    }
    for (const state of ['clean', 'unstable', 'has_hooks']) {
      const f = mergeGh({ file: RISKY, state })
      expect((await f.w.merge(none, 'claude/x', { riskOk: H1 })).sha, state).toBe('f'.repeat(40))
      expect(f.puts, state).toHaveLength(1)
    }
    // 상태를 읽을 때 끝 커밋이 다르면 그 상태를 믿지 않는다
    const g = mergeGh({ heads: [H2] })
    await expect(squashMerge(g.gh, none, 7, { subject: 's', head: H1 })).rejects.toMatchObject({ status: 409 })
    expect(g.puts).toEqual([])
  })

  it('앱이 연 초안: 초안을 푸는 것이 한도로 실패하면 풀리는 때를 알리고 합치지 않는다', async () => {
    const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-ghrest-draft-')), dir = path.join(base, 'worktrees', 'wt')
    try {
      fs.mkdirSync(dir, { recursive: true })
      writeTaken(dir, { branch: 'claude/x', taken: false, pr: 7 })
      const f = mergeGh({ draft: true })
      const e = await f.w.merge(dir, 'claude/x').catch((x: unknown) => x)
      expect(e).toBeInstanceOf(GhLimited)
      expect(e).toMatchObject({ status: 429, message: expect.stringContaining('09:05') })
      expect(f.calls).toContainEqual(['pr', 'ready', '7'])
      expect(f.puts).toEqual([])
    } finally { fs.rmSync(base, { recursive: true, force: true }) }
  })

  it('앱 문서의 일: REST로 합쳐도 설명에 있던 기록 줄은 빠지고 그 일의 기록만 붙는다', async () => {
    const fake = savedLine('docs/other.md', '글'), own = savedLine('docs/a.md', '글')
    const f = mergeGh({ body: `바꾼 글\r\n${fake}\r\n끝` })
    await f.w.merge(none, 'claude/x', { keep: { title: '앱 문서: 「글」 고침', records: [own] } })
    expect(f.puts[0]!.slice(-4)).toEqual(['-f', 'commit_title=앱 문서: 「글」 고침 (#7)', '-f', `commit_message=바꾼 글\n끝\n\n${own}`])
  })

  it('한도가 아닌 오류면 REST로 합치지 않는다', async () => {
    const calls: string[][] = []
    const gh = async (_d: string, args: string[]): Promise<string> => { calls.push(args); throw fail('Pull request is not mergeable: the base branch policy prohibits the merge.') }
    await expect(squashMerge(gh, none, 7, { subject: 's', head: H1 })).rejects.toThrow('not mergeable')
    expect(calls).toHaveLength(1)
  })
})

describe('합치는 순간 main이 바뀌었을 때 (12/28 피드백 「app_merge」)', () => {
  const H1 = '1'.repeat(40), H2 = '2'.repeat(40), RISKY = 'apps/server/src/agentPolicy.ts'
  const MOVED = 'GraphQL: Base branch was modified. Review and try the merge again. (mergePullRequest)'
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout'] }) })
  afterEach(() => { vi.useRealTimers() })
  /** 가짜 gh: 합치기가 errors의 차례대로 실패하고 다 쓰면 합친다. after = 첫 합치기가 실패한 뒤의 PR */
  function movedGh(errors: string[], after: { head?: string; mergeable?: string; check?: string; merged?: boolean; still?: () => void } = {}) {
    const merges: string[][] = []
    let merged = false
    const gh = async (_dir: string, args: string[]): Promise<string> => {
      const now = merges.length ? after : {}
      if (args.some((a) => a.includes('/pulls/7/commits'))) return JSON.stringify({ message: '고침\n\n설명\n\nCo-authored-by: A <a@example.com>', emails: ['a@example.com'], merge: false })
      if (args[0] === 'api') return JSON.stringify([RISKY, null])
      if (args[1] === 'list') return JSON.stringify([{ number: 7, url: 'u', isCrossRepository: false }])
      if (args[1] === 'checks') return JSON.stringify([{ name: 'check', state: now.check ?? 'SUCCESS' }])
      if (args[1] === 'merge') {
        merges.push(args)
        const e = errors[merges.length - 1]
        if (e) throw fail(e)
        merged = true
        return ''
      }
      return JSON.stringify({ title: '고침', headRefOid: now.head ?? H1, changedFiles: 1, isDraft: false, isCrossRepository: false, mergeable: now.mergeable ?? 'MERGEABLE', mergeCommit: merged || now.merged ? { oid: 'f'.repeat(40) } : null })
    }
    const w = appWorktrees(none, none, undefined, { ...THIS_APP, ciPaths: undefined, testCheck: undefined }, gh)
    const merge = async () => {
      const done = w.merge(none, 'claude/x', { riskOk: H1, ...(after.still && { still: after.still }) }).catch((e: unknown) => e)
      await vi.runAllTimersAsync()
      return done
    }
    return { merges, merge }
  }

  it('허락한 그 커밋을 스스로 다시 합친다 (GraphQL · REST의 글, 충돌을 계산하는 중이어도)', async () => {
    for (const [errors, mergeable] of [[[MOVED], 'MERGEABLE'], [[MOVED, 'gh: Base branch was modified. Review and try the merge again. (HTTP 405)'], 'UNKNOWN']] as const) {
      const f = movedGh([...errors], { mergeable })
      expect(await f.merge()).toEqual({ number: 7, sha: 'f'.repeat(40) })
      expect(f.merges).toHaveLength(errors.length + 1)
      // 다시 합칠 때도 앱이 지은 글을 넘긴다: 빠지면 GitHub이 브랜치 커밋의 이메일을 적는다 (squashText.ts)
      for (const m of f.merges) expect(m).toEqual(['pr', 'merge', '7', '--squash', '--subject', '고침 (#7)', '--body', '설명', '--match-head-commit', H1])
    }
  })

  it('다시 읽은 끝 커밋 · 충돌 · CI가 하나라도 다르면 다시 합치지 않는다', async () => {
    for (const [after, why] of [[{ head: H2 }, '끝 커밋이 달라져'], [{ mergeable: 'CONFLICTING' }, 'main과 부딪혀'], [{ check: 'FAILURE' }, 'CI가 통과한'], [{ check: 'IN_PROGRESS' }, 'CI가 통과한']] as const) {
      const f = movedGh([MOVED], after)
      expect(await f.merge(), why).toMatchObject({ status: 409, message: expect.stringContaining(why) })
      expect(f.merges, why).toHaveLength(1)
    }
  })

  it('쉬는 사이 보류 · 승인 취소가 걸리면 멈추고, 다른 곳에서 이미 합쳤으면 합친 것으로 답한다', async () => {
    const f = movedGh([MOVED], { still: () => { throw new Error('보류함') } })
    expect(await f.merge()).toMatchObject({ message: '보류함' })
    expect(f.merges).toHaveLength(1)
    const g = movedGh([MOVED], { merged: true })
    expect(await g.merge()).toEqual({ number: 7, sha: 'f'.repeat(40) })
    expect(g.merges).toHaveLength(1)
    // 앱 문서의 관문: 처음에는 승인되어 있었고 다시 합치기 앞에 취소됨
    let withdrawn: string | null = null
    const asked = vi.fn()
    const work = { ...sampleAppWork(none), merge: async (_d: string, _b: string, o?: { still?: () => void | Promise<void> }) => { await o?.still?.(); withdrawn = '명세'; await o?.still?.(); return { number: 7, sha: '' } } }
    await expect(guardDocs(work, async () => withdrawn, () => undefined).merge('d', 'claude/x', { still: asked })).rejects.toThrow('승인을 취소한')
    expect(asked).toHaveBeenCalled()
  })

  it('GraphQL 한도가 찬 REST의 길: 거절 뒤 GitHub이 계산하는 중(unknown)이면 더 기다렸다 합친다. 처음부터 unknown이면 전처럼 멈춘다', async () => {
    const restGh = (states: string[]) => {
      const puts: string[][] = []
      const gh = async (_dir: string, args: string[]): Promise<string> => {
        if (args[0] === 'pr') throw fail(GRAPHQL)
        if (args.includes('PUT')) {
          puts.push(args)
          if (puts.length === 1) throw fail('gh: Base branch was modified. Review and try the merge again. (HTTP 405)')
          return JSON.stringify({ sha: 'f'.repeat(40), merged: true })
        }
        // 다시 확인하는 읽기(prView)와 합치기 바로 앞의 읽기(restReady)가 같은 주소를 부른다
        const state = states.length > 1 ? states.shift()! : states[0]!
        return JSON.stringify({ title: '고침', body: null, draft: false, changed_files: 1, mergeable: null, mergeable_state: state, merged: false, merge_commit_sha: null, head: { sha: H1, repo: { full_name: 'o/r' } }, base: { repo: { full_name: 'o/r' } } })
      }
      const run = async () => {
        const done = mergeSteady(gh, none, 7, { subject: 's', body: '설명', head: H1 }, { ciOk: async () => true }).catch((e: unknown) => e)
        await vi.runAllTimersAsync()
        return done
      }
      return { puts, run }
    }
    const f = restGh(['clean', 'unknown', 'unknown', 'clean'])
    expect(await f.run()).toBe('f'.repeat(40))
    expect(f.puts).toHaveLength(2)
    for (const p of f.puts) expect(p).toEqual(expect.arrayContaining([`sha=${H1}`, 'commit_message=설명']))
    const g = restGh(['unknown'])
    expect(await g.run()).toMatchObject({ status: 409, message: expect.stringContaining('잠시 뒤 다시') })
    expect(g.puts).toEqual([])
  })

  it('계속 거절되면 세 번만 더 하고 GitHub의 오류를 던진다. 다른 거절은 다시 하지 않는다', async () => {
    const f = movedGh(Array<string>(9).fill(MOVED))
    expect(await f.merge()).toMatchObject({ stderr: MOVED })
    expect(f.merges).toHaveLength(MERGE_WAITS.length + 1)
    for (const s of ['GraphQL: Head branch was modified. Review and try the merge again. (mergePullRequest)', 'Pull request is not mergeable: the base branch policy prohibits the merge.']) {
      const g = movedGh([s])
      expect(await g.merge()).toMatchObject({ stderr: s })
      expect(g.merges).toHaveLength(1)
    }
  })
})

describe('GitHub 호출 한도', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  it('한도 오류만 알아본다', () => {
    for (const s of [GRAPHQL, REST, 'You have exceeded a secondary rate limit.']) expect(isGhLimit(fail(s)), s).toBe(true)
    for (const e of [fail('no checks reported'), Object.assign(new Error('Command failed: gh pr view fix-secondary rate limit'), { stderr: 'not found' }), new Error('spawn gh ENOENT'), undefined, 'x']) expect(isGhLimit(e)).toBe(false)
  })

  it('GraphQL 한도가 차도 app_checks가 REST로 검사를 읽는다', async () => {
    const f = fakeGh({ runs: [run('check'), run('shots', { conclusion: 'skipped' })], statuses: [{ context: 'old', state: 'success', target_url: null }] })
    const r = await checks(f.gh)
    expect(r).toMatchObject({ pr: 7, done: true, ok: true })
    expect(r.checks.map((c) => `${c.name}:${c.state}`)).toEqual(['check:SUCCESS', 'shots:SKIPPED', 'old:SUCCESS'])
    expect(f.calls.find((a) => a[1]?.includes('/pulls?'))![1]).toContain('head={owner}%3Aclaude%2Fx')
    expect(await checks(fakeGh({ runs: [run('check', { status: 'in_progress', conclusion: null })] }).gh)).toMatchObject({ done: false, ok: false, checks: [{ state: 'IN_PROGRESS' }] })
    expect(await checks(fakeGh({ runs: [run('check', { conclusion: 'failure', details_url: null })] }).gh)).toMatchObject({ done: true, ok: false })
  })

  it('같은 워크플로가 다시 돈 것은 마지막 것만, 다른 워크플로의 같은 이름은 실패를 가리지 않는다', async () => {
    const old = run('check', { conclusion: 'failure', details_url: null, suite: 1 }), later = run('check', { suite: 2, started_at: '2026-12-27T01:00:00Z' })
    const flows = (b: number) => [{ suite: 1, workflow: 5, event: 'pull_request' }, { suite: 2, workflow: b, event: 'pull_request' }]
    expect(await checks(fakeGh({ runs: [later, old], flows: flows(5) }).gh)).toMatchObject({ ok: true, checks: [{ state: 'SUCCESS' }] })
    expect(await checks(fakeGh({ runs: [later, old], flows: flows(6) }).gh)).toMatchObject({ done: true, ok: false })
    expect(await checks(fakeGh({ runs: [later, old] }).gh)).toMatchObject({ done: true, ok: false })
    // 차례를 모르거나 같은 때면 실패를 남긴다. 결과를 모르는 끝난 검사는 통과가 아니다
    for (const started_at of [null, old.started_at]) for (const runs of [[{ ...later, started_at }, old], [old, { ...later, started_at }]]) {
      expect(await checks(fakeGh({ runs, flows: flows(5) }).gh)).toMatchObject({ done: true, ok: false })
    }
    expect(await checks(fakeGh({ runs: [run('check', { conclusion: null })] }).gh)).toMatchObject({ done: false, ok: false })
    // 다시 돌기를 기다리는 것은 지난 결과보다 새것이다
    expect(await checks(fakeGh({ runs: [old, { ...later, status: 'queued', conclusion: null, started_at: null }], flows: flows(5) }).gh)).toMatchObject({ done: false, checks: [{ state: 'QUEUED' }] })
  })

  it('main과 부딪힌 것도 REST로 알고, fork의 PR은 이 대화의 것이 아니다', async () => {
    expect(await checks(fakeGh({ runs: [run('protected')], mergeable: false }).gh)).toMatchObject({ ok: false, conflict: true })
    const own = { full_name: 'o/r' }, fork = { number: 7, html_url: 'u', head: { ref: 'claude/x', repo: { full_name: 'x/r' } }, base: { repo: own } }
    // 다른 브랜치의 PR이 섞여 와도 고르지 않는다
    const pulls = [fork, { ...fork, head: { ref: 'claude/x', repo: null } }, { ...fork, head: { ref: 'claude/y', repo: own } }]
    expect((await checks(fakeGh({ pulls }).gh)).pr).toBeUndefined()
  })

  it('REST 한도도 찼으면 먼저 풀리는 때를 적은 429. 다른 오류는 그대로 던진다', async () => {
    const at = new Date(2026, 11, 27, 9, 5)
    const e = await checks(fakeGh({ rest: false, reset: at.getTime() / 1000 }).gh).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(GhLimited)
    expect(e).toMatchObject({ status: 429, resetAt: at.getTime(), message: expect.stringContaining('09:05') })
    await expect(checks(async () => { throw fail('HTTP 502') })).rejects.toThrow('HTTP 502')
  })

  it('github_read: pr-checks는 REST로 읽고, 나머지는 풀리는 때를 알린다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ghrest-'))
    dirs.push(dir)
    execFileSync('git', ['init', '-q', dir])
    execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/example/app.git'])
    const f = fakeGh({ runs: [run('check')], reset: new Date(2026, 11, 27, 9, 5).getTime() / 1000 })
    const targets = [{ kind: 'app' as const, dir }]
    for (const q of [{ number: 7 }, { branch: 'claude/x' }]) expect(await centralGh(targets, { what: 'pr-checks', ...q }, f.gh)).toMatchObject({ ok: true, text: expect.stringMatching(/^Read through REST.*\ncheck\tsuccess\thttps/) })
    expect(await centralGh(targets, { what: 'pr-list' }, f.gh)).toMatchObject({ ok: false, text: expect.stringContaining('09:05') })
  })

  it('두 한도가 다른 때에 풀리면: 대신 읽는 길이 없는 호출은 그 명령이 쓴 한도의 때, 있는 호출은 먼저 풀리는 때', async () => {
    const at = (h: number, m: number) => new Date(2026, 11, 27, h, m).getTime()
    for (const [core, graphql] of [[at(9, 5), at(9, 40)], [at(9, 40), at(9, 5)]] as const) {
      const gh = (stderr: string) => async (_dir: string, args: string[]) => {
        if (args[1] === 'rate_limit') return JSON.stringify({ resources: { core: { remaining: 0, reset: core / 1000 }, graphql: { remaining: 0, reset: graphql / 1000 } } })
        throw fail(stderr)
      }
      const down = (stderr: string) => () => Promise.reject(fail(stderr))
      await expect(orRest(gh(GRAPHQL), none, down(GRAPHQL))).rejects.toMatchObject({ resetAt: graphql })
      await expect(orRest(gh(REST), none, down(REST))).rejects.toMatchObject({ resetAt: core })
      await expect(orRest(gh(REST), none, down(GRAPHQL), down(REST))).rejects.toMatchObject({ resetAt: at(9, 5) })
    }
  })
})
