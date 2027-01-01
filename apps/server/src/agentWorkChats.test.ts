// 작업 설명을 대화 기록에 두는 곳 (명세 127 PR 2): 다시 켠 뒤 · 글이 400개를 넘은 뒤 · 다른 컴퓨터에서 남는지(C7), 다음 말에 붙는 알림, 차례는 사용자만(C6), 도구가 나오는 대화
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { SHARE_ROOT } from './agentShare.js'
import { refOf } from './agentWork.js'
import { WORK_BRIEF, WORK_TELL_HEAD } from './agentWorkText.js'
import { machineName } from './backup.js'
import { createMcpServer } from './mcp.js'
import { registeredTools } from './mcpResearchWrites.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { SERVER_PLUGINS } from './plugins/index.js'

describe('대화 기록의 작업 설명', () => {
  const dirs: string[] = [], made: CentralChats[] = [], seen: RunInput[] = [], apps: ReturnType<typeof buildApp>[] = []
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: '끝' }
    yield { type: 'result', ok: true }
  }
  const tmp = (name = 'rw-worknote-') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), name)); dirs.push(d); return d }
  const make = (dir = tmp()) => {
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 5; chats.talkMs = 5
    made.push(chats)
    return { chats, dir }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const open = async (chats: CentralChats, text = '표를 고쳐 줘') => { const c = chats.create({ rid: 'chiral', text, title: '표' }); await idle(chats, c.id); return c.id }
  const say = async (chats: CentralChats, id: string, text: string) => { chats.send(id, { text, typed: true } as SendBody); await idle(chats, id) }
  const work = (chats: CentralChats, id: string) => chats.board(id).work!
  afterEach(async () => {
    for (const a of apps.splice(0)) await a.close()
    for (const c of made.splice(0)) c.stopAll()
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
    seen.length = 0
  })

  it('첫 말은 「정리 전」으로 보이고, work_note로 작업에 이으면 최신이 된다', async () => {
    const { chats } = make(), id = await open(chats)
    expect(work(chats, id)).toMatchObject({ stale: 1, rows: [], loose: [{ text: '표를 고쳐 줘' }] })
    const r = chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', brief: '표의 열을 맞춘다', from: ['new'] }] })
    expect(r).toMatchObject({ stale: 0 })
    expect(r.text).toContain('w1 [doing] 표 고치기')
    expect(work(chats, id)).toMatchObject({ stale: 0, loose: [], rows: [{ id: 'w1', said: [{ text: '표를 고쳐 줘' }] }] })
    expect(work(chats, id).checked).toBeDefined()
    // 도중에 거절된 부름은 아무것도 남기지 않는다 (앞의 작업은 맞고 뒤의 작업이 없는 id)
    expect(() => chats.workNote(id, { items: [{ title: '남으면 안 됨', stage: 'todo' }, { id: 'w9', stage: 'done' }] })).toThrow(/w9/)
    expect(work(chats, id).rows.map((r) => r.title)).toEqual(['표 고치기'])
  })

  it('걸린 것은 다음에 보내는 말 뒤에 한 번 붙고, 그것 때문에 대화를 깨우지 않는다. 최신이면 붙지 않는다', async () => {
    const { chats } = make(), id = await open(chats)
    expect(seen).toHaveLength(1)
    expect(seen[0]!.prompt).not.toContain(WORK_TELL_HEAD) // 첫 말에는 걸린 것이 없다
    chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', from: ['new'] }] })
    // 화면이 읽어도, 사용자가 차례를 바꿔도, 에이전트가 적어도 대화는 돌지 않는다
    chats.board(id)
    chats.workOrder(id, { order: [] })
    await new Promise((r) => setTimeout(r, 30))
    expect(seen).toHaveLength(1)
    await say(chats, id, '열도 맞춰 줘')
    expect(seen[1]!.prompt).not.toContain(WORK_TELL_HEAD) // 최신이면 붙지 않는다
    const second = chats.get(id).items.filter((x) => x.kind === 'user').at(-1)!
    // 에이전트가 그 차례에 설명을 확인하지 않고 끝냈다: 다음 말 뒤에 붙는다
    await say(chats, id, '응')
    const told = seen[2]!.prompt
    expect(told.split(WORK_TELL_HEAD)).toHaveLength(2) // 한 번만
    expect(told).toContain(`${refOf(second.at)} "열도 맞춰 줘"`)
    expect(told.indexOf('응')).toBeLessThan(told.indexOf(WORK_TELL_HEAD)) // 말 뒤에
    chats.workNote(id, { items: [{ id: 'w1', from: [refOf(second.at)] }], skip: ['new'] })
    await say(chats, id, '고마워')
    expect(seen[3]!.prompt).not.toContain(WORK_TELL_HEAD)
  })

  it('에이전트가 work_note를 한 번도 부르지 않은 대화에는 붙이지 않는다. 화면에는 「반영 전」으로 보인다', async () => {
    const { chats } = make(), id = await open(chats)
    await say(chats, id, '둘째')
    await say(chats, id, '셋째')
    expect(seen.map((s) => s.prompt).join('\n')).not.toContain(WORK_TELL_HEAD)
    expect(work(chats, id)).toMatchObject({ stale: 3, loose: [{ text: '표를 고쳐 줘' }, { text: '둘째' }, { text: '셋째' }] })
  })

  it('사용자가 바꾼 차례는 에이전트가 목록을 고친 뒤에도 남고, 에이전트는 다음 말에서 그 차례를 한 번 읽는다 (C6)', async () => {
    const { chats } = make(), id = await open(chats)
    chats.workNote(id, { items: [{ title: '가', stage: 'todo', from: ['new'] }, { title: '나', stage: 'todo' }] })
    expect(chats.workOrder(id, { order: ['w2', 'w1', 'w9'] }).work!.rows.map((r) => r.id)).toEqual(['w2', 'w1']) // 없는 id는 버린다
    chats.workNote(id, { items: [{ id: 'w1', stage: 'doing' }, { title: '다', stage: 'todo' }] })
    expect(work(chats, id)).toMatchObject({ ordered: true, rows: [{ id: 'w2' }, { id: 'w1', stage: 'doing' }, { id: 'w3' }] })
    chats.workOrder(id, { order: ['w3', 'w2', 'w1'] })
    await say(chats, id, '계속')
    expect(seen.at(-1)!.prompt).toContain('The user set the order of the work items: w3 "다" → w2 "나" → w1 "가"')
    chats.workNote(id, { skip: ['new'] })
    await say(chats, id, '계속')
    expect(seen.at(-1)!.prompt).not.toContain('The user set the order')
    expect(work(chats, id).rows.map((r) => r.id)).toEqual(['w3', 'w2', 'w1'])
  })

  it('앱을 다시 켠 뒤와 대화 글이 400개를 넘은 뒤에도 작업 목록이 남는다 (C7)', async () => {
    const { chats, dir } = make(), id = await open(chats)
    chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', from: ['new'] }] })
    chats.stopAll()
    // 대화 글을 400개 넘게 채운다 (대화 파일에 직접)
    const file = path.join(dir, `${id}.json`)
    const c = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (let i = 0; i < MAX_ITEMS + 50; i++) c.items.push({ kind: 'text', at: new Date().toISOString(), text: `글 ${i}` })
    fs.writeFileSync(file, JSON.stringify(c))
    const again = make(dir).chats
    again.workNote(id, { unchanged: true }) // 한 번 쓰면 글 목록이 400개로 잘린다
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(kept.items.length).toBeLessThanOrEqual(MAX_ITEMS)
    expect(kept.trimmed).toBeGreaterThan(0)
    expect(kept.items.some((x: { kind: string; text?: string }) => x.kind === 'user' && x.text === '표를 고쳐 줘')).toBe(false)
    again.stopAll()
    const last = make(dir).chats
    expect(work(last, id)).toMatchObject({ stale: 0, rows: [{ id: 'w1', title: '표 고치기', said: [{ text: '표를 고쳐 줘' }] }] })
  })

  it('칸이 없는 옛 기록은 그대로 읽히고, 그 뒤에 한 말부터 센다 (C5 · C7)', async () => {
    const dir = tmp(), at = '2026-12-01T00:00:00.000Z'
    fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify({ id: 'old', rid: 'chiral', title: '옛 대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
      claims: [], changed: [], todos: [], created: at, updated: at, items: [{ kind: 'user', at, text: '옛 말' }, { kind: 'text', at, text: '옛 답' }] }))
    const { chats } = make(dir)
    expect(chats.get('old').items).toHaveLength(2)
    expect(chats.board('old').work).toBeUndefined() // 쓰기 전에는 절이 없다
    await say(chats, 'old', '새 말')
    expect(seen.at(-1)!.prompt).not.toContain(WORK_TELL_HEAD)
    expect(work(chats, 'old')).toMatchObject({ stale: 1, loose: [{ text: '새 말' }] }) // 옛 말은 세지 않는다
  })

  it('다른 컴퓨터의 중앙을 이어 가면 작업 목록의 제목 · 단계 · 차례 · 순위가 그대로 있고, 맡겼던 대화는 첫 지시에 글로 알린다 (명세 186 C9)', async () => {
    const { chats } = make(), kid = await open(chats), c = chats.create({ rid: CENTRAL_RID, text: '일을 나눠 줘' })
    await idle(chats, c.id)
    chats.workNote(c.id, { items: [{ title: '가', stage: 'doing', from: ['new'], chats: [kid] }, { title: '나', stage: 'todo', rank: 'urgent' }, { title: '다', stage: 'done' }, { title: '라', stage: 'todo' }] })
    chats.workOrder(c.id, { order: ['w4', 'w2', 'w1'] })
    const rows = (x: CentralChats, id: string) => work(x, id).rows.map((r) => [r.id, r.title, r.stage, r.rank])
    const there = rows(chats, c.id)
    expect(there).toEqual([['w2', '나', 'todo', 'urgent'], ['w4', '라', 'todo', undefined], ['w1', '가', 'doing', undefined], ['w3', '다', 'done', undefined]])
    const personal = tmp()
    fs.mkdirSync(path.join(personal, SHARE_ROOT, 'Macmini'), { recursive: true })
    fs.writeFileSync(path.join(personal, SHARE_ROOT, 'Macmini', `${c.id}.json`), (await chats.sharedFiles())[c.id]!)
    const book = make().chats
    book.shareDir = personal
    const here = book.continueHere(c.id)
    expect(rows(book, here.id)).toEqual(there)
    // 없는 대화를 맡은 것으로 보이지 않고, 옮겨 온 앞 줄을 새 말로 세지 않는다
    expect(work(book, here.id)).toMatchObject({ loose: [], stale: 0, ordered: true })
    expect(work(book, here.id).rows.some((r) => r.chats)).toBe(false)
    const n = seen.length
    await say(book, here.id, '이어서 해 줘')
    expect(seen[n]!.prompt).toContain('w2 [todo] 나 (urgent)')
    expect(seen[n]!.prompt).toContain(`was handed to "표" (${kid}) on Macmini`)
    expect(seen[n]!.prompt).not.toContain('w3 [done]')
    // 새 작업은 가져온 것 뒤의 번호를 쓴다
    book.workNote(here.id, { items: [{ title: '마', stage: 'todo', from: ['new'] }] })
    expect(work(book, here.id).rows.map((r) => r.id)).toContain('w5')
  })

  it('다른 컴퓨터에서 읽힌다: 올린 사본의 작업 목록이 그 컴퓨터의 작업 현황에 읽기 전용으로 보인다 (C7)', async () => {
    const { chats } = make(), id = await open(chats)
    chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', brief: '열을 맞춘다', from: ['new'] }] })
    // 원래 컴퓨터에서 앱이 쓴 글(이어 하기)과 아직 정리하지 않은 말이 있다: 올린 글에는 그 표시가 없어 받는 쪽이 다시 세면 달라진다
    chats.resume(id)
    await idle(chats, id)
    await say(chats, id, '열도 맞춰 줘')
    const here = work(chats, id)
    expect(here).toMatchObject({ stale: 1, loose: [{ text: '열도 맞춰 줘' }] })
    const file = (await chats.sharedFiles())[id]!
    // 옛 버전이 읽는 칸(row · items)은 그대로이고 작업 설명은 그 곁에 있다
    expect(Object.keys(JSON.parse(file))).toEqual(['row', 'items', 'workBoard', 'work'])
    const personal = tmp()
    fs.mkdirSync(path.join(personal, SHARE_ROOT, 'Macmini'), { recursive: true })
    fs.writeFileSync(path.join(personal, SHARE_ROOT, 'Macmini', `${id}.json`), file)
    const book = make().chats
    book.shareDir = personal
    expect(book.board(id).work).toMatchObject({ readonly: true, rows: [{ id: 'w1', title: '표 고치기', brief: '열을 맞춘다', said: [{ text: '표를 고쳐 줘' }] }] })
    // 걸린 수와 정리 전인 말은 원래 컴퓨터가 센 그대로다 (여기서 다시 세지 않는다)
    expect(book.board(id).work).toEqual({ ...here, readonly: true })
    // 이름이 같은 옛 컴퓨터의 대화도 같다 (명세 186 PR 2)
    const copy = tmp(), moved = make().chats
    fs.mkdirSync(path.join(copy, SHARE_ROOT, machineName()), { recursive: true })
    fs.writeFileSync(path.join(copy, SHARE_ROOT, machineName(), `${id}.json`), file)
    moved.shareDir = copy
    expect(moved.board(id).work).toEqual({ ...here, readonly: true })
    // 모양이 다른 사본(다른 버전)은 절을 보이지 않는다
    fs.writeFileSync(path.join(personal, SHARE_ROOT, 'Macmini', `${id}.json`), JSON.stringify({ ...JSON.parse(file), workBoard: { rows: 'x' } }))
    const other = make().chats
    other.shareDir = personal
    expect(other.board(id).work).toBeUndefined()
    // 다른 컴퓨터의 대화는 여기서 고치지 않는다
    expect(() => book.workNote(id, { unchanged: true })).toThrow()
  })

  it('앱이 쓴 글(이어 하기)은 「정리 전」 내 말로 세지 않는다', async () => {
    const { chats } = make(), id = await open(chats)
    chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', from: ['new'] }] })
    chats.resume(id, true)
    await idle(chats, id)
    expect(chats.get(id).items.filter((x) => x.kind === 'user').at(-1)).toMatchObject({ text: '이어서 해 주세요.' })
    expect(work(chats, id).loose).toEqual([])
  })

  it('읽지 못하는 work 칸(다른 버전이 쓴 모양)은 말을 보내도 덮어쓰지 않고, work_note와 차례 바꾸기는 거절한다', async () => {
    const { chats, dir } = make(), id = await open(chats)
    chats.workNote(id, { items: [{ title: '표 고치기', stage: 'doing', from: ['new'] }] })
    chats.stopAll()
    const file = path.join(dir, `${id}.json`), c = JSON.parse(fs.readFileSync(file, 'utf8'))
    // 뒤 버전이 칸을 더한 기록: 읽히고, 말을 보낸 뒤에도 작업이 남는다
    c.work.future = { a: 1 }; c.work.items[0].owner = 'me'
    fs.writeFileSync(file, JSON.stringify(c))
    const later = make(dir).chats
    await say(later, id, '응')
    expect(work(later, id).rows).toMatchObject([{ id: 'w1', title: '표 고치기' }])
    later.stopAll()
    // 모양이 틀린 기록: 절은 없지만 칸은 그대로 둔다
    const broken = { since: c.work.since, items: [{ id: 'w1', title: '표 고치기' }], order: ['w1'], skipped: [] }
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), work: broken }))
    const again = make(dir).chats
    expect(again.board(id).work).toBeUndefined()
    await say(again, id, '또')
    expect(() => again.workNote(id, { unchanged: true })).toThrow(/읽지 못했습니다|could not be read/)
    expect(() => again.workOrder(id, { order: [] })).toThrow(/읽지 못했습니다|could not be read/)
    again.stopAll()
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).work).toEqual(broken)
  })

  it('이 기능 전에 세션을 연 대화는 여는 안내를 받지 못했다: 다음 말 뒤에 그 안내를 한 번 붙인다', async () => {
    const dir = tmp(), at = '2026-12-01T00:00:00.000Z'
    fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify({ id: 'old', rid: 'chiral', title: '옛 대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', sessionId: 's-old',
      claims: [], changed: [], todos: [], created: at, updated: at, items: [{ kind: 'user', at, text: '옛 말' }, { kind: 'text', at, text: '옛 답' }] }))
    const { chats } = make(dir)
    await say(chats, 'old', '새 말')
    expect(seen.at(-1)!.prompt).toContain(`새 말\n\n${WORK_TELL_HEAD}\n${WORK_BRIEF}`)
    await say(chats, 'old', '또')
    expect(seen.at(-1)!.prompt).not.toContain(WORK_TELL_HEAD)
  })

  it('차례는 사용자만 바꾼다: MCP 입구의 표시가 붙은 요청은 거절하고, 중앙의 work_note는 중앙 대화에 적는다', async () => {
    const root = tmp()
    const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: fake })
    apps.push(app)
    const talked = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '둘을 해 줘' } })
    const central = talked.json().chat.id as string
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${central}` })).json().chat.state).toBe('idle'))
    const noted = await app.inject({ method: 'POST', url: '/api/agent-central/work', payload: { items: [{ title: '가', stage: 'todo', from: ['new'] }, { title: '나', stage: 'todo' }] } })
    expect(noted.statusCode, noted.body).toBe(200)
    const order = (headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${central}/work-order`, payload: { order: ['w2', 'w1'] }, ...(headers && { headers }) })
    expect((await order({ 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await order()).statusCode).toBe(200)
    const board: ChatBoard = (await app.inject({ method: 'GET', url: `/api/agent-chats/${central}/board` })).json()
    expect(board.work).toMatchObject({ ordered: true, stale: 0, rows: [{ id: 'w2' }, { id: 'w1' }] })
    // 도구가 차례를 보내면 받지 않는다
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/work', payload: { order: ['w1', 'w2'] } })).statusCode).toBe(400)
  })

  it('work_note는 앱 안 대화와 중앙에 나오고, 피드백 검수 · 앱이 일 하나만 시킨 대화 · 앱 밖 입구에는 없다. 연구 파일을 고치는 도구가 아니다', () => {
    const has = (o: Record<string, unknown>) => {
      const server = createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: SERVER_PLUGINS, groupRoom: true, ...o })
      return !!registeredTools(server).find((x) => x.name === 'work_note' && (Reflect.get(Reflect.get(server, '_registeredTools') as object, 'work_note') as { enabled: boolean }).enabled)
    }
    expect(has({ chat: 'c1' })).toBe(true)
    expect(has({ chat: 'c1', appChat: 'c1' })).toBe(true)
    expect(has({ central: true })).toBe(true)
    expect(has({ chat: 'c1', appChat: 'c1', screen: true })).toBe(false)
    expect(has({ chat: 'c1', asked: 'review' })).toBe(false)
    expect(has({ outside: true })).toBe(false)
    expect(has({})).toBe(false)
    expect(isResearchWrite('work_note')).toBe(false)
  })
})
