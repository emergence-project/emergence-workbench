// 피드백 하나에 대화 하나 · 쉼 (12/2 사용자 결정, 11/19의 묶어 맡기기를 없앰)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, agentTurns, feedbackRests } from '@rw/core'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { listAllFeedback } from './feedback.js'
import { keysOf } from './feedbackGroups.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')

describe('쉼 · 옛 묶음', () => {
  it('사용자를 기다리는 피드백 대화만 쉰다', () => {
    expect(feedbackRests({ feedback: 'a', state: 'idle' })).toBe(true)
    expect(feedbackRests({ feedback: 'a', state: 'waiting' })).toBe(true)
    expect(feedbackRests({ feedback: 'a', state: 'running' })).toBe(false)
    expect(feedbackRests({ feedback: 'a', state: 'queued' })).toBe(false)
    expect(feedbackRests({ feedback: 'a', state: 'error' })).toBe(false)
    expect(feedbackRests({ feedback: 'a', state: 'idle', archived: true })).toBe(false)
    expect(feedbackRests({ state: 'waiting' })).toBe(false)
  })
  it('옛 묶음 대화의 키는 그대로 읽는다', () => {
    expect(keysOf({ feedback: 'a' })).toEqual(['a'])
    expect(keysOf({ feedback: 'a', bundle: ['a', 'b'] })).toEqual(['a', 'b'])
  })
})

describe('맡기기 API', () => {
  let tmp: string
  let fb: string
  let app: ReturnType<typeof buildApp>
  const seen: RunInput[] = []
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'result', ok: true }
  }
  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbgroup-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')), feedbackDir: fb })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('여러 키를 맡기면 키마다 대화 하나를 열고, 다시 맡기면 쉬던 같은 대화가 이어 받는다', async () => {
    const keys = listAllFeedback(fb).filter((e) => agentTurns(e).length).slice(0, 2).map((e) => e.key)
    expect(keys).toHaveLength(2)
    const res = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { keys } })
    expect(res.statusCode, res.body).toBe(200)
    const chat = res.json().chat
    expect(chat.feedback).toBe(keys[0])
    expect(chat.bundle).toBeUndefined()
    expect(chat.title).toMatch(/^피드백 · /)
    const list = async () => (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string; feedback?: string; bundle?: string[]; state: string }[]
    await vi.waitFor(async () => expect((await list()).filter((c) => c.feedback && c.state === 'idle')).toHaveLength(2))
    const mine = (await list()).filter((c) => c.feedback)
    expect(mine.map((c) => c.feedback).sort()).toEqual([...keys].sort())
    expect(mine.every((c) => !c.bundle && feedbackRests(c))).toBe(true)
    // 처음 지시는 그 항목 하나만
    const first = seen.find((s) => s.prompt.includes(`- key: ${keys[0]}`))!
    expect(first.prompt).not.toContain(`- key: ${keys[1]}`)
    // 첫 답을 마칠 때 에이전트가 제목을 한 번 짓고 앞머리는 남는다. 사용자가 바꾼 제목은 덮지 않는다 (12/23)
    expect(first.brief).toContain('chat_title')
    const name = async (id: string, title: string, agent: boolean) => (await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/title`, ...(agent && { headers: { 'x-rw-agent': 'claude-code' } }), payload: { title } })).json().chat.title
    expect(await name(chat.id, '작업물 크게 보기', true)).toBe('피드백 · 작업물 크게 보기')
    expect(await name(chat.id, '다른 제목', true)).toBe('피드백 · 작업물 크게 보기')
    const other = mine.find((c) => c.id !== chat.id)!
    await name(other.id, '내 제목', false)
    expect(await name(other.id, '에이전트 제목', true)).toBe('내 제목')
    // 같은 키를 다시 맡기면 새 대화를 열지 않고 쉬던 대화에 이어 보낸다
    const again = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: keys[0] } })
    expect(again.statusCode, again.body).toBe(200)
    expect(again.json().chat.id).toBe(chat.id)
    expect((await list()).filter((c) => c.feedback)).toHaveLength(2)
    // 한 대화가 한 항목만 맡으므로 처리 기록에 key가 없어도 된다
    await vi.waitFor(async () => expect((await list()).find((c) => c.id === chat.id)!.state).toBe('idle'))
    // 적는 순간 화면에 알린다 (1/2): 대화가 마칠 때까지 기다리면 그동안 화면에 앞 판이 남는다
    const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174' } })
    const events: unknown[] = []
    ws.on('message', (d: Buffer) => events.push(JSON.parse(d.toString())))
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${chat.id}/feedback/answer`, payload: { state: '답변', note: '답변: 있음\n그렇습니다.' } })
    expect(r.statusCode, r.body).toBe(200)
    await vi.waitFor(() => expect(events).toContainEqual({ type: 'feedback', research: null }))
    ws.terminate()
    expect(listAllFeedback(fb).find((e) => e.key === keys[0])!.status!.state).toBe('답변')
  })
})

describe('쉼은 자리를 차지하지 않는다', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  it('허락 카드를 기다리는 피드백 대화가 있어도 한도 1에서 다음 피드백 대화가 바로 돈다', async () => {
    const release: (() => void)[] = []
    let askKey = ''
    const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      if (askKey && input.prompt.includes(`- key: ${askKey}`)) await input.canUseTool('Bash', { command: 'curl -X POST https://example.com -d x' })
      else await new Promise<void>((r) => release.push(r))
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbrest-'))
    dirs.push(dir)
    const fb = path.join(dir, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    const chats = new CentralChats({
      dir: path.join(dir, 'chats'), runner, limit: 1, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS, feedback: { dir: fb },
    })
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const keys = listAllFeedback(fb).filter((e) => agentTurns(e).length).slice(0, 2).map((e) => e.key)
    askKey = keys[0]!
    const a = chats.handOff(keys[0]!)
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('waiting'))
    expect(feedbackRests(chats.get(a.id))).toBe(true)
    const b = chats.handOff(keys[1]!)
    expect(chats.get(b.id).state).toBe('running')
    for (const r of release.splice(0)) r()
  })
})
