// 맡긴 명세가 쓰는 대화의 일 (명세 137 PR 2): 조각을 열고, 지금을 읽고, 검토의 결과를 받고, 모두 멈춘다. 흐름은 entrust.test.ts, 고르기는 entrustPick.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import type { AppDocsReader } from './appDocs.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { mainCi, registerEntrust } from './routes/entrust.js'
import type { RouteContext } from './routes/context.js'

const SPEC = '.agents/specs/5-s.md'
let dir: string, chats: CentralChats, turns: string[], answers: string[], risky: boolean | Error, hold: Promise<void> | undefined
const flow: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  turns.push(JSON.stringify(input))
  yield { type: 'session', id: 's' }
  await hold
  yield { type: 'text', text: '한 줄 답' }; yield { type: 'result', ok: true }
}
const runner: AgentRunner = Object.assign((...a: Parameters<AgentRunner>) => flow(...a), { side: async () => answers.shift() ?? '[]' })

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-entrust-')); turns = []; answers = []; risky = false; hold = undefined
  const base = sampleAppWork(path.join(dir, 'work'))
  const app: AppWork = {
    ...base,
    async open(id, o, use) { const at = await base.prepare(id); o.claim!.title('# 5 보기\n'); return use({ dir: at.dir, branch: at.branch, pr: { number: 41, url: 'https://x/pull/41' } }) },
    openPrs: async () => [],
    diff: async () => [{ file: 'src/a.ts', added: 1, removed: 0, state: 'M', patch: '+1' }] as unknown as Awaited<ReturnType<NonNullable<AppWork['diff']>>>,
    risk: async () => { if (risky instanceof Error) throw risky; return risky ? { number: 41, head: 'h', files: ['src/a.ts'] } : undefined },
  }
  chats = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, app, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
})
afterEach(() => { chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })
const open = async () => (await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, '맡아 주세요', 'default')).chat
const state = (id: string, s: string) => vi.waitFor(async () => expect((await chats.entrust.look(id)).state).toBe(s))

describe('조각의 대화', () => {
  it('새 대화로 열고, 같은 조각은 그 대화를 준다. 끝난 차례는 쉬는 것이고 앱의 말은 사용자의 말로 세지 않는다', async () => {
    const id = await open()
    expect(await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, 'x', 'default')).toEqual({ chat: id, opened: false })
    await state(id, 'idle')
    expect(await chats.entrust.look(id)).toMatchObject({ pr: 41, last: '한 줄 답' })
    chats.entrust.say(id, '이어서', 'PROMPT')
    await state(id, 'idle')
    expect(turns.at(-1)).toContain('PROMPT')
    expect(chats.get(id).items.filter((x) => x.kind === 'user').at(-1)).toMatchObject({ text: '이어서', auto: true })
    expect((await chats.entrust.look('20260101-00000000')).state).toBe('gone')
  })

  it('모두 멈추면 도는 차례를 사용자가 멈춘 것으로 끝낸다. 보관한 대화도 사용자의 것이다', async () => {
    let free = () => {}
    hold = new Promise((r) => { free = r })
    const id = await open()
    await state(id, 'live')
    chats.entrust.quiet(id, 'user'); free()
    await state(id, 'user')
    expect(chats.stoppedByUser(id)).toBe(true)
  })

  it('고위험인지 읽는다. 읽지 못하면 아니라고 하지 않는다', async () => {
    const id = await open()
    expect(await chats.entrust.risk(id)).toBe('no')
    risky = true
    expect(await chats.entrust.risk(id)).toBe('yes')
    risky = new Error('gh')
    expect(await chats.entrust.risk(id)).toBe('unread')
  })

  it('독립 검토의 결과는 중앙을 깨우지 않고 받는다: 지적 없음 · 실패', async () => {
    const id = await open(), wakes = vi.spyOn(chats as unknown as { note(): void }, 'note')
    await state(id, 'idle')
    await chats.entrust.review(id)
    await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [] }))
    runner.side = async () => { throw new Error('모델 오류') }
    try {
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toMatchObject({ running: false, error: '모델 오류' }))
    } finally { runner.side = async () => answers.shift() ?? '[]' }
    expect(wakes).not.toHaveBeenCalled()
  })
})

describe('화면의 길', () => {
  it('main의 검사는 취소된 것을 건너뛰고 마지막으로 끝난 것을 본다 (C6)', async () => {
    const of = (...c: string[]) => mainCi(async () => JSON.stringify(c.map((conclusion) => ({ conclusion }))), dir)
    expect(await of('cancelled', 'success', 'failure')).toBe('ok')
    expect(await of('failure', 'success')).toBe('fail')
    expect(await of()).toBe('unknown')
  })

  it('에이전트는 고르거나 시작하거나 멈추지 못한다', async () => {
    const app = Fastify(), docs = { facts: async () => null, file: async () => null } as unknown as AppDocsReader
    app.setErrorHandler((e: Error & { status?: number }, _q, r) => { void r.status(e.status ?? 500).send({ error: e.message }) })
    registerEntrust(app, { opts: { configDir: dir }, agentChats: chats } as unknown as RouteContext, { docs, root: dir, gh: async () => '[]', refresh: async () => {} })
    const call = (method: 'PUT' | 'POST', url: string, payload: object, headers: Record<string, string>) => app.inject({ method, url, payload, headers }).then((r) => r.statusCode)
    for (const headers of [{}, { 'x-rw-screen': '1', 'x-rw-agent': 'a' }] as Record<string, string>[]) {
      expect(await call('PUT', '/api/entrust', { list: [] }, headers)).toBe(403)
      for (const act of ['start', 'stop', 'read']) expect(await call('POST', '/api/entrust/act', { act }, headers)).toBe(403)
    }
    expect((await app.inject('/api/entrust')).json()).toEqual({ list: [], run: null, report: null })
    await app.close()
  })
})
