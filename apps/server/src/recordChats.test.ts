// 기록마다 에이전트 대화 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ): 기록의 질문 · 지시가 그 기록의 대화를 열고, 기록에는 마지막 답과 고친 곳만 적는다
import fs from 'node:fs'
import path from 'node:path'
import { saveAiKey } from './aiKey.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { recordAdd } from './recordMcpTestkit.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'
import { SCREEN } from './testPassword.js'

vi.mock('./agentMcpHttp.js', async (orig) => (await import('./recordMcpTestkit.js')).catchMcp(await orig()))
useSampleApp()

describe('기록의 질문 · 지시와 에이전트 대화', () => {
  const seen: RunInput[] = []
  let cut: (() => void) | undefined
  /** 차례마다: 지시면 노트를 고치고, "길게"면 멈출 때까지 붙잡고, 아니면 설명 한 줄과 결론 한 줄 */
  async function* turn(input: RunInput, prompt: string): AsyncGenerator<RunEvent> {
    if (prompt.includes('길게')) {
      const p = new Promise<void>((r) => { cut = r })
      yield { type: 'text', text: '찾는 중' }
      await p
      yield { type: 'result', ok: false, error: 'error_during_execution' }
      return
    }
    // 에이전트가 record_answer로 스스로 적는 차례
    const self = /직접 적어[\s\S]*id (c-[\w-]+)/.exec(prompt)
    if (self) await a.inject({ method: 'POST', url: `${R}/${self[1]}/answers`, payload: { by: 'claude', body: '스스로 적은 답' } })
    if (input.write === 'notes' && !prompt.includes('메모를 남겨 줘') && !prompt.includes('you left in the records')) {
      const e = { project: rid, file: 'workbench/notes/a/note.md', old: 'x', new: 'y' }
      const d = await input.canUseTool('mcp__workbench__note_edit', e)
      if (d.allow) yield { type: 'tool', tool: 'mcp__workbench__note_edit', input: e }
    }
    yield { type: 'text', text: '노트 2절을 읽었습니다.' }
    yield { type: 'text', text: `결론: ${prompt.includes('이어 썼습니다') ? '이어 답함' : '첫 답'}` }
    yield { type: 'result', ok: true }
  }
  const runner: AgentRunner = async function* (input) {
    seen.push(input)
    input.control?.({ interrupt: async () => { cut?.(); return true } })
    yield* turn(input, input.prompt)
    for await (const x of input.inbox!) yield* turn(input, x.prompt)
  }
  let a: ReturnType<typeof buildApp>
  let rid: string
  let R: string
  const chats = async () => (await a.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats as { id: string; state: string; write: string; record?: { target: string; id: string }; since?: string }[]
  const record = async (id: string) => (await a.inject({ method: 'GET', url: R })).json().comments.find((c: { id: string }) => c.id === id)
  const add = async (text: string, kind: string) => (await a.inject({ method: 'POST', url: R, payload: { kind, title: '프로젝트', text } })).json().entry.id as string

  beforeAll(async () => {
    a = buildApp({ configDir: path.join(tmp, 'config-record-chats'), agentRunner: runner })
    rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: makeRepo('record-chats') } })).json().id as string
    await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'instant', questions: 'instant' } })
    R = `/api/researches/${rid}/comments/project`
  })
  afterAll(async () => { await a.close() })

  it('질문은 읽기만 하는 대화를 열고, 마지막 글을 기록의 답으로 적는다. 이어 쓰면 같은 대화가 이어 답한다', async () => {
    const id = await add('projED가 뭐야?', '질문')
    await vi.waitFor(async () => expect((await record(id)).answers).toHaveLength(1))
    const [c] = (await chats()).filter((x) => x.record?.id === id)
    expect(c).toMatchObject({ write: 'read', record: { target: 'project', id } })
    expect(seen.at(-1)!.prompt).toContain('projED가 뭐야?')
    expect(seen.at(-1)!.prompt).toContain('record_answer')
    // 대화에는 기록 글만 보인다 (지침은 에이전트에게만)
    expect((await a.inject({ method: 'GET', url: `/api/agent-chats/${c!.id}` })).json().chat.items[0]).toMatchObject({ kind: 'user', text: 'projED가 뭐야?' })
    const r = await record(id)
    expect(r.answers[0]).toMatchObject({ by: 'claude', body: '결론: 첫 답' })
    expect(r.state).toBe('답함')
    await vi.waitFor(async () => expect((await chats()).find((x) => x.id === c!.id)!.state).toBe('idle'))
    const runs = seen.length
    await a.inject({ method: 'POST', url: `${R}/${id}/reply`, headers: SCREEN, payload: { text: '논문에서 찾아 줘' } })
    await vi.waitFor(async () => expect((await record(id)).answers).toHaveLength(3))
    expect((await record(id)).answers[2]).toMatchObject({ by: 'claude', body: '결론: 이어 답함' })
    // 기록을 완료하면 그 대화는 보관함으로
    const hash = (await a.inject({ method: 'GET', url: R })).json().hash
    expect((await a.inject({ method: 'PATCH', url: `${R}/${id}`, payload: { state: '끝냄', baseHash: hash } })).statusCode).toBe(200)
    expect((await a.inject({ method: 'GET', url: `/api/agent-chats/${c!.id}` })).json().chat.archived).toBe(true)
    // 같은 대화(열어 둔 에이전트)에 보냈다: 새로 열지 않았고 대화도 하나
    expect(seen.length).toBe(runs)
    expect((await chats()).filter((x) => x.record?.id === id)).toHaveLength(1)
  })

  it('「직접 부탁」이어도 맡은 대화가 있으면 이어 쓴 글이 그 대화로 가고, 기록에서 온 말에만 표시가 있다', async () => {
    const id = await add('차수 5의 경우는?', '질문')
    await vi.waitFor(async () => expect((await record(id)).answers).toHaveLength(1))
    const c = (await chats()).find((x) => x.record?.id === id)!
    const idle = () => vi.waitFor(async () => expect((await chats()).find((x) => x.id === c.id)!.state).toBe('idle'))
    await idle()
    await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'manual', questions: 'manual' } })
    try {
      await a.inject({ method: 'POST', url: `${R}/${id}/reply`, headers: SCREEN, payload: { text: '차수 6은?' } })
      await vi.waitFor(async () => expect((await record(id)).answers).toHaveLength(3))
      await idle()
      await a.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '바로 쓴 말' } })
      await idle()
      // 대화에 바로 쓴 말의 답은 기록에 달리지 않는다
      expect((await record(id)).answers).toHaveLength(3)
      const said = ((await a.inject({ method: 'GET', url: `/api/agent-chats/${c.id}` })).json().chat.items as { kind: string; text?: string; record?: boolean }[]).filter((x) => x.kind === 'user')
      expect(said.map((x) => [x.text, x.record])).toEqual([['차수 5의 경우는?', true], ['차수 6은?', true], ['바로 쓴 말', undefined]])
      // 맡은 대화가 없는 새 질문은 설정대로 기다린다
      const runs = seen.length, fresh = await add('새 질문', '질문')
      await a.inject({ method: 'POST', url: `${R}/${fresh}/reply`, headers: SCREEN, payload: { text: '덧붙임' } })
      expect((await chats()).some((x) => x.record?.id === fresh)).toBe(false)
      expect(seen.length).toBe(runs)
    } finally { await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'instant', questions: 'instant' } }) }
  })

  it('지시는 노트를 고칠 수 있는 대화를 열고, 고친 곳을 답 아래에 적는다', async () => {
    const id = await add('1절을 고쳐 줘', '지시')
    await vi.waitFor(async () => expect((await record(id)).answers).toHaveLength(1))
    expect((await chats()).find((x) => x.record?.id === id)!.write).toBe('notes')
    const body = (await record(id)).answers[0].body as string
    expect(body).toContain('결론: 첫 답')
    expect(body).toContain('고친 곳 (아래 「고친 곳 검토」에서 승인. 내가 쓴 문단은 제안으로 남아, 받아야 노트에 씁니다):')
    expect(body).toMatch(/- workbench\/notes\/a\/note\.md \+\d+ −\d+/)
  })

  it('멈추면 그 차례만 끊고 기록에는 적지 않으며, 같은 글을 다시 넘기지 않는다', async () => {
    const id = await add('길게 찾아 줘', '질문')
    await vi.waitFor(async () => expect((await chats()).find((x) => x.record?.id === id)?.state).toBe('running'))
    const c = (await chats()).find((x) => x.record?.id === id)!
    expect(c.since).toEqual(expect.any(String))
    await a.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/stop` })
    await vi.waitFor(async () => expect((await chats()).find((x) => x.id === c.id)!.state).toBe('stopped'))
    const r = await record(id)
    expect(r.answers).toHaveLength(0)
    expect(r.state).toBe('대기')
    // 같은 파일의 다른 기록이 들어와 대기 중인 것을 다시 모아도 멈춘 질문은 다시 넘기지 않는다
    const runs = seen.length
    await add('다른 질문', '질문')
    await vi.waitFor(async () => expect(seen.length).toBe(runs + 1))
    expect((await chats()).find((x) => x.id === c.id)!.state).toBe('stopped')
  })

  // 에이전트가 남긴 메모 · 질문에 단 글은 그것을 쓴 대화로 (12/28 피드백, recordOrigin.ts)
  const reply = (id: string, text: string) => a.inject({ method: 'POST', url: `${R}/${id}/reply`, headers: SCREEN, payload: { text } })
  const left = async (chat: string | undefined, kind = '메모', text = '차수 5까지 확인함') =>
    chat && !chat.includes('gone') ? recordAdd(chat, rid, { kind: kind as '메모' | '질문', text })
      : (await a.inject({ method: 'POST', url: R, payload: { kind, title: '프로젝트', text, by: 'claude', ...(chat && { chat }) } })).json().entry.id as string
  const origin = async () => {
    const id = (await a.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '메모를 남겨 줘' } })).json().chat.id as string
    await vi.waitFor(async () => expect((await chats()).find((x) => x.id === id)!.state).toBe('idle'))
    return id
  }
  const items = async (id: string) => (await a.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.items as { kind: string; text?: string }[]

  it('에이전트의 메모에 단 글은 메모를 쓴 대화가 답하고, 물은 메모에만 답이 달리며 종류와 상태는 그대로다', async () => {
    const chat = await origin(), memo = await left(chat), other = await left(chat)
    expect(await record(memo)).toMatchObject({ by: 'claude-code', chat })
    const before = (await chats()).length
    expect((await reply(memo, '차수 6은 어때?')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await record(memo)).answers).toHaveLength(2))
    const r = await record(memo)
    expect(r).toMatchObject({ kind: '메모', answers: [{ by: '사용자', body: '차수 6은 어때?' }, { body: '결론: 첫 답' }] })
    expect(r.state ?? null).toBeNull()
    expect((await record(other)).answers).toHaveLength(0)
    expect((await chats()).length).toBe(before)
    expect((await items(chat)).some((x) => x.kind === 'user' && x.text?.includes('차수 6은 어때?'))).toBe(true)
    // 그 뒤에 대화에서 따로 한 말은 메모에 적지 않는다
    await vi.waitFor(async () => expect((await chats()).find((x) => x.id === chat)!.state).toBe('idle'))
    await a.inject({ method: 'POST', url: `/api/agent-chats/${chat}/messages`, payload: { text: '다른 이야기' } })
    await new Promise((x) => setTimeout(x, 150))
    expect((await record(memo)).answers).toHaveLength(2)
  })

  it('에이전트가 record_answer로 적었으면 마지막 글을 또 적지 않는다', async () => {
    const chat = await origin(), memo = await left(chat)
    await a.inject({ method: 'POST', url: `${R}/${memo}/reply`, headers: SCREEN, payload: { text: `직접 적어 줘 id ${memo}` } })
    await vi.waitFor(async () => expect((await record(memo)).answers).toHaveLength(2))
    await vi.waitFor(async () => expect((await chats()).find((x) => x.id === chat)!.state).toBe('idle'))
    expect((await record(memo)).answers.at(-1).body).toBe('스스로 적은 답')
  })

  it('쓴 대화가 없는 메모는 메모의 글을 읽은 새 대화가 답하고, 이어 물으면 같은 대화가 답한다', async () => {
    for (const chat of [undefined, '2026-01-01-gone0000']) {
      const memo = await left(chat)
      await reply(memo, '근거가 뭐야?')
      await vi.waitFor(async () => expect((await record(memo)).answers).toHaveLength(2))
      expect(await record(memo)).toMatchObject({ kind: '메모' })
      expect(seen.at(-1)!.prompt).toContain('차수 5까지 확인함')
      expect((await chats()).filter((x) => x.record?.id === memo)).toMatchObject([{ write: 'read' }])
      await vi.waitFor(async () => expect((await chats()).find((x) => x.record?.id === memo)!.state).toBe('idle'))
      await reply(memo, '더 설명해 줘')
      await vi.waitFor(async () => expect((await record(memo)).answers).toHaveLength(4))
      expect((await chats()).filter((x) => x.record?.id === memo)).toHaveLength(1)
    }
  })

  it('에이전트가 물은 것에 답하면 물은 대화로 가고, 그 대화가 답하면 끝낸다. 쓴 대화가 없으면 주 대화가 받는다', async () => {
    const chat = await origin(), asked = await left(chat, '질문', '이 부호가 맞나요?'), alone = await left(undefined, '질문', '이 정의가 맞나요?')
    await reply(asked, '맞아요'); await reply(alone, '맞아요')
    await vi.waitFor(async () => expect((await record(asked)).answers).toHaveLength(2))
    expect((await record(asked)).state).toBe('끝냄')
    // 2027-01-01 사용자 결정: 기록에만 남기지 않고 프로젝트의 주 대화가 받아 답한다
    await vi.waitFor(async () => expect((await record(alone)).answers).toHaveLength(2))
    expect((await chats()).filter((x) => 'main' in x)).toHaveLength(1)
    expect((await chats()).filter((x) => x.record?.id === alone)).toEqual([])
  })

  it('API 키로 답하는 컴퓨터에서는 쓴 대화가 없는 질문의 답을 어느 대화에도 넘기지 않고 기록에만 남긴다', async () => {
    const configDir = path.join(tmp, 'config-record-chats')
    saveAiKey(configDir, 'claude', 'sk-ant-test-0000')
    try {
      const alone = await left(undefined, '질문', '이 정의가 맞나요?'), before = await chats(), runs = seen.length
      expect((await a.inject({ method: 'POST', url: `${R}/${alone}/reply`, headers: SCREEN, payload: { text: '맞아요' } })).statusCode).toBe(200)
      await new Promise((r) => setTimeout(r, 50))
      expect((await chats()).map((x) => x.id)).toEqual(before.map((x) => x.id))
      expect(seen).toHaveLength(runs)
      expect(await record(alone)).toMatchObject({ state: '답함', answers: [{ body: '맞아요' }] })
    } finally { fs.rmSync(path.join(configDir, 'ai-key.json')) }
  })

  it('주 대화를 둘 수 없는 프로젝트(완료)면 새 대화가 답을 받는다. 그 대화의 이름과 보이는 글은 사용자의 답이다', async () => {
    const alone = await left(undefined, '질문', '이 정의가 맞나요?')
    const state = (s: string) => a.inject({ method: 'PATCH', url: `/api/researches/${rid}`, payload: { state: s } })
    expect((await state('done')).statusCode).toBe(200)
    try {
      await reply(alone, '네, 정의 2를 씁니다')
      await vi.waitFor(async () => expect((await record(alone)).answers).toHaveLength(2))
      const mine = (await chats()).filter((x) => x.record?.id === alone)
      expect(mine).toMatchObject([{ title: '네, 정의 2를 씁니다' }])
      expect((await a.inject({ method: 'GET', url: `/api/agent-chats/${mine[0]!.id}` })).json().chat.items[0]).toMatchObject({ kind: 'user', text: '네, 정의 2를 씁니다' })
      expect(seen.at(-1)!.prompt).toContain('이 정의가 맞나요?')
    } finally { await state('active') }
  })
})

describe('기록으로 남기기', () => {
  it('작은 모델이 대화를 읽고 붙일 곳을 받아 초안을 쓴다. 에이전트 답이 없으면 거절한다', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const { AgentChats } = await import('./agentChats.js')
    const prompts: string[] = []
    const runner: AgentRunner = Object.assign(async function* (): AsyncIterable<RunEvent> {
      yield { type: 'text', text: '차수 5까지 모든 경우가 다섯 색으로 칠해집니다.' }
      yield { type: 'result', ok: true }
    }, { side: async (o: { prompt: string }) => { prompts.push(o.prompt); return '  차수 5까지 돌려 줘\n모두 다섯 색으로 칠해짐.  ' } })
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-record-draft-'))
    const chats = new AgentChats({ dir, runner, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: '차수 5까지 돌려 줘' })
    await expect(chats.recordDraft(c.id, '켐페 노트')).rejects.toThrow()
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(await chats.recordDraft(c.id, '켐페 노트')).toEqual({ text: '차수 5까지 돌려 줘\n모두 다섯 색으로 칠해짐.' })
    expect(prompts[0]).toContain('켐페 노트')
    expect(prompts[0]).toContain('Agent: 차수 5까지 모든 경우가 다섯 색으로 칠해집니다.')
    expect(prompts[0]).toContain('고친 곳:')
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

// 에이전트 답의 언어는 화면 언어를 따른다 (STATUS 85 ②, 12/12 「시스템 언어 따르기」): 기록 초안 · 보관 요약도 같다
describe('기록 초안과 보관 요약의 언어', () => {
  it('화면 언어가 영어면 영어로, 아니면 한국어로 쓰라고 한다', async () => {
    const { recordDraftPrompt, endSummaryPrompt } = await import('./agentPrompts.js')
    const c = { title: 't', scope: { kind: 'research' }, items: [], todos: [], changed: [] } as unknown as Parameters<typeof endSummaryPrompt>[0]
    expect(recordDraftPrompt(c, 'note', 'en')).toContain('Write in English')
    expect(recordDraftPrompt(c, 'note')).toContain('Write in Korean')
    expect(endSummaryPrompt(c, 'en')).toContain('Write in English')
    expect(endSummaryPrompt(c, 'en')).toContain('"Nothing left"')
    expect(endSummaryPrompt(c, 'ko')).toContain('"남은 일 없음"')
  })
})
