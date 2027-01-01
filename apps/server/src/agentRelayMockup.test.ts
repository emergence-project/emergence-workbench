// 중앙이 전한 말 · 시안 카드 (11/30 사용자 결정, 시안 C-B-B): 중앙의 말은 「[중앙이 전함]」으로 넘기고 줄에 relayed,
// 시안 카드는 mockup_ask로 열고 사용자만 답한다 (중앙의 chat_answer는 거절)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { reviewPrompt, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { mockupAnswerText } from './agentMockupText.js'
import { limitLeft, mockupTiming } from './agentMockupAsk.js'
import { RELAY_HEAD } from './agentRelay.js'
import { carryText, relayedFromShare, shareItems } from './agentShare.js'
import { sampleAppWork } from './appWorktree.js'

type Ask = Extract<ChatItem, { kind: 'ask' }>

describe('중앙이 전한 말과 시안 카드', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  let chats: CentralChats
  /** 에이전트가 받은 도구의 답 (시안 카드) */
  const got: string[] = []
  /** [mockup-hold] · [two]가 기다리다 끝나게 하는 것 */
  let release: (() => void) | undefined
  /** 열어 둔 세션이 inbox로 받은 지시 ([mockup-esc]) */
  const inboxPrompts: string[] = []
  /** 거절된 도구 호출에 에이전트가 받은 글 */
  const messages: string[] = []
  const files = (cwd: string) => {
    fs.mkdirSync(path.join(cwd, 'mockups'), { recursive: true })
    for (const n of ['relay-a', 'relay-b']) fs.writeFileSync(path.join(cwd, 'mockups', `${n}.png`), 'png')
    fs.writeFileSync(path.join(cwd, 'mockups', 'style-only.css'), 'p{}')
  }
  // [mockup] = 작업 폴더에 시안 둘을 만들고 시안 카드를 연 뒤 mockup_ask처럼 답을 거듭 묻는다
  // [mockup-end] = 카드를 열고 기다리지 않고 차례를 끝낸다, [mockup-hold] = 카드를 열고 묻지 않은 채 release까지 일하는 중
  // [two] = 카드를 연 채 모르는 도구의 허락도 묻는다 (카드 둘)
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    const mark = /\[(mockup|mockup-end|mockup-hold|mockup-esc|two)\]/.exec(input.prompt)?.[1]
    if (mark === 'mockup-esc' && input.appChat) {
      // 실제 실행기처럼 멈춤 = 하던 차례만 끊기: 세션은 열린 채 다음 지시를 inbox에서 받는다
      let cut!: () => void
      const cutP = new Promise<void>((r) => { cut = r })
      input.control?.({ interrupt: async () => { cut(); return true } })
      files(input.cwd)
      chats.mockupAsk(input.appChat, { mockups: ['relay-a', 'relay-b'] })
      await Promise.race([cutP, new Promise<void>((r) => input.signal.addEventListener('abort', () => r(), { once: true }))])
      if (input.signal.aborted) return
      yield { type: 'result', ok: false }
      for await (const x of input.inbox!) {
        inboxPrompts.push(x.prompt)
        yield { type: 'text', text: '이어서 했습니다\n\n## 보고\n- 바꾼 것: 없음' }
        yield { type: 'result', ok: true }
      }
      return
    }
    if (mark && input.appChat) {
      files(input.cwd)
      const { ask } = chats.mockupAsk(input.appChat, { mockups: ['mockups/relay-a.png', 'relay-b'] })
      if (mark === 'mockup') {
        for (;;) {
          const s = await chats.mockupWait(input.appChat, ask, 0)
          if (s.state !== 'wait') { got.push(mockupAnswerText(s)); break }
          await new Promise((r) => setTimeout(r, 5))
        }
        yield { type: 'text', text: 'built' }
      } else if (mark === 'two') {
        const d = await input.canUseTool('Mystery', { what: 'x' })
        if (!d.allow) messages.push(d.message)
        yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
        await new Promise<void>((r) => { release = r })
      } else if (mark === 'mockup-hold') await new Promise<void>((r) => { release = r; input.signal.addEventListener('abort', () => r(), { once: true }) })
      if (input.signal.aborted) return // 멈춤: Claude Code처럼 결과 없이 끝난다
      if (mark !== 'mockup') yield { type: 'text', text: '시안 카드를 열었습니다' }
    } else yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}\n\n## 보고\n- 바꾼 것: 없음` }
    yield { type: 'result', ok: true }
  }
  let settings: AgentSettings = { ...DEFAULT_AGENT_SETTINGS }
  const make = async (wakeMs = 60_000, limit = 5) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-relay-'))
    dirs.push(dir)
    chats = new CentralChats({ dir, runner: fake, limit, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => settings })
    chats.wakeMs = wakeMs
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return c
  }
  const users = (id: string) => chats.get(id).items.filter((i): i is Extract<ChatItem, { kind: 'user' }> => i.kind === 'user')
  const centralPrompts = () => seen.filter((x) => x.central).map((x) => x.prompt)
  const cardLines = (id: string) => users(id).filter((u) => u.auto && u.text.startsWith('시안 카드에 답했습니다'))
  afterEach(async () => { release?.(); release = undefined; chats?.stopAll(); await new Promise((r) => setTimeout(r, 50)); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; got.length = 0; messages.length = 0; inboxPrompts.length = 0; settings = { ...DEFAULT_AGENT_SETTINGS }; mockupTiming.deliverMs = 15_000 })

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
    // 검토는 어느 주제에나 맡긴다: 물리나 수학만 가리키지 않는다 (명세 171 C8)
    expect(reviewPrompt({ agent: 'claude-code', title: '2절', items }).prompt).not.toMatch(/physics|math/i)
    expect(reviewPrompt({ agent: 'claude-code', title: '2절', items }).prompt).toContain(`First request: ${RELAY_HEAD} 2절 다듬어`)
    expect(reviewPrompt({ agent: 'claude-code', title: '2절', items }).prompt).toContain('Latest request: 내가 직접 말함')
    // 다른 컴퓨터로 올릴 때는 새 칸 없이 글 머리로 (옛 버전의 strict ChatItem이 줄을 버리지 않게), 새 버전은 읽으며 되돌린다
    const shared = shareItems(items)
    const sharedUsers = shared.filter((i): i is Extract<ChatItem, { kind: 'user' }> => i.kind === 'user')
    expect(sharedUsers.map((u) => [u.text, u.relayed])).toEqual([[`${RELAY_HEAD} 2절 다듬어`, undefined], [`${RELAY_HEAD} 식 (3)도 봐 줘`, undefined], ['내가 직접 말함', undefined]])
    const oldUser = z.object({ kind: z.literal('user'), at: z.string(), text: z.string(), attach: z.array(z.unknown()).optional() }).strict()
    for (const u of sharedUsers) expect(oldUser.safeParse(u).success).toBe(true)
    const back = shared.map(relayedFromShare)
    expect(back.filter((i) => i.kind === 'user').map((i) => i.kind === 'user' && [i.text, !!i.relayed])).toEqual([['2절 다듬어', true], ['식 (3)도 봐 줘', true], ['내가 직접 말함', false]])
    const carry = carryText({ machine: 'mini', row: chats.listAll().find((r) => r.id === kid.id)!, items: back, archived: false })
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

  it('카드를 남기고 끝난 차례: 보고를 부탁하지 않고 중앙을 「시안 기다림」으로 깨우며, 답은 바로 새 말로 한 번만 간다', async () => {
    const c = await make(5)
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-end]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const ask = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(`waits for the user's mockup choice: ask ${ask.id}`))).toBe(true))
    expect(users(kid.id).some((u) => u.nudge)).toBe(false)
    expect(centralPrompts().some((p) => p.includes('ended its turn ('))).toBe(false)
    expect(chats.get(c.id).items).toContainEqual(expect.objectContaining({ kind: 'user', auto: true, text: expect.stringContaining('시안 기다림 (사용자)') }))
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ wait: 'mockup', ask: { id: ask.id } })
    // css만 있는 이름은 시안이 아니다
    expect(() => chats.mockupAsk(kid.id, { mockups: ['style-only'] })).toThrow(/그림이나 html이 없는|No picture or html/)
    chats.answer(kid.id, ask.id, 'allow', { choice: 0 })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const last = seen.filter((x) => x.appChat).at(-1)!.prompt
    expect(last).toContain('was answered while you were not waiting on it')
    expect(last).toContain('The user chose option A on the mockup card.')
    expect(cardLines(kid.id)).toHaveLength(1)
    // 늦게 온 물음은 이미 간 답을 다시 주지 않는다
    expect(await chats.mockupWait(kid.id, ask.id, 0)).toEqual({ state: 'sent' })
  })

  it('도는 차례에서 도구가 읽지 않으면 짧게 기다린 뒤 새 말로 한 번 보내고, 도구가 읽으면 보내지 않는다', async () => {
    mockupTiming.deliverMs = 40
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    chats.answer(kid.id, ask.id, 'deny', { note: '더 작게' })
    expect(chats.get(kid.id).state).toBe('running')
    expect(cardLines(kid.id)).toHaveLength(0)
    await vi.waitFor(() => expect(cardLines(kid.id)).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 80))
    expect(cardLines(kid.id)).toHaveLength(1)
    expect(await chats.mockupWait(kid.id, ask.id, 0)).toEqual({ state: 'sent' })
    release?.()
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    // 도구가 읽은 답은 새 말로 다시 가지 않는다
    const kid2 = await chats.openKid({ role: 'app', title: '시안 2', task: '[mockup]' })
    await vi.waitFor(() => expect(chats.get(kid2.id).state).toBe('waiting'))
    const ask2 = chats.get(kid2.id).items.find((i): i is Ask => i.kind === 'ask')!
    chats.answer(kid2.id, ask2.id, 'allow', { choice: 1 })
    await vi.waitFor(() => expect(got).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 100))
    expect(cardLines(kid2.id)).toHaveLength(0)
    expect(chats.get(kid2.id).items.find((i): i is Ask => i.kind === 'ask')).toMatchObject({ delivered: true })
  })

  it('에이전트가 닫혀도(설정을 바꿔 새 세션) 시안 카드는 남고, 피드백 대화의 한 차례 한도는 카드를 기다리는 동안 멈추지 않는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-end]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const ask = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask')!
    chats.settings(kid.id, { model: 'sonnet' })
    chats.send(kid.id, { text: '이어서' })
    await vi.waitFor(() => expect(seen.filter((x) => x.appChat).length).toBe(2))
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && i.id === ask.id)!.answer).toBeUndefined()
    expect(chats.listAll().find((r) => r.id === kid.id)!.wait).toBe('mockup')
    // 피드백 대화: 한도 0.002분(약 0.1초)을 몇 번 넘겨도 카드를 기다리는 동안은 멈추지 않는다
    settings = { ...DEFAULT_AGENT_SETTINGS, minutes: 0.002 }
    const fb = chats.create({ rid: '_app', text: '[mockup-hold]', title: '피드백', mode: 'auto' }, { feedback: '2026-11-30#1' })
    await vi.waitFor(() => expect(chats.get(fb.id).state).toBe('waiting'))
    await new Promise((r) => setTimeout(r, 400))
    expect(chats.get(fb.id).state).toBe('waiting')
    const fa = chats.get(fb.id).items.find((i): i is Ask => i.kind === 'ask')!
    expect(fa.answer).toBeUndefined()
    expect(chats.get(fb.id).items.some((i) => i.kind === 'error')).toBe(false)
    release?.()
    await vi.waitFor(() => expect(chats.get(fb.id).state).toBe('idle'))
    chats.answer(fb.id, fa.id, 'allow', { choice: 0 })
    await vi.waitFor(() => expect(cardLines(fb.id)).toHaveLength(1))
  })

  it('카드 둘: 허락 카드에 답해 다시 돌아도 시안 카드가 열려 있으면 사용자 차례(시안)이다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '둘', task: '[two]' })
    await vi.waitFor(() => expect(chats.get(kid.id).items.filter((i) => i.kind === 'ask')).toHaveLength(2))
    const perm = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && !i.mockup)!
    const mock = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && !!i.mockup)!
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ wait: 'ask', ask: { id: perm.id } })
    chats.answer(kid.id, perm.id, 'allow')
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(chats.get(kid.id).state).toBe('running')
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ wait: 'mockup', ask: { id: mock.id } })
    expect(chats.listAll().find((r) => r.id === kid.id)).toMatchObject({ wait: 'mockup', waiting: { kind: 'mockup' } })
  })

  it('앱이 다시 켜질 때 줄 선 채 남은 마지막 지시가 중앙이 전한 말이면 「[중앙이 전함]」 머리 그대로 다시 읽는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '2절 다듬어' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    chats.stopAll()
    const dir = dirs.at(-1)!
    const file = path.join(dir, `${kid.id}.json`)
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    raw.state = 'queued'
    delete raw.turn
    raw.items.push({ kind: 'user', at: new Date().toISOString(), text: '식 (3)도', relayed: true })
    fs.writeFileSync(file, JSON.stringify(raw))
    const before = seen.length
    chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')) })
    chats.wakeMs = 60_000
    expect(chats.resumeRestarted()).toBe(1)
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(before))
    expect(seen.at(-1)!.prompt).toContain(`${RELAY_HEAD} The central conversation sends this message`)
    expect(seen.at(-1)!.prompt).toContain('식 (3)도')
  })

  it('중앙이 대신 거절한 허락은 에이전트에게 「중앙」의 말로 간다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '둘', task: '[two]' })
    await vi.waitFor(() => expect(chats.get(kid.id).items.filter((i) => i.kind === 'ask')).toHaveLength(2))
    const perm = chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && !i.mockup)!
    chats.answerKid({ id: kid.id, ask: perm.id, answer: 'deny', note: '그 도구 말고 Read로' })
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'declined' })))
    expect(chats.get(kid.id).items.find((i): i is Ask => i.kind === 'ask' && i.id === perm.id)).toMatchObject({ by: 'central', note: '그 도구 말고 Read로' })
    expect(messages.at(-1)).toBe('The central conversation declined this and said what to do instead: 그 도구 말고 Read로')
  })

  // ---------- 두 번째 검토 (b85141af) ----------
  const card = (id: string, n = 0) => chats.get(id).items.filter((i): i is Ask => i.kind === 'ask' && !!i.mockup)[n]!
  const appPrompts = () => seen.filter((x) => x.appChat).map((x) => x.prompt)
  const tokens = (id: string) => appPrompts().filter((p) => p.includes(`Your mockup card ${id} `)).length

  it('멈추면 기다리던 새 말 보내기를 거두고, 답은 다음 차례가 한 번 읽는다. 보관한 대화에도 보내지 않는다', async () => {
    mockupTiming.deliverMs = 40
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 0 })
    chats.stop(kid.id)
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('stopped'))
    await new Promise((r) => setTimeout(r, 120))
    expect(cardLines(kid.id)).toHaveLength(0)
    expect(card(kid.id).delivered).toBeFalsy()
    chats.send(kid.id, { text: '이어서 해 줘' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(tokens(a.id)).toBe(1)
    expect(card(kid.id).delivered).toBe(true)
    // 보관: 답한 뒤 차례가 끝나고 보관하면 새 말을 보내지 않는다
    mockupTiming.deliverMs = 300
    const k2 = await chats.openKid({ role: 'app', title: '시안 2', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(k2.id).state).toBe('waiting'))
    chats.answer(k2.id, card(k2.id).id, 'allow', { choice: 1 })
    release?.()
    await vi.waitFor(() => expect(chats.get(k2.id).state).toBe('idle'))
    chats.archive(k2.id, true)
    const before = seen.length
    await new Promise((r) => setTimeout(r, 400))
    expect(seen.length).toBe(before)
    expect(cardLines(k2.id)).toHaveLength(0)
  })

  it('피드백 대화의 한도: 시안 카드를 기다린 시간은 세지 않는다 (5분에 열고 29분에 답하면 30분에 멈추지 않는다)', () => {
    const t0 = Date.parse('2026-11-30T10:00:00Z'), min = 60_000
    const at = (m: number) => new Date(t0 + m * min).toISOString()
    const items: ChatItem[] = [{ kind: 'ask', at: at(5), id: 'm', tool: 'mockup_ask', summary: '시안', mockup: { files: ['a'], options: [] }, answer: 'allow', answeredAt: at(29) }]
    expect(limitLeft(items, t0, t0 + 30 * min, 30 * min)).toBe(24 * min)
    expect(limitLeft(items, t0, t0 + 54 * min, 30 * min)).toBe(0)
    expect(limitLeft([], t0, t0 + 30 * min, 30 * min)).toBe(0)
    // 열린 카드면 다시 잰다
    expect(limitLeft([{ ...items[0]!, answer: undefined, answeredAt: undefined } as ChatItem], t0, t0 + 31 * min, 30 * min)).toBe('wait')
    // 차례가 시작하기 전에 연 카드는 시작한 때부터만
    expect(limitLeft(items, t0 + 10 * min, t0 + 30 * min, 30 * min)).toBe(30 * min - (20 - 19) * min)
  })

  it('줄 선 차례에 실린 답은 그 차례를 멈추면 되돌려 다음 차례가 읽는다', async () => {
    await make(60_000, 1)
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 0 })
    chats.stop(kid.id) // 답은 가지 않은 채 남는다
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('stopped'))
    const busy = await chats.openKid({ role: 'app', title: '바쁨', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(busy.id).state).toBe('waiting'))
    chats.send(kid.id, { text: '이어서' })
    expect(chats.get(kid.id).state).toBe('queued')
    expect(card(kid.id).delivered).toBe(true) // 줄 선 차례에 실렸다
    chats.stop(kid.id)
    expect(card(kid.id).delivered).toBe(false)
    chats.stop(busy.id)
    await vi.waitFor(() => expect(chats.get(busy.id).state).toBe('stopped'))
    chats.send(kid.id, { text: '다시 이어서' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(tokens(a.id)).toBe(1)
  })

  it('도구가 읽은 답(delivered)은 곧 파일에 적혀, 다시 켠 뒤에 두 번 가지 않는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 1 })
    await vi.waitFor(() => expect(got).toHaveLength(1))
    const file = path.join(dirs.at(-1)!, `${kid.id}.json`)
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')).items.find((i: { id?: string }) => i.id === a.id)
    expect(saved).toMatchObject({ answer: 'allow', delivered: true })
  })

  it('다른 컴퓨터로: 사용자가 쓴 글이 마침 「[중앙이 전함] 」으로 시작해도 받는 쪽에서 중앙의 말이 되지 않는다', () => {
    const at = '2026-11-30T10:00:00Z'
    const mine: ChatItem = { kind: 'user', at, text: `${RELAY_HEAD} 이건 제가 쓴 글` }
    const mark: ChatItem = { kind: 'user', at, text: '⁠표시 글자로 시작' }
    const relayed: ChatItem = { kind: 'user', at, text: '중앙의 말', relayed: true }
    const shared = shareItems([mine, mark, relayed])
    const old = z.object({ kind: z.literal('user'), at: z.string(), text: z.string() }).strict()
    for (const u of shared) expect(old.safeParse(u).success).toBe(true)
    // 옛 버전에는 글이 그대로 보인다 (앞의 표시 글자는 보이지 않는다)
    expect(shared.map((u) => u.kind === 'user' && u.text.replace(/⁠/g, ''))).toEqual([`${RELAY_HEAD} 이건 제가 쓴 글`, '표시 글자로 시작', `${RELAY_HEAD} 중앙의 말`])
    const back = shared.map(relayedFromShare)
    expect(back).toEqual([mine, mark, relayed])
  })

  it('앱이 닫히는 중이면 도구에 closing을 돌려주어 다시 묻지 않게 한다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-end]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const a = card(kid.id)
    chats.stopAll()
    expect(await chats.mockupWait(kid.id, a.id, 50)).toEqual({ state: 'closing' })
    expect(mockupAnswerText({ state: 'closing' })).toContain('do not ask again')
  })

  it('쉬는 대화의 카드는 할 말 없는 「아니요」나 멈춤으로 닫고, 차례를 열지 않는다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-end]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const before = seen.length
    chats.answer(kid.id, card(kid.id).id, 'deny')
    expect(card(kid.id)).toMatchObject({ answer: 'deny', delivered: true })
    expect(chats.get(kid.id).state).toBe('idle')
    expect(chats.listAll().find((r) => r.id === kid.id)!.wait).toBeUndefined()
    // 다시 연 카드는 멈춤으로 닫는다
    chats.mockupAsk(kid.id, { mockups: ['relay-a'] })
    expect(chats.listAll().find((r) => r.id === kid.id)!.wait).toBe('mockup')
    chats.stop(kid.id)
    expect(card(kid.id, 1)).toMatchObject({ answer: 'deny', expired: true })
    expect(chats.listAll().find((r) => r.id === kid.id)!.wait).toBeUndefined()
    await new Promise((r) => setTimeout(r, 30))
    expect(seen.length).toBe(before)
  })

  it('명령(/compact)으로 여는 차례에는 답을 앞에 붙이지 않고, 따로 새 말로 보낸다', async () => {
    mockupTiming.deliverMs = 40
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-hold]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 0 })
    chats.stop(kid.id)
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('stopped'))
    chats.send(kid.id, { text: '/compact' })
    await vi.waitFor(() => expect(appPrompts().some((p) => p.trim() === '/compact')).toBe(true))
    await vi.waitFor(() => expect(tokens(a.id)).toBe(1))
    expect(cardLines(kid.id)).toHaveLength(1)
  })

  it('멈춤이 세션을 열어 둔 채 차례만 끊어도(실제 실행기), 거둔 답은 다음 지시와 함께 열린 세션으로 한 번 가고 곧 저장된다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-esc]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 0 }) // 「A로 진행」, 도구는 묻지 않는 중
    chats.stop(kid.id) // 15초 안에 멈춤: 새 말 보내기는 거둔다
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('stopped'))
    expect(card(kid.id).delivered).toBeFalsy()
    const runs = seen.length
    chats.send(kid.id, { text: '이어서' })
    await vi.waitFor(() => expect(inboxPrompts).toHaveLength(1))
    expect(seen.length).toBe(runs) // 새 세션이 아니라 열린 세션으로
    expect(inboxPrompts[0]).toContain(`Your mockup card ${a.id} `)
    expect(inboxPrompts[0]).toContain('The user chose option A on the mockup card.')
    expect(inboxPrompts[0]).toContain('이어서')
    expect(card(kid.id).delivered).toBe(true)
    const saved = JSON.parse(fs.readFileSync(path.join(dirs.at(-1)!, `${kid.id}.json`), 'utf8')).items.find((i: { id?: string }) => i.id === a.id)
    expect(saved).toMatchObject({ delivered: true })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    chats.send(kid.id, { text: '또' })
    await vi.waitFor(() => expect(inboxPrompts).toHaveLength(2))
    expect(inboxPrompts[1]).not.toContain('Your mockup card')
  })

  it('다음에 보냄으로 줄 선 지시를 빼면 그 지시에 실린 답은 다시 가지 않은 것으로 돌아간다', async () => {
    await make()
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[mockup-esc]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const a = card(kid.id)
    chats.answer(kid.id, a.id, 'allow', { choice: 1 })
    chats.settings(kid.id, { model: 'sonnet' }) // 열린 에이전트와 설정이 달라 지시는 「다음에 보냄」에 줄 선다
    chats.send(kid.id, { text: '추가로 이것도' })
    expect(chats.get(kid.id).items.filter((i) => i.kind === 'user' && i.queued)).toHaveLength(1)
    expect(card(kid.id).delivered).toBe(true)
    chats.unqueue(kid.id, 0)
    expect(card(kid.id).delivered).toBe(false)
  })
})
