// 피드백 처리의 결과로 적는 PR (feedbackFixedBy.ts): 끝내 ✓를 달 수 없을 번호는 적지 않는다 (12/26 독립 검토)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mainPrChecker, prChecker, prReader, type PrOnGithub } from './commitsInApp.js'
import { fixedByPr, prInAppOrThrow, type FixedByDeps } from './feedbackFixedBy.js'

const merged: PrOnGithub = { state: 'MERGED', base: 'main', sha: 'abc1234' }
/** GitHub의 답 하나로 묻는다. 도는 앱에는 없는 PR */
const ask = (v: PrOnGithub, onMain?: boolean) => fixedByPr({ prInApp: async () => false, prOnMain: async () => onMain, prOnGithub: async () => v }, 7)

describe('다른 대화의 PR을 결과로 적기', () => {
  it('도는 앱에 있는 PR은 GitHub을 묻지 않고 받는다', async () => {
    const prOnGithub = vi.fn(async (): Promise<PrOnGithub> => 'none')
    expect(await fixedByPr({ prInApp: async () => true, prOnGithub }, 7)).toBe('app')
    expect(prOnGithub).not.toHaveBeenCalled()
  })

  it('합쳐졌지만 도는 앱에 없는 PR은 받고 나중이라고 알린다', async () => {
    expect(await ask(merged, true)).toBe('later')
  })

  it('없는 번호 · 열린 PR · 닫힌 PR · main이 아닌 곳에 합친 PR · 되돌린 PR은 까닭과 함께 거절한다', async () => {
    await expect(ask('none')).rejects.toThrow(/#7이 없습니다/)
    await expect(ask({ state: 'OPEN', base: 'main' })).rejects.toThrow(/아직 합쳐지지 않았습니다/)
    await expect(ask({ state: 'CLOSED', base: 'main' })).rejects.toThrow(/닫혔습니다/)
    await expect(ask({ ...merged, base: 'dev' })).rejects.toThrow(/dev에 합쳐졌습니다/)
    await expect(ask(merged, false)).rejects.toThrow(/되돌려졌거나/)
  })

  it('GitHub을 읽지 못하면 거절하고, 되풀이하지 말라고 한다', async () => {
    await expect(fixedByPr({ prInApp: async () => false, prOnGithub: async () => { throw new Error('offline') } }, 7)).rejects.toThrow(/읽지 못해.*되풀이하지 말고/)
    await expect(fixedByPr({}, 7)).rejects.toThrow(/읽지 못해/)
  })

  it('app(✓)은 PR이 도는 앱에 있을 때만, 없으면 업데이트 뒤에 보내라고 한다', async () => {
    expect(await prInAppOrThrow({ prInApp: async () => true }, '#7')).toBe(true)
    await expect(prInAppOrThrow({ prInApp: async () => false }, '#7')).rejects.toThrow(/앱에 들어온 뒤 확인/)
    await expect(prInAppOrThrow({}, '#7')).rejects.toThrow(/확인할 수 없어/)
    await expect(prInAppOrThrow({ prInApp: async () => true }, undefined)).rejects.toThrow(/pr/)
  })
})

// 앱 저장소의 origin/main은 아직 옛것이고, main에는 그 뒤로 합침과 되돌림이 들어와 있다 (12/26 재검토)
describe('도는 앱보다 새 main에서 되돌린 PR', () => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
  let tmp: string, root: string, far: string
  const g = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  const commit = (title: string) => { g(far, 'commit', '-q', '--allow-empty', '-m', title); return g(far, 'rev-parse', 'HEAD') }
  const deps = (running: string, sha: string): FixedByDeps => ({
    prInApp: prChecker(root, running), prOnMain: mainPrChecker(root),
    prOnGithub: async () => ({ state: 'MERGED', base: 'main', sha }),
  })
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-fixedby-'))
    far = path.join(tmp, 'far'); root = path.join(tmp, 'root')
    fs.mkdirSync(far)
    g(far, 'init', '-q', '-b', 'main')
    commit('처음 (#1)')
    g(tmp, 'clone', '-q', far, root)
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('합침도 되돌림도 아직 앱에 없으면 거절한다. 되돌리지 않았으면 나중으로 받는다', async () => {
    const running = g(root, 'rev-parse', 'HEAD')
    const sha = commit('목차 고침 (#7)')
    expect(await fixedByPr(deps(running, sha), 7)).toBe('later')
    commit('Revert "목차 고침 (#7)" (#8)')
    await expect(fixedByPr(deps(running, sha), 7)).rejects.toThrow(/되돌려졌거나/)
  })

  it('합침은 앱에 있고 되돌림만 앱에 없어도 거절한다', async () => {
    const sha = commit('목차 고침 (#7)')
    g(root, 'fetch', '-q', 'origin')
    expect(await fixedByPr(deps(sha, sha), 7)).toBe('app')
    commit('Revert "목차 고침 (#7)" (#8)')
    await expect(fixedByPr(deps(sha, sha), 7)).rejects.toThrow(/되돌려졌거나/)
  })

  it('main을 받지 못하면, 앱에 없는 PR은 거절하고 앱에 있는 PR은 받는다', async () => {
    const running = g(root, 'rev-parse', 'HEAD')
    const sha = commit('목차 고침 (#7)')
    g(root, 'fetch', '-q', 'origin')
    fs.renameSync(far, path.join(tmp, 'gone'))
    await expect(fixedByPr(deps(running, sha), 7)).rejects.toThrow(/읽지 못해.*되풀이하지 말고/)
    expect(await fixedByPr(deps(sha, sha), 7)).toBe('app')
  })
})

describe('GitHub에서 PR 하나 읽기', () => {
  it('상태 · 합친 곳 · 합친 커밋을 읽는다', async () => {
    const calls: string[][] = []
    const read = prReader(async (_dir, args) => { calls.push(args); return JSON.stringify({ state: 'MERGED', baseRefName: 'main', mergeCommit: { oid: 'abc1234' } }) }, '/repo')
    expect(await read(7)).toEqual(merged)
    expect(calls).toEqual([['pr', 'view', '7', '--json', 'state,baseRefName,mergeCommit']])
    expect(await prReader(async () => JSON.stringify({ state: 'OPEN', baseRefName: 'main', mergeCommit: null }), '/repo')(7)).toEqual({ state: 'OPEN', base: 'main' })
  })

  it('없는 번호만 none이고, 연결 · 로그인 · 저장소 오류는 던진다', async () => {
    const fail = (stderr: string) => prReader(async () => { throw Object.assign(new Error('Command failed: gh pr view 7'), { stderr }) }, '/repo')(7)
    expect(await fail('GraphQL: Could not resolve to a PullRequest with the number of 7. (repository.pullRequest)')).toBe('none')
    await expect(fail('error connecting to api.github.com')).rejects.toThrow()
    await expect(fail('GraphQL: Could not resolve to a Repository with the name x/y. (repository)')).rejects.toThrow()
  })
})
