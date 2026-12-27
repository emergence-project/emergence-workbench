// 겹침과 파일 잠금이 견주는 파일 (12/26 피드백): PR을 차례로 올리는 대화가 이미 합친 PR의 파일까지 바꾸는 것으로 보였다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { overlapsOf } from './agentCentralReview.js'
import { CentralChats } from './agentCentral.js'
import type { Stored } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'
import { branchFilesOf, readBranchFiles, refreshBranchFiles } from './branchFiles.js'
import { openOverlaps } from './centralOpen.js'

const chat = (id: string, o: Partial<Stored>): Stored => ({ id, rid: '_app', title: id, state: 'idle', scope: { kind: 'app' }, claims: [], changed: [], items: [], pr: { number: 1, url: 'u' }, ...o }) as unknown as Stored

class Probe extends CentralChats {
  by(self: string, file: string) { return this.claimedBy(self, file) }
  put(c: Stored) { this.chats.set(c.id, c) }
}

describe('아직 합치지 않은 고친 파일', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-branch-files-')); dirs.push(d); return d }

  /** 첫 PR(one.ts · 한글.md)을 squash로 합친 뒤 같은 브랜치에서 two.ts를 고친 작업 폴더. origin/main은 받아 둔 ref */
  const second = () => {
    const dir = tmp()
    const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } })
    const put = (f: string, s: string) => fs.writeFileSync(path.join(dir, f), s)
    const commit = (m: string) => { g('add', '-A'); g('commit', '-q', '-m', m) }
    g('init', '-q', '-b', 'main')
    for (const f of ['one.ts', 'two.ts', 'old.ts', '한글.md']) put(f, `${f}\n`)
    commit('base')
    g('checkout', '-q', '-b', 'work')
    put('one.ts', '1'); put('한글.md', '1')
    commit('first')
    g('checkout', '-q', 'main'); g('merge', '-q', '--squash', 'work'); g('commit', '-q', '-m', 'first (#1)')
    g('update-ref', 'refs/remotes/origin/main', 'main')
    g('checkout', '-q', 'work')
    put('two.ts', '2')
    return { dir, g, put, commit }
  }

  it('합친 PR의 파일은 main을 병합하기 전에도 뒤에도 빠지고, 올린 것 · 올리지 않은 것 · 새 파일은 남는다', async () => {
    const { dir, g, put, commit } = second()
    expect(await readBranchFiles(dir)).toEqual(['two.ts'])
    commit('second')
    g('merge', '-q', '-m', 'main', 'origin/main')
    put('새 파일.ts', 'n')
    g('mv', 'old.ts', 'moved.ts')
    // 이름을 바꾼 파일은 옛 이름과 새 이름 둘 다
    expect((await readBranchFiles(dir))!.sort()).toEqual(['moved.ts', 'old.ts', 'two.ts', '새 파일.ts'].sort())
  })

  it('합친 파일을 다시 고치면 다시 센다', async () => {
    const { dir, put } = second()
    put('one.ts', 'again')
    expect((await readBranchFiles(dir))!.sort()).toEqual(['one.ts', 'two.ts'])
  })

  it('열린 PR의 파일은 작업 폴더의 브랜치를 옮겨도 남고, 합친 PR의 파일은 남지 않는다 (12/27 검토)', async () => {
    const { dir, g, commit } = second()
    commit('second')
    g('update-ref', 'refs/remotes/origin/work', 'work')
    g('checkout', '-q', '-B', 'work', 'origin/main')
    const c = chat('a', { worktree: dir, branch: 'work', changed: ['one.ts', 'two.ts'] })
    await refreshBranchFiles(c)
    expect(c.branchFiles).toEqual(['two.ts'])
    c.merged = 'abc'
    c.branchFiles = undefined
    await refreshBranchFiles(c)
    expect(c.branchFiles).toEqual([])
  })

  it('git 폴더가 아니거나 origin/main이 없으면 읽지 않고, 대화가 고친 파일 전부로 본다', async () => {
    const dir = tmp()
    expect(await readBranchFiles(dir)).toBeUndefined()
    execFileSync('git', ['init', '-q'], { cwd: dir })
    const c = chat('a', { worktree: dir, changed: ['x.ts'] })
    await refreshBranchFiles(c)
    expect(branchFilesOf(c)).toEqual(['x.ts'])
  })

  it('겹침 줄 · 새 대화 열기 · 파일 잠금은 합친 PR의 파일을 세지 않는다', async () => {
    const { dir } = second()
    const a = chat('a', { worktree: dir, changed: ['one.ts', 'two.ts'] }), b = chat('b', { changed: ['one.ts'] })
    expect(overlapsOf([a, b])).toHaveLength(1)
    await refreshBranchFiles(a)
    expect(a.changed).toEqual(['one.ts', 'two.ts'])
    expect(overlapsOf([a, b])).toEqual([])
    expect(openOverlaps([a], ['one.ts'])).toEqual([])
    expect(openOverlaps([a], ['two.ts'])).toHaveLength(1)
    const chats = new Probe({ dir: tmp(), runner: async function* () {}, limit: 1, project: () => ({ repo: dir, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    chats.put(chat('me', { state: 'running' })); chats.put(a)
    expect(chats.by('me', 'one.ts')).toBeUndefined()
    expect(chats.by('me', 'two.ts')).toBe('a')
  })

  it('작업 폴더를 치워도 열린 PR의 파일은 남고, 합친 PR의 파일은 비운다 (12/27 검토)', async () => {
    const work = sampleAppWork(tmp())
    const chats = new Probe({ dir: tmp(), runner: async function* () {}, limit: 1, project: () => ({ repo: tmp(), title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {}, app: { ...work, async tidy(dir) { fs.rmSync(dir, { recursive: true }); return true } } })
    const open = chat('open', { worktree: tmp(), branch: 'a', archived: true, changed: ['one.ts', 'two.ts'], branchFiles: ['two.ts'] })
    const done = chat('done', { worktree: tmp(), branch: 'b', archived: true, merged: 'abc', changed: ['old.ts'], branchFiles: ['old.ts'] })
    chats.put(chat('me', { state: 'running' })); chats.put(open); chats.put(done)
    expect(await chats.tidyWorktrees()).toBe(2)
    expect(done.branchFiles).toEqual([])
    // 보관함에서 꺼내면 다시 견준다. 폴더가 없어 새로 읽을 수 없으니 남은 목록이 답이다
    open.archived = false
    await refreshBranchFiles(open)
    expect(chats.by('me', 'two.ts')).toBe('open')
    expect(openOverlaps([open], ['two.ts'])).toHaveLength(1)
    expect(overlapsOf([open, chat('b', { changed: ['two.ts'] })])).toHaveLength(1)
  })

  it('읽는 사이에 고치기 시작한 파일은 남긴다', async () => {
    const c = chat('a', { worktree: second().dir, branchFiles: ['one.ts', 'two.ts'] })
    const done = refreshBranchFiles(c)
    c.branchFiles!.push('old.ts')
    await done
    expect(c.branchFiles).toEqual(['two.ts', 'old.ts'])
  })

  it('다음 PR을 올리면 main을 받아 그때의 브랜치로 맞춘다 (작업 폴더의 origin/main이 합치기 전 것이어도)', async () => {
    const { dir, g } = second()
    // GitHub 쪽에는 첫 PR이 합쳐져 있고, 작업 폴더는 아직 받지 않았다
    const remote = tmp()
    g('clone', '-q', '--bare', dir, remote)
    g('remote', 'add', 'origin', remote)
    g('update-ref', 'refs/remotes/origin/main', 'main~1')
    expect((await readBranchFiles(dir))!.sort()).toEqual(['one.ts', 'two.ts', '한글.md'].sort())
    const chats = new Probe({ dir: tmp(), runner: async function* () {}, limit: 1, project: () => ({ repo: dir, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(tmp()) })
    const c = chat('a', { state: 'running', worktree: dir, branch: 'work', merged: 'abc', claims: ['one.ts', 'two.ts'], changed: ['one.ts', 'two.ts'], branchFiles: ['one.ts', 'two.ts'] })
    chats.put(c); chats.put(chat('me', { state: 'running' }))
    await chats.appSubmit('a', { title: '둘째', body: '' })
    expect(c.merged).toBeUndefined()
    expect(c.branchFiles).toEqual(['two.ts'])
    // 올린 대화가 일하는 중이어도 앞 PR의 파일은 풀리고, 이번 PR의 파일은 계속 잡는다 (#1806과 함께)
    expect(chats.by('me', 'one.ts')).toBeUndefined()
    expect(chats.by('me', 'two.ts')).toBe('a')
  })
})
