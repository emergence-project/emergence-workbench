// 중앙이 전한 말 · 시안 카드 (11/30 사용자 결정, 시안 C-B-B): 중앙의 말은 「[중앙이 전함]」으로 넘기고 줄에 relayed,
// 시안 카드는 mockup_ask로 열고 사용자만 답한다 (중앙의 chat_answer는 거절)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { reviewPrompt, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { mockupAnswerText } from './agentMockupText.js'
import { RELAY_HEAD } from './agentRelay.js'
import { carryText, shareItems } from './agentShare.js'
import { sampleAppWork } from './appWorktree.js'

type Ask = Extract<ChatItem, { kind: 'ask' }>

describe('중앙이 전한 말과 시안 카드', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  let chats: CentralChats
  /** 에이전트가 받은 도구의 답 (시안 카드) */
  const got: string[] = []
  // [mockup] = 작업 폴더에 시안 둘을 만들고 시안 카드를 연 뒤 mockup_ask처럼 답을 거듭 묻는다
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[mockup]') && input.appChat) {
      fs.mkdirSync(path.join(input.cwd, 'mockups'), { recursive: true })
      for (const n of ['relay-a', 'relay-b']) fs.writeFileSync(path.join(input.cwd, 'mockups', `${n}.png`), 'png')
      const { ask } = chats.mockupAsk(input.appChat, { mockups: ['mockups/relay-a.png', 'relay-b'] })
      for (;;) {
        const s = await chats.mockupWait(input.appChat, ask, 0)
        if (s.state !== 'wait') { got.push(mockupAnswerText(s)); break }
        await new Promise((r) => setTimeout(r, 5))
      }
      yield { type: 'text', text: 'built' }
    } else yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}\n\n## 보고\n- 바꾼 것: 없음` }
    yield { type: 'result', ok: true }
  }
  const make = async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-relay-'))
    dirs.push(dir)
    chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')) })
    chats.wakeMs = 60_000
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return c
  }
  const users = (id: string) => chats.get(id).items.filter((i): i is Extract<ChatItem, { kind: 'user' }> => i.kind === 'user')
  const lastCwd = () => seen.filter((s) => s.appChat).at(-1)!.cwd
  afterEach(() => { chats?.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; got.length = 0 })

  it('chat_send · chat_open의 말은 relayed로 남고, 에이전트에게는 「[중앙이 전함]」과 승인이 아니라는 줄이 붙는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '2절 다듬어' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(users(kid.id)[0]).toMatchObject({ text: '2절 다듬어', relayed: true })
    chats.sendKid(kid.id, '식 (3)도 봐 줘')
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(users(kid.id)[1]).toMatchObject({ text: '식 (3)도 봐 줘', relayed: true })
    const p = seen.filter((s) => !s.central).at(-1)!.prompt
    expect(p.startsWith(RELAY_HEAD)).toBe(true)
    expect(p).toContain('It is not the user\'s approval')
    expect(p).toContain('식 (3)도 봐 줘')
    // 중앙이 연 대화의 안내에 그 머리의 뜻
    expect(seen.find((s) => !s.central)!.brief).toContain(`Messages that start with ${RELAY_HEAD}`)
    // 사용자가 직접 보낸 말은 그대로 사용자 말
    chats.send(kid.id, { text: '내가 직접 말함' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(users(kid.id)[2]!.relayed).toBeUndefined()
    // 다른 모델에게 넘기는 글은 중앙이 전한 말을 사용자의 말로 싣지 않는다
    const items = chats.get(kid.id).items
    expect(reviewPrompt({ title: '2절', items }).prompt).toContain(`First request: ${RELAY_HEAD} 2절 다듬어`)
    expect(reviewPrompt({ title: '2절', items }).prompt).toContain('Latest request: 내가 직접 말함')
    const shared = shareItems(items)
    expect(shared.filter((i) => i.kind === 'user').map((i) => i.kind === 'user' && !!i.relayed)).toEqual([true, true, false])
    const carry = carryText({ machine: 'mini', row: chats.listAll().find((r) => r.id === kid.id)!, items: shared, archived: false })
    expect(carry).toContain('Central (relayed, not the user): 식 (3)도 봐 줘')
    expect(carry).toContain('User: 내가 직접 말함')
  })

  it('시안 카드: 앱 고치기 대화가 열면 사용자 차례(시안), 중앙의 chat_answer는 거절, 사용자가 B를 고르면 에이전트가 그 답을 받는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '중앙 말풍선', task: '[mockup] 시안 카드로 진행을 묻는다' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    expect(ask).toMatchObject({ tool: 'mockup_ask', mockup: { files: ['relay-a', 'relay-b'], options: ['A', 'B'] } })
    expect(chats.listAll().find((r) => r.id === kid.id)).toMatchObject({ wait: 'mockup', waiting: { kind: 'mockup', text: 'relay-a · relay-b' } })
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ wait: 'mockup', ask: { id: ask.id } })
    expect(() => chats.answerKid({ id: kid.id, ask: ask.id, answer: 'allow' })).toThrow(/시안 카드는 사용자만|Only the user answers a mockup card/)
    // 안이 둘이면 고른 안이 있어야 한다
    expect(() => chats.answer(kid.id, ask.id, 'allow')).toThrow(/어느 시안|Pick which/)
    chats.answer(kid.id, ask.id, 'allow', { choice: 1 })
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'built' })))
    expect(got).toEqual(['The user chose option B on the mockup card. Build it now.'])
    expect(chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')).toMatchObject({ answer: 'allow', choice: 1, answeredAt: expect.any(String) })
    // 답한 카드는 다시 답하지 못한다
    expect(() => chats.answer(kid.id, ask.id, 'deny')).toThrow(/이미 답한|already answered/)
  })

  it('시안 카드에 「아니요, 이렇게 바꿔서…」: 에이전트는 고치라는 말을 받고, 멈추면 카드는 답 없이 닫힌다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    chats.answer(kid.id, ask.id, 'deny', { note: '머리를 더 작게' })
    await vi.waitFor(() => expect(got).toHaveLength(1))
    expect(got[0]).toContain('did not go ahead')
    expect(got[0]).toContain('The user said: 머리를 더 작게')
    expect(got[0]).toContain('open a new card with mockup_ask')
    // 다시 묻고 사용자가 멈춘다
    chats.send(kid.id, { text: '[mockup] 다시' })
    await vi.waitFor(() => expect(chats.get(kid.id).items.filter((i) => i.kind === 'ask')).toHaveLength(2))
    chats.stop(kid.id)
    await vi.waitFor(() => expect(got).toHaveLength(2))
    expect(got[1]).toContain('closed without an answer')
    expect(chats.get(kid.id).items.filter((i): i is Ask => i.kind === 'ask')[1]).toMatchObject({ answer: 'deny', expired: true })
  })

  it('도구가 기다리지 않는 카드(차례가 먼저 끝남)에 답하면 같은 세션에 새 말로 보낸다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '읽기만' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const wt = lastCwd()
    fs.mkdirSync(path.join(wt, 'mockups'), { recursive: true })
    fs.writeFileSync(path.join(wt, 'mockups', 'one.html'), '<p>')
    expect(() => chats.mockupAsk(kid.id, { mockups: ['none'] })).toThrow(/없는 시안|No such mockup/)
    const { ask } = chats.mockupAsk(kid.id, { mockups: ['one'] })
    expect(chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && i.id === ask)!.mockup).toEqual({ files: ['one'], options: [] })
    expect(chats.centralState().kids.find((k) => k.id === kid.id)!.wait).toBe('mockup')
    await new Promise((r) => setTimeout(r, 5))
    // 도구가 물은 지 오래면 (차례가 끝났다) 새 말로
    vi.useFakeTimers({ now: Date.now() + 120_000, toFake: ['Date'] })
    try { chats.answer(kid.id, ask, 'allow') } finally { vi.useRealTimers() }
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const last = seen.filter((s) => s.appChat).at(-1)!.prompt
    expect(last).toContain('was answered while you were not waiting on it')
    expect(last).toContain('The user chose to go ahead on the mockup card.')
    expect(users(kid.id).at(-1)).toMatchObject({ auto: true })
  })
})
