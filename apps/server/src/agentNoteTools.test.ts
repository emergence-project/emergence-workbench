// 대화가 받는 노트 쓰기 도구와 특정 유형 도구 (명세 136 Q1 · Q2): 스위치 없이 프로젝트 대화가 노트를 쓰고, 쓴 것은 수정 검토를 거친다.
// 도구 목록은 앱이 대화에 주는 서버(routes/agentChats.ts mcpFor)에서 그대로 잰다. 실제 모델은 돌리지 않는다
import { createHash } from 'node:crypto'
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
import { keepFor } from './agentFieldTools.js'
import { noteToolsOff } from './agentNoteTools.js'
import { opinionChat } from './agentSuggestChat.js'
import { buildApp } from './app.js'
import { SAFETY_APP } from './mcpInstructions.js'
import { setPluginStates } from './plugins/index.js'
import { fixture } from './testkit.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

const NOTE_WRITES = ['note_edit', 'note_new', 'note_move', 'note_rename','concept_edit', 'concept_new']
const FLOW = ['problems', 'problem_brief', 'problem_read', 'problem_exceptions']
const RID = 'sample-research'
const FILE = 'workbench/notes/talk/note.md'

describe('연구 대화의 도구 목록 (명세 136)', () => {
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
  const names = async (...args: Parameters<Make>) => (await (await client(...args)).listTools()).tools.map((x) => x.name)
  const writes = async (...args: Parameters<Make>) => (await names(...args)).filter((n) => NOTE_WRITES.includes(n)).sort()
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const open = async (write = 'notes', rid = RID, text = '해 줘') => {
    const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text, write } })).json().chat.id as string
    await idle(id)
    return id
  }
  const mainId = async () => {
    await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: RID } })
    const chats = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${RID}` })).json().chats as Chat[]
    return chats.find((c) => c.main)!.id
  }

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
    fs.writeFileSync(path.join(tmp, 'config', 'agent-chats', '2026-12-25-old.json'), JSON.stringify({ id: '2026-12-25-old', rid: RID, title: '옛 대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'read', noteTools: true, state: 'idle', claims: [], items: [], created: at, updated: at }))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('프로젝트의 주 대화와 하위 대화는 스위치 없이 노트를 쓴다. 판정이 늘 거절하는 개념노트 쓰기는 목록에도 없다', async () => {
    const main = await mainId()
    for (const id of [await open(), main]) {
      expect(await writes(undefined, undefined, id)).toEqual(['note_edit', 'note_move', 'note_new', 'note_rename'])
      const c = await client(undefined, undefined, id)
      expect(c.getInstructions()).toContain('note_edit with baseHash')
      expect(c.getInstructions()).not.toMatch(/concept_edit|Allow note writing/)
      expect(await c.callTool({ name: 'concept_edit', arguments: { id: 'x', baseHash: 'h', title: 'y' } }).then((r) => !!r.isError, () => true)).toBe(true)
    }
    expect((await (await client(undefined, undefined, main)).callTool({ name: 'chat_open', arguments: { title: '하위', task: '일' } })).isError).toBeFalsy()
    const list = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${RID}` })).json().chats as Chat[]
    expect(await writes(undefined, undefined, list.find((c) => c.title === '하위')!.id)).toEqual(['note_edit', 'note_move', 'note_new', 'note_rename'])
  })

  it('「읽기만」 대화와 모르는 대화에는 노트 쓰기 도구가 없고, 불러도 거절한다', async () => {
    const id = await open('read')
    expect(await writes(undefined, undefined, id)).toEqual([])
    const c = await client(undefined, undefined, id)
    expect(await c.callTool({ name: 'note_new', arguments: { project: RID, name: 'x', kind: 'note' } }).then((r) => !!r.isError, () => true)).toBe(true)
    expect(c.getInstructions()).toContain('This conversation is read-only')
    // 고치게 바꾸면 다음 차례부터 받는다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/settings`, payload: { write: 'notes' } })).statusCode).toBe(200)
    expect(await writes(undefined, undefined, id)).toEqual(['note_edit', 'note_move', 'note_new', 'note_rename'])
    expect(await writes(undefined, undefined, '2026-01-01-none')).toEqual([])
  })

  it('앱 밖 입구 · 토론 대화의 목록은 그대로다', async () => {
    // 노트 옮기기와 제목 바꾸기는 바꾼 줄과 「되돌리기」가 남는 연구 대화에만 있다 (12/28)
    const rest = NOTE_WRITES.filter((n) => n !== 'note_move' && n !== 'note_rename').sort()
    expect(await writes()).toEqual(rest)
    expect(await writes(undefined, undefined, '2026-12-25-debate')).toEqual(rest)
    for (const n of FLOW) { expect(await names()).toContain(n); expect(await names(undefined, undefined, '2026-12-25-debate')).toContain(n) }
  })

  it('옛 흐름을 읽는 도구는 연구 대화에 없고, 기계 검증은 쓰는 프로젝트의 대화에만 있다', async () => {
    const plain = await open(), before = await names(undefined, undefined, plain)
    expect(before.filter((n) => FLOW.includes(n) || n.startsWith('verification_') || n === 'study_chapter')).toEqual([])
    expect((await client(undefined, undefined, plain)).getInstructions()).not.toMatch(/problem_brief|verification_|study_chapter/)
    // 기록 · 작업 도구와 읽기는 그대로다
    expect(before).toEqual(expect.arrayContaining(['note_read', 'record_add', 'task_report', 'task_run_add', 'library_check']))
    setPluginStates({ flow: { installed: true, at: '' }, verification: { installed: true, at: '' } })
    expect((await names(undefined, undefined, await open())).filter((n) => FLOW.includes(n) || n.startsWith('verification_'))).toEqual([])
    const lean = path.join(tmp, RID, 'code/lean')
    fs.mkdirSync(lean, { recursive: true })
    fs.writeFileSync(path.join(lean, 'lean-toolchain'), 'x')
    try {
      const id = await open()
      expect(await names(undefined, undefined, id)).toEqual(expect.arrayContaining(['verification_check', 'verification_result', 'verification_find', 'verification_material']))
      expect((await client(undefined, undefined, id)).getInstructions()).toContain('verification_find')
    } finally { fs.rmSync(path.join(tmp, RID, 'code'), { recursive: true }) }
  })

  it('rules의 안전 규칙: 토론 대화는 전의 글을, 연구 대화는 받은 도구만 말하는 글을 받는다', async () => {
    const rules = async (id: string) => ((await (await client(undefined, undefined, id)).callTool({ name: 'rules', arguments: {} })).content as { text: string }[])[0]!.text
    expect(await rules('2026-12-25-debate')).toContain(SAFETY_APP)
    const research = await rules(await open())
    expect(research).toContain('Use note_edit for notes')
    expect(research).not.toMatch(/concept_edit|task_add/)
    expect(await rules(await open('read'))).not.toMatch(/note_edit|concept_edit|task_add/)
  })

  it('쓴 것은 수정 검토에 오른다', async () => {
    const c = await client(undefined, undefined, await open())
    const read = JSON.stringify((await c.callTool({ name: 'note_read', arguments: { project: RID, file: FILE } })).content)
    const baseHash = /hash[^0-9a-f]{1,8}([0-9a-f]{8,64})/.exec(read)?.[1]
    expect(baseHash, read).toBeTruthy()
    const r = await c.callTool({ name: 'note_edit', arguments: { project: RID, file: FILE, baseHash, edits: [{ old: 'Alpha.', new: 'Alpha, sharper.', reason: 'r' }] } })
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy()
    expect(JSON.stringify((await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json())).toContain(FILE)
  })

  // C8의 뒷부분: 도구 목록이 달라지는 길을 모두 지나도, 전부터 있던 노트 · 기록 · 작업의 파일은 바이트까지 그대로다
  it('도구 목록을 바꿔도 이미 있는 노트 · 기록 · 작업의 파일은 바이트 그대로다', async () => {
    const repo = path.join(tmp, RID)
    // 전부터 있던 파일 (지어낸 예시). 줄 끝 · 끝의 빈칸 · 마지막 줄바꿈 없음도 그대로여야 한다
    const seeded: Record<string, string> = {
      'workbench/comments/project.md': '# 코멘트 · 진자 예제\n\n## c-20261001-0900 · 질문 · 전체\n- 상태: 대기\n\n감쇠 시간을 어느 구간에서 쟀는지?  \n',
      'workbench/log/2026-10-01.md': '# 2026-10-01\r\n\r\n## 09:10 · 메모 · 연구\r\n- 진자 자료 첫 맞춤을 돌림',
      'workbench/tasks/2026-10-02-pendulum-fit.md': '---\ntitle: 진자 감쇠 맞춤 다시 보기\nagent: claude-code\ncreated: 2026-10-02 09:40\nstate: proposed\ntask: 감쇠 시간 맞춤의 구간을 바꿔 다시 돌린다.\n---\n## 요약과 결론\n\n## 근거\n',
    }
    for (const [rel, text] of Object.entries(seeded)) {
      fs.mkdirSync(path.join(repo, path.dirname(rel)), { recursive: true })
      fs.writeFileSync(path.join(repo, rel), text)
    }
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '.git' ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    const bytes = (files: string[]) => Object.fromEntries(files.map((f) => [path.relative(repo, f), createHash('sha256').update(fs.readFileSync(f)).digest('hex')]))
    const existing = walk(repo)
    const before = bytes(existing)
    for (const part of ['workbench/notes/', 'workbench/comments/', 'workbench/log/', 'workbench/tasks/']) expect(Object.keys(before).some((f) => f.startsWith(part)), part).toBe(true)

    // 목록이 달라지는 길: 고치는 대화 · 읽기만 · 설정으로 오가기 · 주 대화 · 특정 유형 도구
    const lists: Record<string, string[]> = {}
    const look = async (label: string, id: string) => {
      const c = await client(undefined, undefined, id)
      lists[label] = (await c.listTools()).tools.map((x) => x.name).sort()
      c.getInstructions()
      await c.callTool({ name: 'rules', arguments: {} })
      // 앱이 그 파일들을 실제로 읽는다 (읽기도 파일을 바꾸지 않는다)
      const text = async (name: string) => JSON.stringify((await c.callTool({ name, arguments: { project: RID } })).content)
      expect(await text('note_list'), label).toContain(FILE)
      expect(await text('record_list'), label).toContain('c-20261001-0900')
      expect(await text('task_list'), label).toContain('2026-10-02-pendulum-fit')
    }
    const setWrite = async (id: string, write: string) => expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/settings`, payload: { write } })).statusCode, write).toBe(200)
    const id = await open()
    await look('고침', id)
    await setWrite(id, 'read')
    await look('읽기만으로 바꿈', id)
    await setWrite(id, 'notes')
    await look('다시 고침', id)
    await look('읽기만으로 엶', await open('read'))
    await look('주 대화', await mainId())
    setPluginStates({ flow: { installed: true, at: '' }, verification: { installed: true, at: '' } })
    const lean = path.join(repo, 'code/lean')
    fs.mkdirSync(lean, { recursive: true })
    fs.writeFileSync(path.join(lean, 'lean-toolchain'), 'x')
    try { await look('기계 검증을 쓰는 프로젝트', await open()) } finally { fs.rmSync(path.join(repo, 'code'), { recursive: true }) }
    await look('기계 검증을 뺀 뒤', await open())

    // 목록이 실제로 달라졌다
    expect(lists['고침']).toEqual(expect.arrayContaining(['note_edit', 'note_new']))
    expect(lists['읽기만으로 바꿈']!.filter((n) => NOTE_WRITES.includes(n))).toEqual([])
    expect(lists['다시 고침']).toEqual(lists['고침'])
    expect(lists['읽기만으로 엶']!.filter((n) => NOTE_WRITES.includes(n))).toEqual([])
    expect(lists['기계 검증을 쓰는 프로젝트']!.some((n) => n.startsWith('verification_'))).toBe(true)
    expect(lists['기계 검증을 뺀 뒤']!.some((n) => n.startsWith('verification_'))).toBe(false)

    // 전부터 있던 파일은 하나도 사라지지 않고, 바이트까지 같다
    expect(existing.filter((f) => !fs.existsSync(f)).map((f) => path.relative(repo, f))).toEqual([])
    expect(bytes(existing)).toEqual(before)
    for (const [rel, text] of Object.entries(seeded)) expect(fs.readFileSync(path.join(repo, rel), 'utf8'), rel).toBe(text)
  })

  it('옛 기록에 남은 스위치 값은 읽어도 쓰지 않는다', async () => {
    expect(await writes(undefined, undefined, '2026-12-25-old')).toEqual([])
    expect(await chatOf('2026-12-25-old')).not.toHaveProperty('noteTools')
  })

  it('제안에 보낸 의견은 노트를 고칠 수 있는 대화에만 보낸다 (아니면 한 번짜리 실행이 맡는다)', () => {
    const chats = (write: string) => ({ list: () => [{ id: 'c', rid: RID, scope: { kind: 'project' }, write }] }) as unknown as Parameters<typeof opinionChat>[0]
    expect(opinionChat(chats('read'), { chat: 'c' })).toBeNull()
    expect(opinionChat(chats('notes'), { chat: 'c' })).toEqual({ id: 'c', rid: RID })
  })

  it('대화 종류마다 뺄 도구', () => {
    const off = (rid: string, kind: string, write: 'read' | 'notes' = 'notes') => noteToolsOff({ rid, scope: { kind }, write })
    for (const [rid, kind] of [[CENTRAL_RID, 'all'], [DEBATE_RID, 'all'], [APP_RID, 'app']] as const) for (const w of ['read', 'notes'] as const) expect(off(rid, kind, w), rid).toEqual({ notesOff: false, conceptsOff: false })
    expect(off(LIBRARY_RID, 'project')).toEqual({ notesOff: false, conceptsOff: false })
    expect(off(LIBRARY_RID, 'project', 'read')).toEqual({ notesOff: true, conceptsOff: true })
    // 전체 범위로 연 옛 대화는 물어보고 개념노트를 고친다 (agentPolicy.ts)
    expect(off(RID, 'all')).toEqual({ notesOff: false, conceptsOff: false })
    expect(noteToolsOff({ rid: LIBRARY_RID, scope: { kind: 'project' }, write: 'notes', asked: { kind: 'meaning', label: 'a' } as never })).toEqual({ notesOff: true, conceptsOff: true })
  })

  it('같은 열쇠의 답은 잠깐 그대로 쓰고, 지나면 다시 만든다', () => {
    let at = 0, made = 0
    const keep = keepFor<number>(10, () => at)
    expect([keep('a', () => ++made), keep('a', () => ++made), keep('b', () => ++made)]).toEqual([1, 1, 2])
    at = 10
    expect(keep('a', () => ++made)).toBe(3)
  })
})
