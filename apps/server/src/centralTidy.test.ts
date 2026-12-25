// 중앙의 정리 도구 (12/1): 합쳐진 작업 사본 치우기는 서버가 깨끗함 · 올라감 · 합쳐짐을 모두 확인한 것만, 이름을 받은 것만 지운다. main 받기는 빨리감기만.
// 임시 저장소(os.tmpdir() 아래)에서 실제 git 으로 본다: 하나라도 맞지 않으면 「지우지 않음」이고 폴더와 브랜치가 그대로 남는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TidyWhy } from '@rw/core/contract/centralTidy'
import { judge, MCP, type PolicyCtx } from './agentPolicy.js'
import { PULL_TOOL, TIDY_TOOL } from './centralGuide.js'
import { pullMain, tidy, type TidyDeps } from './centralTidy.js'
import { createMcpServer } from './mcp.js'
import { pullText, tidyText } from './mcpCentralTidy.js'
import { isResearchWrite, mcpToolKinds } from './mcpToolKinds.js'
import { app, useSampleApp } from './testkit.js'

useSampleApp()

// 사용자 git 설정(별명 · 훅 · 서명)에 기대지 않게: 시험이 부르는 git 과 서버가 부르는 git 모두
const ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
const before: Record<string, string | undefined> = {}
beforeAll(() => { for (const [k, v] of Object.entries(ENV)) { before[k] = process.env[k]; process.env[k] = v } })
afterAll(() => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })

const g = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: { ...process.env, ...ENV }, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
const commit = (dir: string, file: string, text = file) => { write(dir, file, text); g(dir, 'add', '-A'); g(dir, 'commit', '-q', '-m', file); return g(dir, 'rev-parse', 'HEAD') }

interface World { base: string; origin: string; app: string; work: string; research: string; prs: Record<string, unknown[]>; ghFails: boolean; log: string[]; deps: TidyDeps }
let w: World

/** origin(github.com 꼴의 주소인 빈 저장소) · 앱 폴더 · 따로 둔 작업 폴더 · 연구 저장소 */
function world(): World {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-central-tidy-'))
  const origin = path.join(base, 'github.com', 'o', 'r.git')
  fs.mkdirSync(origin, { recursive: true })
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin], { env: { ...process.env, ...ENV } })
  const seed = path.join(base, 'seed')
  execFileSync('git', ['clone', '-q', origin, seed], { env: { ...process.env, ...ENV }, stdio: 'ignore' })
  g(seed, 'checkout', '-q', '-b', 'main')
  write(seed, '.gitignore', 'node_modules/\ndist/\n.claude/\n.env.local\n*.secret\n')
  commit(seed, 'README.md')
  g(seed, 'push', '-q', 'origin', 'main')
  const clone = (name: string) => { const d = path.join(base, name); execFileSync('git', ['clone', '-q', origin, d], { env: { ...process.env, ...ENV }, stdio: 'ignore' }); return d }
  const research = path.join(base, 'research')
  fs.mkdirSync(research)
  const me: World = { base, origin, app: clone('app'), work: clone('work'), research, prs: {}, ghFails: false, log: [], deps: undefined as never }
  me.deps = {
    appRoot: me.app, workFolder: me.work, protect: [research], idleMs: 0, log: (l) => me.log.push(l),
    gh: async (_dir, args) => { if (me.ghFails) throw new Error('gh: not logged in'); return JSON.stringify(me.prs[args[args.indexOf('--head') + 1]!] ?? []) },
  }
  return me
}

/** 작업 폴더의 작업 사본을 만든다 (브랜치 claude/<이름>, origin/main 에서) */
function wt(name: string, at = path.join(w.base, name)): string {
  g(w.work, 'worktree', 'add', '-q', '-b', `claude/${name}`, at, 'origin/main')
  return at
}
/** origin 의 main 에 커밋 하나를 더한다 (다른 곳에서 합쳐진 것처럼). squash 합치기: 브랜치의 커밋과 다른 새 커밋 */
function landOnMain(file: string, text = file): string {
  const seed = path.join(w.base, 'seed')
  g(seed, 'pull', '-q', '--ff-only', 'origin', 'main')
  const sha = commit(seed, file, text)
  g(seed, 'push', '-q', 'origin', 'main')
  return sha
}
const pr = (number: number, state: string, headRefOid: string, baseRefName = 'main') => ({ number, state, headRefOid, baseRefName })
const kept = (dir: string, branch: string) => fs.existsSync(path.join(dir, '.git')) && g(w.work, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) !== ''
const one = async (name: string) => (await tidy(w.deps, [name])).results![0]!
const row = async (name: string) => (await tidy(w.deps)).rows!.find((r) => r.name === name)!
/** 지우지 않고 그 까닭을 돌려준다: 미리보기도 같은 까닭이고, 폴더와 브랜치가 그대로다 */
async function refused(name: string, dir: string, why: TidyWhy): Promise<void> {
  const pre = await row(name)
  expect(pre.removable, `${name} 미리보기`).toBe(false)
  expect(pre.why, `${name} 미리보기`).toContain(why)
  const r = await one(name)
  expect(r.removed, name).toBe(false)
  expect(r.why, name).toContain(why)
  expect(kept(dir, `claude/${name}`), `${name} 남음`).toBe(true)
  expect(w.log, name).toEqual([])
}

beforeEach(() => { w = world() })

describe('지우지 않는 경우: 하나라도 맞지 않으면 그대로 두고 까닭을 돌려준다', () => {
  it('깨끗하지 않음: 고친 파일 · 추적 안 된 파일 (합쳐진 PR이 있어도)', async () => {
    const a = wt('dirty-a'), b = wt('dirty-b')
    const head = commit(a, 'a.txt')
    w.prs['claude/dirty-a'] = [pr(1, 'MERGED', head)]
    write(a, 'README.md', '고침')
    write(b, 'new.txt', '새 파일')
    await refused('dirty-a', a, 'dirty')
    await refused('dirty-b', b, 'dirty')
    expect((await row('dirty-b')).dirty).toBe(1)
  })
  it('사용자 설정이 새 파일을 가려도(status.showUntrackedFiles=no) 본다. 가리는 표시(assume-unchanged)가 붙은 파일이 있으면 지우지 않는다', async () => {
    const a = wt('hidden-a'), b = wt('hidden-b')
    g(w.work, 'config', 'status.showUntrackedFiles', 'no')
    write(a, 'new.txt', '새 파일')
    await refused('hidden-a', a, 'dirty')
    g(b, 'update-index', '--assume-unchanged', 'README.md')
    write(b, 'README.md', '가린 고침')
    await refused('hidden-b', b, 'hidden-changes')
  })
  it('받아 둔 하위 저장소가 있으면 지우지 않는다: 그 안의 고침은 보지 않는다 (git.ts stayOut)', async () => {
    const seed = path.join(w.base, 'seed'), inner = path.join(w.base, 'inner')
    execFileSync('git', ['init', '-q', inner], { env: { ...process.env, ...ENV } })
    const sha = commit(inner, 'f')
    g(seed, 'update-index', '--add', '--cacheinfo', `160000,${sha},in`); g(seed, 'commit', '-q', '-m', 'in'); g(seed, 'push', '-q', 'origin', 'main'); g(w.work, 'fetch', '-q')
    const a = wt('holds-inner'), b = wt('empty-inner')
    execFileSync('git', ['clone', '-q', inner, path.join(a, 'in')], { env: { ...process.env, ...ENV } })
    write(a, 'in/f', '고침')
    await refused('holds-inner', a, 'hidden-changes')
    expect((await row('empty-inner')).why).toBeUndefined()
    expect(fs.existsSync(b)).toBe(true)
  })
  it('안 올라감: 이 컴퓨터에만 있는 커밋 (PR 없음)', async () => {
    const a = wt('local-only')
    commit(a, 'a.txt')
    await refused('local-only', a, 'not-merged')
  })
  it('안 합쳐짐: 올렸지만 PR이 열려 있다 · 합치지 않고 닫혔다 · 다른 브랜치로 합쳐졌다', async () => {
    const a = wt('open'), b = wt('closed'), c = wt('other-base')
    const ha = commit(a, 'a.txt'), hb = commit(b, 'b.txt'), hc = commit(c, 'c.txt')
    g(a, 'push', '-q', 'origin', 'claude/open')
    w.prs['claude/open'] = [pr(2, 'OPEN', ha)]
    w.prs['claude/closed'] = [pr(3, 'CLOSED', hb)]
    w.prs['claude/other-base'] = [pr(4, 'MERGED', hc, 'release')]
    await refused('open', a, 'pr-open')
    await refused('closed', b, 'not-merged')
    await refused('other-base', c, 'not-merged')
  })
  it('합쳐진 PR 뒤에 커밋이 더 있다 · 합쳐진 PR과 열린 PR이 함께 있다', async () => {
    const a = wt('newer'), b = wt('reopened')
    const first = commit(a, 'a.txt')
    commit(a, 'a2.txt')
    w.prs['claude/newer'] = [pr(5, 'MERGED', first)]
    const hb = commit(b, 'b.txt')
    w.prs['claude/reopened'] = [pr(6, 'MERGED', hb), pr(7, 'OPEN', hb)]
    await refused('newer', a, 'newer-commits')
    await refused('reopened', b, 'pr-open')
  })
  it('gh 를 쓸 수 없으면 합쳐졌는지 알 수 없다: 지우지 않는다', async () => {
    const a = wt('no-gh')
    w.prs['claude/no-gh'] = [pr(8, 'MERGED', commit(a, 'a.txt'))]
    w.ghFails = true
    await refused('no-gh', a, 'gh-failed')
  })
  it('브랜치 없이(detached) 합쳐지지 않은 커밋 · 잠긴 작업 사본 · rebase 중 · main 을 체크아웃한 작업 사본', async () => {
    const a = wt('detached'), b = wt('locked'), c = wt('busy')
    commit(a, 'a.txt')
    g(a, 'checkout', '-q', '--detach')
    g(w.work, 'worktree', 'lock', b)
    fs.mkdirSync(path.join(g(c, 'rev-parse', '--absolute-git-dir'), 'rebase-merge'))
    expect((await one('detached')).why).toContain('not-merged')
    await refused('locked', b, 'locked')
    await refused('busy', c, 'in-progress')
    expect(fs.existsSync(a)).toBe(true)
    // 작업 폴더가 다른 브랜치에 있을 때 main 을 체크아웃한 작업 사본
    g(w.work, 'checkout', '-q', '-b', 'side')
    const m = path.join(w.base, 'main-copy')
    g(w.work, 'worktree', 'add', '-q', m, 'main')
    const r = await one('main-copy')
    expect(r).toMatchObject({ removed: false, why: expect.arrayContaining(['default-branch']) })
    expect(fs.existsSync(m)).toBe(true)
  })
  it('방금 만든 작업 사본은 쓰는 중일 수 있다: 고침도 커밋도 없어 「합쳐진 것」과 구별되지 않으므로 한 시간은 둔다', async () => {
    const a = wt('fresh')
    const { idleMs: _zero, ...deps } = w.deps
    const r = (await tidy(deps, ['fresh'])).results![0]!
    expect(r).toMatchObject({ removed: false, why: ['recent'] })
    expect(kept(a, 'claude/fresh')).toBe(true)
  })
  it('앱 폴더 안에 놓인 작업 사본 · 링크를 거쳐 앱 폴더 안인 작업 사본 · 연구 저장소 안의 작업 사본', async () => {
    const a = wt('in-app', path.join(w.app, 'in-app'))
    fs.symlinkSync(w.app, path.join(w.base, 'alias'))
    const b = wt('via-link', path.join(w.base, 'alias', 'via-link'))
    const c = wt('in-research', path.join(w.research, 'in-research'))
    await refused('in-app', a, 'in-app')
    await refused('via-link', b, 'in-app')
    await refused('in-research', c, 'in-research')
  })
  it('폴더 자리가 링크다 · 그 자리에 다른 저장소가 놓였다 · 폴더가 없어졌다', async () => {
    const a = wt('linked'), b = wt('swapped'), c = wt('gone')
    // 작업 사본을 옮기고 그 자리에 링크를 둔다 (링크가 가리키는 곳은 지우지 않는다)
    fs.renameSync(a, path.join(w.base, 'moved'))
    fs.symlinkSync(path.join(w.base, 'moved'), a)
    fs.rmSync(b, { recursive: true })
    execFileSync('git', ['init', '-q', '-b', 'main', b], { env: { ...process.env, ...ENV } })
    write(b, 'precious.txt', '다른 저장소의 파일')
    fs.rmSync(c, { recursive: true })
    for (const [name, why] of [['linked', ['link']], ['swapped', ['missing', 'not-this-repo']], ['gone', ['missing']]] as const) {
      const r = await one(name)
      expect(r.removed, name).toBe(false)
      expect(why.some((x) => r.why?.includes(x)), `${name}: ${r.why?.join()}`).toBe(true)
    }
    expect(fs.existsSync(path.join(w.base, 'moved', 'README.md'))).toBe(true)
    expect(fs.lstatSync(a).isSymbolicLink()).toBe(true)
    expect(fs.readFileSync(path.join(b, 'precious.txt'), 'utf8')).toBe('다른 저장소의 파일')
    expect(w.log).toEqual([])
  })
  it('이름은 미리보기가 보인 폴더 이름만: 경로 · .. · 저장소 밖 · 모르는 이름 · 작업 폴더 자신 · 같은 이름이 둘이면 지우지 않는다', async () => {
    const a = wt('named')
    fs.mkdirSync(path.join(w.base, 'outside'))
    write(path.join(w.base, 'outside'), 'keep.txt', '저장소 밖')
    fs.mkdirSync(path.join(w.base, 'deep'))
    const twin = wt('twin', path.join(w.base, 'deep', 'named'))
    const bad = ['..', '.', '../named', 'x/../named', a, `${w.base}/outside`, '../outside', 'named/', 'deep/named', 'a\\named']
    const r = await tidy(w.deps, bad)
    expect(r.results!.map((x) => [x.removed, x.why])).toEqual(bad.map(() => [false, ['bad-name']]))
    for (const name of ['outside', 'nope', 'work', 'app', 'seed', 'research']) expect((await one(name)).why, name).toEqual(['unknown-name'])
    expect((await one('named')).why).toEqual(['ambiguous-name'])
    expect(fs.existsSync(path.join(w.base, 'outside', 'keep.txt'))).toBe(true)
    expect(kept(a, 'claude/named') && fs.existsSync(twin)).toBe(true)
    expect(w.log).toEqual([])
  })
  it('계약: 이름 없이 「전부」 지우는 인자는 없다 (빈 목록 · 11개 · 모르는 칸은 400)', async () => {
    for (const payload of [{ remove: [] }, { remove: Array.from({ length: 11 }, (_, n) => `w${n}`) }, { all: true }, { remove: ['a'], force: true }, { remove: [''] }, { remove: '*' }]) {
      const r = await app.inject({ method: 'POST', url: '/api/agent-central/tidy', payload })
      expect(r.statusCode, JSON.stringify(payload)).toBe(400)
    }
  })
})

describe('독립 검토 (12/1): 폴더와 함께 사라지는 것 · 받지 못했을 때 · 대소문자', () => {
  it('재현: 무시된 폴더 안에 놓인 다른 작업 사본(올리지 않은 커밋 + 커밋 안 된 파일)이 있으면 바깥 작업 사본을 지우지 않는다', async () => {
    const outer = wt('outer')
    const inner = wt('inner', path.join(outer, '.claude', 'worktrees', 'inner'))
    commit(inner, 'unpushed.txt')
    write(inner, 'wip.txt', '커밋 안 된 고침')
    // 바깥은 git 이 보기에 깨끗하고(무시된 폴더 안은 보지 않는다) main 에 있는 커밋이다
    expect(g(outer, 'status', '--porcelain')).toBe('')
    await refused('outer', outer, 'holds-work-copy')
    expect(fs.readFileSync(path.join(inner, 'wip.txt'), 'utf8')).toBe('커밋 안 된 고침')
    expect(fs.existsSync(path.join(inner, 'unpushed.txt'))).toBe(true)
    // 그 안의 것이 이 저장소의 작업 사본이 아니어도(다른 저장소 · 그냥 파일) 무시된 폴더는 다시 만들 수 있는 것이 아니다
    const plain = wt('plain')
    execFileSync('git', ['init', '-q', '-b', 'main', path.join(plain, '.claude', 'other')], { env: { ...process.env, ...ENV } })
    write(path.join(plain, '.claude', 'other'), 'only-here.txt', '다른 저장소')
    await refused('plain', plain, 'ignored-files')
    expect((await row('plain')).ignoredOther).toEqual(['.claude/'])
    expect(fs.existsSync(path.join(plain, '.claude', 'other', 'only-here.txt'))).toBe(true)
  })
  it('무시된 파일: 다시 만들 수 있다고 알려진 것(node_modules · dist)만 있으면 지우고, 그 밖의 것이 하나라도 있으면 이름을 답하고 지우지 않는다 (8개 넘게 있어도 판정에서 빠지지 않는다)', async () => {
    const env = wt('with-env'), many = wt('many'), repoIn = wt('repo-in-deps'), ok = wt('only-deps')
    write(env, 'node_modules/x/index.js', 'x')
    write(env, '.env.local', 'KEY=1')
    await refused('with-env', env, 'ignored-files')
    expect(await row('with-env')).toMatchObject({ ignored: ['node_modules/'], ignoredOther: ['.env.local'] })
    expect(tidyText(await tidy(w.deps))).toContain('(ignored: .env.local)')
    // 앞의 8개가 모두 다시 만들 수 있는 것이어도 뒤에 숨은 하나를 놓치지 않는다
    for (const d of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) write(many, `${d}/node_modules/x.js`, 'x')
    write(many, 'z.secret', '숨은 것')
    const m = await row('many')
    expect(m.ignored).toHaveLength(9)
    expect(m.ignored![8]).toBe('… +1 more')
    await refused('many', many, 'ignored-files')
    expect(fs.readFileSync(path.join(many, 'z.secret'), 'utf8')).toBe('숨은 것')
    // 다시 만들 수 있는 폴더 안에 놓인 다른 저장소
    execFileSync('git', ['init', '-q', '-b', 'main', path.join(repoIn, 'node_modules', 'pkg')], { env: { ...process.env, ...ENV } })
    await refused('repo-in-deps', repoIn, 'holds-git')
    write(ok, 'node_modules/x/index.js', 'x')
    write(ok, 'dist/out.js', 'x')
    expect(await one('only-deps')).toMatchObject({ removed: true, ignored: ['dist/', 'node_modules/'] })
    expect(fs.existsSync(ok)).toBe(false)
  })
  it('재현: origin 에서 받지 못하면 지우지 않는다 (낡은 origin/main 을 믿지 않는다). 미리보기는 그렇다고 알리고, main 받기도 받지 않는다', async () => {
    const a = wt('stale')
    g(w.work, 'remote', 'set-url', 'origin', path.join(w.base, 'github.com', 'o', 'gone.git'))
    const pre = await tidy(w.deps)
    expect(pre.fetched).toBe(false)
    expect(pre.rows!.find((r) => r.name === 'stale')).toMatchObject({ removable: true, how: 'in-default' })
    expect(tidyText(pre)).toContain('nothing can be removed until a fetch works')
    const r = await tidy(w.deps, ['stale'])
    expect(r).toMatchObject({ fetched: false, results: [{ name: 'stale', removed: false, why: ['fetch-failed'] }] })
    expect(kept(a, 'claude/stale')).toBe(true)
    expect(w.log).toEqual([])
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'fetch-failed' })
  })
  it.skipIf(process.platform !== 'darwin' && process.platform !== 'win32')('연구 저장소 보호는 대소문자를 가리지 않는다 (맥 · 윈도우의 파일 시스템처럼)', async () => {
    const c = wt('in-research-case', path.join(w.research, 'in-research-case'))
    w.deps = { ...w.deps, protect: [path.join(w.base, 'RESEARCH')] }
    await refused('in-research-case', c, 'in-research')
    expect(await tidy({ ...w.deps, protect: [w.work.toUpperCase()] })).toMatchObject({ stop: 'touches-research' })
  })
})

describe('쓰는 곳은 따로 둔 작업 폴더뿐이다', () => {
  it('앱 저장소 없이 도는 앱 · 작업 폴더를 적지 않은 컴퓨터(중앙의 폴더가 앱 폴더) · 작업 폴더가 앱 폴더의 작업 사본 · 연구 저장소인 작업 폴더: 아무것도 하지 않는다', async () => {
    const inApp = path.join(w.base, 'app-wt')
    g(w.app, 'worktree', 'add', '-q', '-b', 'claude/app-wt', inApp, 'origin/main')
    const shared = path.join(w.base, 'shared')
    g(w.app, 'worktree', 'add', '-q', '-b', 'claude/shared', shared, 'origin/main')
    const cases: [Partial<TidyDeps>, string][] = [
      [{ appRoot: undefined }, 'no-app-repo'], [{ workFolder: undefined }, 'no-work-folder'], [{ workFolder: w.app }, 'no-work-folder'], [{ workFolder: path.join(w.base, 'none') }, 'no-work-folder'],
      [{ workFolder: shared }, 'touches-app'], [{ protect: [w.work] }, 'touches-research'], [{ protect: [w.base] }, 'touches-research'],
    ]
    for (const [over, stop] of cases) {
      const deps = { ...w.deps, ...over }
      expect(await tidy(deps), stop).toMatchObject({ stop })
      expect(await tidy(deps, ['app-wt']), stop).toMatchObject({ stop })
      expect(await pullMain(deps), stop).toMatchObject({ stop, pulled: false })
    }
    // 앱 폴더의 작업 사본(앱 고치기 대화의 작업 폴더가 이 꼴이다)은 작업 폴더의 목록에 없다: 이름을 대도 모르는 이름이다
    expect((await one('app-wt')).why).toEqual(['unknown-name'])
    expect(fs.existsSync(inApp) && fs.existsSync(shared)).toBe(true)
    expect(tidyText(await tidy({ ...w.deps, workFolder: undefined }))).toContain('Nothing was removed')
  })
  it('도는 앱(작업 폴더 없음)의 길: POST /api/agent-central/tidy · pull 은 아무것도 하지 않고 까닭을 답한다', async () => {
    const t = await app.inject({ method: 'POST', url: '/api/agent-central/tidy', payload: { remove: ['x'] } })
    expect(t.json()).toMatchObject({ stop: 'no-app-repo' })
    const p = await app.inject({ method: 'POST', url: '/api/agent-central/pull', payload: {} })
    expect(p.json()).toMatchObject({ stop: 'no-app-repo', pulled: false })
  })
})

describe('지우는 경우: 깨끗함 · 올라감 · 합쳐짐을 모두 확인한 것만, 이름을 받은 것만', () => {
  it('squash 로 합쳐진 PR(커밋이 main 의 조상이 아니다) · main 에 그대로 들어간 커밋 · PR의 끝이 더 나아간 것. 미리보기는 지우지 않는다', async () => {
    const a = wt('squashed'), b = wt('in-main'), c = wt('pr-ahead'), keep = wt('keep')
    commit(b, 'b.txt')
    g(b, 'push', '-q', 'origin', 'claude/in-main:main')
    const ha = commit(a, 'a.txt')
    landOnMain('a-squashed.txt')
    w.prs['claude/squashed'] = [pr(11, 'MERGED', ha)]
    // GitHub에서 main 을 받아 PR의 끝이 폴더의 끝보다 나아갔다: origin 의 refs/pull/12/head 가 폴더의 끝을 품는다
    commit(c, 'c.txt')
    g(c, 'push', '-q', 'origin', 'claude/pr-ahead')
    const scratch = path.join(w.base, 'scratch')
    execFileSync('git', ['clone', '-q', '-b', 'claude/pr-ahead', w.origin, scratch], { env: { ...process.env, ...ENV }, stdio: 'ignore' })
    const ahead = commit(scratch, 'c2.txt')
    g(scratch, 'push', '-q', 'origin', 'HEAD:refs/pull/12/head')
    w.prs['claude/pr-ahead'] = [pr(12, 'MERGED', ahead)]
    commit(keep, 'k.txt')
    write(a, 'node_modules/x/index.js', '무시된 파일')

    const pre = await tidy(w.deps)
    expect(pre).toMatchObject({ repo: 'work', base: 'origin/main', fetched: true })
    expect(Object.fromEntries(pre.rows!.map((r) => [r.name, [r.removable, r.how, r.pr]]))).toEqual({ squashed: [true, 'pr-merged', 11], 'in-main': [true, 'in-default', undefined], 'pr-ahead': [true, 'pr-merged', 12], keep: [false, undefined, undefined] })
    expect(pre.rows!.find((r) => r.name === 'squashed')!.ignored).toEqual(['node_modules/'])
    expect(tidyText(pre)).toMatch(/can go: squashed · claude\/squashed @ [0-9a-f]{7} \(pull request #11 merged\); ignored files go with the folder: node_modules\//)
    expect(tidyText(pre)).toContain('stays: keep')
    expect([a, b, c, keep].every((d) => fs.existsSync(d))).toBe(true)
    expect(w.log).toEqual([])

    const done = await tidy(w.deps, ['squashed', 'in-main', 'pr-ahead', 'keep'])
    expect(done.results!.map((r) => [r.name, r.removed, r.branchDeleted])).toEqual([['squashed', true, true], ['in-main', true, true], ['pr-ahead', true, true], ['keep', false, undefined]])
    expect([a, b, c].some((d) => fs.existsSync(d))).toBe(false)
    expect(g(w.work, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/claude')).toBe('claude/keep')
    expect(kept(keep, 'claude/keep')).toBe(true)
    // 지운 것은 서버 로그에 남는다 (무엇을 · 어느 브랜치를 · 왜 지워도 됐는지)
    expect(w.log).toHaveLength(3)
    expect(w.log[0]).toMatch(/removed work copy .*squashed \(branch claude\/squashed deleted at [0-9a-f]{40}, pr-merged #11\)/)
    expect(tidyText(done)).toContain('NOT removed keep · claude/keep')
    // 함께 사라진 무시된 것의 이름도 답에 남는다
    expect(done.results![0]!.ignored).toEqual(['node_modules/'])
    expect(tidyText(done)).toMatch(/removed squashed .*; ignored files that went with the folder: node_modules\//)
    // 원격 브랜치는 손대지 않는다. 작업 폴더 · 앱 폴더도 그대로다
    expect(g(w.origin, 'branch', '--list', 'claude/pr-ahead')).toContain('claude/pr-ahead')
    expect(g(w.work, 'status', '--porcelain')).toBe('')
    expect(g(w.app, 'worktree', 'list', '--porcelain').split('\n\n')).toHaveLength(1)
  })
  it('브랜치 없이(detached) main 에 있는 커밋이면 폴더만 지운다 (브랜치는 둔다)', async () => {
    const a = wt('detached-merged')
    g(a, 'checkout', '-q', '--detach')
    expect(await one('detached-merged')).toMatchObject({ removed: true, how: 'in-default' })
    expect(fs.existsSync(a)).toBe(false)
    expect(g(w.work, 'branch', '--list', 'claude/detached-merged')).toContain('claude/detached-merged')
  })
})

describe('main 받기: 빨리감기만', () => {
  it('뒤처졌으면 받고, 받을 것이 없으면 그대로. 앱 폴더는 건드리지 않는다', async () => {
    const appHead = g(w.app, 'rev-parse', 'HEAD')
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'up-to-date', branch: 'main', base: 'origin/main' })
    const to = landOnMain('new.txt')
    const r = await pullMain(w.deps)
    expect(r).toMatchObject({ pulled: true, commits: 1, to: to.slice(0, 7) })
    expect(g(w.work, 'rev-parse', 'HEAD')).toBe(to)
    expect(pullText(r)).toMatch(/fast-forwarded [0-9a-f]{7}\.\.[0-9a-f]{7} \(1 commits from origin\/main\)/)
    expect(w.log).toHaveLength(1)
    expect(g(w.app, 'rev-parse', 'HEAD')).toBe(appHead)
    expect(g(w.app, 'rev-parse', 'origin/main')).toBe(appHead)
  })
  it('갈라졌으면 받지 않고 알린다 · 올리지 않은 커밋만 있으면 받을 것이 없다', async () => {
    const mine = commit(w.work, 'mine.txt')
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'ahead', ahead: 1 })
    landOnMain('theirs.txt')
    const r = await pullMain(w.deps)
    expect(r).toMatchObject({ pulled: false, why: 'diverged', ahead: 1, behind: 1 })
    expect(pullText(r)).toContain('has diverged')
    expect(g(w.work, 'rev-parse', 'HEAD')).toBe(mine)
    expect(w.log).toEqual([])
  })
  it('다른 브랜치에 있으면 · 받으면 덮어쓰일 고침이 있으면 · 합치기 중이면 받지 않는다 (고침은 그대로)', async () => {
    landOnMain('README.md', '남의 고침')
    write(w.work, 'README.md', '내 고침')
    const head = g(w.work, 'rev-parse', 'HEAD')
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'local-changes', behind: 1 })
    expect(fs.readFileSync(path.join(w.work, 'README.md'), 'utf8')).toBe('내 고침')
    expect(g(w.work, 'rev-parse', 'HEAD')).toBe(head)
    fs.writeFileSync(path.join(w.work, '.git', 'MERGE_HEAD'), `${head}\n`)
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'in-progress' })
    fs.rmSync(path.join(w.work, '.git', 'MERGE_HEAD'))
    g(w.work, 'stash', '-q')
    g(w.work, 'checkout', '-q', '-b', 'side')
    expect(await pullMain(w.deps)).toMatchObject({ pulled: false, why: 'not-on-default', branch: 'side' })
    expect(g(w.work, 'rev-parse', 'HEAD')).toBe(head)
  })
})

describe('도구는 중앙에게만, 묻지 않고 (서버가 확인한다)', () => {
  const names = async (opts: Parameters<typeof createMcpServer>[0]) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:5174', ...opts }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    return new Set((await c.listTools()).tools.map((t) => t.name))
  }
  it('repos_tidy · repos_pull 은 중앙 입구에만 붙는다. 안내가 적는 이름과 같다', async () => {
    const tools = [TIDY_TOOL, PULL_TOOL]
    expect(tools).toEqual(['repos_tidy', 'repos_pull'])
    const central = await names({ central: true, chat: 'c0' })
    for (const n of tools) expect(central, n).toContain(n)
    for (const opts of [{}, { appChat: 'c-1' }, { chat: 'c-2' }]) for (const n of tools) expect((await names(opts)).has(n), `${JSON.stringify(opts)} ${n}`).toBe(false)
    for (const n of tools) { expect(mcpToolKinds().get(n)).toBe('write'); expect(isResearchWrite(n)).toBe(false) }
  })
  it('중앙의 판정: 두 도구는 묻지 않는다. 읽기만 하는 중앙 대화(write: read)에서도 같다', () => {
    const ctx: PolicyCtx = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/work', appRoot: '/w/app', readable: [], claimedBy: () => undefined }
    expect(judge(ctx, `${MCP}repos_tidy`, { remove: ['x'] }).kind).toBe('allow')
    expect(judge(ctx, `${MCP}repos_pull`, {}).kind).toBe('allow')
  })
})
