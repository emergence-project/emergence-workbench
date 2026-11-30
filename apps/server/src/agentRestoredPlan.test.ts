// 다시 켠 뒤 남은 계획 카드 (11/30): 중앙에게도 「계획 기다림 (사용자)」로 보이고, 중앙이 보낸 말로 연 다른 차례가 끝나도 닫히지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { digestOf } from './agentCentralDigest.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'

type Ask = Extract<ChatItem, { kind: 'ask' }>

describe('다시 켠 뒤 남은 계획 카드', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  let chats: CentralChats | undefined
  // [plan] = 계획 승인을 묻는다 (계획 모드), [rm] = 지우기 허락을 묻는다, 그 밖에는 받은 말을 적고 끝낸다
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[plan]')) {
      const d = await input.canUseTool('ExitPlanMode', { plan: '1. 2절 다듬기' })
      if (input.signal.aborted) return
      yield { type: 'text', text: d.allow ? 'planned' : 'revise' }
    } else if (input.prompt.includes('[rm]')) {
      const d = await input.canUseTool('Bash', { command: 'rm out.txt' })
      if (input.signal.aborted) return
      yield { type: 'text', text: d.allow ? 'removed' : 'kept' }
    } else yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}` }
    yield { type: 'result', ok: true }
  }
  const open = (dir: string) => {
    const c = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
    c.wakeMs = 60_000
    c.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    return c
  }
  /** 하위 대화가 카드(task로 고름)를 띄운 채 앱을 닫았다가 다시 연다 */
  const restartWith = async (task: '[plan]' | '[rm]') => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-restored-plan-'))
    dirs.push(dir)
    const first = open(dir)
    const c = first.talk('시작')
    await vi.waitFor(() => expect(first.get(c.id).state).toBe('idle'))
    const kid = await first.openKid({ role: 'project', project: 'chiral', title: '계획', task: '먼저 읽기' })
    await vi.waitFor(() => expect(first.get(kid.id).state).toBe('idle'))
    if (task === '[plan]') first.settings(kid.id, { mode: 'plan' })
    first.sendKid(kid.id, task)
    await vi.waitFor(() => expect(first.get(kid.id).state).toBe('waiting'))
    first.stopAll()
    await vi.waitFor(() => expect(first.get(kid.id).state).not.toBe('waiting'))
    await new Promise((ok) => setTimeout(ok, 50))
    chats = open(dir)
    const card = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    return { chats, kid: kid.id, card }
  }
  const board = (id: string) => chats!.centralState().kids.find((k) => k.id === id)
  const askOf = (id: string, ask: string) => chats!.get(id).items.find((i): i is Ask => i.kind === 'ask' && i.id === ask)!

  afterEach(async () => {
    chats?.stopAll(); chats = undefined
    await new Promise((r) => setTimeout(r, 50))
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
    seen.length = 0
  })

  it('중앙의 작업 현황과 요약에 「계획 기다림」과 카드 id가 보인다 (예전: 「멈춤」, id 없음)', async () => {
    const { chats, kid, card } = await restartWith('[plan]')
    expect(chats.get(kid).state).toBe('stopped')
    expect(card).toMatchObject({ plan: '1. 2절 다듬기', restored: { at: expect.any(String) } })
    expect(card.answer).toBeUndefined()
    expect(chats.list().find((x) => x.id === kid)?.wait).toBe('plan')
    expect(board(kid)).toMatchObject({ state: 'stopped', wait: 'plan', ask: { id: card.id } })
    const digest = digestOf(chats.centralState().kids)
    expect(digest).toContain(`waiting for plan approval (ask ${card.id}, the user answers it`)
    expect(digest).not.toMatch(/"계획" · stopped/)
    // 보관하면 기다림이 아니다
    chats.archive(kid, true)
    expect(board(kid)?.wait).toBeUndefined()
  })

  it('다시 켠 뒤 남은 크리티컬 허락 카드도 「멈춤」이 아니라 허락 기다림 (크리티컬)', async () => {
    const { kid, card } = await restartWith('[rm]')
    expect(board(kid)).toMatchObject({ state: 'stopped', wait: 'ask', ask: { id: card.id, critical: expect.any(String) } })
  })

  it('중앙이 chat_send로 연 차례가 끝나도 계획 카드는 닫히지 않고, 사용자가 답하면 같은 세션이 이어 간다', async () => {
    const { chats, kid, card } = await restartWith('[plan]')
    chats.sendKid(kid, '이어서 해 줘')
    // 도는 동안은 옛 카드에 답하지 않는다 (새 카드에 답하라고)
    await vi.waitFor(() => expect(chats.get(kid).state).toBe('idle'))
    expect(askOf(kid, card.id).answer).toBeUndefined()
    expect(askOf(kid, card.id).expired).toBeUndefined()
    expect(chats.list().find((x) => x.id === kid)?.wait).toBe('plan')
    expect(board(kid)).toMatchObject({ state: 'idle', wait: 'plan', ask: { id: card.id } })
    // 사용자만 답한다
    expect(() => chats.answerKid({ id: kid, ask: card.id, answer: 'allow' })).toThrow(/계획 카드는 사용자만|Only the user answers a plan card/)
    const before = seen.length
    chats.answer(kid, card.id, 'allow', { mode: 'edit' })
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(before))
    expect(seen.at(-1)!.prompt).toContain('The user has now approved the plan')
    await vi.waitFor(() => expect(chats.get(kid).state).toBe('idle'))
    expect(askOf(kid, card.id)).toMatchObject({ answer: 'allow', mode: 'edit' })
    expect(askOf(kid, card.id).expired).toBeUndefined()
    expect(board(kid)?.wait).toBeUndefined()
  })

  it('다른 차례가 계획을 새로 물었으면 그 카드가 대신하고, 옛 카드는 그 차례가 끝날 때 닫힌다', async () => {
    const { chats, kid, card } = await restartWith('[plan]')
    chats.sendKid(kid, '[plan]')
    await vi.waitFor(() => expect(chats.get(kid).state).toBe('waiting'))
    const fresh = chats.get(kid).items.filter((i): i is Ask => i.kind === 'ask' && i.plan !== undefined).at(-1)!
    expect(fresh.id).not.toBe(card.id)
    expect(board(kid)).toMatchObject({ wait: 'plan', ask: { id: fresh.id } })
    chats.answer(kid, fresh.id, 'allow', { mode: 'edit' })
    await vi.waitFor(() => expect(chats.get(kid).state).toBe('idle'))
    expect(askOf(kid, card.id)).toMatchObject({ answer: 'deny', expired: true })
    expect(board(kid)?.wait).toBeUndefined()
  })

  it('다시 켠 뒤 남은 허락 카드는 전처럼 다른 차례가 끝나면 닫힌다 (에이전트가 필요하면 다시 묻는다)', async () => {
    const { chats, kid, card } = await restartWith('[rm]')
    chats.send(kid, { text: '그건 두고 이어서' })
    await vi.waitFor(() => expect(chats.get(kid).state).toBe('idle'))
    expect(askOf(kid, card.id)).toMatchObject({ answer: 'deny', expired: true })
    expect(board(kid)?.wait).toBeUndefined()
  })
})
