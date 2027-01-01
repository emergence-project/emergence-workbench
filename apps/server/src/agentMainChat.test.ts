// 프로젝트의 주 대화 (12/15 사용자): 프로젝트를 처음 열면 앱이 프로젝트 이름으로 하나 만들고(기본 점검 지시), 프로젝트마다 하나만 두며, 저절로 보관하지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatRow } from '@rw/core/contract/agentChats'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { buildApp } from './app.js'
import type { Stored } from './agentChatsBase.js'
import { LIBRARY_RID } from '@rw/core'
import { followState, interviewTask, libraryInterviewTask, libraryTask, mainTask, openMain, type MainHost } from './agentMainChat.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mainchat-')); tmp.push(d); return d }
const apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const prompts: string[] = []
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  prompts.push(input.prompt)
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}

async function setup(language?: 'en') {
  const root = mk()
  if (language) { fs.mkdirSync(path.join(root, 'config')); fs.writeFileSync(path.join(root, 'config', 'config.yaml'), `ui:\n  language: ${language}\n`) }
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: 'NQS 연구', parent: root } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const ensure = (headers?: Record<string, string>) => app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid }, ...(headers && { headers }) })
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const rows = async (): Promise<ChatRow[]> => (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats
  return { app, rid, ensure, chatOf, rows }
}

describe('프로젝트 주 대화', () => {
  it('처음 열면 프로젝트 이름으로 하나 만들고, 빈 프로젝트면 인터뷰를 지시한다 (명세 171 C1). 다시 열면 만들지 않는다. 에이전트는 만들지 못한다', async () => {
    const s = await setup()
    expect((await s.ensure({ 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    const r = await s.ensure()
    expect(r.statusCode, r.body).toBe(200)
    const c = r.json().chat as Chat
    expect(c).toMatchObject({ rid: s.rid, title: 'NQS 연구', main: true, unopened: true, state: 'idle', items: [] })
    // 만들어만 둔다: 사용자가 처음 열 때 시작한다 (에이전트는 못 연다)
    const before = prompts.length
    expect(prompts.length).toBe(before)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/open-main`, payload: {}, headers: { 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
    const opened = await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/open-main`, payload: {} })
    expect(opened.statusCode, opened.body).toBe(200)
    expect(opened.json().chat.unopened).toBeUndefined()
    await vi.waitFor(async () => expect((await s.chatOf(c.id)).state).toBe('idle'))
    expect(prompts.length).toBe(before + 1)
    await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/open-main`, payload: {} }) // 두 번 열어도 한 번만
    expect(prompts.length).toBe(before + 1)
    expect(prompts.at(-1)).toContain('responsible for managing this project')
    expect(prompts.at(-1)).toContain('Interview the user briefly in Korean')
    expect(prompts.at(-1)).not.toContain('topic.yaml')
    expect((await s.ensure()).json()).toEqual({})
    expect((await s.rows()).filter((x) => x.main)).toHaveLength(1)
  })

  it('하위 대화는 주 대화로 올리지 못한다 (명세 111 C1). 주 대화를 보관하면 열 때 새로 만든다', async () => {
    const s = await setup()
    const first = (await s.ensure()).json().chat as Chat
    await vi.waitFor(async () => expect((await s.chatOf(first.id)).state).toBe('idle'))
    const other = (await s.app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: s.rid, text: '다른 일' } })).json().chat as Chat
    await vi.waitFor(async () => expect((await s.chatOf(other.id)).state).toBe('idle'))
    const set = await s.app.inject({ method: 'POST', url: `/api/agent-chats/${other.id}/main`, payload: { main: true } })
    expect(set.statusCode, set.body).toBe(409)
    expect((await s.chatOf(other.id)).main).toBeUndefined()
    expect((await s.chatOf(first.id)).main).toBe(true)
    // 하위 대화의 열기 요청도 거절한다. 카드의 답은 에이전트가 하지 못한다
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${other.id}/kids`, payload: { title: '셋째', task: '일' } })).statusCode).toBe(403)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${other.id}/turns`, headers: { 'x-rw-agent': '1' }, payload: { card: 'x', answer: 'more' } })).statusCode).toBe(403)
    // 보관하면 다음에 열 때 새 주 대화를 만든다 (12/15 사용자 「지우면 다시 만들 수 있어야」)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${first.id}/archive`, payload: { archived: true } })).statusCode).toBe(200)
    expect((await s.ensure()).json().chat).toMatchObject({ main: true })
  })

  it('프로젝트를 완료로 바꾸면 주 대화를 보관하고, 진행으로 되돌리면 꺼낸다. 완료한 프로젝트에는 새로 만들지 않는다. 손으로 보관한 것은 꺼내지 않는다', async () => {
    const s = await setup()
    const state = (v: string) => s.app.inject({ method: 'PATCH', url: `/api/researches/${s.rid}`, payload: { state: v } })
    const c = (await s.ensure()).json().chat as Chat
    await vi.waitFor(async () => expect((await s.chatOf(c.id)).state).toBe('idle'))
    expect((await state('done')).statusCode).toBe(200)
    expect((await s.chatOf(c.id)).archived).toBe(true)
    expect((await s.ensure()).json()).toEqual({})
    expect((await state('paused')).statusCode).toBe(200)
    expect((await s.chatOf(c.id)).archived).toBe(false)
    // 완료한 프로젝트의 주 대화를 사용자가 꺼내 쓰면, 정리 때 다시 넣지 않는다
    await state('done')
    expect((await s.chatOf(c.id)).archived).toBe(true)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: false } })).statusCode).toBe(200)
    await s.app.inject({ method: 'PATCH', url: `/api/researches/${s.rid}`, payload: { fields: ['물리'] } })
    expect((await s.chatOf(c.id)).archived).toBe(false)
    await state('active')
    // 손으로 보관한 주 대화는 완료 · 되돌리기를 지나도 보관함에 둔다
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: true } })).statusCode).toBe(200)
    await state('done'); await state('active')
    expect((await s.chatOf(c.id)).archived).toBe(true)
  })

  it('완료한 프로젝트를 열면 주 대화를 만들지 않는다', async () => {
    const s = await setup()
    expect((await s.app.inject({ method: 'PATCH', url: `/api/researches/${s.rid}`, payload: { state: 'done' } })).statusCode).toBe(200)
    expect((await s.ensure()).json()).toEqual({})
    expect(await s.rows()).toEqual([])
  })

  it('정리 때: 프로젝트 이름을 따르고(사용자가 바꾼 이름은 둠), 등록에서 뺀 프로젝트의 주 대화는 멈추지 않고 보관한다', () => {
    const chats = new Map<string, Stored>()
    const mk = (id: string, rid: string, extra: Partial<Stored> = {}) => chats.set(id, { id, rid, main: true, title: 'old', state: 'idle', ...extra } as never)
    mk('a', 'p1'); mk('b', 'p2', { titleBy: 'user' }); mk('c', 'gone')
    const archived: string[] = [], saved: string[] = []
    const h: MainHost = {
      chats, making: new Set(), must: (id) => chats.get(id)!, touch: () => {}, hold: () => { throw new Error('no') }, make: () => { throw new Error('no') }, send: () => { throw new Error('no') }, remove: () => {},
      title: (rid) => { if (rid === 'gone') throw new Error('404'); return `프로젝트 ${rid}` },
      state: (rid) => { if (rid === 'gone') throw new Error('404'); return 'active' }, bare: () => false, lang: () => 'ko',
      archive: (id, a) => { archived.push(`${id}:${a}`); chats.get(id)!.archived = a; return {} as never }, save: (c) => { saved.push(c.id) },
    }
    expect(() => followState(h)).not.toThrow()
    expect(chats.get('a')!.title).toBe('프로젝트 p1')
    expect(chats.get('b')!.title).toBe('old')
    expect(archived).toEqual(['c:true'])
    // 두 번째 정리는 아무것도 바꾸지 않는다
    archived.length = 0; saved.length = 0
    expect(followState(h)).toBe(0)
    expect(archived).toEqual([])
  })

  it('새로 시작 (중앙과 같은 창): 넘길 요약 초안 → 고친 요약을 첫 말로 새 주 대화. 옛 것은 읽기만(꺼내지 · 보내지 못함). 보관 · 지우기 뒤에는 열 때 새로 만든다', async () => {
    const s = await setup()
    const draft = (id: string) => s.app.inject({ method: 'GET', url: `/api/agent-chats/${id}/main-fresh` })
    const fresh = (id: string, text = '넘길 요약', headers?: Record<string, string>) => s.app.inject({ method: 'POST', url: `/api/agent-chats/${id}/main-fresh`, payload: { text }, ...(headers && { headers }) })
    const open = (id: string) => s.app.inject({ method: 'POST', url: `/api/agent-chats/${id}/open-main`, payload: {} })
    const a = (await s.ensure()).json().chat as Chat
    expect((await draft(a.id)).statusCode).toBe(409) // 아직 열지 않음
    expect((await fresh(a.id)).statusCode).toBe(409)
    await open(a.id)
    await vi.waitFor(async () => expect((await s.chatOf(a.id)).state).toBe('idle'))
    const d = await draft(a.id)
    expect(d.statusCode, d.body).toBe(200)
    expect(d.json()).toMatchObject({ id: a.id })
    expect(d.json().text).toContain('이전 주 대화')
    expect(d.json().text).toContain('## 사용자가 답할 것')
    expect(d.json().text).toContain('## 주 대화의 마지막 글\n') // 줄바꿈을 살려 넣는다 (표가 한 줄로 뭉개지지 않게)
    expect((await fresh(a.id, '요약', { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect((await fresh(a.id, '  ')).statusCode).toBe(400)
    const before = prompts.length
    const r = await fresh(a.id, '고친 요약 한 줄')
    expect(r.statusCode, r.body).toBe(200)
    const b = r.json().chat as Chat
    expect(b).toMatchObject({ rid: s.rid, main: true, title: 'NQS 연구' })
    expect(b.unopened).toBeUndefined()
    await vi.waitFor(async () => expect((await s.chatOf(b.id)).state).toBe('idle'))
    expect(prompts.length).toBe(before + 1)
    expect(prompts.at(-1)).toContain('started this main conversation fresh')
    expect(prompts.at(-1)).toContain('고친 요약 한 줄')
    expect((await s.chatOf(b.id)).items[0]).toMatchObject({ kind: 'user', text: '고친 요약 한 줄' })
    const old = await s.chatOf(a.id)
    expect(old).toMatchObject({ archived: true, oldMain: true })
    expect(old.main).toBeUndefined()
    expect((await fresh(a.id)).statusCode).toBe(409) // 두 번 눌러도 하나만
    // 옛 주 대화는 읽기만: 꺼내기 · 보내기 409, 지우기는 된다
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${a.id}/archive`, payload: { archived: false } })).statusCode).toBe(409)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${a.id}/messages`, payload: { text: '이어서' } })).statusCode).toBe(409)
    // 다른 길로 보관하면 다음에 열 때 새로 만든다. 그렇게 보관한 옛 주 대화를 꺼내면 새 것이 있으니 보통 대화가 된다
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${b.id}/archive`, payload: { archived: true } })).statusCode).toBe(200)
    const c = (await s.ensure()).json().chat as Chat
    expect(c.id).not.toBe(b.id)
    const back = await s.app.inject({ method: 'POST', url: `/api/agent-chats/${b.id}/archive`, payload: { archived: false } })
    expect(back.statusCode, back.body).toBe(200)
    expect(back.json().chat.main).toBeUndefined()
    expect((await s.rows()).filter((x) => x.main && !x.archived).map((x) => x.id)).toEqual([c.id])
    // 지워도 다음에 열 때 새로 만든다
    await s.app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: true } })
    expect((await s.app.inject({ method: 'DELETE', url: `/api/agent-chats/${c.id}` })).statusCode).toBeLessThan(300)
    expect((await s.ensure()).json().chat).toMatchObject({ main: true })
    expect((await s.app.inject({ method: 'DELETE', url: `/api/agent-chats/${a.id}` })).statusCode).toBeLessThan(300)
  })

  it('지침이나 노트나 앞선 주 대화가 있으면 기본 점검으로 시작한다. 시작하기의 예제 노트는 세지 않는다 (명세 171 C1)', async () => {
    const first = async (s: Awaited<ReturnType<typeof setup>>) => {
      const id = (await s.ensure()).json().chat.id as string, n = prompts.length
      await s.app.inject({ method: 'POST', url: `/api/agent-chats/${id}/open-main`, payload: {} })
      await vi.waitFor(() => expect(prompts.length).toBe(n + 1))
      await vi.waitFor(async () => expect((await s.chatOf(id)).state).toBe('idle'))
      return { id, prompt: prompts.at(-1)! }
    }
    const repoOf = async (s: Awaited<ReturnType<typeof setup>>) => (await s.app.inject({ method: 'GET', url: '/api/researches' })).json().researches[0].path as string
    // 지침
    for (const file of ['AGENTS.md', 'CLAUDE.md', 'workbench/rules/style.md']) {
      const s = await setup(), at = path.join(await repoOf(s), file)
      fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, '# 규칙\n')
      expect((await first(s)).prompt).toContain('First run a basic check')
    }
    // 노트
    const noted = await setup()
    expect((await noted.app.inject({ method: 'POST', url: `/api/researches/${noted.rid}/notes`, payload: { kind: 'note', name: '첫 생각' } })).statusCode).toBeLessThan(300)
    expect((await first(noted)).prompt).toContain('First run a basic check')
    // 시작하기의 예제 노트만 있는 프로젝트
    const sample = await setup()
    expect((await sample.app.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid: sample.rid } })).json()).toMatchObject({ folder: { example: true } })
    const a = await first(sample)
    expect(a.prompt).toContain('Interview the user briefly')
    // 보관한 앞선 주 대화가 있으면 다시 묻지 않는다
    await sample.app.inject({ method: 'POST', url: `/api/agent-chats/${a.id}/archive`, payload: { archived: true } })
    expect((await first(sample)).prompt).toContain('First run a basic check')
  })

  it('「에이전트와 만들기」는 조건과 상관없이 주 대화를 열어 묻고, 에이전트는 부르지 못한다. 그때까지 파일은 바뀌지 않는다 (명세 171 C2 · C3)', async () => {
    const s = await setup()
    const repo = (await s.app.inject({ method: 'GET', url: '/api/researches' })).json().researches[0].path as string
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# 규칙\n')
    const files = () => (fs.readdirSync(repo, { recursive: true }) as string[]).filter((f) => !f.startsWith('.git')).sort().map((f) => { const at = path.join(repo, f); return [f, fs.statSync(at).isFile() ? fs.readFileSync(at, 'utf8') : ''] })
    const was = files(), n = prompts.length
    const ask = (headers?: Record<string, string>) => s.app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: s.rid, interview: true }, ...(headers && { headers }) })
    expect((await ask({ 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect(prompts.length).toBe(n)
    const r = await ask()
    expect(r.statusCode, r.body).toBe(200)
    const id = r.json().chat.id as string
    expect(r.json().chat).toMatchObject({ main: true, rid: s.rid })
    await vi.waitFor(async () => expect((await s.chatOf(id)).state).toBe('idle'))
    expect(prompts.length).toBe(n + 1)
    expect(prompts.at(-1)).toContain('Interview the user briefly in Korean')
    expect(prompts.at(-1)).toContain('Nothing is written until the user approves a card')
    expect(files()).toEqual(was)
    // 이미 연 주 대화가 있으면 새로 만들지 않고 거기서 묻는다. 열기는 다시 시작시키지 않는다
    await s.app.inject({ method: 'POST', url: `/api/agent-chats/${id}/open-main`, payload: {} })
    expect(prompts.length).toBe(n + 1)
    expect((await ask()).json().chat.id).toBe(id)
    expect((await s.rows()).filter((x) => x.main)).toHaveLength(1)
  })

  it('requests one batch of questions and waits for the combined answer before proposing changes', () => {
    const prompt = interviewTask('ko')
    expect(prompt).toContain('<!--rw-questions:')
    expect(prompt).toContain('Do not ask another round')
    expect(prompt).toContain('After receiving the answers')
  })

  it('첫 지시는 앱의 언어로 답하라고 한다 (명세 171 C4)', async () => {
    for (const make of [mainTask, interviewTask, libraryTask, libraryInterviewTask]) {
      expect(make('en')).toContain('in English'); expect(make('en')).not.toContain('Korean')
      expect(make('ko')).toContain('in Korean')
    }
    const s = await setup('en')
    const id = (await s.app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: s.rid, interview: true } })).json().chat.id as string
    await vi.waitFor(async () => expect((await s.chatOf(id)).state).toBe('idle'))
    expect(prompts.at(-1)).toContain('Interview the user briefly in English')
  })

  it('지식 라이브러리의 주 대화는 개념노트와 논문(문헌)을 함께 맡는 지시로 시작한다 (12/25 사용자 결정)', () => {
    const chats = new Map<string, Stored>()
    chats.set('lib', { id: 'lib', rid: LIBRARY_RID, main: true, unopened: true, title: '지식 라이브러리', state: 'idle' } as never)
    chats.set('p', { id: 'p', rid: 'p1', main: true, unopened: true, title: 'p1', state: 'idle' } as never)
    const sent: { text: string; task?: string }[] = []
    const h = { chats, bare: () => false, lang: () => 'ko', must: (id: string) => chats.get(id)!, send: (_id: string, text: string, task?: string) => { sent.push({ text, task }); return {} as Chat } } as unknown as MainHost
    openMain(h, 'lib'); openMain(h, 'p')
    expect(sent[0]!.text).toContain('문헌')
    expect(sent[0]!.task).toContain('library_check')
    expect(sent[0]!.task).toContain('kind: paper')
    expect(sent[0]!.task).not.toContain('topic.yaml')
    expect(sent[1]!.task).toContain('topic.yaml')
  })
})
