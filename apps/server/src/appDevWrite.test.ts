// 앱 개발 주 대화의 쓰기 제한 (명세 148 PR 1, C1 · C2): 도구는 명세와 문서 밖을 거절하고, app_submit은 밖의 파일이 있으면 올리지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import type { Stored } from './agentChatsBase.js'
import { judge, type AgentRunner, type PolicyCtx } from './agentChats.js'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { checkAppDevSubmit, isAppMain, outsideDocs } from './appDevWrite.js'
import { sampleAppWork } from './appWorktree.js'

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
  const check = () => checkAppDevSubmit(dir, async () => ({ base }))

  it('명세와 소개만 바꾸면 지나간다. 앱이 적은 소개 이력 조각도 막지 않는다', async () => {
    put(dir, '.agents/specs/148-한글.md', 'a\n'); put(dir, 'docs/about/x.md', 'y\n'); put(dir, 'apps/web/src/about/prs/9.json', '[]\n'); put(dir, 'mockups/a.png', 'x')
    await expect(check()).resolves.toBeUndefined()
    expect(outsideDocs(['mockups/a.png'])).toEqual(['mockups/a.png'])
  })
  it('커밋하지 않은 코드 · 새 파일 · 이미 커밋한 코드를 모두 막는다', async () => {
    put(dir, 'apps/server/src/a.ts', 'export const a = 2\n')
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
    g(dir, 'commit', '-qam', 'code')
    await expect(check()).rejects.toThrow('apps/server/src/a.ts')
    // 되돌리면 올라간다
    put(dir, 'apps/server/src/a.ts', 'export const a = 1\n')
    await expect(check()).resolves.toBeUndefined()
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
    await expect(checkAppDevSubmit(dir, async () => ({ base: '0'.repeat(40) }))).rejects.toMatchObject({ status: 409 })
  })

  it('app_submit은 주 대화에서만 이 검사를 거치고, 막히면 올리기를 부르지 않는다', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-appdev-chats-'))
    const got: boolean[] = []
    const runner: AgentRunner = async function* (input) { got.push((await input.canUseTool('Write', { file_path: path.join(dir, 'apps/server/src/a.ts') })).allow); yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
    const sample = sampleAppWork(path.join(home, 'wt')), pushed: string[] = []
    const app = { ...sample, async prepare() { return { dir, branch: 'claude/app-x' } }, async sync() { return { base, installed: false, changed: [] } }, async submit(...a: Parameters<typeof sample.submit>) { pushed.push(a[2].title); return sample.submit(...a) } }
    const chats = new CentralChats({ dir: home, runner, app, limit: 8, project: (rid) => ({ repo: home, title: rid }), readable: () => [], extraDirs: () => [], notify: () => undefined, settings: () => DEFAULT_AGENT_SETTINGS })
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
      await chats.appSubmit(id, { title: '명세', body: 'b' })
      expect(pushed).toEqual(['하위', '명세'])
      // 실제로 도는 대화의 판정도 주 대화인지를 받는다: 주 대화가 된 뒤의 차례는 코드 고치기를 거절한다
      await chats.send(id, { text: '이어서' })
      await vi.waitFor(() => expect(got).toEqual([true, false]))
    } finally { chats.stopAll(); fs.rmSync(home, { recursive: true, force: true }) }
  })
})
