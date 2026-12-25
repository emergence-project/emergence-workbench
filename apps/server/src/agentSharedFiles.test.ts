// 앱 고치기 대화끼리의 파일 잠금과 공용 파일 예외 (12/23 피드백: 열린 PR 하나가 uiNames.en.json을 잡아 다른 화면 PR을 모두 막았다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentChats, type Stored } from './agentChats.js'

const root = path.resolve(import.meta.dirname, '../../..')
const NAMES = 'apps/web/src/uiNames.en.json'
const SCREENS = 'scripts/shots/screens.mjs'
const OTHERS = ['STATUS.md', 'apps/web/src/App.tsx', 'scripts/shots/shots.mjs']

class Probe extends AgentChats {
  by(self: string, file: string, rid?: string) { return this.claimedBy(self, file, rid) }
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
})
