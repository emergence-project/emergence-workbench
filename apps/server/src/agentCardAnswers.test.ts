// 다시 켠 뒤 이어 가는 말에 멈춘 차례의 카드 답이 붙는가 (12/28 피드백: 승인한 시안이 빠지고 옛 「바꿔서 다시」만 왔다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner } from './agentChats.js'
import { cardAnswersAfter } from './agentCardAnswers.js'

const at = (min: number) => new Date(Date.UTC(2026, 11, 27, 1, min)).toISOString()
const user = (min: number, text: string, more: object = {}) => ({ kind: 'user', at: at(min), text, ...more }) as ChatItem
const ask = (min: number, id: string, more: object) => ({ kind: 'ask', at: at(min), id, tool: 'x', summary: id, ...more }) as ChatItem
const mockup = { mockup: { files: ['new-a', 'new-b'], options: ['A', 'B'] } }

describe('마지막 지시 뒤에 카드에 한 답', () => {
  const said = user(5, '시안 카드에 답했습니다: 바꿔서 다시', { auto: true })

  it('그 지시를 만든 옛 시안 카드는 빼고, 뒤에 승인한 시안을 싣는다', () => {
    const old = ask(1, 'old', { ...mockup, answer: 'deny', note: '더 작게', answeredAt: at(4), delivered: true })
    const got = cardAnswersAfter([user(0, '고쳐 줘'), old, said, ask(8, 'new', { ...mockup, answer: 'allow', choice: 1, note: '제목은 굵게', answeredAt: at(9), delivered: true })], said)
    expect(got).toEqual(['시안 카드(new-a, new-b): B로 진행 · 한 말: 제목은 굵게'])
  })

  it('시안을 여러 번 물었으면 마지막 답만, 질문 · 계획 카드의 답은 답한 차례대로 싣는다', () => {
    const got = cardAnswersAfter([said,
      ask(6, 'm1', { ...mockup, answer: 'deny', answeredAt: at(7), delivered: true }),
      ask(8, 'm2', { ...mockup, answer: 'allow', choice: 0, answeredAt: at(9), delivered: true }),
      ask(10, 'q', { questions: [], picked: { '어느 색?': '파랑' }, answer: 'allow', answeredAt: at(11) }),
      ask(12, 'p', { plan: '계획', answer: 'deny', note: '더 짧게', answeredAt: at(13) }),
    ], said)
    expect(got).toEqual(['시안 카드(new-a, new-b): A로 진행', '질문 카드: 어느 색? → 파랑', '계획 카드: 승인하지 않음 · 한 말: 더 짧게'])
  })

  it('지시보다 먼저 연 카드라도 지시 뒤에 답했으면 싣는다', () => {
    const items = [ask(1, 'q', { questions: [], picked: { 어디: '위' }, answer: 'allow', answeredAt: at(6) }), said]
    expect(cardAnswersAfter(items, said)).toEqual(['질문 카드: 어디 → 위'])
  })

  it('허락 카드 · 답 없이 닫힌 카드 · 답을 기다리는 카드 · 아직 가지 않은 시안의 답은 싣지 않는다', () => {
    expect(cardAnswersAfter([said,
      ask(6, 'bash', { answer: 'allow', answeredAt: at(6) }),
      ask(7, 'closed', { ...mockup, answer: 'deny', expired: true, delivered: true }),
      ask(8, 'open', { plan: '계획' }),
      ask(9, 'later', { ...mockup, answer: 'allow', choice: 0, answeredAt: at(9) }),
    ], said)).toEqual([])
  })
})

describe('앱이 다시 켜진 뒤 이어 가는 말', () => {
  let dir = ''
  let chats: AgentChats | undefined
  afterEach(() => { chats?.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('옛 「바꿔서 다시」 뒤에 승인한 시안이 함께 가고, 두 번 다시 켜져도 같다', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-card-answers-'))
    const prompts: string[] = []
    // 끝나지 않는 차례: 다시 켜질 때 늘 돌던 중이다
    const fake: AgentRunner = async function* (input) {
      prompts.push(input.prompt)
      yield { type: 'session', id: 's' }
      await new Promise<void>((r) => { input.signal.addEventListener('abort', () => r(), { once: true }) })
    }
    fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({
      id: 'c', rid: 'p', title: 'c', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'running', claims: [], created: at(0), updated: at(9), sessionId: 's',
      items: [user(5, '시안 카드에 답했습니다: 바꿔서 다시', { auto: true }), ask(8, 'new', { ...mockup, answer: 'allow', choice: 1, answeredAt: at(9), delivered: true })],
    }))
    for (let i = 0; i < 2; i++) {
      chats = new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
      expect(chats.resumeRestarted()).toBe(1)
      await vi.waitFor(() => expect(prompts).toHaveLength(i + 1))
      const p = prompts[i]!
      expect(p).toContain('멈춘 차례의 마지막 지시:\n> 시안 카드에 답했습니다: 바꿔서 다시')
      expect(p.indexOf('> - 시안 카드(new-a, new-b): B로 진행')).toBeGreaterThan(p.indexOf('바꿔서 다시'))
      chats.stopAll()
    }
  })
})
