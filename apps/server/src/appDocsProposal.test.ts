// 에이전트가 제안한 앱 문서의 글 (12/27, agentGuideCard.ts · appDocsWrite.ts proposed): guide_propose는 카드를 열 뿐이고, 사용자가 승인해야 앱이 PR을 연다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { APP_RID, type Chat, type ChatItem } from '@rw/core/contract/agentChats'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { buildApp } from './app.js'
import { fixture, GOAL, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'
import type { AppDocsWriter } from './appDocsWrite.js'
import { createMcpServer } from './mcp.js'
import { DOC_BRIEF, GUIDE_BRIEF } from './mcpInstructions.js'
import { SCREEN } from './testPassword.js'
import { sampleAppWork,type AppWork } from './appWorktree.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => ReturnType<typeof createMcpServer>
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (a: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(a, make) } }
})
// 앱 안에서 만든 쓰기는 답한 뒤에도 뒤에서 PR을 열고 본다: 임시 폴더를 지우기 전에 기다린다
const writers: AppDocsWriter[] = []
vi.mock('./appDocsWrite.js', async (orig) => {
  const real = await orig<typeof import('./appDocsWrite.js')>()
  return { ...real, appDocsWriter: (d: Parameters<typeof real.appDocsWriter>[0]) => { const w = real.appDocsWriter(d); writers.push(w); return w } }
})
/** 그 연결이 받는 guide_propose와 안내 */
const guideOf = async (server: ReturnType<typeof createMcpServer>) => {
  const [a, b] = InMemoryTransport.createLinkedPair(), c = new Client({ name: 't', version: '0' })
  await server.connect(a); await c.connect(b)
  return { tool: (await c.listTools()).tools.find((x) => x.name === 'guide_propose'), brief: c.getInstructions() ?? '' }
}

vi.setConfig({ testTimeout: 30_000 })
type Card = Extract<ChatItem, { kind: 'guide' }>
let f: Fixture
beforeEach(() => { f = fixture() })
afterEach(async () => { for (const w of writers.splice(0)) await w.idle(); f.clean() })

describe('제안한 글을 넣는 길', () => {
  it('try는 아무것도 적지 않고, approve는 그 글만 바꾼 PR을 연다. 허락은 단추로 적고 에이전트의 까닭을 사용자의 말로 적지 않는다', async () => {
    const a = f.start(), hash = await f.hash(a.docs, GOAL), before = f.onMain(GOAL)
    f.st.checks = 'PENDING'
    const body = (await f.text(a.docs, GOAL)).replace(/\r\n/g, '\n').replace('첫 글', '새 글')
    await a.writer.proposed(GOAL, hash, body, 'try'); await a.writer.pump(); await a.writer.idle()
    expect(f.st.prs).toHaveLength(0)
    expect((await a.docs.list()).writes).toEqual([])
    await a.writer.proposed(GOAL, hash, body, 'approve'); await a.writer.pump(); await a.writer.idle()
    expect(f.st.prs).toHaveLength(1)
    expect(f.g(f.origin, 'show', `${f.st.prs[0]!.branch}:${GOAL}`)).toBe(before.replace('첫 글', '새 글'))
    expect(f.st.prs[0]!.body).toMatch(/^허락: 2026-12-25 에이전트가 제안한 글을 사용자가 대화의 카드에서 보고 「승인」 단추를 누름$/m)
    expect(f.st.prs[0]!.body).not.toContain('사용자의 말')
  })
  it('그새 바뀐 글, 「승인」 칸, 읽기만 하는 글, 공개하지 않는 글은 넣지 않는다', async () => {
    const a = f.start(), hash = await f.hash(a.docs, SPEC), body = (await f.text(a.docs, SPEC)).replace(/^---[\s\S]*?\n---\n/, '')
    await expect(a.writer.proposed(SPEC, 'x', body.replace('첫 문장', '새 문장'), 'approve')).rejects.toMatchObject({ status: 409 })
    for (const how of ['try', 'approve'] as const) {
      await expect(a.writer.proposed(SPEC, hash, body.replace('승인 전.', '승인: 2026-12-25 · 사용자'), how)).rejects.toThrow('「승인」 칸')
      await expect(a.writer.proposed(SPEC, hash, body.replace('차례대로', '/Users/someone/secret'), how)).rejects.toMatchObject({ status: 400 })
      await expect(a.writer.proposed('docs/about/home/a.md', await f.hash(a.docs, 'docs/about/home/a.md'), '# 바꿈\n', how)).rejects.toMatchObject({ status: 403 })
    }
    await a.writer.idle()
    expect(f.st.prs).toHaveLength(0)
  })
  it('승인한 명세의 다섯 칸을 바꾸면 「고침」 줄에 에이전트가 제안했다고 적는다', async () => {
    const text = specText('승인: 2026-12-24 · 사용자 「승인」')
    f.mainChanged(SPEC, text); f.g(f.root, 'fetch', '-q', 'origin')
    const a = f.start(), body = text.replace(/^---[\s\S]*?\n---\n/, '').replace('첫 문장', '새 문장')
    await a.writer.proposed(SPEC, await f.hash(a.docs, SPEC), body, 'approve')
    expect(await f.text(a.docs, SPEC)).toMatch(/고침: 2026-12-25 · 목표 · 에이전트가 제안한 글을 사용자가 앱에서 승인함/)
    await a.writer.idle()
  })
})

describe('앱 고치기 대화의 카드', () => {
  const runner: AgentRunner = async function* (o): AsyncIterable<RunEvent> { prompts.push(JSON.stringify(o)); yield { type: 'session', id: 's1' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } }
  const prompts: string[] = []
  let app: ReturnType<typeof buildApp>
  beforeEach(() => { const other: AppWork = { ...sampleAppWork(`${f.config}-other`), profile: { id: 'other', name: 'Other', checks: [], about: false, brief: [] } }; prompts.length = 0; app = buildApp({ configDir: f.config, agentRunner: runner, aboutRepo: { root: f.root, running: 'x' }, agentApp: f.work, agentApps: { other } }) })
  afterEach(() => app.close())
  const chatOf = async (id: string): Promise<Chat> => (await app.inject(`/api/agent-chats/${id}`)).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'), { timeout: 20_000 })
  const open = async (scope = {}) => {
    const r = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: APP_RID, text: '안녕', ...scope } })
    expect(r.statusCode, r.body).toBe(200)
    const id = r.json().chat.id as string
    await idle(id)
    return id
  }
  const propose = (chat: string, file: string, edits: { old: string; new: string }[]) => app.inject({ method: 'POST', url: '/api/agent-central/guide/add', payload: { chat, file, edits, why: '짧게' }, headers: { 'x-rw-agent': 'claude-code' } })
  const cards = async (id: string) => (await chatOf(id)).items.filter((it): it is Card => it.kind === 'guide')
  const answer = (id: string, card: string, a: 'approve' | 'reject', headers: Record<string, string> = SCREEN) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/guide-card`, payload: { card, answer: a }, headers })

  it('제안은 카드만 열고, 에이전트의 승인은 거절하고, 사용자가 승인하면 PR을 연다', async () => {
    const id = await open(), r = await propose(id, GOAL, [{ old: '첫 글', new: '새 글' }])
    expect(r.statusCode, r.body).toBe(200)
    const card = r.json().card as string
    expect((await cards(id))[0]).toMatchObject({ guide: { file: GOAL, locked: true, why: '짧게', parts: [{ old: '**비전.** 첫 글', new: '**비전.** 새 글' }] } })
    const row = ((await app.inject('/api/agent-chats')).json().chats as { id: string }[]).find((c) => c.id === id)
    expect(row).toMatchObject({ asks: true, waiting: { text: `앱 문서를 바꿀까요? · ${GOAL}` } })
    for (const h of [{}, { 'x-rw-agent': 'claude-code' }, { ...SCREEN, 'x-rw-agent': 'claude-code' }] as Record<string, string>[]) expect((await answer(id, card, 'approve', h)).statusCode).toBe(403)
    expect(f.st.prs).toHaveLength(0)
    expect((await answer(id, card, 'approve')).statusCode).toBe(200)
    expect((await cards(id))[0]).toMatchObject({ answer: 'applied' })
    await vi.waitFor(() => expect(f.st.prs).toHaveLength(1), { timeout: 20_000 })
    prompts.length = 0
    await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text: '이어서' } }); await idle(id)
    expect(prompts[0]).toContain('through its own pull request')
    await vi.waitFor(async () => expect((await app.inject('/api/app-docs')).json().writes[0].pr).not.toBeNull(), { timeout: 20_000 })
  })

  it('넣을 수 없는 제안은 카드를 열지 않고, 거절하거나 그새 바뀌면 PR이 없다', async () => {
    const id = await open()
    expect((await propose(id, 'common', [{ old: '', new: 'x' }])).statusCode).toBe(403)
    expect((await propose(id, 'src/a.ts', [{ old: '1', new: '2' }])).statusCode).toBeGreaterThanOrEqual(400)
    expect((await propose(id, SPEC, [{ old: '승인 전.', new: '승인: 2026-12-25 · 사용자' }])).statusCode).toBe(409)
    expect(await cards(id)).toEqual([])
    const no = (await propose(id, GOAL, [{ old: '첫 글', new: '새 글' }])).json().card
    await answer(id, no, 'reject')
    const late = (await propose(id, SPEC, [{ old: '첫 문장', new: '새 문장' }])).json().card
    f.mainChanged(SPEC, f.onMain(SPEC).replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin')
    await vi.waitFor(async () => expect((await app.inject(`/api/app-docs/file?path=${encodeURIComponent(SPEC)}`)).json().text).toContain('거꾸로'), { timeout: 20_000 })
    await answer(id, late, 'approve')
    expect((await cards(id)).map((c) => c.answer)).toEqual(['rejected', 'stale'])
    expect(f.st.prs).toHaveLength(0)
  })

  it('다른 앱을 고치는 대화에는 도구와 안내가 없고, 그래도 온 제안은 거절한다', async () => {
    const mine = await open(), id = await open({ scope: { kind: 'app', app: 'other' } })
    const own = await guideOf(got.make!(mine, false, mine)), r = await guideOf(got.make!(id, false, id))
    expect(own.tool).toBeDefined(); expect(own.brief).toContain(DOC_BRIEF)
    expect(r.tool).toBeUndefined(); expect(r.brief).not.toContain('guide_propose')
    expect((await propose(id, GOAL, [{ old: '첫 글', new: '새 글' }])).statusCode).toBe(403)
    expect(await cards(id)).toEqual([])
  })
})

it('도구와 안내는 앱 고치기 대화에 있고, 시안 대화와 일 하나만 맡은 대화에는 없다', async () => {
  const of = (o: Parameters<typeof createMcpServer>[0]) => guideOf(createMcpServer({ baseUrl: 'http://127.0.0.1:1', ...o }))
  const app = await of({ appChat: 'c', chat: 'c' })
  expect(app.tool?.inputSchema.properties).toHaveProperty('file')
  expect(app.tool?.description).toContain('app document')
  expect(app.brief).toContain(DOC_BRIEF); expect(app.brief).not.toContain(GUIDE_BRIEF)
  for (const o of [{ appChat: 'c', chat: 'c', screen: true }, { appChat: 'c', chat: 'c', asked: 'run-check' as const }]) {
    const r = await of(o)
    expect(r.tool).toBeUndefined(); expect(r.brief).not.toContain('guide_propose')
  }
})
