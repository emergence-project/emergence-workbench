// 「노트 쓰기 허용」 (명세 112): 프로젝트 대화는 노트 쓰기 도구 없이 시작하고, 사용자가 대화마다 켠다. 켠 대화의 쓰기는 수정 검토를 거친다.
// 도구 목록은 앱이 대화에 주는 서버(routes/agentChats.ts mcpFor)에서 그대로 잰다. 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from '@rw/core/contract/agentChats'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunInput } from './agentChats.js'
import { noteToolsOn, setNoteTools } from './agentNoteTools.js'
import { opinionChat } from './agentSuggestChat.js'
import { buildApp } from './app.js'
import { SAFETY_APP } from './mcpInstructions.js'
import { fixture } from './testkit.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

const NOTE_WRITES = ['edit_note', 'new_note', 'edit_concept', 'new_concept']
const RID = 'sample-research'
const FILE = 'workbench/notes/talk/note.md'

describe('노트 쓰기 허용 (명세 112)', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const seen: RunInput[] = []
  const runner: AgentRunner = async function* (input) {
    seen.push(input)
    yield { type: 'result', ok: true }
    for await (const _ of input.inbox!) yield { type: 'result', ok: true }
  }
  const client = async (...args: Parameters<Make>) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await got.make!(...args).connect(a)
    const c = new Client({ name: 'claude-code', version: '0' })
    await c.connect(b)
    return c
  }
  const writes = async (...args: Parameters<Make>) => (await (await client(...args)).listTools()).tools.map((x) => x.name).filter((n) => NOTE_WRITES.includes(n)).sort()
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const open = async (text = '해 줘') => {
    const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text, write: 'notes' } })).json().chat.id as string
    await idle(id)
    return id
  }
  const mainId = async () => {
    await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: RID } })
    const chats = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${RID}` })).json().chats as Chat[]
    return chats.find((c) => c.main)!.id
  }
  const turn = (id: string, on: boolean, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/note-tools`, headers, payload: { on } })

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-note-tools-'))
    const repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, path.dirname(FILE)), { recursive: true })
    fs.writeFileSync(path.join(repo, FILE), '# Talk\n\nAlpha.\n')
    fs.mkdirSync(path.join(tmp, 'config', 'agent-chats'), { recursive: true })
    const at = '2026-12-25T00:00:00.000Z'
    fs.writeFileSync(path.join(tmp, 'config', 'agent-chats', '2026-12-25-debate.json'), JSON.stringify({ id: '2026-12-25-debate', rid: DEBATE_RID, title: '토론', agent: 'claude-code', scope: { kind: 'all' }, write: 'read', state: 'idle', claims: [], items: [], created: at, updated: at }))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('C1 주 대화와 하위 대화의 목록에 노트 쓰기 도구가 없고, 불러도 거절한다', async () => {
    const id = await open()
    expect(await writes(undefined, undefined, id)).toEqual([])
    const main = await mainId()
    expect(await writes(undefined, undefined, main)).toEqual([])
    const c = await client(undefined, undefined, id)
    expect(await c.callTool({ name: 'new_note', arguments: { project: RID, name: 'x', kind: 'note' } }).then((r) => !!r.isError, () => true)).toBe(true)
    // 기록 · 작업 도구와 읽기는 그대로다
    expect((await c.listTools()).tools.map((x) => x.name)).toEqual(expect.arrayContaining(['read_note', 'add_record', 'report_task']))
    expect(c.getInstructions()).toContain('Allow note writing')
  })

  it('C1 모르는 대화에도 주지 않는다. 앱 밖 입구의 목록은 그대로다', async () => {
    expect(await writes(undefined, undefined, '2026-01-01-none')).toEqual([])
    expect(await writes()).toEqual([...NOTE_WRITES].sort())
  })

  it('rules의 안전 규칙: 토론 대화는 전의 글을, 연구 대화는 켜진 도구만 말하는 글을 받는다 (명세 136)', async () => {
    const rules = async (id: string) => ((await (await client(undefined, undefined, id)).callTool({ name: 'rules', arguments: {} })).content as { text: string }[])[0]!.text
    expect(await rules('2026-12-25-debate')).toContain(SAFETY_APP)
    const research = await rules(await open())
    expect(research).toContain('Only the user approves research results')
    expect(research).not.toMatch(/edit_note|edit_concept|add_task/)
  })

  it('C2 켜면 그 대화만 다음 차례부터 받고, 끄면 다시 빠진다', async () => {
    const [a, b] = [await open(), await open()]
    const runs = seen.length
    expect((await turn(a, true)).json().chat).toMatchObject({ id: a, noteTools: true })
    expect(await writes(undefined, undefined, a)).toEqual([...NOTE_WRITES].sort())
    expect(await writes(undefined, undefined, b)).toEqual([])
    // 열어 둔 에이전트를 새 목록으로 다시 연다 (바뀌지 않은 대화는 열어 둔 채 이어 간다)
    const say = async (id: string) => { await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text: '이어서' } }); await idle(id) }
    await say(b)
    expect(seen.length).toBe(runs)
    await say(a)
    await vi.waitFor(() => expect(seen.length).toBe(runs + 1))
    await idle(a)
    expect((await turn(a, false)).json().chat.noteTools).toBeUndefined()
    expect(await writes(undefined, undefined, a)).toEqual([])
    expect((await chatOf(await open())).noteTools).toBeUndefined()
  })

  it('C2 켠 주 대화가 연 하위 대화는 꺼진 채 시작한다', async () => {
    const main = await mainId()
    expect((await turn(main, true)).statusCode).toBe(200)
    const r = await (await client(undefined, undefined, main)).callTool({ name: 'chat_open', arguments: { title: '하위', task: '일' } })
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy()
    const list = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${RID}` })).json().chats as Chat[]
    const kid = list.find((c) => c.title === '하위')!
    expect(kid.noteTools).toBeUndefined()
    expect(await writes(undefined, undefined, kid.id)).toEqual([])
  })

  it('C2 에이전트의 연결로는 켜지 못한다', async () => {
    const id = await open()
    expect((await turn(id, true, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await chatOf(id)).noteTools).toBeUndefined()
    // 설정과 새 대화의 몸에 넣어도 받지 않는다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/settings`, payload: { noteTools: true } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text: 'x', noteTools: true } })).statusCode).toBe(400)
  })

  it('C2 켠 대화의 쓰기는 수정 검토에 오른다', async () => {
    const id = await open()
    await turn(id, true)
    const c = await client(undefined, undefined, id)
    const read = JSON.stringify((await c.callTool({ name: 'read_note', arguments: { project: RID, file: FILE } })).content)
    const baseHash = /hash[^0-9a-f]{1,8}([0-9a-f]{8,64})/.exec(read)?.[1]
    expect(baseHash, read).toBeTruthy()
    const r = await c.callTool({ name: 'edit_note', arguments: { project: RID, file: FILE, baseHash, edits: [{ old: 'Alpha.', new: 'Alpha, sharper.', reason: 'r' }] } })
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy()
    const l = (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json()
    expect(JSON.stringify(l)).toContain(FILE)
  })

  it('제안에 보낸 의견은 켠 대화에만 보낸다 (끈 대화는 고칠 도구가 없어 한 번짜리 실행이 맡는다)', () => {
    const row = (noteTools?: boolean) => ({ id: 'c', rid: RID, scope: { kind: 'project' }, write: 'notes', ...(noteTools && { noteTools }) })
    const chats = (c: object) => ({ list: () => [c] }) as unknown as Parameters<typeof opinionChat>[0]
    expect(opinionChat(chats(row()), { chat: 'c' })).toBeNull()
    expect(opinionChat(chats(row(true)), { chat: 'c' })).toEqual({ id: 'c', rid: RID })
  })

  it('중앙 · 토론 · 앱 고치기 · 지식 라이브러리 대화에는 스위치가 없고 도구는 전과 같다', () => {
    for (const [rid, kind] of [[CENTRAL_RID, 'all'], [DEBATE_RID, 'all'], [APP_RID, 'app'], [LIBRARY_RID, 'project']] as const) {
      const c = { rid, scope: { kind } }
      expect(noteToolsOn(c), rid).toBe(true)
      expect(() => setNoteTools(c, true), rid).toThrow(/프로젝트 대화에만/)
    }
  })
})
