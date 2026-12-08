// 아직 읽지 않은 지시 하나 거두기 (12/9 #928, agentChats.withdraw): 함께 실린 것만 남으면 지시째 빼고 그것을 되돌린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner } from './agentChats.js'
import { mockupAnswersIn } from './agentMockupAsk.js'
import { lineKeyOf } from './agentChatsWithdraw.js'

const at = '2026-12-09T10:00:00.000Z'
const LINE = '2026-12-09T10:05:00.000Z'
const OPINION = 'The user left a comment on a suggestion you made.\n\nRevise it.'
const fake: AgentRunner = async function* () { yield { type: 'result', ok: true } }

function setup(more: object) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-withdraw-'))
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ id: 'c', rid: 'p', title: 'c', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'stopped', claims: [], created: at, updated: at, ...more }))
  const chats = new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  return { chats, stored: () => (chats as unknown as { chats: Map<string, { pending?: { prompt: string }[]; items: ChatItem[]; carry?: string }> }).chats.get('c')! }
}
const mockup = { kind: 'ask', id: 'm1', at, tool: 'mockup', summary: 'm', mockup: { files: ['a.html'], options: [] }, answer: 'allow', delivered: true }
const answer = 'Your mockup card m1 '

describe('지시 거두기', () => {
  it('함께 실린 것이 시안 카드의 답뿐이면 지시째 빼고 그 답을 아직 가지 않은 것으로 되돌린다', () => {
    const { chats, stored } = setup({ items: [mockup, { kind: 'user', at: LINE, text: '의견', queued: true }] })
    // send가 싣는 꼴 그대로: [가지 않았던 답, 보낸 지시].join('\n\n')
    const [text] = mockupAnswersIn(stored() as never, answer)
    expect(text).toContain(answer)
    stored().pending = [{ prompt: `${text}\n\n${OPINION}` }]
    expect(chats.withdraw('c', OPINION, LINE, '거뒀습니다')).toBe(true)
    const c = stored()
    expect(c.pending).toEqual([])
    expect(c.items.find((x) => x.kind === 'ask')).toMatchObject({ delivered: false })
    expect(c.items.some((x) => x.kind === 'user')).toBe(false)
    expect(c.items.at(-1)).toMatchObject({ kind: 'text', text: '거뒀습니다' })
    expect(c.carry).toBeUndefined()
  })

  it('이어 온 대화의 맥락(carry)이 실렸으면 c.carry로 되돌린다', () => {
    const { chats, stored } = setup({ items: [{ kind: 'user', at: LINE, text: '의견', queued: true }], pending: [{ prompt: `Context from the other computer.\n\nKeep going.\n\n${OPINION}` }] })
    expect(chats.withdraw('c', OPINION, LINE, '거뒀습니다')).toBe(true)
    expect(stored().pending).toEqual([])
    // 맥락 안의 빈 줄은 그대로
    expect(stored().carry).toBe('Context from the other computer.\n\nKeep going.')
  })

  it('다른 지시와 합쳐진 줄 선 차례에서는 자른 자리의 빈 줄만 줄이고 남은 말은 그대로 둔다', () => {
    const { chats, stored } = setup({ state: 'queued', items: [{ kind: 'user', at, text: '앞 말' }, { kind: 'user', at: LINE, text: '의견' }], turn: { prompt: `First line.\n\n\n\nStill first.\n\n${OPINION}\n\nAfter.` } })
    expect(chats.withdraw('c', OPINION, LINE, '거뒀습니다')).toBe(true)
    const c = stored() as unknown as { turn?: { prompt: string } }
    expect(c.turn?.prompt).toBe('First line.\n\n\n\nStill first.\n\nAfter.')
  })

  it('같은 밀리초에 들어온 앞 지시가 있어도 그 의견 줄만 지운다 (줄은 시각과 글로 찾는다)', () => {
    const before = { kind: 'user', at: LINE, text: '쥐기' }, mine = { kind: 'user', at: LINE, text: '의견', queued: true }
    const { chats, stored } = setup({ items: [before, mine], pending: [{ prompt: OPINION }] })
    expect(chats.messageState('c', OPINION, lineKeyOf(mine))).toBe('waiting')
    expect(chats.withdraw('c', OPINION, lineKeyOf(mine), '거뒀습니다')).toBe(true)
    expect(stored().items.filter((x) => x.kind === 'user').map((x) => x.kind === 'user' && x.text)).toEqual(['쥐기'])
    expect(chats.messageState('c', OPINION, lineKeyOf(mine))).toBe('removed')
  })
})
