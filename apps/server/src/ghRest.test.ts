// GitHub의 GraphQL 호출 한도가 찼을 때 (12/27 피드백 「app_checks」): 전에는 app_checks가 500으로 끝나 CI를 볼 수 없었다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { appWorktrees, THIS_APP } from './appWorktree.js'
import { centralGh } from './centralGh.js'
import { GhLimited, isGhLimit, orRest } from './ghRest.js'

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
