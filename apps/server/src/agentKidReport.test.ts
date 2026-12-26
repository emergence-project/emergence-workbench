// 보고 부탁(11/30)의 가장자리: 줄 선 지시가 먼저 · 부탁 표시는 파일에 남고 이어 간 차례도 부탁한 차례 · 다른 모델에게 넘기는 글에서는 사용자 말이 아님
import type { ChatItem } from '@rw/core/contract/agentChats'
import { describe, expect, it, vi } from 'vitest'
import { kidReport, nudgedLast } from './agentCentralDigest.js'
import type { Stored } from './agentChats.js'
import { debateContext } from './agentDebate.js'
import { kidOf } from './agentKid.js'
import { kidTurnEnded, type KidTurnEnd } from './agentKidReport.js'
import { reviewPrompt, sidePrompt } from './agentPrompts.js'
import { memberPrompt } from './agentRoom.js'
import { carryText } from './agentShare.js'

const at = '2026-11-30T00:00:00.000Z'
const NUDGE_TEXT = '보고가 없어 앱이 한 번 다시 부탁했어요'
const user = (text: string, o: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at, text, ...o })
const said = (text: string): ChatItem => ({ kind: 'text', at, text })
const nudgeItem = user(NUDGE_TEXT, { auto: true, nudge: true })
const kid = (items: ChatItem[], o: Partial<Stored> = {}): Stored => ({ id: 'k', rid: '_app', title: 'k', state: 'idle', scope: { kind: 'app' }, changed: [], todos: [], claims: [], items, created: at, updated: at, mode: 'auto', model: 'opus', effort: 'medium', write: 'notes', agent: 'claude-code', ...o }) as Stored

const ends = (o: Partial<KidTurnEnd> = {}): KidTurnEnd & { sent: string[]; noted: number } => {
  const r = { sent: [] as string[], noted: 0, note: () => { r.noted++ }, send: (_m: { text: string }, p: string) => { r.sent.push(p) }, save: () => {}, open: () => true, unread: () => false, later: () => {}, ...o }
  return r
}

describe('보고 부탁의 가장자리', () => {
  it('줄 선 지시(pending)나 읽지 않은 지시가 있으면 부탁하지 않고 바로 깨운다: 그 지시의 차례가 먼저다', async () => {
    for (const [c, o] of [[kid([user('고쳐'), said('고쳤다')], { pending: [{ prompt: '하나 더' }] }), ends()], [kid([user('고쳐'), said('고쳤다')]), ends({ unread: () => true })]] as const) {
      kidTurnEnded(c, o)
      await new Promise((r) => setTimeout(r, 0))
      expect(o.sent).toEqual([])
      expect(o.noted).toBe(1)
    }
    // 줄 선 것이 없으면 부탁하고 깨우기는 그 차례 뒤로
    const c = kid([user('고쳐'), said('고쳤다')]), o = ends({ send: vi.fn((m: { text: string }) => { c.items.push(user(m.text)) }) })
    kidTurnEnded(c, o)
    await new Promise((r) => setTimeout(r, 0))
    expect(o.noted).toBe(0)
    expect(c.items.at(-1)).toMatchObject({ kind: 'user', auto: true, nudge: true })
  })

  it('하위 에이전트가 뒤에서 돌면 부탁도 깨우기도 미룬다. 셸 명령 · 끝난 하위 에이전트는 기다리지 않는다 (12/26)', async () => {
    const job = (kind: 'agent' | 'shell', state: 'running' | 'done' = 'running') => ({ id: kind, kind, title: '', state, started: at })
    const run = async (o: Partial<Stored>) => {
      const later = vi.fn(), e = ends({ later })
      kidTurnEnded(kid([user('조사해'), said('기다립니다')], { live: true, tasks: 1, ...o }), e)
      await new Promise((r) => setTimeout(r, 0))
      return [later.mock.calls.length, e.sent.length, e.noted]
    }
    expect(await run({ jobs: [job('agent')] })).toEqual([1, 0, 0])
    expect(await run({ jobs: [job('shell')] })).toEqual([0, 1, 0])
    expect(await run({ jobs: [job('agent', 'done'), job('shell')] })).toEqual([0, 1, 0])
    // 끝났다는 알림을 놓쳐 「도는 중」으로 남은 일: 도는 것이 없다는 수(tasks)를 믿는다
    expect(await run({ tasks: undefined, jobs: [job('agent')] })).toEqual([0, 1, 0])
  })

  it('부탁 표시(nudge)로 부탁한 차례를 센다: 앱이 다시 켜져 이어 간 말(resumed)은 건너뛰고, 멈춤으로 끊긴 차례는 「보고 없음」이 아니다', () => {
    const items = [user('고쳐'), said('고쳤다'), nudgeItem, said('정리 중')]
    expect(nudgedLast(items)).toBe(true)
    // 옛 auto 줄(중앙 깨우기와 같은 표시)만으로는 부탁이 아니다
    expect(nudgedLast([user('고쳐'), user('알림', { auto: true })])).toBe(false)
    const resumed = [...items, { kind: 'error', at, text: '앱이 다시 켜져 멈췄습니다' } as ChatItem, user('앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.', { resumed: true }), said('정리했습니다')]
    expect(nudgedLast(resumed)).toBe(true)
    expect(kidReport(resumed)).toBeUndefined()
    expect(kidOf(kid(resumed)).noReport).toBe(true)
    expect(kidOf(kid(items, { state: 'stopped' })).noReport).toBeUndefined()
    expect(kidOf(kid(items, { state: 'error' })).noReport).toBeUndefined()
    // 사용자가 이어서 말하면 새 차례
    expect(nudgedLast([...resumed, user('다른 것도')])).toBe(false)
  })

  it('다른 모델에게 넘기는 글(검토 · 곁 질문 · 방 · 토론 · 이어 받기)은 부탁을 사용자 말로 싣지 않는다', () => {
    const items = [user('2절 고쳐'), said('고쳤다'), nudgeItem, said('정리했습니다')]
    const c = kid(items)
    expect(reviewPrompt(c).prompt).not.toContain(NUDGE_TEXT)
    expect(reviewPrompt(c).prompt).toContain('2절 고쳐')
    expect(sidePrompt(c, '뭐 했어?')).not.toContain(NUDGE_TEXT)
    expect(memberPrompt(c, { agent: 'codex', perm: 'read', by: 'user', at }, 'claude-code', '봐 줘', 'user')).not.toContain(NUDGE_TEXT)
    expect(debateContext({ items: [user('식 (3)이 맞나'), nudgeItem, user('더 물음')] })).toBe('Question: 식 (3)이 맞나')
    const carried = carryText({ machine: 'm', row: { id: 'k', rid: '_app', title: 'k' } as never, items, archived: false })
    expect(carried).not.toContain(NUDGE_TEXT)
    expect(carried).toContain('User: 2절 고쳐')
  })
})
