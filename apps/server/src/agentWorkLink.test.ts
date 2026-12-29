// 작업에 맡은 대화를 잇기 (12/27, 명세 127): 이은 대화의 상태와 「반영 전」(검사 5) · 글로만 묻고 기다림 · 작업 현황에 보내는 줄 · 대화를 열 때 앱이 잇는 것
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { CENTRAL_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { WorkNoteBody, type WorkNote } from '@rw/core/contract/agentWork'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boardOf, boardSelf } from './agentBoard.js'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, Stored } from './agentChats.js'
import type { Mem } from './appMemory.js'
import { sampleAppWork } from './appWorktree.js'
import { applyWorkNote, boardWork, newNote, specHeld, toldAsks, workTell, type WorkChat, type WorkHost } from './agentWork.js'

const T = (min: number) => new Date(Date.UTC(2026, 11, 27, 0, min)).toISOString()
const user = (min: number, text: string, o: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at: T(min), text, ...o })
const said = (min: number, text = '답'): ChatItem => ({ kind: 'text', at: T(min), text })
const host = (o: Partial<WorkHost> = {}): WorkHost & { work: WorkNote } => ({ rid: 'p', state: 'idle', items: [user(1, '해 줘')], work: newNote(T(0)), ...o }) as WorkHost & { work: WorkNote }
const chat = (id: string, o: Partial<Stored> = {}): Stored => ({ id, rid: 'p', title: `대화 ${id}`, state: 'idle', scope: { kind: 'project' }, changed: [], todos: [], claims: [], items: [], created: T(0), updated: T(0), mode: 'auto', model: 'opus', effort: 'medium', write: 'notes', agent: 'claude-code', ...o }) as Stored

describe('작업에 이은 대화', () => {
  /** 대화 a · b가 있는 곳. 상태는 시험이 바꾼다 */
  const setup = () => {
    const kids = new Map<string, WorkChat>([['a', { id: 'a', title: '가', state: 'running' }], ['b', { id: 'b', title: '나', state: 'idle' }]])
    const c = host(), env = { chat: (id: string) => kids.get(id) }
    const note = (b: WorkNoteBody, min: number) => applyWorkNote(c, c.work, WorkNoteBody.parse(b), env, T(min))
    const reply = note({ items: [{ title: '일', stage: 'doing', from: ['new'], chats: ['a', 'b', 'a'] }] }, 2)
    const why = () => boardWork(c, env)!.rows[0]!.stale?.map((s) => [s.kind, s.why])
    return { kids, c, env, note, why, reply }
  }

  it('여럿을 잇고, 에이전트의 답에는 그 대화의 id가 있다. 없는 대화는 거절하고 아무것도 바꾸지 않는다', () => {
    const { c, env, note, reply } = setup()
    expect(boardWork(c, env)!.rows[0]!.chats).toEqual([{ id: 'a', title: '가' }, { id: 'b', title: '나' }])
    expect(reply).toContain('(conversations: a, b)')
    expect(() => note({ items: [{ id: 'w1', title: '바뀌면 안 됨', chats: ['zz'] }] }, 3)).toThrow(/zz/)
    expect(boardWork(c, env)!.rows[0]).toMatchObject({ title: '일', chats: [{ id: 'a' }, { id: 'b' }] })
    note({ items: [{ id: 'w1', chats: [] }] }, 4)
    expect(boardWork(c, env)!.rows[0]!.chats).toBeUndefined()
  })

  it('옛 안내대로 handed로 적어도 맡은 대화를 이은 작업은 목록에 남는다', () => {
    const { c, env, note } = setup()
    note({ items: [{ id: 'w1', stage: 'handed' }] }, 3)
    expect(boardWork(c, env)!.rows).toMatchObject([{ id: 'w1', stage: 'doing' }])
  })

  it('검사 5: 맡은 대화가 모두 끝났는데 열려 있거나, 완료했는데 다시 일하면 걸린다', () => {
    const { kids, note, why } = setup()
    expect(why()).toBeUndefined()
    Object.assign(kids.get('a')!, { state: 'idle', merged: 'abc' })
    expect(why()).toBeUndefined() // 하나는 차례만 끝났다: 끝난 것이 아니다
    Object.assign(kids.get('b')!, { archived: true })
    expect(why()).toEqual([['chat', expect.stringMatching(/모두 끝났는데|All its conversations ended/)]])
    note({ items: [{ id: 'w1', stage: 'done' }] }, 5)
    expect(why()).toBeUndefined()
    kids.get('a')!.state = 'running'
    expect(why()).toEqual([['chat', expect.stringMatching(/다시 일합니다|working again/)]])
  })

  it('검사 5: 끝난 뒤에 단계나 지금을 적어 열어 둔 작업은 그 대화의 상태가 또 바뀔 때까지 다시 알리지 않는다', () => {
    const { kids, c, env, note, why } = setup(), a = kids.get('a')!, b = kids.get('b')!
    const tell = () => workTell(c, c.work, env) ?? ''
    note({ items: [{ id: 'w1', now: '맡긴 일을 기다린다' }] }, 3) // 끝나기 전에 적은 것은 세지 않는다
    Object.assign(a, { state: 'idle', merged: 'abc', items: [user(1, '일')] }); Object.assign(b, { archived: true })
    expect(tell()).toContain('write in now what it waits for')
    // 바뀐 것 없음 · 다른 칸만 고친 것으로는 풀리지 않는다
    expect(note({ unchanged: true }, 4)).toContain('Still behind')
    expect(note({ items: [{ id: 'w1', brief: '요약' }] }, 5)).toContain('Still behind')
    const first = note({ items: [{ id: 'w1', stage: 'todo', now: '다른 PR이 합쳐지면 시작' }] }, 6)
    expect(first).toContain('you kept it open')
    expect(first).toContain('up to date')
    expect([why(), tell(), boardWork(c, env)!.stale]).toEqual([undefined, '', 0])
    expect(note({ items: [{ id: 'w1', now: '아직 기다린다' }] }, 7)).not.toContain('Note:')
    a.archived = true // 합친 뒤에 보관만 한 것은 바뀐 것이 아니다
    expect(why()).toBeUndefined()
    Object.assign(a, { state: 'running', items: [user(1, '일'), user(8, '하나 더')] })
    expect(why()).toBeUndefined()
    a.state = 'idle'
    expect(why()).toEqual([['chat', expect.stringMatching(/모두 끝났는데|All its conversations ended/)]])
    note({ items: [{ id: 'w1', stage: 'doing' }] }, 9)
    expect(why()).toBeUndefined()
    kids.clear()
    expect(why()).toEqual([['chat', expect.stringMatching(/지웠습니다|deleted/)]])
  })

  it('검사 5: PR을 합치지 않고 닫은 것과 지운 대화를 따로 말한다', () => {
    const { kids, c, env, why } = setup()
    Object.assign(kids.get('a')!, { state: 'idle', archived: true, pr: { number: 3 } }); kids.delete('b')
    expect(why()).toEqual([['chat', expect.stringMatching(/합치지 않고|without merging/)]])
    kids.clear()
    expect(why()).toEqual([['chat', expect.stringMatching(/지웠습니다|deleted/)]])
    expect(boardWork(c, env)!.rows[0]!.chats).toEqual([{ id: 'a', title: '가', gone: true }, { id: 'b', title: '나', gone: true }])
  })

  it('두 대화가 넘겨받은 한 대화로 이어졌으면 한 번만 보인다', () => {
    const { c } = setup(), now: WorkChat = { id: 'n', title: '넘겨받은 대화', state: 'running' }
    expect(boardWork(c, { chat: () => now })!.rows[0]!.chats).toEqual([{ id: 'n', title: '넘겨받은 대화' }])
  })

  it('다른 컴퓨터에는 맡겨서 끝나지 않은 줄을 올리지 않고, 끝난 줄은 대화 칸 없이 올린다', () => {
    const { c, env, note } = setup()
    expect(boardWork(c, { ...env, share: true })!.rows).toEqual([])
    note({ items: [{ id: 'w1', stage: 'done' }] }, 3)
    const [row] = boardWork(c, { ...env, share: true })!.rows
    expect(row).toMatchObject({ id: 'w1', stage: 'done' })
    expect(row!.chats).toBeUndefined()
  })

  it('맡긴 작업의 명세는 이 대화가 맡은 명세가 아니다', () => {
    const { c, note } = setup()
    note({ items: [{ id: 'w1', links: { spec: '.agents/specs/1.md' } }] }, 3)
    expect(specHeld(c)).toBeUndefined()
  })
})

describe('글로만 묻고 기다림 (work_note asks)', () => {
  it('사용자가 답하면 풀리고, 앱이 보낸 알림으로는 풀리지 않는다. 목록을 확인한 것으로 치지 않는다', () => {
    const c = host()
    applyWorkNote(c, c.work, WorkNoteBody.parse({ asks: true }), {}, T(2))
    expect(toldAsks(c)).toBe(true)
    expect(c.work.checked).toBeUndefined()
    c.items = [...c.items, user(3, '알림', { auto: true })]
    expect(toldAsks(c)).toBe(true)
    c.items = [...c.items, user(4, '첫째로 해 줘')]
    expect(toldAsks(c)).toBe(false)
    expect(toldAsks(host({ work: undefined }))).toBe(false)
  })
})

describe('작업 현황에 보내는 대화의 줄', () => {
  const none = new Map<string, string>()
  const central = (work?: WorkNote) => chat('central', { rid: CENTRAL_RID, ...(work && { work }) } as Partial<Stored>)
  const linked = (...ids: string[]): WorkNote => ({ ...newNote(T(0)), items: [{ id: 'w1', title: '일', stage: 'doing', chats: ids.map((id) => ({ id, title: id })), from: [], checked: T(0) }] })

  it('작업에 이은 대화는 같은 피드백의 다른 대화에 가려지지 않고, 중앙이 열지 않았어도 보낸다', () => {
    const c = central(linked('old', 'mine')), all = [c, chat('old', { feedback: 'f1', archived: true }), chat('new', { feedback: 'f1', parent: 'central', state: 'running' }), chat('mine')]
    expect(boardOf(c, all, none).kids.map((k) => [k.id, k.loose])).toEqual([['old', undefined], ['mine', undefined]])
  })

  it('일을 넘긴 대화는 넘겨받은 대화의 상태를 보이고, 넘겨받은 대화를 지웠으면 남은 대화를 보인다', () => {
    const c = central(linked('a')), a = chat('a', { handedTo: { id: 'b', agent: 'codex' } } as Partial<Stored>), b = chat('b', { state: 'running', handedFrom: 'a', items: [said(1, '이어서 고칩니다')] } as Partial<Stored>)
    expect(boardOf(c, [c, a, b], none).kids).toMatchObject([{ id: 'b', state: 'running', now: expect.stringMatching(/^(Codex에 넘김|Handed over to Codex) · 이어서 고칩니다$/) }])
    expect(boardOf(c, [c, a], none).kids.map((k) => k.id)).toEqual(['a'])
  })

  it('쉬어도 다시 깨어날 까닭이 있으면 goes다: 확인 예약 · 부탁의 답 · 다시 맡긴 대화. 사용자의 답을 기다리면 그것이 먼저다', () => {
    const c = central(linked('a'))
    const row = (o: Partial<Stored>, more: Stored[] = [], asks: Parameters<typeof boardOf>[3] = {}) => boardOf(c, [c, chat('a', o), ...more], none, asks).kids[0]!
    const alarm = { jobs: [{ id: 'j', state: 'running', alarm: { at: T(60), check: '결과', row: 0 } }] } as unknown as Partial<Stored>
    expect(row({}).goes).toBeUndefined()
    expect(row(alarm)).toMatchObject({ goes: true, now: expect.stringMatching(/결과를 확인합니다|checks the result/) })
    const ask = { id: 'q', root: 'a', from: 'a', to: 'x', text: '묻는다', due: Date.parse(T(30)), state: 'wait' as const }
    expect(row({}, [chat('x')], { asks: [ask] })).toMatchObject({ goes: true, now: expect.stringContaining('대화 x') })
    const kid = (state: Stored['state']) => chat('k', { state, items: [user(1, '일', { from: { id: 'a', title: 'a', what: 'open' } } as Partial<Extract<ChatItem, { kind: 'user' }>>)] })
    expect(row({ main: true } as Partial<Stored>, [kid('running')]).goes).toBe(true)
    expect(row({ main: true } as Partial<Stored>, [kid('idle')]).goes).toBeUndefined()
    const asking = { ...newNote(T(0)), asks: T(5) }
    const waits = row({ ...alarm, work: asking, items: [user(1, '해 줘')] } as Partial<Stored>)
    expect(waits).toMatchObject({ turn: true, asks: true })
    expect(waits.goes).toBeUndefined()
  })

  it('맡긴 대화가 일하는 것은 주 대화가 직접 하는 일이 도는 것이 아니다', () => {
    const main = chat('m', { main: true } as Partial<Stored>), kid = chat('k', { state: 'running', items: [user(1, '일', { from: { id: 'm', title: 'm', what: 'open' } } as Partial<Extract<ChatItem, { kind: 'user' }>>)] })
    expect(boardSelf(main, [main, kid])).toMatchObject({ id: 'm', state: 'idle' })
    expect(boardSelf(main, [main, kid]).goes).toBeUndefined()
  })

  it('주 대화: 맡기지 않은 같은 프로젝트의 대화는 할 일이 있으면 work, 묻기만 하면 움직이는 동안만 ask다', () => {
    const main = chat('m', { main: true } as Partial<Stored>), todo = linked()
    const all = [main, central(), chat('w', { work: todo } as Partial<Stored>), chat('by', { work: todo, parent: 'central' } as Partial<Stored>), chat('talk', { state: 'running' }), chat('quiet'), chat('other', { rid: 'q', state: 'running' }), chat('shut', { work: todo, archived: true } as Partial<Stored>)]
    expect(boardOf(main, all, none).kids.map((k) => [k.id, k.area, k.opened])).toEqual([['w', 'work', 'me'], ['by', 'work', 'central'], ['talk', 'ask', 'me']])
    expect(boardOf(all[2]!, all, none)).toEqual({ kids: [] })
  })

  it('답이 오가지 않은 부탁은 보낸 쪽과 받은 쪽에 모두 보인다', () => {
    const a = chat('a'), b = chat('b'), asks = [{ id: 'q', root: 'a', from: 'a', to: 'b', text: '식 (3)이 맞나', due: Date.parse(T(30)), state: 'wait' as const }]
    expect(boardOf(a, [a, b], none, { asks }).asks).toMatchObject([{ id: 'b', what: 'sent', text: '식 (3)이 맞나' }])
    expect(boardOf(b, [a, b], none, { asks }).asks).toMatchObject([{ id: 'a', what: 'got' }])
  })
})

describe('대화를 열 때 앱이 작업에 잇는다', () => {
  const dirs: string[] = [], made: CentralChats[] = []
  const fake: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'session', id: 's' }; yield { type: 'text', text: '## 보고\n- 결론: 끝' }; yield { type: 'result', ok: true } }
  const make = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-link-')); dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, app: sampleAppWork(path.join(os.tmpdir(), 'rw-link-wt')) })
    chats.wakeMs = 60_000; chats.talkMs = 5
    chats.memory = async (): Promise<Mem> => ({ free: 0.9, total: 32 * 1024 ** 3 })
    made.push(chats)
    return chats
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  afterEach(() => { for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  it('중앙: chat_open의 work로 연 대화가 그 작업에 이어지고, 없는 작업이면 열지 않는다', async () => {
    const chats = make(), c = chats.talk('둘을 해 줘')
    await idle(chats, c.id)
    chats.workNote(c.id, { items: [{ title: '표', stage: 'todo', from: ['new'] }] })
    await expect(chats.openOrHold({ role: 'project', project: 'p', title: '표', task: '표를 고쳐', work: 'w9' })).rejects.toThrow(/w9/)
    expect(chats.centralState().kids).toEqual([])
    const { kid } = await chats.openOrHold({ role: 'project', project: 'p', title: '표 고치기', task: '표를 고쳐', work: 'w1' })
    expect(chats.board(c.id)).toMatchObject({ kids: [{ id: kid!.id }], self: { id: c.id }, work: { rows: [{ id: 'w1', stage: 'doing', chats: [{ id: kid!.id, title: '표 고치기' }] }] } })
  })

  it('주 대화: 연 대화가 그 작업에 이어지고, 자기 자신은 이을 수 없다', async () => {
    const chats = make(), m = chats.create({ rid: 'p', text: '해 줘', title: '주' })
    await idle(chats, m.id)
    const stored: unknown = Reflect.get(chats, 'chats')
    if (stored instanceof Map) stored.get(m.id).main = true
    chats.workNote(m.id, { items: [{ title: '그림', stage: 'todo', from: ['new'] }] })
    expect(() => chats.openByMain(m.id, { title: '그림', task: '그려', work: 'w9' })).toThrow(/w9/)
    const r = chats.openByMain(m.id, { title: '그림 그리기', task: '그려', work: 'w1' })
    expect(chats.board(m.id).work!.rows).toMatchObject([{ id: 'w1', stage: 'doing', chats: [{ id: r.id, title: '그림 그리기' }] }])
    expect(() => chats.workNote(m.id, { items: [{ id: 'w1', chats: [m.id] }] })).toThrow()
  })
})
