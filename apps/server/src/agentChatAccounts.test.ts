// 대화가 도는 계정 (12/1 피드백 「대화 종류별 계정이 이미 열린 대화에 적용되지 않고, 화면은 적용된 것처럼 보임」):
// 직접 고른 계정 → 대화 종류별 계정 → 이 컴퓨터. 고르지 않은 열린 대화는 종류별 계정을 바꾸면 다음 차례부터 따라가고, 도는 차례는 바뀌지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { CentralChats } from './agentCentral.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { agentCacheEnv } from './agentCache.js'

/** 연구 대화가 받는 앱 캐시 환경 변수(12/15, agentCache.ts)는 계정과 상관없어 빼고 본다 */
const noCache = (e?: Record<string, string>) => Object.fromEntries(Object.entries(e ?? {}).filter(([k]) => !(k in agentCacheEnv('/x'))))

let dir = ''
let stop: (() => void) | undefined
afterEach(() => { stop?.(); stop = undefined; if (dir) fs.rmSync(dir, { recursive: true, force: true }) })

function setup() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-acct-'))
  const seen: RunInput[] = []
  let release = () => {}
  const gate = new Promise<void>((ok) => { release = ok })
  // 지시에 「기다려」가 있으면 풀어 줄 때까지 그 차례가 돈다
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('기다려')) await gate
    yield { type: 'result', ok: true }
  }
  const accounts = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/bin/true', home: path.join(dir, 'home') })
  const pro = accounts.add('Pro').accounts[1]!.id, team = accounts.add('Team').accounts[2]!.id
  const deps = { dir, runner, limit: 4, project: (rid: string) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, accounts: { claude: accounts } }
  const envOf = (id: string) => ({ CLAUDE_CONFIG_DIR: accounts.dirOf(id) })
  return { seen, accounts, pro, team, deps, envOf, release: () => release() }
}

describe('대화가 도는 계정', () => {
  it('고르지 않은 열린 대화는 종류별 계정을 바꾸면 다음 차례부터 따라가고, 직접 고른 대화는 그대로다', async () => {
    const { seen, accounts, pro, team, deps, envOf } = setup()
    const chats = new AgentChats(deps)
    stop = () => chats.stopAll()
    accounts.setRole('project', pro)
    const a = chats.create({ rid: 'p', text: '하나' })
    const b = chats.create({ rid: 'p', text: '둘', account: team })
    await vi.waitFor(() => { expect(chats.get(a.id).state).toBe('idle'); expect(chats.get(b.id).state).toBe('idle') })
    expect(chats.get(a.id)).toMatchObject({ account: pro, accountBy: 'kind' })
    expect(chats.get(b.id)).toMatchObject({ account: team, accountBy: 'pick' })
    expect(seen.map((s) => noCache(s.env))).toEqual([envOf(pro), envOf(team)])
    expect(chats.pickedAccounts('claude')).toEqual({ project: 1 })

    // 설정을 바꾸면 쉬는 대화의 표시가 바로 따라가고(syncAccounts는 계정 라우트가 부른다), 다음 차례가 그 계정으로 돈다
    accounts.setRole('project', team)
    chats.syncAccounts()
    expect(chats.get(a.id)).toMatchObject({ account: team, accountBy: 'kind' })
    expect(chats.pickedAccounts('claude')).toEqual({})
    chats.send(a.id, { text: '이어서' })
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('idle'))
    expect(noCache(seen[2]!.env)).toEqual(envOf(team))

    // 라우트를 거치지 않고 설정 파일만 바뀌었어도 차례를 여는 때에 맞춘다. 직접 고른 대화는 그대로
    accounts.setRole('project', pro)
    chats.send(a.id, { text: '또' })
    await vi.waitFor(() => expect(seen.length).toBe(4))
    chats.send(b.id, { text: '또' })
    await vi.waitFor(() => { expect(chats.get(a.id).state).toBe('idle'); expect(chats.get(b.id).state).toBe('idle') })
    expect(seen.slice(3).map((s) => noCache(s.env))).toEqual([envOf(pro), envOf(team)])
    expect(chats.get(b.id)).toMatchObject({ account: team, accountBy: 'pick' })

    // 직접 고른 것을 풀면 종류를 따른다
    chats.settings(b.id, { account: 'kind' })
    expect(chats.get(b.id)).toMatchObject({ account: pro, accountBy: 'kind' })
  })

  it('도는 차례의 계정은 바꾸지 않고, 그 차례가 끝난 뒤 다음 차례부터 따라간다', async () => {
    const { seen, accounts, pro, team, deps, envOf, release } = setup()
    const chats = new AgentChats(deps)
    stop = () => chats.stopAll()
    accounts.setRole('project', pro)
    const a = chats.create({ rid: 'p', text: '기다려' })
    await vi.waitFor(() => expect(seen.length).toBe(1))
    accounts.setRole('project', team)
    chats.syncAccounts()
    expect(chats.get(a.id)).toMatchObject({ state: 'running', account: pro, accountBy: 'kind' })
    release()
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('idle'))
    chats.send(a.id, { text: '다음' })
    await vi.waitFor(() => expect(seen.length).toBe(2))
    expect(noCache((seen[1]!.env))).toEqual(envOf(team))
    expect(chats.get(a.id)).toMatchObject({ account: team, accountBy: 'kind' })
  })

  it('지워진 계정을 고른 대화는 대화 종류별 계정으로, 그것도 없으면 이 컴퓨터로 돈다', async () => {
    const { seen, accounts, pro, team, deps, envOf } = setup()
    const chats = new AgentChats(deps)
    stop = () => chats.stopAll()
    const a = chats.create({ rid: 'p', text: '하나', account: team })
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('idle'))
    accounts.remove(team)
    chats.syncAccounts()
    expect(chats.get(a.id).account).toBeUndefined()
    expect(chats.get(a.id).accountBy).toBe('kind')
    chats.send(a.id, { text: '이어서' })
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('idle'))
    expect(noCache((seen[1]!.env))).toEqual({})
    // 지워진 계정 폴더에 있던 세션은 잇지 않는다
    expect(seen[1]!.sessionId).toBeUndefined()
    accounts.setRole('project', pro)
    chats.send(a.id, { text: '또' })
    await vi.waitFor(() => expect(seen.length).toBe(3))
    expect(noCache(seen[2]!.env)).toEqual(envOf(pro))
  })

  it('새 중앙은 옛 중앙에서 직접 고른 계정만 잇고, 아니면 중앙의 계정을 따른다', async () => {
    const { seen, accounts, pro, team, deps, envOf } = setup()
    const chats = new CentralChats(deps)
    stop = () => chats.stopAll()
    // 처음 더한 계정이 중앙의 계정
    const first = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(first.id).state).toBe('idle'))
    expect(chats.get(first.id)).toMatchObject({ account: pro, accountBy: 'kind' })
    accounts.setRole('central', team)
    const second = chats.freshStart(first.id, '요약')
    await vi.waitFor(() => expect(chats.get(second.id).state).toBe('idle'))
    expect(chats.get(second.id)).toMatchObject({ account: team, accountBy: 'kind' })
    expect(noCache((seen[1]!.env))).toEqual(envOf(team))
    chats.settings(second.id, { account: pro })
    const third = chats.freshStart(second.id, '요약')
    await vi.waitFor(() => expect(chats.get(third.id).state).toBe('idle'))
    expect(chats.get(third.id)).toMatchObject({ account: pro, accountBy: 'pick' })
    expect(noCache(seen[2]!.env)).toEqual(envOf(pro))
  })

  it('새 중앙은 옛 중앙에서 직접 고른 모델만 잇는다: 종류를 따른 중앙과 modelBy가 없는 옛 중앙은 중앙 줄의 모델로 (12/1 검토)', async () => {
    const { deps } = setup()
    const chats = new CentralChats(deps)
    stop = () => chats.stopAll()
    const first = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(first.id).state).toBe('idle'))
    expect(chats.get(first.id)).toMatchObject({ model: 'opus', modelBy: 'kind' })
    chats.settings(first.id, { model: 'sonnet' })
    const second = chats.freshStart(first.id, '요약')
    await vi.waitFor(() => expect(chats.get(second.id).state).toBe('idle'))
    expect(chats.get(second.id)).toMatchObject({ model: 'sonnet', modelBy: 'pick' })
    // modelBy가 없는 옛 중앙(12/1 전에 만든 것)은 직접 고른 것으로 보지 않는다
    chats.stopAll()
    const file = path.join(deps.dir, `${second.id}.json`)
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    delete saved.modelBy
    fs.writeFileSync(file, JSON.stringify(saved))
    const again = new CentralChats(deps)
    stop = () => again.stopAll()
    const third = again.freshStart(second.id, '요약')
    await vi.waitFor(() => expect(again.get(third.id).state).toBe('idle'))
    expect(again.get(third.id)).toMatchObject({ model: 'opus', modelBy: 'kind' })
  })
})
