// 앱 고치기 대화끼리의 파일 잠금과 공용 파일 예외 (12/23 피드백: 열린 PR 하나가 uiNames.en.json을 잡아 다른 화면 PR을 모두 막았다)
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
})
