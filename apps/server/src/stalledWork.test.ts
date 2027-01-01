// 멈춘 일 찾기 (12/28 피드백): 통과했는데 합쳐지지 않은 PR · 맡은 대화가 없는 PR · 사라진 합치기 카드를 중앙에 한 번만 알린다
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import type { Stored } from './agentChatsStored.js'
import { SHARE_ROOT } from './agentShare.js'
import type { OpenPr } from './appTake.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'

const MIN = 60_000, HOUR = 60 * MIN

describe('멈춘 일 찾기', () => {
  let dir: string, chats: CentralChats, prs: OpenPr[], clock: number, ghDown: boolean, settings: AgentSettings, elsewhere: boolean, seen: RunInput[]
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input); yield { type: 'session', id: 's' }; yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
  const make = () => {
    const app: AppWork = { ...sampleAppWork(path.join(dir, 'wt')), async openPrs() { if (ghDown) throw new Error('gh down'); return prs } }
    const made = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 5, app, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings, feedback: { dir: path.join(dir, 'feedback'), elsewhere: () => elsewhere } })
    made.wakeMs = 1
    return made
  }
  const stored = (id: string) => (Reflect.get(chats, 'chats') as Map<string, Stored>).get(id)!
  const ago = (ms: number) => new Date(clock - ms).toISOString()
  const pr = (o: Partial<OpenPr> & { number: number; branch: string }): OpenPr => ({ title: `제목 ${o.number}`, url: 'https://x', draft: false, created: ago(9 * HOUR), updated: ago(9 * HOUR), files: [], ...o })
  /** 중앙이 받은 「멈춘 일」 알림들 */
  const told = () => seen.filter((s) => s.central && s.prompt.includes('found work that nobody moves')).map((s) => s.prompt)
  const settle = async () => { await new Promise((r) => setTimeout(r, 30)); await vi.waitFor(() => expect(chats.list().every((c) => c.state === 'idle')).toBe(true)) }
  /** 10분 뒤의 한 번 */
  const tick = async () => { clock += 10 * MIN; await chats.tickStalled(); await settle() }
  /** 검사를 통과한 PR을 연 앱 고치기 대화 */
  const owner = async (number: number, more: Partial<Stored> = {}) => {
    const c = chats.create({ rid: '_app', text: '고쳐 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const s = Object.assign(stored(c.id), { pr: { number, url: 'https://x' }, ci: 'passed', ciSince: ago(9 * HOUR), ciPassed: ago(0) }, more)
    prs.push(pr({ number, branch: s.branch!, updated: ago(0) }))
    return s
  }
  const card = (o: { id: string; answer?: 'deny'; expired?: true }) => ({ kind: 'ask' as const, at: ago(0), tool: 'app_merge', summary: 'PR 합치기', ...o })

  beforeEach(async () => {
    clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock)
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-stalled-'))
    prs = []; seen = []; ghDown = false; elsewhere = false; settings = { ...DEFAULT_AGENT_SETTINGS, merge: 'green' }
    chats = make()
    chats.talk('시작')
    await settle()
  })
  afterEach(() => { chats.stopAll(); vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('통과한 지 한 시간이 넘은 PR을 한 번만 알린다. 새로 올린 것이 또 멈추면 다시 알린다', async () => {
    const c = await owner(9)
    for (let i = 0; i < 5; i++) await tick()
    expect(told()).toEqual([])
    await tick()
    expect(told()).toHaveLength(1)
    expect(told()[0]).toContain('PR #9')
    expect(told()[0]).toContain(c.id)
    expect(chats.get(chats.centralState().id!).items.find((i) => i.kind === 'user' && i.auto)).toMatchObject({ text: expect.stringContaining('PR #9 검사 통과 뒤 합쳐지지 않음') })
    await tick(); await tick()
    expect(told()).toHaveLength(1)
    Object.assign(c, { ciSince: ago(0), ciPassed: ago(0) })
    for (let i = 0; i < 6; i++) await tick()
    expect(told()).toHaveLength(2)
  })

  it('앱을 다시 켜도, 중앙을 새로 시작해도 되풀이하지 않는다', async () => {
    await owner(9, { ciPassed: ago(2 * HOUR) })
    await tick()
    expect(told()).toHaveLength(1)
    chats.stopAll(); chats = make()
    await tick()
    chats.freshStart(chats.centralState().id!, '이어서'); await settle()
    await tick()
    expect(told()).toHaveLength(1)
  })

  it('일하는 중 · 답할 카드가 있는 대화 · 검사가 도는 PR은 멈춘 것이 아니다', async () => {
    await owner(1, { ciPassed: ago(2 * HOUR), ci: 'pending' })
    const asks = await owner(2, { ciPassed: ago(2 * HOUR) })
    asks.items.push({ ...card({ id: 'a1' }), mockup: { files: ['a.png'] } } as never)
    const works = await owner(3, { ciPassed: ago(2 * HOUR) })
    works.state = 'running'
    clock += 10 * MIN
    await chats.tickStalled()
    works.state = 'idle'
    await settle()
    expect(told()).toEqual([])
  })

  it('합치기 설정이 사용자를 기다리는 피드백 PR은 알리지 않고, 「CI 통과면 바로」면 알린다', async () => {
    await owner(9, { ciPassed: ago(2 * HOUR), feedback: '없는 항목' })
    settings = { ...settings, merge: 'never' }
    await tick()
    settings = { ...settings, merge: 'approved' }
    await tick()
    expect(told()).toEqual([])
    settings = { ...settings, merge: 'green' }
    await tick()
    expect(told()).toHaveLength(1)
  })

  it('합치지 못한 까닭을 중앙이 이미 들은 PR은 또 알리지 않는다', async () => {
    const c = await owner(9, { ciPassed: ago(2 * HOUR) })
    Reflect.get(chats, 'riskHeld').call(chats, c, { number: 9, head: 'h', files: ['apps/server/src/highRisk.ts'] })
    await tick()
    expect(told()).toEqual([])
  })

  it('맡은 대화가 보관됐거나 없는 PR을 알린다. 막 바뀐 PR과 사흘이 안 된 앱 밖의 PR은 두고, 서버가 따로 있으면 알리지 않는다', async () => {
    const c = await owner(1)
    prs[0]!.updated = ago(2 * HOUR)
    chats.archive(c.id, true)
    prs.push(pr({ number: 2, branch: 'claude/app-deadbeef' }), pr({ number: 3, branch: 'claude/app-0badcafe', updated: ago(0) }), pr({ number: 4, branch: 'codex/docs' }), pr({ number: 5, branch: 'codex/old', updated: ago(80 * HOUR) }))
    elsewhere = true
    await tick()
    expect(told()).toEqual([])
    elsewhere = false
    await tick(); await tick()
    expect(told()).toHaveLength(1)
    expect(told()[0]!.match(/^\s*- PR #\d+/gm)!.map((x) => x.trim())).toEqual(['- PR #1', '- PR #2', '- PR #5'])
  })

  it('다른 컴퓨터에 열린 대화의 PR은 대화와 PR이 모두 하루 넘게 그대로일 때 한 번 알린다', async () => {
    const c = await owner(1), file = JSON.parse((await chats.sharedFiles())[c.id]!)
    const share = path.join(dir, 'share'), at = path.join(share, SHARE_ROOT, 'other-mac', `${c.id}.json`)
    fs.mkdirSync(path.dirname(at), { recursive: true })
    const away = (updated: string, n: number) => { fs.writeFileSync(at, JSON.stringify({ ...file, row: { ...file.row, updated } })); fs.utimesSync(at, n, n) }
    chats.remove(c.id); chats.shareDir = share
    expect(file.row.archived).toBe(false)
    // 대화만, 또는 PR만 하루가 넘었다: 아직 누가 움직이는 것이다
    prs[0]!.updated = ago(30 * HOUR); away(ago(2 * HOUR), 1)
    await tick()
    prs[0]!.updated = ago(2 * HOUR); away(ago(30 * HOUR), 2)
    await tick()
    expect(told()).toEqual([])
    prs[0]!.updated = ago(26 * HOUR)
    elsewhere = true
    await tick()
    expect(told()).toEqual([])
    elsewhere = false
    await tick(); await tick()
    expect(told()).toHaveLength(1)
    expect(told()[0]).toContain(`${c.id} "${file.row.title}" on other-mac`)
    expect(told()[0]).toContain('changed for 26 h')
  })

  it('답 없이 닫힌 합치기 카드를 알린다. 사용자가 멈췄거나 새 카드가 있으면 알리지 않고, 통과한 PR로 또 알리지 않는다', async () => {
    const gone = await owner(1), stopped = await owner(2, { stoppedBy: 'user' }), again = await owner(3)
    gone.items.push(card({ id: 'c1', answer: 'deny', expired: true }))
    stopped.items.push(card({ id: 'c2', answer: 'deny', expired: true }))
    again.items.push(card({ id: 'c3', answer: 'deny', expired: true }), card({ id: 'c4', answer: 'deny' }))
    await tick()
    expect(told()).toHaveLength(1)
    expect(told()[0]!.match(/^\s*- PR #\d+/gm)!.map((x) => x.trim())).toEqual(['- PR #1'])
    prs = [prs[0]!]
    for (let i = 0; i < 7; i++) await tick()
    expect(told()).toHaveLength(1)
    // 새로 올린 것이 통과한 채 멈추면 지난 커밋의 카드에 가리지 않는다
    Object.assign(gone, { ciSince: ago(-1), ciPassed: ago(0) })
    for (let i = 0; i < 6; i++) await tick()
    expect(told()).toHaveLength(2)
    expect(told()[1]).toContain('checks passed 1 h ago')
  })

  it('GitHub을 읽지 못하면 옛 목록으로 알리지 않고, 다시 읽히면 알린다', async () => {
    await owner(9, { ciPassed: ago(2 * HOUR) })
    ghDown = true
    await tick()
    expect(told()).toEqual([])
    ghDown = false
    await tick()
    expect(told()).toHaveLength(1)
  })
})
