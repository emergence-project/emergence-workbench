// 앱 개발 주 대화의 쓰기 제한 (명세 148 PR 1, C1 · C2): 도구는 명세와 문서 밖을 거절하고, app_submit은 밖의 파일이 있으면 올리지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, CENTRAL_RID } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import type { Stored } from './agentChatsBase.js'
import { judge, type AgentRunner, type PolicyCtx } from './agentChats.js'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { checkAppDevCommit, checkAppDevSubmit, isAppMain, mainBase, outsideDocs } from './appDevWrite.js'
import { appWorktrees, sampleAppWork, type AppWork } from './appWorktree.js'

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim()
const put = (dir: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text) }

let dir: string, base: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-appdev-'))
  g(dir, 'init', '-q', '-b', 'main')
  g(dir, 'config', 'user.name', 't'); g(dir, 'config', 'user.email', 't@t')
  put(dir, '.gitignore', 'mockups/\n'); put(dir, 'apps/server/src/a.ts', 'export const a = 1\n'); put(dir, 'docs/about/x.md', 'x\n')
  g(dir, 'add', '.'); g(dir, 'commit', '-qm', 'main')
  base = g(dir, 'rev-parse', 'HEAD')
  g(dir, 'checkout', '-qb', 'claude/app-x')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('쓰기 도구 (C1)', () => {
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: APP_RID, write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: dir, readable: [], claimedBy: () => undefined, main: true, ...o })
  const edit = (f: string, o?: Partial<PolicyCtx>, tool = 'Write') => judge(ctx(o), tool, { file_path: path.isAbsolute(f) ? f : path.join(dir, f) }).kind

  it('명세 · 작업 기록 · 할 일 · 소개 · 시안은 고친다', () => {
    for (const f of ['.agents/specs/148-x.md', '.agents/notes/a/b.md', '.agents/todo.md', 'docs/about/x.md', 'mockups/a.html']) expect(edit(f), f).toBe('allow')
  })
  it('그 밖은 어느 도구 · 권한에서도 거절하고 하위 대화를 말한다', () => {
    for (const f of ['apps/server/src/a.ts', '.agents/decisions.md', '.agents/todo.md.ts', '.agents/specs-x/a.md', 'docs/about', 'docs/a.md', 'apps/web/src/about/prs/1.json', '/etc/hosts', '../other/a.ts', '.agents/specs/../../apps/server/src/a.ts']) {
      for (const tool of ['Write', 'Edit', 'MultiEdit']) expect(edit(f, {}, tool), `${tool} ${f}`).toBe('deny')
    }
    for (const o of [{ mode: 'ask' }, { mode: 'edit' }, { mode: 'plan', planOk: true }] as const) expect(edit('apps/server/src/a.ts', o)).toBe('deny')
    expect(judge(ctx(), 'NotebookEdit', { notebook_path: path.join(dir, 'a.ipynb') }).kind).toBe('deny')
    expect(judge(ctx(), 'Edit', { file_path: 'apps/server/src/a.ts' })).toMatchObject({ message: expect.stringContaining('sub-conversation') })
  })
  it('문서 폴더의 링크를 거쳐 코드를 고치지 못한다', () => {
    fs.symlinkSync(path.join(dir, 'apps/server/src'), path.join(dir, 'docs/about/link'))
    expect(edit('docs/about/link/a.ts')).toBe('deny')
  })
  it('하위 대화는 전과 같다', () => { expect(edit('apps/server/src/a.ts', { main: false })).toBe('allow') })
  it('앱 대화이면서 주 대화일 때만 앱 개발 주 대화다', () => {
    expect([isAppMain({ rid: APP_RID, main: true }), isAppMain({ rid: APP_RID }), isAppMain({ rid: 'p', main: true })]).toEqual([true, false, false])
  })
})

describe('올리기 (C2)', () => {
  const check = () => checkAppDevSubmit(dir, async () => base, async () => 9)

  it('소개 이력의 폴더에서는 이 PR의 조각만 지나간다: 코드 · 다른 PR의 조각을 더하거나 고치거나 지운 것은 막는다', async () => {
    const at = 'apps/web/src/about/prs/'
    put(dir, `${at}8.json`, '["a/b"]\n'); g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'other piece')
    base = g(dir, 'rev-parse', 'HEAD')
    put(dir, `${at}9.json`, '[]\n')
    await expect(check()).resolves.toBe(base)
    // PR을 열기 전에는 번호가 없다: 조각도 아직 없어야 한다
    await expect(checkAppDevSubmit(dir, async () => base)).rejects.toThrow(`${at}9.json`)
    for (const f of ['9.ts', '9.json.ts', '9/a.json', '7.json', '8.json']) {
      put(dir, at + f, 'x\n')
      await expect(check(), f).rejects.toThrow(at + f)
      if (f === '8.json') g(dir, 'checkout', base, '--', at + f)
      else fs.rmSync(path.join(dir, at + f.split('/')[0]!), { recursive: true })
      await expect(check(), f).resolves.toBe(base)
    }
    fs.rmSync(path.join(dir, `${at}8.json`))
    await expect(check()).rejects.toThrow(`${at}8.json`)
  })
  it('명세와 소개만 바꾸면 지나간다. 앱이 적은 소개 이력 조각도 막지 않는다', async () => {
    put(dir, '.agents/specs/148-한글.md', 'a\n'); put(dir, 'docs/about/x.md', 'y\n'); put(dir, 'apps/web/src/about/prs/9.json', '[]\n'); put(dir, 'mockups/a.png', 'x')
    await expect(check()).resolves.toBe(base)
    expect(outsideDocs(['mockups/a.png'])).toEqual(['mockups/a.png'])
  })
  it('커밋하지 않은 코드 · 새 파일 · 이미 커밋한 코드를 모두 막는다', async () => {
    put(dir, 'apps/server/src/a.ts', 'export const a = 2\n')
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
    g(dir, 'commit', '-qam', 'code')
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
    // 되돌리면 올라간다
    put(dir, 'apps/server/src/a.ts', 'export const a = 1\n')
    await expect(check()).resolves.toBe(base)
    put(dir, 'tool.sh', 'x\n')
    await expect(check()).rejects.toThrow('tool.sh')
  })
  it('코드를 문서 폴더로 옮긴 것도 막는다', async () => {
    g(dir, 'mv', 'apps/server/src/a.ts', 'docs/about/a.ts')
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
  })
  it('작업 사본의 origin/main이나 커밋을 바꿔치기해도 앱이 준 커밋과 견준다', async () => {
    put(dir, 'apps/server/src/a.ts', 'export const a = 3\n'); g(dir, 'commit', '-qam', 'code')
    const head = g(dir, 'rev-parse', 'HEAD')
    g(dir, 'update-ref', 'refs/remotes/origin/main', head); g(dir, 'replace', base, head)
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
  })
  it('바뀐 파일을 읽지 못하면 올리지 않는다', async () => {
    await expect(checkAppDevSubmit(dir, undefined)).rejects.toMatchObject({ status: 409 })
    await expect(checkAppDevSubmit(dir, async () => { throw new Error('x') })).rejects.toMatchObject({ status: 409 })
    await expect(checkAppDevSubmit(dir, async () => '0'.repeat(40))).rejects.toMatchObject({ status: 409 })
  })

  describe('검사와 푸시 사이 (실제 git과 원격)', () => {
    const CODE = 'apps/server/src/a.ts'
    /** 다른 이가 main의 그 파일을 고쳐 올렸다 */
    const advance = (file: string) => {
      const other = path.join(tmp, 'other')
      g(tmp, 'clone', '-q', origin, other); put(other, file, 'theirs\n'); g(other, 'add', '-A'); g(other, 'commit', '-qm', 'theirs'); g(other, 'push', '-q', 'origin', 'main')
    }
    let tmp: string, origin: string, root: string, w: AppWork, work: { dir: string; branch: string }, opened: () => void
    const onBranch = () => g(origin, 'diff', '--name-only', `main...${work.branch}`).split('\n')
    const pushedYet = () => g(origin, 'branch', '--list', work.branch) !== ''
    /** app_submit이 하는 차례 그대로: 앞의 검사 → between(뒤에서 도는 명령) → 올리기 */
    const submit = async (between: () => void, check = checkAppDevCommit) => {
      const from = await checkAppDevSubmit(work.dir, () => mainBase(root, work.dir))
      between()
      return w.submit(work.dir, work.branch, { title: '명세', body: '', checked: (pr) => check(work.dir, from, async () => pr) })
    }
    beforeEach(async () => {
      tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-appdev-push-'))
      origin = path.join(tmp, 'origin.git'); opened = () => undefined
      root = path.join(tmp, 'app')
      g(tmp, 'clone', '-q', '--bare', '-b', 'main', dir, origin); g(tmp, 'clone', '-q', origin, root)
      g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@t')
      let prs: { number: number; state: string; headRefOid: string; url: string; isCrossRepository: boolean }[] = []
      w = appWorktrees(root, path.join(tmp, 'config', 'agent-worktrees'), undefined, { name: 'x', checks: [], about: true }, async (_d, args) => {
        if (args[1] === 'create') { prs = [{ number: 5, state: 'OPEN', headRefOid: '', url: 'u', isCrossRepository: false }]; opened() }
        return JSON.stringify(prs)
      })
      work = await w.prepare('2026-12-26-aaaaaaaa')
      put(work.dir, 'docs/about/agents/x.md', 'y\n')
    })
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

    it('그대로면 문서와 이 PR의 조각만 올라간다', async () => {
      await submit(() => undefined)
      expect(onBranch()).toEqual(['apps/web/src/about/prs/5.json', 'docs/about/agents/x.md'])
    })
    it('앞의 검사 뒤에 바뀐 코드는 커밋에 들어가도 푸시하지 않는다', async () => {
      await expect(submit(() => put(work.dir, CODE, 'export const a = 5\n'))).rejects.toMatchObject({ status: 400, message: expect.stringContaining(CODE) })
      expect(pushedYet()).toBe(false)
    })
    it('PR을 여는 사이 인덱스에 든 코드는 둘째 푸시(소개 이력)에서 막힌다', async () => {
      opened = () => { put(work.dir, CODE, 'export const a = 6\n'); g(work.dir, 'add', '-A') }
      await expect(submit(() => undefined)).rejects.toThrow(CODE)
      expect(onBranch()).toEqual(['docs/about/agents/x.md'])
    })
    it('검사한 뒤에 HEAD가 움직이면 검사한 커밋만 올라간다', async () => {
      let moved = false
      await submit(() => undefined, async (...a) => {
        const commit = await checkAppDevCommit(...a)
        if (!moved) { moved = true; put(work.dir, CODE, 'export const a = 7\n'); g(work.dir, 'commit', '-qam', 'late') }
        return commit
      }).catch(() => undefined) // 둘째 푸시는 그 커밋 위라 막힌다
      expect(moved).toBe(true)
      expect(onBranch()).toEqual(['docs/about/agents/x.md'])
    })
    // 첫 푸시로 PR은 열렸는데 소개 이력의 둘째 푸시가 실패하면 대화에 PR 번호가 적히지 않는다. 조각은 이미 커밋되어 있다
    describe('둘째 푸시가 실패한 뒤 다시 부르기', () => {
      const PIECES = 'apps/web/src/about/prs/'
      const hook = () => path.join(origin, 'hooks', 'pre-receive')
      const failSecond = () => { opened = () => { put(origin, 'hooks/pre-receive', '#!/bin/sh\nexit 1\n'); fs.chmodSync(hook(), 0o755) } }
      const withChat = async (use: (chats: CentralChats, c: Stored) => Promise<void>, main = true) => {
        const home = path.join(tmp, 'chats')
        const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }
        const chats = new CentralChats({ dir: home, runner, app: w, limit: 8, project: (rid) => ({ repo: home, title: rid, ...(rid === CENTRAL_RID && { appRoot: root }) }), readable: () => [], extraDirs: () => [], notify: () => undefined, settings: () => DEFAULT_AGENT_SETTINGS })
        try {
          const { id } = chats.create({ rid: APP_RID, text: '고쳐', scope: { kind: 'app' } })
          await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
          const c = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
          if (main) c.main = true
          work = { dir: c.worktree!, branch: c.branch! }
          put(work.dir, 'docs/about/agents/x.md', 'y\n')
          await use(chats, c)
        } finally { chats.stopAll() }
      }
      const again = async (chats: CentralChats, c: Stored) => {
        failSecond()
        await expect(chats.appSubmit(c.id, { title: '명세', body: '' })).rejects.toThrow()
        expect(onBranch()).toEqual(['docs/about/agents/x.md'])
        fs.rmSync(hook())
        await chats.appSubmit(c.id, { title: '명세', body: '' })
        expect(c.pr?.number).toBe(5)
        expect(onBranch()).toEqual([`${PIECES}5.json`, 'docs/about/agents/x.md'])
      }

      // app_sync는 main을 병합한다(appSyncMerge.ts). 올리기의 검사는 견줄 커밋만 읽는다: 말없이 병합하거나 충돌 표시를 커밋하지 않는다
      it('main이 나아가 같은 문서가 충돌해도 병합하지 않고 자기 글만 올린다', () => withChat(async (chats, c) => {
        g(work.dir, 'add', '-A'); g(work.dir, 'commit', '-qm', 'mine')
        advance('docs/about/agents/x.md')
        await chats.appSubmit(c.id, { title: '명세', body: '' })
        expect(g(origin, 'show', `${work.branch}:docs/about/agents/x.md`)).toBe('y')
        expect(g(origin, 'rev-list', '--merges', '--count', `main..${work.branch}`)).toBe('0')
      }))
      it('main을 병합하던 중이면 main의 코드를 이 대화가 고친 것으로 보지 않는다', () => withChat(async (chats, c) => {
        g(work.dir, 'add', '-A'); g(work.dir, 'commit', '-qm', 'mine')
        advance(CODE)
        g(work.dir, 'fetch', '-q', 'origin'); g(work.dir, 'merge', '-q', '--no-commit', 'origin/main')
        await chats.appSubmit(c.id, { title: '명세', body: '' })
        expect(onBranch()).toEqual([`${PIECES}5.json`, 'docs/about/agents/x.md'])
      }))
      it('이어진다', () => withChat(again))
      it('이전 PR의 번호가 남아 있어도 이어진다', () => withChat(async (chats, c) => { c.pr = { number: 3, url: 'old' }; await again(chats, c) }))
      it('하위 대화도 전처럼 이어진다', () => withChat(again, false))
      it('다른 번호의 조각은 이전 PR의 것이어도 거절한다', () => withChat(async (chats, c) => {
        c.pr = { number: 3, url: 'old' }
        put(work.dir, `${PIECES}3.json`, '[]\n')
        await expect(chats.appSubmit(c.id, { title: '명세', body: '' })).rejects.toMatchObject({ status: 400, message: expect.stringContaining(`${PIECES}3.json`) })
        fs.rmSync(path.join(work.dir, `${PIECES}3.json`))
        await again(chats, c)
        put(work.dir, `${PIECES}3.json`, '[]\n')
        await expect(chats.appSubmit(c.id, { title: '명세', body: '' })).rejects.toMatchObject({ status: 400 })
      }))
      it('PR 번호를 묻지 못하면 올리지 않고 다시 부르라고 한다', () => withChat(async (chats, c) => {
        put(work.dir, `${PIECES}5.json`, '[]\n')
        vi.spyOn(w, 'checks').mockRejectedValue(new Error('offline'))
        await expect(chats.appSubmit(c.id, { title: '명세', body: '' })).rejects.toMatchObject({ status: 409 })
        expect(pushedYet()).toBe(false)
      }))
    })
    it('커밋을 읽지 못하면 푸시하지 않는다', async () => {
      await expect(checkAppDevCommit(work.dir, '0'.repeat(40))).rejects.toMatchObject({ status: 409 })
    })
  })

  it('app_submit은 주 대화에서만 이 검사를 거치고, 막히면 올리기를 부르지 않는다', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-appdev-chats-'))
    const got: boolean[] = []
    let known = true
    g(home, 'clone', '-q', dir, 'app')
    const runner: AgentRunner = async function* (input) { got.push((await input.canUseTool('Write', { file_path: path.join(dir, 'apps/server/src/a.ts') })).allow); yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
    const sample = sampleAppWork(path.join(home, 'wt')), pushed: string[] = [], checks: boolean[] = []
    const app = { ...sample, async prepare() { return { dir, branch: 'claude/app-x' } }, async submit(...a: Parameters<typeof sample.submit>) { pushed.push(a[2].title); checks.push(!!a[2].checked); return sample.submit(...a) } }
    const chats = new CentralChats({ dir: home, runner, app, limit: 8, project: (rid) => ({ repo: home, title: rid, ...(rid === CENTRAL_RID && known && { appRoot: path.join(home, 'app') }) }), readable: () => [], extraDirs: () => [], notify: () => undefined, settings: () => DEFAULT_AGENT_SETTINGS })
    try {
      const { id } = chats.create({ rid: APP_RID, text: '고쳐', scope: { kind: 'app' } })
      await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
      const stored = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
      put(dir, 'apps/server/src/a.ts', 'export const a = 4\n')
      await chats.appSubmit(id, { title: '하위', body: 'b' })
      stored.main = true
      await expect(chats.appSubmit(id, { title: '주', body: 'b' })).rejects.toMatchObject({ status: 400 })
      expect(pushed).toEqual(['하위'])
      put(dir, 'apps/server/src/a.ts', 'export const a = 1\n'); put(dir, '.agents/specs/1-a.md', 'a\n')
      // 앱 저장소를 모르면(예제 모드 · 내려받은 앱) 견줄 것이 없어 올리지 않는다
      known = false
      await expect(chats.appSubmit(id, { title: '명세', body: 'b' })).rejects.toMatchObject({ status: 409 })
      known = true
      await chats.appSubmit(id, { title: '명세', body: 'b' })
      expect(pushed).toEqual(['하위', '명세'])
      expect(checks).toEqual([false, true]) // 푸시 바로 앞의 재검사도 주 대화에만
      // 실제로 도는 대화의 판정도 주 대화인지를 받는다: 주 대화가 된 뒤의 차례는 코드 고치기를 거절한다
      await chats.send(id, { text: '이어서' })
      await vi.waitFor(() => expect(got).toEqual([true, false]))
    } finally { chats.stopAll(); fs.rmSync(home, { recursive: true, force: true }) }
  })
})
