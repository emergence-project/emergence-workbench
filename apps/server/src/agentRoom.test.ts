// 중앙 방 (11/20 "중앙 = 여럿이 말하는 방"): 받는 이(그냥 · @이름 · @모두) · 초대 · 권한 · 방장이 묻기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { mentionsOf, ROOM_DEFAULT, RoomChats, routeOf } from './agentRoom.js'
import type { OneShot, OnModel } from './agentRun.js'
import { DebateChats } from './agentDebate.js'
import { calledAgent, tallyOf, verdictOf, withoutCalls } from '@rw/core'
import { ChatUploads } from './chatUploads.js'

const room = { host: 'claude-code' as const, members: ROOM_DEFAULT.members }

describe('받는 이', () => {
  it('@이름 · @모두를 읽는다 (메일 주소 · 글 속 @는 아니다)', () => {
    expect(mentionsOf('@Codex 이거 봐 줘')).toEqual(['codex'])
    expect(mentionsOf('@모두, 의견 주세요')).toEqual(['all'])
    expect(mentionsOf('@all 의견 주세요')).toEqual(['all'])
    expect(mentionsOf('@All, 어때?')).toEqual(['all'])
    expect(mentionsOf('a@codex.io 로 보내')).toEqual([])
    expect(mentionsOf('@claude @gemini?')).toEqual(['claude-code', 'gemini'])
  })
  it('조사 · 부름말 · 괄호 · 쉼표가 붙어도 부른 것이고, 부른 이름만 물음에서 뺀다 (12/29)', () => {
    for (const x of ['@Codex가 봐 줘', '@Codex야 봐 줘', '(@Codex) 봐 줘', '「@Codex」', '@Codex에게만 묻자', '확인은 @codex.']) expect(mentionsOf(x), x).toEqual(['codex'])
    expect(mentionsOf('@Codex,@Gemini 맞아?')).toEqual(['codex', 'gemini'])
    for (const x of ['@모두에게 물어보자', '@모두가 답해 줘', '@모두의 의견은?']) expect(mentionsOf(x), x).toEqual(['all'])
    expect(mentionsOf('@antigravity랑 @Codex랑', ['x-Antigravity'])).toEqual(['x-Antigravity', 'codex'])
    for (const x of ['a@codex.io 로 보내', '글@codex', '@codex.json을 열어', '@codex_box', '@codex-acp 버전', 'npm i @openai/codex', '@모두들', '@codexbox가', '@allow를 붙인다']) expect(mentionsOf(x), x).toEqual([])
    expect(mentionsOf('@Codex랑@Gemini 봐 줘')).toEqual(['codex', 'gemini'])
    expect(withoutCalls('@Codex랑@Gemini 맞나?')).toBe('맞나?')
    expect(withoutCalls('@Codex한테는 이것만')).toBe('이것만')
    // 기록에서 부르기는 전처럼 좁게 읽는다
    expect(calledAgent('@Codex가 한 말')).toBeNull()
    expect(withoutCalls('@property와 @dataclass 중 맞는 것은? @Codex @Gemini')).toBe('@property와 @dataclass 중 맞는 것은?')
    expect(withoutCalls('@Codex,@Gemini 맞아?')).toBe('맞아?')
    expect(withoutCalls('(@Codex, @Gemini) 이 식이 맞나?')).toBe('이 식이 맞나?')
    expect(withoutCalls('@Codex랑 @Gemini로 첫 줄\n둘째 줄 @모두에게')).toBe('첫 줄\n둘째 줄')
    expect(withoutCalls('@Gemni 맞나?')).toBe('@Gemni 맞나?')
  })
  it('그냥 → 방장, @Codex → Codex만, @모두 → 모두 · 방장 마지막, 방에 없는 이름 → 방장', () => {
    expect(routeOf('고쳐 줘', room)).toEqual({ others: [], host: true, all: false })
    expect(routeOf('@Codex 봐 줘', room)).toEqual({ others: ['codex'], host: false, all: false })
    expect(routeOf('@Codex @Claude 둘 다', room)).toEqual({ others: ['codex'], host: true, all: false })
    expect(routeOf('@모두 어때?', room)).toEqual({ others: ['codex'], host: true, all: true })
    expect(routeOf('@all 어때?', room)).toEqual({ others: ['codex'], host: true, all: true })
    expect(routeOf('@Gemini 어때?', room)).toEqual({ others: [], host: true, all: false })
  })
})

describe('중앙 방', () => {
  const dirs: string[] = []
  const turns: string[] = []
  const asked: string[] = []
  const fake: AgentRunner = Object.assign(async function* (input: RunInput): AsyncGenerator<RunEvent> {
    turns.push(input.prompt)
    yield { type: 'session', id: `s${turns.length}` }
    yield { type: 'mark', uuid: `m${turns.length}` } // 되돌릴 자리 (지시마다)
    yield { type: 'text', text: '방장 답' }
    yield { type: 'result', ok: true }
  } as (input: RunInput) => AsyncIterable<RunEvent>, { side: async (o: { prompt: string }) => { asked.push(o.prompt); return '곁 답' } })
  const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-'))) => {
    if (!dirs.includes(dir)) dirs.push(dir)
    const review = vi.fn(async (o: { prompt: string }) => { asked.push(o.prompt); return 'Codex 답' })
    const chats = new RoomChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review })
    return { chats, dir, review }
  }
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); turns.length = 0; asked.length = 0 })

  it('기본 방은 방장 Claude(수정)와 Codex(발언). 그냥 말하면 방장만 받고, 방 사람 목록을 처음에 함께 받는다', async () => {
    const { chats, review } = make()
    expect(chats.roomState()).toMatchObject({ host: 'claude-code', members: [{ agent: 'claude-code', perm: 'edit' }, { agent: 'codex', perm: 'talk' }], rules: { callMax: 2 } })
    const c = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '다음 일' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).toContain('[Room members: Claude edit (host), you · Codex answer and suggest')
    expect(review).not.toHaveBeenCalled()
    expect(chats.centralState().room?.host).toBe('claude-code')
  })

  it('@Codex는 Codex만 답하고 방장은 받지 않는다. 다음에 방장에게 말하면 그 답을 앞에 붙인다', async () => {
    const { chats, review } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '@Codex 이 계획 봐 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === 'Codex 답')).toBe(true))
    expect(review).toHaveBeenCalledOnce()
    expect(asked[0]).toContain('The user asks you:\n@Codex 이 계획 봐 줘')
    expect(asked[0]).toContain('Claude (host): 방장 답')
    expect(turns).toHaveLength(1)
    chats.send(c.id, { text: '그럼 고쳐' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).toContain('[Codex answered in the room:]\nCodex 답')
    expect(turns[1]).toContain('[The user writes:]\n그럼 고쳐')
  })

  it('앱이 다시 켜진 뒤에는 방장이 아직 못 본 답만 붙인다 (이미 본 답을 처음부터 다시 붙이지 않는다)', async () => {
    const first = make()
    const c = first.chats.talk('시작')
    await vi.waitFor(() => expect(first.chats.get(c.id).state).toBe('idle'))
    first.review.mockResolvedValueOnce('본 답')
    first.chats.send(c.id, { text: '@Codex 하나' })
    await vi.waitFor(() => expect(first.chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === '본 답')).toBe(true))
    first.chats.send(c.id, { text: '고쳐' })
    await vi.waitFor(() => expect(first.chats.get(c.id).state).toBe('idle'))
    first.review.mockResolvedValueOnce('못 본 답')
    first.chats.send(c.id, { text: '@Codex 둘' })
    await vi.waitFor(() => expect(first.chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === '못 본 답')).toBe(true))
    const { chats } = make(first.dir)
    chats.send(c.id, { text: '이어서' })
    await vi.waitFor(() => expect(turns).toHaveLength(3))
    expect(turns[2]).toContain('[Codex answered in the room:]\n못 본 답')
    expect(turns[2]).not.toContain('본 답\n[')
    expect(turns[2]).not.toContain('[Codex answered in the room:]\n본 답')
    expect(turns[2]).toContain('[Room members:')
  })

  it('대화가 길어 앞 줄을 잘라 낸 뒤에도(400줄) 방 사람의 답이 방장에게 간다', async () => {
    const first = make()
    const c = first.chats.talk('시작')
    await vi.waitFor(() => expect(first.chats.get(c.id).state).toBe('idle'))
    // 긴 대화를 만든다: 대화 파일에 하위 에이전트 줄을 채워 다시 읽는다
    const file = path.join(first.dir, 'chats', `${c.id}.json`)
    const saved: { items: unknown[] } = JSON.parse(fs.readFileSync(file, 'utf8'))
    saved.items = [...Array.from({ length: 420 }, () => ({ kind: 'text', at: '2026-11-20T00:00:00.000Z', text: '채움', sub: true })), ...saved.items]
    fs.writeFileSync(file, JSON.stringify(saved))
    const { chats } = make(first.dir)
    chats.send(c.id, { text: '하나' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).items).toHaveLength(400)
    chats.send(c.id, { text: '@Codex 봐 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === 'Codex 답')).toBe(true))
    chats.send(c.id, { text: '그럼 고쳐' })
    await vi.waitFor(() => expect(turns).toHaveLength(3))
    expect(turns[2]).toContain('[Codex answered in the room:]\nCodex 답')
  })

  // 되돌리면(rewind) 대화 줄이 줄어드는데 「방장에게 넘긴 줄 수」는 그대로여서, 그 뒤의 방 사람 답이 방장에게 가지 않았다.
  // 되돌린 세션은 지운 차례에서 받은 답도 모르므로, 방장의 마지막 글 뒤의 것을 다시 넘긴다
  it('되돌린 뒤에도 방 사람의 답이 방장에게 간다', async () => {
    const { chats, review } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    review.mockResolvedValueOnce('첫 답')
    chats.send(c.id, { text: '@Codex 하나' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === '첫 답')).toBe(true))
    chats.send(c.id, { text: '고쳐' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(turns[1]).toContain('[Codex answered in the room:]\n첫 답')
    const said = chats.get(c.id).items.find((x) => x.kind === 'user' && x.text === '고쳐')
    await chats.rewind(c.id, said?.kind === 'user' ? said.point! : '')
    // 되돌린 자리 뒤에 방 사람에게 다시 묻고, 방장에게 말한다
    review.mockResolvedValueOnce('둘째 답')
    chats.send(c.id, { text: '@Codex 둘' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((x) => x.kind === 'member' && x.text === '둘째 답')).toBe(true))
    chats.send(c.id, { text: '그럼 이렇게 고쳐' })
    await vi.waitFor(() => expect(turns).toHaveLength(3))
    expect(turns[2]).toContain('[Codex answered in the room:]\n둘째 답')
    // 지운 차례에서 받았던 답도 되돌린 세션은 모른다
    expect(turns[2]).toContain('[Codex answered in the room:]\n첫 답')
  })

  // 방 규칙의 「한 번에 n명」은 방장이 부르는 수다. 전에는 사용자가 @로 부른 것 · 토론 자리의 물음까지 한 수로 세어, 토론 중에는 방장의 room_ask가 거절됐다
  it('방장이 한 번에 부르는 수는 방장이 부른 것만 센다 (사용자가 부른 것 · 토론은 세지 않는다)', async () => {
    const { chats, review } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.setRules({ callMax: 1 })
    const waits: ((v: string) => void)[] = []
    review.mockImplementation(() => new Promise<string>((ok) => waits.push(ok)))
    // 사용자가 부른 Codex가 답하는 중
    chats.send(c.id, { text: '@Codex 봐 줘' })
    await vi.waitFor(() => expect(waits).toHaveLength(1))
    const first = chats.hostAsk('codex', '이건 어때?')
    await vi.waitFor(() => expect(waits).toHaveLength(2))
    // 방장이 부른 것이 하나 도는 동안 하나 더는 규칙대로 거절
    await expect(chats.hostAsk('codex', '하나 더')).rejects.toThrow(/1명|at once/)
    for (const ok of waits) ok('답')
    expect(await first).toBe('답')
    // 끝나면 다시 부를 수 있다
    review.mockResolvedValueOnce('또 답')
    expect(await chats.hostAsk('codex', '다시')).toBe('또 답')
  })

  it('@모두는 다른 사람이 먼저 답하고 방장이 마지막에 정리한다. 사용자의 말은 한 번, 답들 앞에', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '@모두 어떻게 생각해?' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(turns[1]).toContain('[Codex answered in the room:]\nCodex 답')
    expect(turns[1]).toContain('sum up in at most three short lines')
    const items = chats.get(c.id).items
    const tail = items.slice(items.findIndex((x) => x.kind === 'user' && x.text === '@모두 어떻게 생각해?'))
    expect(items.filter((x) => x.kind === 'user' && x.text === '@모두 어떻게 생각해?')).toHaveLength(1)
    expect(tail.map((x) => x.kind).filter((k) => k === 'user' || k === 'member' || k === 'text')).toEqual(['user', 'member', 'text'])
  })

  it('@모두에서 방 사람은 가려서 동시에 답한다: 서로의 답은 보지 않고, 방장만 다 나온 뒤 모두의 답을 본다', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.invite('gemini', 'user', 'talk')
    chats.send(c.id, { text: '@all 어떻게 생각해?' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(asked).toHaveLength(2)
    for (const q of asked) { expect(q).toContain('User: @all 어떻게 생각해?'); expect(q).not.toContain('Codex 답'); expect(q).not.toContain('곁 답') }
    expect(turns[1]).toContain('Codex 답')
    expect(turns[1]).toContain('곁 답')
    expect(turns[1]).toContain('without seeing the others')
  })

  it('참가자는 권한이 무엇이든 읽기 전용으로 돈다: Codex는 읽기 전용 실행(review)으로, 다른 에이전트는 write가 read인 실행으로', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-ro-')), wrote: (string | undefined)[] = []
    dirs.push(dir)
    const gemini = async function* (input: RunInput): AsyncGenerator<RunEvent> { wrote.push(input.write); yield { type: 'text', text: 'Gemini 답' }; yield { type: 'result', ok: true } }
    const review = vi.fn(async () => 'Codex 답')
    const chats = new RoomChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, others: { gemini } })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.invite('gemini', 'user', 'talk')
    for (const perm of ['read', 'talk'] as const) {
      chats.setPerm('gemini', perm)
      chats.setPerm('codex', perm)
      expect(await chats.hostAsk('gemini', '?')).toBe('Gemini 답')
      expect(await chats.hostAsk('codex', '?')).toBe('Codex 답')
    }
    expect(wrote).toEqual(['read', 'read'])
    expect(review).toHaveBeenCalledTimes(2)
  })

  it('판정: 첫 줄 「판정: …」을 읽어 칩으로, 여럿을 부른 차례는 판정 기록에 남고 사용자가 뒤집힘을 표시한다', async () => {
    expect(verdictOf('판정: 맞음 — 식이 따라 나옴')).toBe('yes')
    expect(verdictOf('**판정:** 틀림 — 부등호')).toBe('no')
    expect(verdictOf('Verdict: unsure — not enough')).toBe('unsure')
    expect(verdictOf('그냥 의견입니다. 판정: 맞음')).toBeUndefined()
    expect(tallyOf(['yes', 'yes'])).toMatchObject({ agree: true, top: 'yes', count: 2 })
    expect(tallyOf(['yes', 'no'])?.agree).toBe(false)
    const { chats, review } = make()
    review.mockImplementation(async (o: { prompt: string }) => { asked.push(o.prompt); return '판정: 맞음 — (3)이 나옴' })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.invite('gemini', 'user', 'talk')
    chats.send(c.id, { text: '@모두 식 (3)이 맞는지 판정해 줘' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(asked[0]).toContain('판정: 맞음 | 틀림 | 모름')
    expect(chats.get(c.id).items.filter((x) => x.kind === 'member').map((x) => (x.kind === 'member' ? x.verdict : 0))).toEqual(['yes', undefined])
    const log = chats.roomState().log
    expect(log).toMatchObject({ total: 1, flipped: 0, recent: [{ q: '식 (3)이 맞는지 판정해 줘', mode: 'independent', votes: [{ agent: 'codex', v: 'yes' }], flipped: false }] })
    expect(chats.flip(log.recent[0]!.at, true).log).toMatchObject({ total: 1, flipped: 1 })
    expect(() => chats.flip('없음', true)).toThrow(/없습니다/)
  })

  it('「답변 · 제안」 참가자의 답에는 줄 수 제한이 없고, 긴 검토 답도 판정을 읽어 방장에게 자르지 않고 넘긴다 (12/31)', async () => {
    const { chats, review } = make()
    const long = `판정: 틀림 — 경계 조건이 빠짐\n${'근거 '.repeat(2000)}\n대안: 끝까지`
    review.mockImplementation(async (o: { prompt: string }) => { asked.push(o.prompt); return long })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '@모두 이 증명이 맞는지 자세히 검토해 줘' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(asked[0]).not.toMatch(/at most \w+ (short )?lines/)
    expect(asked[0]).toContain('Be concise by default')
    expect(asked[0]).toContain('grounds, counterarguments and alternatives')
    expect(chats.get(c.id).items.find((x) => x.kind === 'member')).toMatchObject({ verdict: 'no', text: long })
    expect(turns[1]).toContain(long)
  })

  it('@모두에서 답하지 못한 사람은 방장에게 "답했다"고 하지 않고 못 했다고 알린다', async () => {
    const { chats, review } = make()
    review.mockRejectedValue(new Error('연결 안 됨'))
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.invite('gemini', 'user', 'talk')
    chats.send(c.id, { text: '@모두 식 (3)이 맞는지 봐 줘' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).toContain('Gemini answered above')
    expect(turns[1]).toContain('Codex could not answer')
    expect(turns[1]).not.toMatch(/Codex[^.]*answered above/)
  })

  it('초대 · 권한 · 내보내기: 사용자는 수정 말고, 방장은 규칙 안에서 까닭과 함께 읽기만 · 발언까지. 방 소식이 남고 파일에 남는다', async () => {
    const { chats, dir } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(() => chats.invite('gemini', 'host', 'talk')).toThrow(/까닭/)
    expect(() => chats.invite('gemini', 'host', 'edit', '검토')).toThrow(/「요약」과 「답변 · 제안」만/)
    chats.invite('gemini', 'host', 'read', '그림 검토에 강함')
    expect(chats.roomState().members.find((m) => m.agent === 'gemini')).toMatchObject({ perm: 'read', by: 'host', reason: '그림 검토에 강함' })
    expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'room', act: 'invite', agent: 'gemini', by: 'host' })
    expect(() => chats.removeMember('codex', 'host')).toThrow(/사용자만/)
    expect(() => chats.setPerm('codex', 'edit')).toThrow(/다음 단계/)
    expect(() => chats.removeMember('claude-code', 'user')).toThrow(/방장/)
    chats.setPerm('codex', 'read')
    chats.setRules({ hostInvite: false, callMax: 1 })
    expect(() => chats.invite('gemini', 'host', 'read', '다시')).toThrow(/규칙/)
    chats.removeMember('gemini', 'host')
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'agent-room.json'), 'utf8'))).toMatchObject({ rules: { hostInvite: false, callMax: 1 }, members: [{ agent: 'claude-code' }, { agent: 'codex', perm: 'read' }] })
    // 다시 켜도 그대로, 대화 파일로 읽지 않는다
    const again = new RoomChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
    expect(again.roomState().rules.callMax).toBe(1)
  })

  it('참가자의 모델 (12/26): 고른 모델 · 노력으로 부르고 다시 켜도 남는다. 답에는 알린 모델과 설정을 따로 적고, 알리지 않으면 설정만', async () => {
    const { chats, dir, review } = make()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const last = () => chats.get(c.id).items.at(-1)
    await chats.hostAsk('codex', '하나')
    expect(review.mock.lastCall![0]).not.toHaveProperty('model')
    expect(last()).toMatchObject({ kind: 'member', set: { model: 'default' } })
    expect(last()).not.toHaveProperty('used')
    chats.setModel('codex', { model: 'gpt-b[high]' })
    chats.setModel('codex', { effort: 'low' })
    // 방 소식 줄은 남기지 않는다
    expect(last()).toMatchObject({ kind: 'member' })
    review.mockImplementation(async (o: { prompt: string; onModel?: OnModel }) => { o.onModel?.({ model: 'gpt-a', effort: 'medium' }); return '답' })
    await chats.hostAsk('codex', '둘')
    expect(review.mock.lastCall![0]).toMatchObject({ model: 'gpt-b[high]', effort: 'low' })
    // 설정과 다른 모델로 돌았으면 둘 다 그대로 남는다
    expect(last()).toMatchObject({ used: { model: 'gpt-a', effort: 'medium' }, set: { model: 'gpt-b[high]', effort: 'low' } })
    expect(make(dir).chats.roomState().members[1]).toMatchObject({ agent: 'codex', model: 'gpt-b[high]', effort: 'low' })
    expect(chats.setModel('codex', { model: 'default' }).members[1]).not.toHaveProperty('model')
    expect(() => chats.setModel('claude-code', { model: 'opus' })).toThrow(/중앙 대화/)
    expect(() => chats.setModel('gemini', { model: 'x' })).toThrow(/방에 없습니다/)
  })

  it('방장이 묻기 (room_ask): 답을 돌려주고 방에도 남긴다. 읽기만 사람은 접힌 요약, 한 번에 callMax까지', async () => {
    const { chats } = make()
    await expect(chats.hostAsk('codex', '봐 줘')).rejects.toThrow(/중앙 대화가 없습니다/)
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.setPerm('codex', 'read')
    expect(await chats.hostAsk('codex', '이 PR 위험해?')).toBe('Codex 답')
    expect(asked.at(-1)).toContain('(host) asks you:\n이 PR 위험해?')
    expect(asked.at(-1)).toContain('at most five lines')
    expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'member', by: 'codex', from: 'host', q: '이 PR 위험해?', fold: true, text: 'Codex 답' })
    chats.setRules({ callMax: 1 })
    const first = chats.hostAsk('codex', '하나')
    await expect(chats.hostAsk('codex', '둘')).rejects.toThrow(/한 번에 1명/)
    await first
    // 방장이 직접 받은 답은 다음 차례에 다시 붙이지 않는다
    chats.send(c.id, { text: '계속' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).not.toContain('answered in the room')
  })

  describe('앱 개선 제안 (12/26)', () => {
    const block = (kind: string, target: string, text: string) => `\`\`\`app-feedback\nkind: ${kind}\ntarget: ${target}\ntext: ${text}\n\`\`\``
    const start = async (answer: string, feedback = true) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-fb-')), files = path.join(dir, 'feedback')
      dirs.push(dir)
      fs.mkdirSync(files)
      const review = vi.fn(async (o: { prompt: string }) => { asked.push(o.prompt); return answer })
      const chats = new RoomChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, ...(feedback && { feedback: { dir: files } }) })
      const c = chats.talk('시작')
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
      const cards = () => chats.get(c.id).items.filter((x) => x.kind === 'feedback')
      const said = () => chats.get(c.id).items.flatMap((x) => (x.kind === 'member' ? [x.text] : [])).at(-1)
      return { chats, c, files, review, cards, said }
    }

    it('「답변 · 제안」 참가자의 제안은 그 이름이 붙은 카드가 되고, 사용자가 올리기 전에는 파일에 아무것도 없다', async () => {
      const r = await start(`하나 제안합니다.\n\n${block('제안', '중앙 대화 › 방 사람 줄', '누가 답하는지 안 보인다.\n이름 옆에 적는다.')}`)
      expect(await r.chats.hostAsk('codex', '불편한 점?')).toBe('하나 제안합니다.')
      expect(asked.at(-1)).toContain('```app-feedback')
      expect(r.cards()).toMatchObject([{ by: 'codex', fb: { kind: '제안', target: '중앙 대화 › 방 사람 줄', text: '누가 답하는지 안 보인다.\n이름 옆에 적는다.' } }])
      expect(r.cards()[0]).not.toHaveProperty('answer')
      expect(fs.readdirSync(r.files)).toEqual([])
      // 방장은 누가 제안했는지 안다
      r.chats.send(r.c.id, { text: '계속' })
      await vi.waitFor(() => expect(turns).toHaveLength(2))
      expect(turns[1]).toContain('(suggested by Codex): the user has not answered yet')
    })

    it('「요약」 참가자와 피드백 폴더가 없는 앱에서는 안내도 카드도 없고, 글은 그대로 보인다', async () => {
      const answer = block('제안', '홈', '줄인다')
      const a = await start(answer)
      a.chats.setPerm('codex', 'read')
      expect(await a.chats.hostAsk('codex', '?')).toBe(answer)
      const b = await start(answer, false)
      expect(await b.chats.hostAsk('codex', '?')).toBe(answer)
      expect([...a.cards(), ...b.cards()]).toEqual([])
      expect(asked.join('\n')).not.toContain('app-feedback')
    })

    it('답하는 사이 권한을 「요약」으로 낮추면 카드를 열지 않는다', async () => {
      const r = await start('')
      r.review.mockImplementationOnce(async () => { r.chats.setPerm('codex', 'read'); return block('제안', '홈', '줄인다') })
      await r.chats.hostAsk('codex', '?')
      expect(r.cards()).toEqual([])
    })

    it('꼴이 틀린 칸과 셋째 칸은 글에 남고, 카드를 못 열면 까닭과 제안을 글에 남긴다', async () => {
      const wrong = block('칭찬', '홈', '좋다')
      const r = await start([wrong, block('수정', '홈', '하나'), block('질문', '홈', '둘'), block('제안', '홈', '셋')].join('\n\n'))
      await r.chats.hostAsk('codex', '?')
      expect(r.cards().map((x) => x.fb.text)).toEqual(['하나', '둘'])
      expect(r.said()).toContain(wrong)
      expect(r.said()).toContain('셋')
      const s = await start(block('수정', '홈 #2', '겹치는 위치'))
      await s.chats.hostAsk('codex', '?')
      expect(s.cards()).toEqual([])
      expect(s.said()).toMatch(/제안을 카드로 열지 못했습니다[\s\S]*겹치는 위치/)
    })
  })

  describe('첨부 · 멈추기 · 빈 답 (12/29)', () => {
    const start = async (extra: Partial<ConstructorParameters<typeof RoomChats>[0]> = {}, review = vi.fn(async (o: OneShot) => { asked.push(o.prompt); return 'Codex 답' })) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-'))
      dirs.push(dir)
      class Quick extends DebateChats { protected override answerMs = 300 }
      const chats = new Quick({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, ...extra })
      const c = chats.talk('시작')
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
      const member = () => chats.get(c.id).items.filter((x) => x.kind === 'member').at(-1)
      return { chats, dir, id: c.id, member }
    }
    /** 멈추라는 신호를 받을 때까지 답하지 않는다 */
    const hang = () => { const got: AbortSignal[] = []; return { got, ask: vi.fn((o: OneShot) => new Promise<string>((_, no) => { got.push(o.signal!); o.signal!.addEventListener('abort', () => no(new Error('killed'))) })) } }

    it('부른 사람도 올린 파일의 글과 고른 글을 받는다. 글이 아닌 파일과 그림은 못 본다고 알린다', async () => {
      const store = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-up-'))
      dirs.push(store)
      const uploads = new ChatUploads(path.join(store, 'up'), { make: () => undefined, at: (x) => path.join(store, x) })
      const { chats, id, member } = await start({ uploads })
      const csv = uploads.add('값.csv', Buffer.from('T,R\n5,0.42\n')), bin = uploads.add('자료.xlsx', Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0]))
      chats.send(id, { text: '@Codex 이 값이 맞아?', attach: [
        { kind: 'upload', ref: csv.ref, label: '값.csv' }, { kind: 'upload', ref: bin.ref, label: '자료.xlsx' },
        { kind: 'selection', ref: 'notes/a.md', label: '고른 글', text: 'R은 0.42이다' },
      ], images: [{ type: 'image/png', data: 'AA==' }] as never })
      await vi.waitFor(() => expect(member()).toMatchObject({ text: 'Codex 답' }))
      const p = asked.at(-1)!
      expect(p).toContain('--- contents of 값.csv ---\nT,R\n5,0.42')
      expect(p).toContain('> R은 0.42이다')
      expect(p).toContain('"자료.xlsx" could not be included')
      expect(p).toContain('1 image(s) that you cannot see')
      expect(p).not.toContain('upload:')
    })

    it('답하는 중인 사람을 멈추면 그 실행이 끝나고, 방장은 못 했다고 듣는다. 중앙 새로 시작도 다시 된다', async () => {
      const h = hang(), { chats, id, member } = await start({}, h.ask as never)
      chats.send(id, { text: '@모두 어때?' })
      await vi.waitFor(() => expect(h.got).toHaveLength(1))
      expect(chats.roomState().asking).toEqual(['codex'])
      chats.stopAsk('codex')
      await vi.waitFor(() => expect(member()).toMatchObject({ error: '멈췄습니다' }))
      expect(h.got[0]!.aborted).toBe(true)
      expect(chats.roomState().asking).toEqual([])
      await vi.waitFor(() => expect(turns).toHaveLength(2))
      expect(turns[1]).toContain('Codex could not answer (error)')
    })

    it('답이 오지 않으면 한도에서 멈추고 까닭을 적는다', async () => {
      const h = hang(), { chats, id, member } = await start({}, h.ask as never)
      chats.send(id, { text: '@Codex 어때?' })
      await vi.waitFor(() => expect(member()?.error).toMatch(/Codex의 답이 .*안에 오지 않아/))
      expect(h.got[0]!.aborted).toBe(true)
    })

    it('빈 답은 답이 아니라 오류다', async () => {
      const { chats, id, member } = await start({}, vi.fn(async () => '  ') as never)
      chats.send(id, { text: '@Codex 어때?' })
      await vi.waitFor(() => expect(member()).toMatchObject({ error: '답이 비었습니다' }))
      expect(member()).not.toHaveProperty('text')
    })
  })

  it('단체방 · 토론이 꺼져 있으면(12/2 새 설치) 방장 혼자: 방 상태 · 방 안내 · 방 사람 목록이 없고, @이름 · /토론도 방장에게 간다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-room-off-'))
    dirs.push(dir)
    const review = vi.fn(async () => 'Codex 답')
    const chats = new DebateChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, groupRoom: () => false })
    expect(chats.centralState().room).toBeUndefined()
    const c = chats.talk('@Codex 봐 줘')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(turns[0]).not.toContain('The central conversation is a room')
    expect(turns[0]).not.toContain('Room members')
    chats.send(c.id, { text: '/토론 맞나? @codex @gemini' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).toContain('/토론 맞나?')
    expect(review).not.toHaveBeenCalled()
    expect(chats.list().some((x) => x.rid === '_debate')).toBe(false)
    expect(() => chats.openDebate('맞나?', 'host', ['codex', 'gemini'])).toThrow(/꺼져|off/)
  })
})
