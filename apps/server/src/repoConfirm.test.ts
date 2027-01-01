// 확정 카드의 일 (명세 95): 시험 저장소(맨 저장소가 GitHub 자리)와 가짜 gh로, 카드의 커밋만 올리고 합치는지와 멈추는 까닭을 본다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ConfirmCard } from '@rw/core/contract/agentConfirm'
import { checksOf, inspectBranch, prBody, realIO, runConfirm, type ConfirmIO } from './repoConfirm.js'

const SLUG = 'sample/tools'
let root: string, repo: string, far: string, tmp: string
const g = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=Writer', '-c', 'user.email=writer@example.com', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const commit = (file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text); g(repo, 'add', '-A'); g(repo, 'commit', '-qm', file); return g(repo, 'rev-parse', 'HEAD') }

beforeEach(() => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-confirm-'))
  repo = path.join(root, 'repo'); far = path.join(root, 'far.git'); tmp = path.join(root, 'tmp')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', far])
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  commit('a.md', 'one')
  g(repo, 'remote', 'add', 'origin', far)
  g(repo, 'push', '-q', 'origin', 'main')
  g(repo, 'switch', '-qc', 'feature/x')
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

interface Fake { priv: boolean; push: boolean; mergeCommit: boolean; login: boolean; checks: object[]; mergeable: string; status: string; squash?: boolean; onView?: () => void }
/** 가짜 GitHub: 올린 것은 맨 저장소에 실제로 있고, 합치기는 그 저장소에서 merge commit을 만든다 */
function hub(over: Partial<Fake> = {}) {
  const o: Fake = { priv: true, push: true, mergeCommit: true, login: true, checks: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }], mergeable: 'MERGEABLE', status: 'CLEAN', ...over }
  const calls: string[][] = []
  let open = false, merged = '', body = ''
  const tip = () => g(far, 'rev-parse', 'refs/heads/feature/x')
  const io: ConfirmIO = {
    pollMs: 1, settleMs: 0, blockedMs: 5, waitMs: 60_000,
    remote: async () => ({ slug: SLUG, url: far }),
    gh: async (args) => {
      calls.push(args)
      if (!o.login) throw Object.assign(new Error('x'), { stderr: 'To get started with GitHub CLI, please run:  gh auth login' })
      if (args[1]?.includes('/commits/')) return JSON.stringify({ parents: g(far, 'log', '-1', '--format=%P', args[1].split('/').at(-1)!).split(' ').map((sha) => ({ sha })) })
      if (args[0] === 'api') return JSON.stringify({ full_name: SLUG, private: o.priv, default_branch: 'main', allow_merge_commit: o.mergeCommit, permissions: { push: o.push } })
      expect(args[args.indexOf('--repo') + 1]).toBe(SLUG)
      if (args[1] === 'list') return JSON.stringify(open ? [{ number: 12, url: 'https://github.com/sample/tools/pull/12', isCrossRepository: false }] : [])
      if (args[1] === 'create') { open = true; body = args[args.indexOf('--body') + 1]!; return '' }
      if (args[1] === 'view') {
        o.onView?.()
        return JSON.stringify({ state: merged ? 'MERGED' : 'OPEN', headRefOid: merged || tip(), baseRefName: 'main', isDraft: false, mergeable: o.mergeable, mergeStateStatus: o.status, statusCheckRollup: o.checks, mergeCommit: merged ? { oid: g(far, 'rev-parse', 'main') } : null })
      }
      if (args[1] === 'merge') {
        const want = args[args.indexOf('--match-head-commit') + 1]!
        expect(args).toContain('--merge')
        if (want !== tip()) throw new Error('head changed')
        const tree = g(far, 'merge-tree', '--write-tree', 'main', want)
        g(far, 'update-ref', 'refs/heads/main', g(far, 'commit-tree', tree, '-p', 'main', ...(o.squash ? [] : ['-p', want]), '-m', 'merge'))
        merged = want
        return ''
      }
      throw new Error(`unexpected ${args.join(' ')}`)
    },
  }
  return { io, o, calls, body: () => body, writes: () => calls.filter((c) => c[1] === 'create' || c[1] === 'merge').map((c) => c[1]) }
}
const farHas = (branch: string) => { try { return g(far, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) } catch { return '' } }
const card = async (io: ConfirmIO, commits: string[], over: Partial<ConfirmCard> = {}): Promise<ConfirmCard> => ({
  kind: 'confirm', at: new Date().toISOString(), id: 'c1', machine: 'mac', ...await inspectBranch(io, repo, tmp, { branch: 'feature/x', title: '고침', items: [{ text: '하나 고친다', commits }] }),
  answer: 'confirm', answeredAt: new Date().toISOString(), state: 'pushing', ...over,
})
const run = async (io: ConfirmIO, it: ConfirmCard) => { await runConfirm(io, repo, tmp, it, { save: () => {}, alive: () => true }); return it }

describe('확정 카드의 자료', () => {
  it('C1 · C5 카드를 여는 것은 아무것도 올리지 않고, 설명 없는 커밋을 따로 센다', async () => {
    const h = hub(), one = commit('b.md', 'b'), two = commit('dir/한글.md', 'c')
    const got = await inspectBranch(h.io, repo, tmp, { branch: 'feature/x', title: '고침', items: [{ text: '하나', commits: [one.slice(0, 8)] }] })
    expect(got).toMatchObject({ repo: { slug: SLUG, name: 'tools', public: false }, base: 'main', head: two, files: 2, items: [{ text: '하나', commits: [one] }], loose: { n: 1, shas: [two] } })
    expect(farHas('feature/x')).toBe('')
    expect(h.writes()).toEqual([])
    expect(fs.readdirSync(tmp)).toEqual([]) // 잠깐 만든 저장소를 치운다
  })
  it('C5 근거 커밋이 그 브랜치가 더한 것이 아니거나, 브랜치가 없거나 기본 브랜치면 거절한다', async () => {
    const h = hub(), one = commit('b.md', 'b'), main = g(repo, 'rev-parse', 'main')
    const ask = (branch: string, c: string) => inspectBranch(h.io, repo, tmp, { branch, title: 't', items: [{ text: 'x', commits: [c] }] })
    await expect(ask('feature/x', 'deadbeef')).rejects.toThrow('근거 커밋')
    await expect(ask('feature/x', main)).rejects.toThrow('근거 커밋')
    await expect(ask('nope', one)).rejects.toThrow('없습니다')
    await expect(ask('main', main)).rejects.toThrow('기본 브랜치')
    for (const bad of ['@{-1}', 'feature/\u202ex']) await expect(ask(bad, one)).rejects.toThrow('이름')
  })
  it('LFS를 쓰는 저장소는 거절한다', async () => {
    const one = commit('data/.gitattributes', '*.bin filter=lfs diff=lfs merge=lfs -text\n')
    await expect(card(hub().io, [one])).rejects.toThrow('LFS')
  })
  it('GitHub가 아니거나 꼴이 다른 origin은 쓰지 않는다', async () => {
    const at = async (url: string) => { g(repo, 'remote', 'set-url', 'origin', url); return realIO.remote(repo) }
    expect(await at('https://github.com/sample/tools.git')).toEqual({ slug: SLUG, url: 'https://github.com/sample/tools.git' })
    expect((await at('git@github.com:sample/tools.git'))?.slug).toBe(SLUG)
    for (const bad of ['https://git.example.com/sample/tools', 'ext::sh -c touch% x github.com/sample/tools', 'https://example.com/github.com/sample/tools', far]) expect(await at(bad), bad).toBeNull()
  })
  it('C7 공개인지 읽지 못하면 공개로 본다', async () => {
    const one = commit('b.md', 'b')
    g(repo, 'fetch', '-q', 'origin')
    expect((await card(hub({ login: false }).io, [one])).repo.public).toBe(true)
  })
  // 12/23 독립 검토에서 나온 것
  it('.git/shallow가 다른 파일을 가리켜도 그 글이 새지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), secret = path.join(root, 'secret')
    fs.writeFileSync(secret, 'token-1234\n')
    const seen: string[] = []
    // 끝 커밋을 읽은 뒤에 바로가기로 바뀌는 때: 저장소를 묻는 gh 자리에서 바꾼다
    const io: ConfirmIO = { ...h.io, gh: async (a) => { if (!fs.existsSync(path.join(repo, '.git', 'shallow'))) fs.symlinkSync(secret, path.join(repo, '.git', 'shallow')); return h.io.gh(a) } }
    await card(io, [one]).catch((e: unknown) => seen.push(String(e)))
    fs.rmSync(path.join(repo, '.git', 'shallow'), { force: true })
    const it1 = await card(h.io, [one])
    await run(io, it1)
    expect([...seen, JSON.stringify(it1)].join()).not.toContain('token-1234')
  })
  it('없는 객체를 받으러 저장소 설정의 명령을 돌리지 않는다', async () => {
    const h = hub(), mark = path.join(root, 'ran'), cmd = path.join(root, 'cmd')
    commit('b.md', 'b')
    fs.writeFileSync(cmd, `#!/bin/sh\ntouch '${mark}'\nexit 1\n`, { mode: 0o755 })
    for (const [k, v] of [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.promisor', 'true'], ['remote.origin.uploadpack', cmd]] as const) g(repo, 'config', k, v)
    fs.writeFileSync(path.join(repo, '.git', 'refs', 'heads', 'ghost'), `${'ab'.repeat(20)}\n`)
    await expect(inspectBranch(h.io, repo, tmp, { branch: 'ghost', title: 't', items: [{ text: 'x', commits: ['ab'.repeat(20)] }] })).rejects.toThrow('카드를 열지 않습니다')
    expect(fs.existsSync(mark)).toBe(false)
  })
  it('기본 브랜치를 받지 못하면 저장소가 아는 것으로 대신하지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b')
    g(repo, 'fetch', '-q', 'origin')
    await expect(card({ ...h.io, remote: async () => ({ slug: SLUG, url: path.join(root, 'none.git') }) }, [one])).rejects.toThrow('받지 못했습니다')
  })
  it('보이지 않는 글자를 지우고, 이미 열린 PR을 카드에 알린다', async () => {
    const h = hub(), one = commit('b.md', 'b'), first = await card(h.io, [one])
    expect(first.open).toBeUndefined()
    await run(h.io, { ...first, answer: 'pr' })
    const again = await inspectBranch(h.io, repo, tmp, { branch: 'feature/x', title: '고\u202e침', items: [{ text: '하\u200b나', commits: [one] }] })
    expect(again).toMatchObject({ title: '고침', items: [{ text: '하나' }], open: 12 })
  })
})

describe('올리기 · PR · 합치기', () => {
  it('C2 · C3 확정하면 카드의 커밋이 그대로 기본 브랜치에 있다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await run(h.io, await card(h.io, [one]))
    expect(it1).toMatchObject({ state: 'merged', pr: { number: 12 } })
    expect(g(far, 'merge-base', '--is-ancestor', one, 'main')).toBe('')
    expect(g(far, 'log', '-1', '--format=%an <%ae>', one)).toBe('Writer <writer@example.com>')
    expect(h.body()).toBe(prBody(it1))
    expect(h.body()).toContain(`하나 고친다 (${one})`)
  })
  it('C2 PR까지만은 합치지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b')
    expect((await run(h.io, await card(h.io, [one], { answer: 'pr' }))).state).toBe('pr')
    expect(farHas('feature/x')).toBe(one)
    expect(h.writes()).toEqual(['create'])
  })
  // 12/31 피드백: 브랜치만 올리기
  const ONLY: Partial<ConfirmCard> = { only: 'push', answer: 'push' }
  it('브랜치만 올리기는 카드의 커밋만 올리고 PR을 열거나 합치지 않는다. 다시 해도 같다', async () => {
    const h = hub(), one = commit('b.md', 'b'), before = g(far, 'rev-parse', 'main'), it1 = await run(h.io, await card(h.io, [one], ONLY))
    expect(it1.state).toBe('pushed'); expect(it1.pr).toBeUndefined()
    expect((await run(h.io, { ...it1, state: 'pushing' })).state).toBe('pushed') // 올린 뒤 적기 전에 앱이 꺼짐
    expect(farHas('feature/x')).toBe(one)
    expect(g(far, 'rev-parse', 'main')).toBe(before)
    expect(h.writes()).toEqual([])
  })
  it('브랜치만 올리기도 강제로 올리지 않고, 새 커밋 · 권한 없음 · 공개로 바뀜에 멈춘다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one], ONLY)
    h.o.push = false
    expect(await run(h.io, { ...it1 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('권한') })
    h.o.push = true; h.o.priv = false
    expect(await run(h.io, { ...it1 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('공개로') })
    h.o.priv = true
    expect(farHas('feature/x')).toBe('')
    const other = g(far, 'commit-tree', 'main^{tree}', '-p', 'main', '-m', 'other')
    g(far, 'update-ref', 'refs/heads/feature/x', other)
    expect(await run(h.io, { ...it1 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('다른 커밋') })
    commit('c.md', 'c')
    expect(await run(h.io, { ...it1 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('새 커밋') })
    expect(farHas('feature/x')).toBe(other)
  })
  it('merge commit을 막은 저장소에도 브랜치만은 올린다', async () => {
    const h = hub({ mergeCommit: false }), one = commit('b.md', 'b')
    expect((await run(h.io, await card(h.io, [one], ONLY))).state).toBe('pushed')
  })
  it('브랜치만 올리는 카드는 받는 브랜치를 가리지 않고 열린 PR을 알린다', async () => {
    const h = hub(), one = commit('b.md', 'b')
    await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    h.calls.length = 0
    const got = await inspectBranch(h.io, repo, tmp, { branch: 'feature/x', title: 't', items: [{ text: 'x', commits: [one] }], only: 'push' })
    expect(got).toMatchObject({ only: 'push', opens: [12] })
    expect(h.calls.find((c) => c[1] === 'list')).not.toContain('--base')
    // 카드가 보인 PR이면 올린다. 번호 하나만 적힌 처음 꼴의 카드(open)도 그대로 읽는다
    expect(await run(h.io, await card(h.io, [one], { ...ONLY, open: 12 }))).toMatchObject({ state: 'pushed', opens: [12] })
  })
  it('열린 PR이 둘이면 카드에 모두 보이고, 카드를 연 뒤 하나라도 생기면 멈추며, 닫힌 것만으로는 멈추지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b')
    let open = [12, 15]
    const io: ConfirmIO = { ...h.io, gh: async (a) => a[1] === 'list' ? JSON.stringify([...open.map((number) => ({ number, url: `https://github.com/sample/tools/pull/${number}`, isCrossRepository: false })), { number: 99, url: 'https://github.com/sample/tools/pull/99', isCrossRepository: true }]) : h.io.gh(a) }
    const seen = await inspectBranch(io, repo, tmp, { branch: 'feature/x', title: 't', items: [{ text: 'x', commits: [one] }], only: 'push' })
    expect(seen.opens).toEqual([12, 15])
    const it1: ConfirmCard = { kind: 'confirm', at: '', id: 'c1', machine: 'mac', ...seen, answer: 'push', state: 'pushing' }
    // 앞의 것이 그대로 있어도 새로 생긴 것이 있으면 멈춘다
    open = [12, 15, 18]
    expect(await run(io, { ...it1 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('PR #18에') })
    open = [12, 15]
    expect(await run(io, { ...it1, opens: undefined, open: 12 })).toMatchObject({ state: 'stopped', why: expect.stringContaining('PR #15에') })
    expect(farHas('feature/x')).toBe('')
    open = [15]
    expect(await run(io, { ...it1 })).toMatchObject({ state: 'pushed', opens: [15] })
    expect(farHas('feature/x')).toBe(one)
    expect(h.writes()).toEqual([])
  })
  it('카드에 없던 열린 PR이 있거나 PR 목록을 읽지 못하면 브랜치만 올리기를 멈춘다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one], ONLY)
    const list = (out: () => string): ConfirmIO => ({ ...h.io, gh: async (a) => a[1] === 'list' ? out() : h.io.gh(a) })
    const got = await run(list(() => JSON.stringify([{ number: 31, url: 'https://github.com/sample/tools/pull/31', isCrossRepository: false }])), { ...it1 })
    expect(got).toMatchObject({ state: 'stopped', why: expect.stringContaining('#31') })
    expect((await run(list(() => { throw new Error('offline') }), { ...it1 })).state).toBe('stopped')
    expect(farHas('feature/x')).toBe('')
  })
  it('C8 저장소에 심은 pre-push 훅이 돌지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), mark = path.join(root, 'ran')
    fs.writeFileSync(path.join(repo, '.git', 'hooks', 'pre-push'), `#!/bin/sh\ntouch '${mark}'\n`, { mode: 0o755 })
    fs.mkdirSync(path.join(root, 'hooks')); fs.copyFileSync(path.join(repo, '.git', 'hooks', 'pre-push'), path.join(root, 'hooks', 'pre-push'))
    g(repo, 'config', 'core.hooksPath', path.join(root, 'hooks'))
    expect((await run(h.io, await card(h.io, [one]))).state).toBe('merged')
    expect(fs.existsSync(mark)).toBe(false)
  })
  it('도는 중이면 기다렸다가 초록이 되면 합친다', async () => {
    const h = hub({ checks: [{ status: 'IN_PROGRESS' }] }), one = commit('b.md', 'b')
    let n = 0
    h.o.onView = () => { if (++n === 3) h.o.checks = [{ status: 'COMPLETED', conclusion: 'SUCCESS' }] }
    expect((await run(h.io, await card(h.io, [one]))).state).toBe('merged')
    expect(n).toBeGreaterThanOrEqual(3)
  })
  it('앱이 다시 켜지면 이미 연 PR로 이어 간다', async () => {
    const h = hub(), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    expect((await run(h.io, { ...first, answer: 'confirm', state: 'checks' })).state).toBe('merged')
    expect(h.writes()).toEqual(['create', 'merge'])
  })

  // C4: 합치지 않고 까닭을 남기는 때마다 하나. pushed = 올리기는 되었는가
  const stops: [string, Partial<Fake>, string, boolean, Partial<ConfirmCard>?][] = [
    ['빨간 검사', { checks: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }, { status: 'COMPLETED', conclusion: 'FAILURE' }] }, '검사가 실패', true],
    ['부딪힘', { mergeable: 'CONFLICTING', status: 'DIRTY' }, '부딪혀', true],
    ['올릴 권한 없음', { push: false }, '권한', false],
    ['merge commit을 막은 저장소', { mergeCommit: false }, 'merge commit', false],
    ['저장소 규칙이 막음', { status: 'BLOCKED' }, '저장소 규칙', true],
    ['카드를 연 뒤 공개로 바뀜', { priv: false }, '공개로', false, { repo: { slug: SLUG, name: 'tools', public: false } }],
  ]
  it.each(stops)('C4 %s: 합치지 않는다', async (_n, o, why, pushed, more) => {
    const h = hub(o), one = commit('b.md', 'b'), got = await run(h.io, await card(h.io, [one], more))
    expect(got.state).toBe('stopped')
    expect(got.why).toContain(why)
    expect(h.writes()).not.toContain('merge')
    expect(farHas('feature/x')).toBe(pushed ? one : '')
  })
  const LATE = () => new Date(Date.now() - 61 * 60_000).toISOString()
  it('132 C3 60분 넘김: 기다리기 시작한 뒤 한도가 지나도 검사가 끝나지 않으면 합치지 않는다', async () => {
    const h = hub({ checks: [{ status: 'QUEUED' }] }), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    const got = await run({ ...h.io, waitMs: 30 }, { ...first, answer: 'confirm', state: 'checks' })
    expect(got).toMatchObject({ state: 'stopped' })
    expect(got.why).toContain('60분 안에 검사가')
    expect(h.writes()).toEqual(['create'])
  })
  it('132 C1 답한 지 60분이 넘어 앱을 켜도 「확정」은 합치고 「PR까지만」은 PR을 연다', async () => {
    const h = hub(), one = commit('b.md', 'b')
    const only = await run(h.io, await card(h.io, [one], { answer: 'pr', answeredAt: LATE() }))
    expect(only).toMatchObject({ state: 'pr', pr: { number: 12 } })
    expect(farHas('feature/x')).toBe(one)
    expect(h.writes()).toEqual(['create'])
    const got = await run(h.io, await card(h.io, [one], { answeredAt: LATE() }))
    expect(got).toMatchObject({ state: 'merged' })
    expect(g(far, 'merge-base', '--is-ancestor', one, 'main')).toBe('')
  })
  it('132 C1 검사를 기다리다 꺼진 카드도 늦게 켜면 그때부터 다시 기다려 합친다', async () => {
    const h = hub({ checks: [{ status: 'QUEUED' }] }), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    setTimeout(() => { h.o.checks = [] }, 40)
    expect(await run(h.io, { ...first, answer: 'confirm', state: 'checks', answeredAt: LATE() })).toMatchObject({ state: 'merged' })
  })
  it('132 C1 한도가 지났어도 그때 검사가 초록이면 합친다', async () => {
    const h = hub(), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    expect(await run({ ...h.io, waitMs: 0 }, { ...first, answer: 'confirm', state: 'checks' })).toMatchObject({ state: 'merged' })
  })
  it('132 C1 한도가 지난 뒤 첫 확인이 끊겨도(잠자다 깬 컴퓨터) 더 확인해 합친다', async () => {
    const h = hub(), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    let cut = 1
    const io: ConfirmIO = { ...h.io, waitMs: 0, gh: async (a) => { if (a[1] === 'view' && cut-- > 0) throw new Error('offline'); return h.io.gh(a) } }
    expect(await run(io, { ...first, answer: 'confirm', state: 'checks' })).toMatchObject({ state: 'merged' })
  })
  it('132 C1 한도가 지난 뒤 보낸 합치기가 GitHub에 늦게 보여도 「멈춤」으로 적지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), first = await run(h.io, await card(h.io, [one], { answer: 'pr' }))
    let stale = 0
    const io: ConfirmIO = { ...h.io, waitMs: 0, gh: async (a) => {
      const got = await h.io.gh(a)
      if (a[1] === 'merge') stale = 3
      return a[1] === 'view' && stale-- > 0 ? JSON.stringify({ ...JSON.parse(got), state: 'OPEN', mergeCommit: null }) : got
    } }
    expect(await run(io, { ...first, answer: 'confirm', state: 'checks' })).toMatchObject({ state: 'merged' })
    expect(h.writes()).toEqual(['create', 'merge'])
  })
  // 명세 131 (12/23 검토 cards-2)
  /** 합치기 요청 한 번과 바로 뒤의 확인 한 번이 끊기는 GitHub. merges = 보낸 합치기 요청, afterCut = 끊긴 사이에 일어나는 일 */
  const flaky = (h: ReturnType<typeof hub>, afterCut?: () => void) => {
    const merges: string[][] = []
    let cut = 0
    const io: ConfirmIO = { ...h.io, gh: async (a) => {
      if (a[1] === 'merge') { merges.push(a); if (cut === 0) { cut = 1; throw new Error('network is down') } }
      if (a[1] === 'view' && cut === 1) { cut = 2; afterCut?.(); throw new Error('network is down') }
      return h.io.gh(a)
    } }
    return { io, merges }
  }
  // PR까지 연 카드를 「확정」으로 잇는다
  const opened = async (h: ReturnType<typeof hub>, one: string): Promise<ConfirmCard> =>
    ({ ...await run(h.io, await card(h.io, [one], { answer: 'pr' })), answer: 'confirm', state: 'checks' })
  it('131 C3 합치기 요청과 바로 뒤의 확인이 함께 실패하면 다음 바퀴에 다시 보내 합친다', async () => {
    const h = hub(), one = commit('b.md', 'b'), f = flaky(h)
    const got = await run(f.io, await opened(h, one))
    expect(got).toMatchObject({ state: 'merged', pr: { number: 12 } })
    expect(f.merges).toHaveLength(2)
    for (const m of f.merges) expect(m.slice(m.indexOf('--match-head-commit'))).toEqual(['--match-head-commit', one])
    expect(g(far, 'merge-base', '--is-ancestor', one, 'main')).toBe('')
  }, 30_000)
  it('131 C3 다시 보내기 전에 브랜치에 새 커밋이 생기면 보내지 않고, 다른 커밋은 합쳐지지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), before = g(far, 'rev-parse', 'main')
    let two = ''
    const f = flaky(h, () => { two = commit('c.md', 'c') })
    const got = await run(f.io, await opened(h, one))
    expect(got).toMatchObject({ state: 'stopped' })
    expect(got.why).toContain('새 커밋')
    expect(f.merges).toHaveLength(1)
    expect(g(far, 'rev-parse', 'main')).toBe(before)
    expect(two).not.toBe('')
    expect(() => g(far, 'cat-file', '-e', two)).toThrow() // 새 커밋은 올라가지도 않았다
  }, 30_000)
  it('131 C3 다시 보낸 요청을 GitHub이 거절하면 그 까닭으로 멈춘다 (끝없이 보내지 않는다)', async () => {
    const h = hub(), one = commit('b.md', 'b'), f = flaky(h)
    const io: ConfirmIO = { ...f.io, gh: async (a) => { if (a[1] === 'merge' && f.merges.length >= 1) { f.merges.push(a); throw new Error('Pull request is not mergeable') } return f.io.gh(a) } }
    const got = await run(io, await opened(h, one))
    expect(got).toMatchObject({ state: 'stopped' })
    expect(got.why).toContain('거절')
    expect(f.merges).toHaveLength(2)
  }, 30_000)
  /** 합치기 요청과 바로 뒤의 확인이 up번째 요청 전까지 함께 끊기는 GitHub */
  const down = (h: ReturnType<typeof hub>, up: number) => {
    const merges: string[][] = []
    let cut = false
    const io: ConfirmIO = { ...h.io, gh: async (a) => {
      if (a[1] === 'merge') { merges.push(a); if (merges.length < up) { cut = true; throw new Error('network is down') } }
      if (a[1] === 'view' && cut) { cut = false; throw new Error('network is down') }
      return h.io.gh(a)
    } }
    return { io, merges }
  }
  it('132 C2 요청과 확인이 여섯 번 이어서 끊겨도 연결이 돌아오면 카드의 커밋으로 합친다', async () => {
    const h = hub(), one = commit('b.md', 'b'), d = down(h, 7)
    expect(await run(d.io, await opened(h, one))).toMatchObject({ state: 'merged' })
    expect(d.merges).toHaveLength(7)
    for (const m of d.merges) expect(m.slice(m.indexOf('--match-head-commit'))).toEqual(['--match-head-commit', one])
    expect(g(far, 'merge-base', '--is-ancestor', one, 'main')).toBe('')
  }, 30_000)
  it('132 C2 끝내 연결이 돌아오지 않으면 한도에 멈춘다', async () => {
    const h = hub(), one = commit('b.md', 'b'), d = down(h, Infinity), before = g(far, 'rev-parse', 'main')
    const got = await run({ ...d.io, waitMs: 300 }, await opened(h, one))
    expect(got).toMatchObject({ state: 'stopped' })
    expect(got.why).toContain('합치기를 보냈지만')
    expect(g(far, 'rev-parse', 'main')).toBe(before)
  }, 30_000)
  it('C4 GitHub 로그인 없음', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one])
    h.o.login = false
    expect((await run(h.io, it1)).why).toContain('로그인')
    expect(farHas('feature/x')).toBe('')
  })
  it('C4 카드를 연 뒤 새 커밋: 누를 때도, 검사를 기다리는 중에도 멈춘다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one])
    commit('c.md', 'c')
    expect((await run(h.io, it1)).why).toContain('새 커밋')
    expect(farHas('feature/x')).toBe('')
    const it2 = await card(h.io, [one])
    h.o.checks = [{ status: 'IN_PROGRESS' }]
    let once = false
    h.o.onView = () => { if (once) return; once = true; commit('d.md', 'd'); h.o.checks = [{ status: 'COMPLETED', conclusion: 'SUCCESS' }] }
    expect((await run(h.io, it2)).why).toContain('새 커밋')
    expect(h.writes()).toEqual(['create'])
  })
  it('GitHub의 같은 브랜치에 다른 커밋이 있으면 강제로 올리지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one])
    const other = g(far, 'commit-tree', 'main^{tree}', '-p', 'main', '-m', 'other')
    g(far, 'update-ref', 'refs/heads/feature/x', other)
    expect((await run(h.io, it1)).why).toContain('다른 커밋')
    expect(farHas('feature/x')).toBe(other)
  })
  it('앱 밖에서 squash로 합쳐진 PR은 「확정함」이 아니다', async () => {
    const h = hub({ squash: true }), one = commit('b.md', 'b'), got = await run(h.io, await card(h.io, [one]))
    expect(got).toMatchObject({ state: 'stopped' })
    expect(got.why).toContain('다른 방식')
  })
  it('올리는 사이에 대화가 지워지면 PR을 열지 않는다', async () => {
    const h = hub(), one = commit('b.md', 'b'), it1 = await card(h.io, [one])
    await runConfirm(h.io, repo, tmp, it1, { save: () => {}, alive: () => !farHas('feature/x') })
    expect(h.writes()).toEqual([])
  })
  it('모르는 검사 결과는 초록으로 보지 않는다', () => {
    expect(checksOf([])).toBe('none')
    expect(checksOf([{ status: 'COMPLETED', conclusion: 'STALE' }])).toBe('failed')
    expect(checksOf([{ state: 'PENDING' }, { state: 'SUCCESS' }])).toBe('pending')
    expect(checksOf([{ status: 'COMPLETED', conclusion: 'SKIPPED' }, { state: 'SUCCESS' }])).toBe('passed')
  })
})
