// 중앙 대화 새로 시작 (11/30 사용자 결정): 요약 초안 · 새 중앙 열기 · 하위 대화 옮기기 · 옛 중앙 보관
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { CENTRAL_BRIEF } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { compactions, freshDraft } from './centralFresh.js'
import { fixture } from './testkit.js'

describe('요약 초안', () => {
  it('하위 대화 · 결정 · 내 차례 · 하던 일을 모으고, 보관한 하위 대화와 대체된 결정은 뺀다', () => {
    const text = freshDraft({
      kids: [
        { id: 'k1', rid: '_app', title: '그림 안 보임', state: 'running', archived: false, pr: { number: 7, url: 'u' }, report: '고치는 중', updated: '' },
        { id: 'k2', rid: 'chiral', title: '2절', state: 'waiting', wait: 'plan', archived: false, updated: '' },
        { id: 'k3', rid: 'chiral', title: '끝난 것', state: 'idle', archived: true, updated: '' },
      ],
      decisions: [
        { n: 1, words: '옛 결정', date: '2026-11-20', source: 'a', superseded: { date: '2026-11-25', by: 2 } },
        { n: 2, words: '배포는 증상 말고 근본적으로', date: '2026-11-25', source: 'a' },
      ],
      feedback: [{ key: 'f1', target: '화면', text: '버튼이 잘림', at: '' }],
      held: ['앱 멈춤'], last: '지금은 PR #7을 기다립니다', started: '2026-11-28T09:00:00', compacted: 3,
    })
    expect(text).toContain('요약 3번')
    expect(text).toContain('k1 · 앱 · 「그림 안 보임」 · 작업 중 · PR #7 — 고치는 중')
    expect(text).toContain('「2절」 · 계획 승인 기다림')
    expect(text).not.toContain('끝난 것')
    expect(text).toContain('2026-11-25 「배포는 증상 말고 근본적으로」')
    expect(text).not.toContain('옛 결정')
    expect(text).toContain('피드백 f1: 버튼이 잘림')
    expect(text).toContain('자리를 기다리는 앱 고치기: 「앱 멈춤」')
    expect(text).toContain('중앙의 마지막 글: 지금은 PR #7을 기다립니다')
  })
  it('요약 횟수는 compact 줄을 세고 마지막 시각을 준다', () => {
    const items: ChatItem[] = [{ kind: 'user', at: 'a', text: '말' }, { kind: 'compact', at: 'b', auto: true, before: 9 }, { kind: 'compact', at: 'c', auto: false, before: 8, after: 2 }]
    expect(compactions({ items })).toEqual({ count: 2, last: 'c' })
    expect(compactions({ items, cutCompacts: 3 })).toEqual({ count: 5, last: 'c' }) // 잘린 앞줄의 압축까지 (12/28 피드백)
    expect(compactions({ items: [] })).toEqual({ count: 0 })
  })
})

describe('중앙 새로 시작 API', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const seen: RunInput[] = []
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: `받음 ${seen.length}` }
  }
  const get = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await get(id)).state).toBe('idle'))

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fresh-'))
    const dir = path.join(tmp, 'sample-research')
    fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(dir, '.git'))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: fake })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('초안을 주고, 고친 요약으로 새 중앙을 연 뒤 하위 대화를 옮기고 옛 중앙을 보관한다', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/agent-central/fresh' })).statusCode).toBe(404)
    const old = (await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json().chat
    await idle(old.id)
    const kid = (await app.inject({ method: 'POST', url: '/api/agent-central/open', payload: { role: 'project', project: 'sample-research', title: '2절 다듬기', task: '노트 다듬어 줘' } })).json().kid
    await idle(kid.id)

    const draft = (await app.inject({ method: 'GET', url: '/api/agent-central/fresh' })).json()
    expect(draft.id).toBe(old.id)
    expect(draft.text).toContain('「2절 다듬기」')
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/fresh', payload: { from: 'other', text: 'x' } })).statusCode).toBe(409)

    const res = await app.inject({ method: 'POST', url: '/api/agent-central/fresh', payload: { from: old.id, text: '이어 갑니다: 그림 고치기' } })
    expect(res.statusCode, res.body).toBe(200)
    const made = res.json().chat
    expect(made.id).not.toBe(old.id)
    expect(made).toMatchObject({ rid: '_central', write: 'read' })
    expect(made.items[0]).toMatchObject({ kind: 'user', text: '이어 갑니다: 그림 고치기' })
    const p = seen.filter((s) => s.central).at(-1)!.prompt
    expect(p).toContain(CENTRAL_BRIEF.split('\n')[0])
    expect(p).toContain(`${kid.id} · sample-research · "2절 다듬기"`)
    expect(p.endsWith('이어 갑니다: 그림 고치기')).toBe(true)

    // 옛 중앙은 지우지 않고 보관, 하위 대화와 작업 현황은 새 중앙으로
    expect((await get(old.id)).archived).toBe(true)
    expect((await get(kid.id)).parent).toBe(made.id)
    const state = (await app.inject({ method: 'GET', url: '/api/agent-central' })).json()
    expect(state.id).toBe(made.id)
    expect(state.kids.map((k: { id: string }) => k.id)).toEqual([kid.id])
    await idle(made.id)

    // 물러난 옛 중앙은 보관함에서 꺼내지 않고 읽기만 한다 (12/1). 중앙은 새 것 그대로, 하위 대화도 새 중앙 아래 (11/30 검토)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${old.id}/archive`, payload: { archived: false } })).statusCode).toBe(409)
    expect((await get(old.id)).items.length).toBeGreaterThan(0)
    const after = (await app.inject({ method: 'GET', url: '/api/agent-central' })).json()
    expect(after.id).toBe(made.id)
    expect(after.kids.map((k: { id: string }) => k.id)).toEqual([kid.id])
  })
})
