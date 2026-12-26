// 앱 고치기 대화끼리의 파일 잠금과 공용 파일 예외 (12/23 피드백: 열린 PR 하나가 uiNames.en.json을 잡아 다른 화면 PR을 모두 막았다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type Stored } from './agentChats.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'

const root = path.resolve(import.meta.dirname, '../../..')
const NAMES = 'apps/web/src/uiNames.en.json'
const SCREENS = 'scripts/shots/screens.mjs'
const OTHERS = ['STATUS.md', 'apps/web/src/App.tsx', 'scripts/shots/shots.mjs']

class Probe extends AgentChats {
  by(self: string, file: string, rid?: string) { return this.claimedBy(self, file, rid) }
  repr(id: string, number: number) { this.must(id).pr = { number, url: 'u' } }
  edit(id: string, file: string) { this.must(id).claims.push(file) }
  merge(id: string) { this.must(id).merged = 'abc' }
  mergedOf(id: string) { return this.must(id).merged }
  put(id: string, o: Partial<Stored>) {
    this.chats.set(id, { id, rid: '_app', title: id, state: 'idle', scope: { kind: 'app' }, claims: [], changed: [], items: [], ...o } as unknown as Stored)
  }
}

describe('앱 고치기 대화의 파일 잠금', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const make = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-shared-'))
    dirs.push(dir)
    const chats = new Probe({ dir, runner: async function* () {}, limit: 1, project: () => ({ repo: dir, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    chats.put('me', { state: 'running' })
    return chats
  }
  const files = [NAMES, SCREENS, ...OTHERS]

  it('공용 파일은 이 저장소에 실제로 있다', () => {
    for (const f of [NAMES, SCREENS]) expect(fs.existsSync(path.join(root, f)), f).toBe(true)
  })

  it('쉬는 대화의 열린 PR이 고친 파일은 막고, 공용 파일 둘은 막지 않는다', () => {
    const chats = make()
    chats.put('open', { pr: { number: 7, url: 'u' }, changed: files })
    for (const f of [NAMES, SCREENS]) expect(chats.by('me', f), f).toBeUndefined()
    for (const f of OTHERS) expect(chats.by('me', f), f).toBe('open')
  })

  it('지금 고치는 중인 대화가 잡은 것도 같다', () => {
    const chats = make()
    chats.put('live', { state: 'running', claims: files })
    for (const f of [NAMES, SCREENS]) expect(chats.by('me', f), f).toBeUndefined()
    for (const f of OTHERS) expect(chats.by('me', f), f).toBe('live')
  })

  it('다른 앱과 연구 프로젝트의 같은 이름 파일은 그대로 막는다', () => {
    const chats = make()
    chats.put('mine', { state: 'running', scope: { kind: 'app', app: 'other' } })
    chats.put('other', { scope: { kind: 'app', app: 'other' }, pr: { number: 8, url: 'u' }, changed: [NAMES] })
    expect(chats.by('mine', NAMES)).toBe('other')
    chats.put('p1', { rid: 'demo', state: 'running', scope: { kind: 'project' } })
    chats.put('p2', { rid: 'demo', state: 'running', scope: { kind: 'project' }, claims: [NAMES] })
    expect(chats.by('p1', NAMES)).toBe('p2')
    expect(chats.by('me', NAMES, 'demo')).toBe('p2')
  })

  // 12/25 피드백 「파일 잠금」: git이 무시하는 시안 폴더(mockups/)의 파일도 다른 대화와 이름이 같으면 잠겼다
  it('제 작업 폴더에서 git이 무시하는 파일은 잡지 않고, 올린 파일은 무시 규칙에 맞아도 잡는다', () => {
    const chats = make()
    const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-shared-wt-'))
    dirs.push(wt)
    const g = (...a: string[]) => execFileSync('git', a, { cwd: wt, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } })
    g('init', '-q')
    fs.writeFileSync(path.join(wt, '.gitignore'), '/mockups/\n*.log\n')
    fs.writeFileSync(path.join(wt, 'kept.log'), 'x')
    g('add', '-f', '.gitignore', 'kept.log')
    chats.put('me', { state: 'running', worktree: wt })
    chats.put('open', { pr: { number: 7, url: 'u' }, changed: ['mockups/shoot.mjs', 'kept.log', 'apps/web/src/App.tsx'] })
    chats.put('live', { state: 'running', claims: ['mockups/a.png'] })
    expect(chats.by('me', 'mockups/shoot.mjs')).toBeUndefined()
    expect(chats.by('me', 'mockups/a.png')).toBeUndefined()
    expect(chats.by('me', 'kept.log')).toBe('open')
    expect(chats.by('me', 'apps/web/src/App.tsx')).toBe('open')
    // 작업 폴더가 없으면(모르면) 전처럼 잡는다
    chats.put('me', { state: 'running', worktree: path.join(wt, 'gone') })
    expect(chats.by('me', 'mockups/shoot.mjs')).toBe('open')
  })

  // 12/25 피드백 「파일 잠금」: 합친 PR의 파일은 풀린다 (merged는 일하는 중인 대화도 1분마다 적는다, agentFeedbackTick.test 참고)
  it('합친 PR의 대화가 일하는 중이어도 그 PR이 고친 파일은 잡지 않는다 (지금 잡은 것은 잡는다)', () => {
    const chats = make()
    chats.put('done', { state: 'running', pr: { number: 7, url: 'u' }, merged: 'abc', changed: ['apps/web/src/App.tsx'], claims: ['apps/web/src/Other.tsx'] })
    expect(chats.by('me', 'apps/web/src/App.tsx')).toBeUndefined()
    expect(chats.by('me', 'apps/web/src/Other.tsx')).toBe('done')
  })

  // 12/27 피드백 「파일 잠금」: 검사가 끝난 PR은 10분마다만 확인해, GitHub에서 합친 뒤에도 그동안 잡았다
  describe('잠금에 걸린 때 합쳤는지 다시 묻기', () => {
    const FILE = 'apps/web/src/App.tsx'
    const withApp = (prMerged: NonNullable<AppWork['prMerged']>) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-shared-'))
      dirs.push(dir)
      const app: AppWork = { ...sampleAppWork(path.join(dir, 'wt')), prMerged }
      const chats = new Probe({ dir, runner: async function* () {}, limit: 1, project: () => ({ repo: dir, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
      chats.put('me', { state: 'running' })
      chats.put('a', { state: 'running', worktree: path.join(dir, 'a'), branch: 'claude/a', pr: { number: 7, url: 'u' }, ci: 'passed', changed: [FILE] })
      return chats
    }
    afterEach(() => { vi.restoreAllMocks() })

    it('합쳐졌으면 다음에는 풀려 있다 (그 대화가 일하는 중이어도)', async () => {
      const chats = withApp(async (_d, _b, n) => ({ number: n!, sha: 'abc' }))
      expect(chats.by('me', FILE)).toBe('a')
      await vi.waitFor(() => expect(chats.by('me', FILE)).toBeUndefined())
      expect(chats.mergedOf('a')).toBe('abc')
    })

    it('합쳐지지 않았거나 GitHub에 닿지 못하면 계속 잡고, 1분에 한 번만 묻는다', async () => {
      let clock = Date.now(), asked = 0
      vi.spyOn(Date, 'now').mockImplementation(() => clock)
      const chats = withApp(async () => { if (++asked === 1) throw new Error('gh down'); return undefined })
      for (let i = 0; i < 3; i++) { expect(chats.by('me', FILE)).toBe('a'); await Promise.resolve() }
      expect(asked).toBe(1)
      clock += 60_000
      expect(chats.by('me', FILE)).toBe('a')
      expect(asked).toBe(2)
      expect(chats.by('me', 'STATUS.md')).toBeUndefined()
      expect(asked).toBe(2)
    })

    it('묻는 사이에 새 PR을 열었으면 앞 PR의 합침을 적지 않는다', async () => {
      let answer: (m: { number: number; sha: string }) => void = () => {}
      const chats = withApp(() => new Promise((ok) => { answer = ok }))
      expect(chats.by('me', FILE)).toBe('a')
      chats.repr('a', 8)
      answer({ number: 7, sha: 'old' })
      await new Promise((ok) => setTimeout(ok, 0))
      expect(chats.mergedOf('a')).toBeUndefined()
      expect(chats.by('me', FILE)).toBe('a')
    })

    it('같은 차례에 고치고 올린 파일은 합치면 풀리고, 올린 뒤 다시 고친 파일과 빌린 프로젝트의 파일은 잡는다', async () => {
      const chats = withApp(async () => undefined)
      const dir = path.join(dirs.at(-1)!, 'a')
      fs.mkdirSync(dir, { recursive: true })
      const AGAIN = 'apps/web/src/Again.tsx'
      chats.put('a', { state: 'running', worktree: dir, branch: 'claude/a', changed: [FILE, AGAIN], claims: [FILE, AGAIN, 'demo:notes/x.md'] })
      await chats.appSubmit('a', { title: '고침', body: '' })
      // 합치기 전에는 열린 PR이 잡는다
      expect(chats.by('me', FILE)).toBe('a')
      chats.edit('a', AGAIN)
      chats.merge('a')
      expect(chats.by('me', FILE)).toBeUndefined()
      expect(chats.by('me', AGAIN)).toBe('a')
      expect(chats.by('me', 'notes/x.md', 'demo')).toBe('a')
    })
  })
})
