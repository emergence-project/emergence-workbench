// 토론 (11/20, 12/29 명세 168): 각자 답 → 사회자의 물음과 답(이름 가림, 새 근거) → 정리, 끝내면 기록 · 중앙 결론 · 보관
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { DebateChats, pickLine } from './agentDebate.js'
import type { OtherRunners } from './agentOthers.js'
import { pack } from './agentTidy.js'
import { chatDigest, countsOnly } from './mcpCentralRead.js'

const box = vi.hoisted(() => ({ on: false }))
vi.mock('./gitBox.js', async (orig) => { const real = await orig<typeof import('./gitBox.js')>(); return { ...real, inGitBox: (dir: string) => box.on || real.inGitBox(dir) } })

type Ask = { prompt: string; model?: string; effort?: string; signal?: AbortSignal }

describe('토론', () => {
  const dirs: string[] = []
  const turns: string[] = []
  const fake: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    turns.push(input.prompt)
    yield { type: 'session', id: `s${turns.length}` }
    yield { type: 'text', text: '방장 답' }
    yield { type: 'result', ok: true }
  }
  /** codex = review, gemini · 정리 = side. 단계는 물음 머리로 가린다 */
  const make = (codex: (p: string) => string, side: (p: string) => string, wait: () => Promise<void> = async () => {}, others: OtherRunners = {}, more: { groupRoom?: () => boolean } = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-debate-'))
    dirs.push(dir)
    const asked: { who: 'codex' | 'side'; o: Ask }[] = []
    const runner = Object.assign(fake, { side: async (o: Ask) => { asked.push({ who: 'side', o }); await wait(); return side(o.prompt) } })
    const review = vi.fn(async (o: Ask) => { asked.push({ who: 'codex', o }); await wait(); return codex(o.prompt) })
    const chats = new DebateChats({ dir: path.join(dir, 'chats'), runner, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, ...others, ...more })
    return { chats, dir, asked }
  }
  const stageOf = (p: string) => (p.includes('sum up a debate') ? 'sum' : p.includes('You moderate a debate') ? 'ask' : p.includes('A moderator asks you one question') ? 'reply' : 'answer')
  const ASK = '까닭: 판정이 갈렸다\n답 A에게: 부등호를 확인해 주세요\n답 B에게: 정의를 확인해 주세요', STOP = '까닭: 더 물을 것이 없다\n정리'
  /** 사회자: 첫 차례에 묻고 다음 차례에 정리한다 */
  const host = (p: string) => (stageOf(p) === 'sum' ? SUM : p.includes('reply to question') ? STOP : ASK)
  const isHost = (p: string) => stageOf(p) === 'sum' || stageOf(p) === 'ask'
  const SUM = '동의: (3)의 꼴\n갈린 곳: 없음\n고른 안: 답 A — 부등호가 맞다'
  const members = (chats: DebateChats, id: string) => chats.get(id).items.flatMap((x) => (x.kind === 'member' ? [x] : []))
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); turns.length = 0 })

  const open = async (chats: DebateChats, text: string) => {
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text })
    const line = chats.get(c.id).items.find((x) => x.kind === 'debate')
    if (line?.kind !== 'debate') throw new Error('토론 줄이 없다')
    await vi.waitFor(() => expect(chats.get(line.chat).state).toBe('idle'))
    return { central: c.id, id: line.chat }
  }

  it('/토론은 따로 연 대화에서 사회자가 조율한다: 각자 답은 서로 못 보고, 사회자에게도 이름을 가리고, 판정을 바꾸면 입장 바꿈', async () => {
    const { chats, asked } = make(
      (p) => (stageOf(p) === 'reply' ? '판정: 맞음 — 다시 보니\n새 근거: 쪽 4의 정의' : '판정: 틀림 — 부등호가 반대'),
      (p) => (isHost(p) ? host(p) : stageOf(p) === 'reply' ? '→ 답 A: 정의를 잘못 읽음' : '판정: 맞음 — (3)이 나옴'),
    )
    const { central, id } = await open(chats, '/토론 식 (3)이 맞는지 판정해 줘 @Codex @Gemini')
    expect(turns).toHaveLength(1) // 방장은 토론에 끼지 않는다
    const c = chats.get(id)
    expect(c.rid).toBe('_debate')
    expect(c.debate).toMatchObject({ q: '식 (3)이 맞는지 판정해 줘', seats: [{ agent: 'codex' }, { agent: 'gemini' }], asks: 2, step: 'done', round: 1 })
    expect(c.debate).not.toHaveProperty('rounds')
    const ms = members(chats, id)
    expect(ms.map((x) => `${x.stage}:${x.round ?? ''}:${x.by}:${x.label ?? ''}`)).toEqual(['answer::codex:A', 'answer::gemini:B', 'ask:1:claude-code:', 'reply:1:codex:A', 'reply:1:gemini:B', 'ask:2:claude-code:', 'sum:1:claude-code:'])
    const prompts = asked.map((a) => a.o.prompt)
    for (const p of prompts.slice(0, 2)) { expect(p).toContain('cannot see the others'); expect(p).not.toContain('부등호가 반대'); expect(p).not.toContain('(3)이 나옴'); expect(p).not.toMatch(/logic and calculation|moderator/i) }
    for (const p of prompts.slice(2)) expect(p).not.toMatch(/Gemini|Codex/)
    expect(prompts[2]).toContain('답 B, first answer:\n판정: 맞음')
    expect(prompts[2]).toContain('something different to look at')
    const toA = prompts.find((p) => p.includes('question to you (답 A):'))!
    expect(toA).toContain('question to you (답 A):\n부등호를 확인해 주세요')
    expect(toA).toContain('답 B, first answer:\n판정: 맞음')
    expect(toA).not.toContain('정의를 확인해 주세요') // 다른 참가자에게 물은 것은 보이지 않는다
    expect(ms[2]!.text).toBe(ASK) // 까닭과 물음은 그대로 남는다
    expect(ms[3]).toMatchObject({ verdict: 'yes', prev: 'no' })
    expect(ms[3]!.bare).toBeUndefined()
    // 물음에만 답한 참가자의 판정은 그대로다
    expect(ms[4]!.verdict).toBeUndefined()
    expect(ms[6]).toMatchObject({ votes: ['yes', 'yes'], changed: 1, text: SUM })
    expect(ms[6]!.verdict).toBeUndefined()
    const sum = prompts.at(-1)!
    expect(sum).toContain('do not vote')
    expect(sum).toContain('Changed position during the debate: 답 A.')
    expect(chats.get(central).items.find((x) => x.kind === 'debate')).toMatchObject({ state: 'done', votes: ['yes', 'yes'], changed: 1, line: '답 A — 부등호가 맞다' })
  })

  it('한도: 사회자가 계속 물어도 asks 차례에서 정리한다. 셋이 참가하고 두 차례면 모두 열두 번까지', async () => {
    const all = `${ASK}\n답 C에게: 출처를 확인해 주세요`
    const { chats, asked } = make(() => '판정: 맞음 — 됨', (p) => (stageOf(p) === 'sum' ? SUM : stageOf(p) === 'ask' ? all : '판정: 맞음 — 됨'))
    const d = chats.openDebate('맞아?', 'user', ['codex', 'gemini', 'claude-code'])
    await vi.waitFor(() => expect(chats.get(d.id).state).toBe('idle'))
    expect(asked).toHaveLength(12)
    expect(chats.get(d.id).debate?.round).toBe(2)
  })

  it('사회자가 한 사람에게만 물으면 그 사람만 답한다', async () => {
    const { chats } = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'ask' && !p.includes('reply to question') ? '**까닭:** 하나만 본다\n**답 B에게:** `x`를 확인해 주세요\n예를 들어 0' : isHost(p) ? host(p) : '판정: 맞음 — 됨'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    expect(members(chats, id).filter((x) => x.stage === 'reply').map((x) => x.label)).toEqual(['B'])
  })

  it('사회자의 답이 정해진 꼴이 아니면 한 번 다시 묻고, 또 틀리면 바로 정리한다', async () => {
    let n = 0
    const once = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'ask' ? (n++ ? STOP : '답 A가 맞습니다') : stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 됨'))
    const a = await open(once.chats, '/토론 맞아? @codex @gemini')
    expect(once.asked.filter((x) => stageOf(x.o.prompt) === 'ask').map((x) => x.o.prompt.includes('was not in this form'))).toEqual([false, true])
    expect(members(once.chats, a.id).filter((x) => x.stage === 'ask').map((x) => [x.text, x.bare])).toEqual([[STOP, undefined]])
    const twice = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'ask' ? '답 A가 맞습니다' : stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 됨'))
    const b = await open(twice.chats, '/토론 맞아? @codex @gemini')
    expect(members(twice.chats, b.id).map((x) => x.stage)).toEqual(['answer', 'answer', 'ask', 'sum'])
    expect(members(twice.chats, b.id)[2]!.bare).toBe(true)
  })

  it('사회자가 답하지 못하면 바로 정리한다. 묻는 차례가 0이면 묻지 않는다', async () => {
    const { chats } = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'ask' ? '' : stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 됨'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    expect(members(chats, id).map((x) => [x.stage, !!x.error])).toEqual([['answer', false], ['answer', false], ['ask', true], ['sum', false]])
    chats.debateSettings(id, { asks: 0 })
    chats.send(id, { text: '다시' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(members(chats, id).slice(4).map((x) => x.stage)).toEqual(['answer', 'answer', 'sum'])
  })

  it('도는 중에 한도를 줄이면 다음 차례부터 따르고, 다시 묻는 중에 멈추면 정리하지 않는다', async () => {
    const lower: { chats?: DebateChats; id?: string } = {}
    const one = make(() => '판정: 틀림 — 아님', (p) => { if (stageOf(p) !== 'ask') return isHost(p) ? SUM : '판정: 맞음 — 됨'; lower.chats!.debateSettings(lower.id!, { asks: 1 }); return ASK })
    lower.chats = one.chats
    lower.id = one.chats.openDebate('맞아?', 'user', ['codex', 'gemini']).id
    await vi.waitFor(() => expect(one.chats.get(lower.id!).state).toBe('idle'))
    expect(members(one.chats, lower.id).filter((x) => x.stage === 'ask')).toHaveLength(1)
    const halt: { chats?: DebateChats; id?: string } = {}
    const two = make(() => '판정: 틀림 — 아님', (p) => { if (p.includes('was not in this form')) halt.chats!.stop(halt.id!); return stageOf(p) === 'ask' ? '글쎄요' : '판정: 맞음 — 됨' })
    halt.chats = two.chats
    halt.id = two.chats.openDebate('맞아?', 'user', ['codex', 'gemini']).id
    await vi.waitFor(() => expect(two.chats.get(halt.id!).state).toBe('stopped'))
    await new Promise((r) => setTimeout(r, 20))
    expect(two.asked.filter((x) => stageOf(x.o.prompt) === 'sum')).toHaveLength(0)
  })

  it('답하지 못한 참가자는 뒤의 물음과 정리에 들지 않는다. 하나만 남으면 묻지 않고 정리한다', async () => {
    const { chats, asked } = make(() => '', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    expect(members(chats, id).map((x) => x.stage)).toEqual(['answer', 'answer', 'sum'])
    expect(asked.at(-1)!.o.prompt).not.toContain('답 A, first answer')
  })

  it('전에 네 단계로 끝낸 토론은 그대로 두고, 더 물으면 사회자가 조율한다', async () => {
    const { chats } = make(() => '판정: 틀림 — 아님', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    const d = chats['chats'].get(id)!.debate!
    delete d.asks; d.rounds = 1; d.skip = true
    chats.debateSettings(id, { asks: 3 })
    expect(chats.get(id).debate).toMatchObject({ rounds: 1, asks: 3 })
    // 기록에도 「비판 N번」으로 남는다
    chats.endDebate(id)
    expect(chats.roomState().log.recent[0]).toMatchObject({ rounds: 1 })
    expect(chats.roomState().log.recent[0]).not.toHaveProperty('asks')
    chats.send(id, { text: '다시' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(chats.get(id).debate).toMatchObject({ asks: 3 })
    expect(chats.get(id).debate).not.toHaveProperty('rounds')
  })

  it('토론방은 대화 만들기로 열지 못한다: 프로젝트 도구를 받는 길이 된다 (12/5)', () => {
    const { chats } = make(() => '', () => '')
    expect(() => chats.create({ rid: '_debate', text: '물음' })).toThrow(/\/토론/)
  })

  it('새 근거 없이 판정을 바꾸면 근거 없는 바꿈(bare)', async () => {
    const { chats } = make(
      (p) => (stageOf(p) === 'answer' ? '판정: 틀림 — 반대' : '판정: 맞음 — 다들 맞다니'),
      (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'),
    )
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    const rev = chats.get(id).items.find((x) => x.kind === 'member' && x.stage === 'reply' && x.by === 'codex')
    expect(rev).toMatchObject({ prev: 'no', bare: true })
  })

  it('설정: 묻는 차례 · 참가자 · 사회자의 모델과 생각은 이 토론에 쓰이고 다음 토론의 기본이 된다', async () => {
    const { chats, asked, dir } = make(() => '판정: 틀림 — 아님', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    expect(asked.at(-1)?.o).toMatchObject({ model: 'opus', effort: 'medium' }) // 처음 기본: 정리는 Opus
    expect(() => chats.debateSettings(id, { seats: [{ agent: 'codex' }, { agent: 'codex' }] })).toThrow(/두 번/)
    chats.debateSettings(id, { asks: 0, seats: [{ agent: 'codex', model: 'gpt-x', effort: 'high' }, { agent: 'gemini' }], judge: { agent: 'claude-code', model: 'sonnet', effort: 'low' } })
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'agent-room.json'), 'utf8')).debate).toMatchObject({ asks: 0, judge: { model: 'sonnet' }, seats: [{ agent: 'codex', model: 'gpt-x' }, { agent: 'gemini' }] })
    asked.length = 0
    chats.send(id, { text: '다시 봐 줘' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asked.find((a) => a.who === 'codex')?.o).toMatchObject({ model: 'gpt-x', effort: 'high' })
    expect(asked.at(-1)?.o).toMatchObject({ model: 'sonnet', effort: 'low' })
    expect(asked.find((a) => a.who === 'codex')?.o.prompt).toContain('Summary: 동의')
    expect(asked.filter((a) => stageOf(a.o.prompt) === 'ask')).toHaveLength(0)
    // 다음 토론은 고른 값으로 시작한다
    const { id: next } = await open(chats, '/토론 또 맞아? @codex @gemini')
    expect(chats.get(next).debate).toMatchObject({ asks: 0, judge: { model: 'sonnet' }, seats: [{ agent: 'codex', model: 'gpt-x', effort: 'high' }, { agent: 'gemini' }] })
  })

  it('정리에 「기본 모델」을 고르면 Claude의 기본 모델(default)로 묻는다: 모델을 빼면 곁 질문의 작은 모델(haiku)로 돌았다', async () => {
    const { chats, asked } = make(() => '판정: 틀림 — 아님', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    chats.debateSettings(id, { asks: 0, judge: { agent: 'claude-code' } })
    asked.length = 0
    chats.send(id, { text: '다시' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asked.at(-1)).toMatchObject({ who: 'side', o: { model: 'default' } })
    expect(asked.find((a) => a.who === 'codex')?.o.model).toBeUndefined()
  })

  it('토론 끝내기: 기록에 한 줄, 중앙 줄에 결론, 대화는 보관함. 방장은 다음 차례에 결론을 받는다. 더 물으면 꺼내 다시 돈다', async () => {
    const { chats } = make(() => '판정: 맞음 — 됨', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const { central, id } = await open(chats, '/토론 맞아? @codex @gemini')
    const ended = chats.endDebate(id)
    expect(ended.archived).toBe(true)
    expect(chats.roomState().log.recent[0]).toMatchObject({ q: '맞아?', mode: 'debate', chat: id, asks: 1, line: '답 A — 부등호가 맞다', votes: [{ agent: 'codex', v: 'yes' }, { agent: 'gemini', v: 'yes' }] })
    expect(chats.get(central).items.find((x) => x.kind === 'debate')).toMatchObject({ state: 'ended', line: '답 A — 부등호가 맞다' })
    chats.send(central, { text: '그대로 고쳐 줘' })
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(turns[1]).toContain('[Debate ended: "맞아?" (Codex, Gemini) — agree — 답 A — 부등호가 맞다')
    chats.send(id, { text: '하나 더' })
    expect(chats.get(id).archived).toBeFalsy()
    expect(() => chats.send(id, { text: '또' })).toThrow(/도는 중/)
    expect(() => chats.endDebate(id)).toThrow(/도는 중/)
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  })

  it('사용자가 더한 에이전트는 방에 없어도 @이름으로 참가한다 (Codex · Gemini와 같게)', async () => {
    const { chats } = make(() => '판정: 맞음 — 됨', () => SUM, undefined, { customIds: () => ['x-Antigravity'], otherFor: () => fake })
    const { id } = await open(chats, '/토론 맞아? @codex @antigravity')
    expect(chats.get(id).debate?.seats.map((s) => s.agent)).toEqual(['codex', 'x-Antigravity'])
    expect(chats.get(id).items.find((x) => x.kind === 'member' && x.by === 'x-Antigravity')).toMatchObject({ text: '방장 답' })
  })

  it('부르지 않으면 방장 말고 방 사람 모두, 한 사람뿐이면 방장도 참가한다. 하나만 부르면 열지 않는다', async () => {
    const { chats } = make(() => '판정: 맞음 — 됨', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(() => chats.send(c.id, { text: '/토론 맞아? @codex' })).toThrow(/둘 이상/)
    expect(() => chats.send(c.id, { text: '/토론 @codex @gemini' })).toThrow(/물음/)
    // 열지 못한 말은 중앙에 남지 않는다 (입력란에 그대로 있어 다시 보내면 두 번 남았다)
    expect(chats.get(c.id).items.filter((x) => x.kind === 'user').map((x) => x.kind === 'user' && x.text)).toEqual(['시작'])
    expect(chats.openDebate('맞아?', 'host').debate?.seats.map((s) => s.agent)).toEqual(['codex', 'claude-code'])
    chats.invite('gemini', 'user', 'talk')
    expect(chats.openDebate('맞아?', 'host').debate?.seats.map((s) => s.agent)).toEqual(['codex', 'gemini'])
    // 다음 시험이 같은 가짜 실행기를 쓰므로 연 토론이 끝나기를 기다린다
    await vi.waitFor(() => expect(chats.get(c.id).items.every((x) => x.kind !== 'debate' || x.state === 'done')).toBe(true))
  })

  it('멈춘 바로 뒤 더 물어도 앞 차례는 되살아나지 않는다: 정리는 한 번만', async () => {
    const gates: (() => void)[] = []
    let gate = Promise.resolve()
    const hold = () => { gate = new Promise<void>((r) => { gates.push(r) }) }
    const { chats, asked } = make(() => '판정: 맞음 — 됨', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'), () => gate)
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    hold()
    chats.send(c.id, { text: '/토론 맞아? @codex @gemini' })
    const line = chats.get(c.id).items.find((x) => x.kind === 'debate')
    if (line?.kind !== 'debate') throw new Error('토론 줄이 없다')
    chats.stop(line.chat)
    expect(chats.get(line.chat).state).toBe('stopped')
    hold()
    chats.send(line.chat, { text: '다시 맞아?' })
    gates[0]!() // 앞 차례의 답이 이제야 온다
    await new Promise((r) => setTimeout(r, 20))
    expect(asked.filter((a) => stageOf(a.o.prompt) === 'sum')).toHaveLength(0)
    gates[1]!()
    await vi.waitFor(() => expect(chats.get(line.chat).state).toBe('idle'))
    expect(asked.filter((a) => stageOf(a.o.prompt) === 'sum')).toHaveLength(1)
    expect(chats.get(line.chat).items.filter((x) => x.kind === 'member' && x.stage === 'sum')).toHaveLength(1)
  })

  it('멈춘 토론을 「이어 하기」로 다시 돌리면 원래 물음으로 묻고, 정리와 기록에도 그 물음이 남는다', async () => {
    const { chats, asked } = make(() => '판정: 맞음 — 됨', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const id = chats.openDebate('이 부등식이 맞아?', 'user', ['codex', 'gemini']).id
    chats.stop(id)
    expect(chats.get(id).state).toBe('stopped')
    asked.length = 0
    chats.resume(id, true)
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asked.length).toBeGreaterThan(0)
    for (const a of asked) { expect(a.o.prompt).toContain('이 부등식이 맞아?'); expect(a.o.prompt).not.toContain('이어서 해 주세요') }
    expect(members(chats, id).filter((x) => x.stage === 'sum')).toHaveLength(1)
    expect(chats.get(id).items.filter((x) => x.kind === 'user').map((x) => x.text)).toEqual(['이 부등식이 맞아?', '이 부등식이 맞아?'])
  })

  describe('물음과 결론의 짝 · 첨부 · 멈추기 · 결론 보존 (12/29)', () => {
    const idle = (chats: DebateChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    const lineOf = (chats: DebateChats, central: string) => chats.get(central).items.find((x) => x.kind === 'debate')
    /** 물음마다 다른 결론 */
    const two = () => {
      const second = (p: string) => p.includes('둘째는?')
      return make((p) => (second(p) ? '판정: 틀림 — 아님' : '판정: 맞음 — 됨'), (p) => (stageOf(p) === 'sum' ? (second(p) ? '고른 안: 둘째 결론' : '고른 안: 첫 결론') : second(p) ? '판정: 틀림 — 아니다' : '판정: 맞음 — 그렇다'))
    }

    it('더 묻고 끝내면 뒤 물음과 뒤 결론을, 뒤 물음을 멈추고 끝내면 앞 물음과 앞 결론을 함께 남긴다', async () => {
      const { chats } = two(), { central, id } = await open(chats, '/토론 첫째는? @codex @gemini')
      chats.send(id, { text: '둘째는?' })
      expect(lineOf(chats, central)).toMatchObject({ q: '둘째는?', state: 'running' })
      await idle(chats, id)
      chats.endDebate(id)
      expect(chats.roomState().log.recent[0]).toMatchObject({ q: '둘째는?', line: '둘째 결론', votes: [{ agent: 'codex', v: 'no' }, { agent: 'gemini', v: 'no' }] })
      expect(lineOf(chats, central)).toMatchObject({ q: '둘째는?', line: '둘째 결론', votes: ['no', 'no'] })

      turns.length = 0
      const { chats: late } = two(), b = await open(late, '/토론 첫째는? @codex @gemini')
      late.send(b.id, { text: '둘째는?' })
      late.stop(b.id)
      late.endDebate(b.id)
      expect(late.roomState().log.recent[0]).toMatchObject({ q: '첫째는?', line: '첫 결론', votes: [{ agent: 'codex', v: 'yes' }, { agent: 'gemini', v: 'yes' }] })
      expect(lineOf(late, b.central)).toMatchObject({ q: '첫째는?', line: '첫 결론' })
      late.send(b.central, { text: '계속' })
      await vi.waitFor(() => expect(turns).toHaveLength(2))
      expect(turns[1]).toContain('[Debate ended: "첫째는?" (Codex, Gemini) — agree — 첫 결론')
      expect(turns[1]).toContain('A later question had no summary: "둘째는?"')
    })

    it('정리 없이 끝낸 토론은 판정 기록에 남기지 않고, 방장에게 결론이 없다고 알린다', async () => {
      const { chats } = two()
      const c = chats.talk('시작')
      await idle(chats, c.id)
      const d = chats.openDebate('첫째는?', 'user', ['codex', 'gemini'])
      chats.stop(d.id)
      chats.endDebate(d.id)
      expect(chats.roomState().log.total).toBe(0)
      chats.send(c.id, { text: '계속' })
      await vi.waitFor(() => expect(turns).toHaveLength(2))
      expect(turns[1]).toContain('[Debate ended without a summary: "첫째는?"')
    })

    it('붙인 것은 각자 답 · 사회자 · 물음의 답에 모두 가고, 더 물을 때도 다시 간다', async () => {
      const { chats, asked } = make(() => '판정: 틀림 — 아님', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'))
      const c = chats.talk('시작')
      await idle(chats, c.id)
      chats.send(c.id, { text: '/토론 맞아? @codex @gemini', attach: [{ kind: 'selection', ref: 'notes/a.md', label: '고른 글', text: `E = kT ${'가'.repeat(1500)} 끝표시` }] })
      const line = lineOf(chats, c.id)
      if (line?.kind !== 'debate') throw new Error('토론 줄이 없다')
      await idle(chats, line.chat)
      expect(asked.filter((a) => stageOf(a.o.prompt) !== 'sum')).toHaveLength(6)
      for (const a of asked) expect(a.o.prompt.includes('> E = kT'), stageOf(a.o.prompt)).toBe(stageOf(a.o.prompt) !== 'sum')
      asked.length = 0
      chats.send(line.chat, { text: '다시' })
      await idle(chats, line.chat)
      expect(asked[0]!.o.prompt).toContain('> E = kT')
      expect(asked[0]!.o.prompt).toContain('끝표시')
    })

    it('토론을 멈추면 묻고 있던 실행도 끝난다', async () => {
      const { chats, asked } = make(() => '', () => '', () => new Promise(() => {}))
      const d = chats.openDebate('맞아?', 'user', ['codex', 'gemini'])
      await vi.waitFor(() => expect(asked).toHaveLength(2))
      chats.stop(d.id)
      expect(asked.map((a) => a.o.signal?.aborted)).toEqual([true, true])
      await vi.waitFor(() => expect(chats.get(d.id).items.flatMap((x) => (x.kind === 'member' ? [x.error] : []))).toEqual(['멈췄습니다', '멈췄습니다']))
      expect(chats.roomState().asking).toEqual([])
    })

    it('앱이 닫히며 끊긴 토론은 오류나 정리로 넘어가지 않고, 다시 켜면 멈춘 토론이다', async () => {
      const { chats, asked } = make(() => '', () => '', () => new Promise(() => {}))
      const d = chats.openDebate('맞아?', 'user', ['codex', 'gemini'])
      await vi.waitFor(() => expect(asked).toHaveLength(2))
      chats.stopAll()
      await new Promise((r) => setTimeout(r, 20))
      expect(chats.get(d.id).state).toBe('running')
      expect(chats.get(d.id).items.some((x) => x.kind === 'error')).toBe(false)
    })

    it('빈 답을 한 참가자는 뒤의 물음과 정리에 들지 않는다', async () => {
      const { chats, asked } = make(() => '', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'))
      const { id } = await open(chats, '/토론 맞아? @codex @gemini')
      expect(chats.get(id).items.find((x) => x.kind === 'member' && x.by === 'codex')).toMatchObject({ error: '답이 비었습니다' })
      expect(asked.at(-1)!.o.prompt).not.toContain('답 A:')
    })

    it('물음 속의 @단어는 그대로 둔다', async () => {
      const { chats } = two(), { id } = await open(chats, '/토론 @property가 맞아? @Codex랑 @Gemini')
      expect(chats.get(id).debate?.q).toBe('@property가 맞아?')
    })

    it('방장이 받지 못한 결론은 앱이 다시 켜져도 남고, 한 번만 간다', async () => {
      const { chats, dir } = two(), { central, id } = await open(chats, '/토론 첫째는? @codex @gemini')
      chats.endDebate(id)
      chats.stopAll()
      const again = new DebateChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
      again.send(central, { text: '계속' })
      await vi.waitFor(() => expect(turns).toHaveLength(2))
      expect(turns[1]).toContain('첫 결론')
      await idle(again, central)
      again.send(central, { text: '또' })
      await vi.waitFor(() => expect(turns).toHaveLength(3))
      expect(turns[2]).not.toContain('Debate ended')
      expect(JSON.parse(fs.readFileSync(path.join(dir, 'agent-room-news.json'), 'utf8'))).toEqual([])
    })
  })

  describe('어느 대화에서나 (명세 168)', () => {
    const typed = (text: string) => ({ text, typed: true })
    const lineOf = (chats: DebateChats, id: string) => chats.get(id).items.flatMap((x) => (x.kind === 'debate' ? [x] : [])).at(-1)
    const idle = (chats: DebateChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    const sides = () => make(() => '판정: 맞음 — 됨', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 그렇다'))
    const ask = async (chats: DebateChats, id: string) => {
      chats.send(id, typed('/토론 맞아? @codex @gemini'))
      const chat = lineOf(chats, id)?.chat
      if (!chat) throw new Error('토론 줄이 없다')
      await idle(chats, chat)
      return chat
    }

    it('C5 중앙 · 프로젝트 · 앱 고치기 · 지식 대화에서 열리고 부른 대화에 한 줄이 남는다. 그 대화의 에이전트는 깨어나지 않는다', async () => {
      const { chats } = sides()
      for (const b of [{ rid: 'p1' }, { rid: '_app' }, { rid: '_library' }]) {
        const c = chats.create({ rid: 'p1', text: '첫 일' })
        await idle(chats, c.id)
        Object.assign(chats['chats'].get(c.id)!, b) // 앱 고치기 대화는 앱 저장소가 있어야 만들어진다
        const before = turns.length, users = chats.get(c.id).items.filter((x) => x.kind === 'user').length
        const id = await ask(chats, c.id)
        expect(chats.get(id).debate).toMatchObject({ from: { id: c.id, rid: b.rid }, by: 'user' })
        expect(chats.get(id).debate?.central).toBeUndefined()
        expect(lineOf(chats, c.id)).toMatchObject({ state: 'done', said: '/토론 맞아? @codex @gemini', q: '맞아?' })
        expect(turns).toHaveLength(before)
        expect(chats.get(c.id).items.filter((x) => x.kind === 'user')).toHaveLength(users)
      }
    })

    it('C5 토론 안과 보관한 대화에서는 까닭을 알리고 아무것도 남기지 않는다. 다른 대화가 전한 말로는 열리지 않는다', async () => {
      const { chats } = sides(), c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      const id = await ask(chats, c.id)
      expect(() => chats.send(id, typed('/토론 또?'))).toThrow(/토론 안에서는/)
      const n = chats.get(c.id).items.length
      expect(() => chats.send(c.id, typed('/토론 @codex @gemini'))).toThrow(/물음을/)
      expect(() => chats.send(c.id, typed('/토론 맞아? @codex'))).toThrow(/둘 이상/)
      expect(chats.get(c.id).items).toHaveLength(n)
      chats.send(c.id, { text: '/토론 맞아? @codex @gemini' }) // 사용자가 화면에서 쓴 말이 아니다
      await idle(chats, c.id)
      expect(turns.at(-1)).toContain('/토론 맞아?')
      chats.archive(c.id, true)
      expect(() => chats.send(c.id, typed('/토론 맞아? @codex @gemini'))).toThrow(/보관한 대화/)
      expect(chats.get(c.id).archived).toBe(true)
    })

    it('C12 토론이 꺼져 있으면 /토론은 보통 말로 그 대화의 에이전트에게 간다', async () => {
      const { chats } = make(() => '', () => '', undefined, {}, { groupRoom: () => false }), c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      chats.send(c.id, typed('/토론 맞아?'))
      await vi.waitFor(() => expect(turns.at(-1)).toContain('/토론 맞아?'))
      expect(lineOf(chats, c.id)).toBeUndefined()
    })

    it('C6 부른 대화의 요청 · 마지막 답이 각자 답 · 사회자 · 물음의 답에 모두 가고, 토론에 남는다. 더 물을 때도 간다', async () => {
      const { chats, asked } = make(() => '판정: 틀림 — 아님', (p) => (isHost(p) ? host(p) : '판정: 맞음 — 됨'))
      const c = chats.create({ rid: 'p1', text: '부호를 확인해 줘' })
      await idle(chats, c.id)
      const id = await ask(chats, c.id), has = (p: string) => p.includes('First request: 부호를 확인해 줘') && p.includes("The agent's latest answer: 방장 답")
      expect(asked.filter((a) => stageOf(a.o.prompt) !== 'sum')).toHaveLength(6)
      for (const a of asked) expect(has(a.o.prompt), stageOf(a.o.prompt)).toBe(stageOf(a.o.prompt) !== 'sum')
      expect(chats.get(id).debate?.brought).toContain('부호를 확인해 줘')
      asked.length = 0
      chats.send(id, typed('다시'))
      await idle(chats, id)
      expect(has(asked[0]!.o.prompt)).toBe(true)
    })

    it('C7 끝내면 부른 대화의 줄에만 결론이 적히고, 그 대화의 에이전트와 중앙은 받지 않는다', async () => {
      const { chats, dir } = sides(), c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      const id = await ask(chats, c.id)
      expect(lineOf(chats, c.id)?.sum).toBeUndefined()
      chats.endDebate(id)
      expect(lineOf(chats, c.id)).toMatchObject({ state: 'ended', line: '답 A — 부등호가 맞다', sum: SUM })
      expect(chats.get(id).archived).toBe(true)
      expect(fs.existsSync(path.join(dir, 'agent-room-news.json'))).toBe(false)
      chats.send(c.id, typed('이어서'))
      await idle(chats, c.id)
      expect(turns.at(-1)).not.toContain('부등호가 맞다')
      expect(chatDigest(countsOnly(chats.get(c.id)), 20)).not.toContain('부등호가 맞다')
    })

    it('C7 부른 대화가 보관되어 압축된 뒤에 끝내도 결론이 줄에 적힌다', async () => {
      const { chats, dir } = sides(), c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      const id = await ask(chats, c.id), stored = chats['chats'].get(c.id)!
      chats.archive(c.id, true)
      expect(pack(path.join(dir, 'chats'), stored)).toBe(true)
      expect(stored.items).toEqual([])
      chats.endDebate(id)
      expect(lineOf(chats, c.id)).toMatchObject({ state: 'ended', sum: SUM })
    })

    it('대화 목록의 줄에는 가져온 글을 싣지 않는다 (길면 2만 자)', async () => {
      const { chats } = sides(), c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      const id = await ask(chats, c.id)
      expect(chats.list().find((r) => r.id === id)?.debate).toMatchObject({ from: { id: c.id } })
      expect(chats.list().find((r) => r.id === id)?.debate?.brought).toBeUndefined()
      expect(chats.get(id).debate?.brought).toContain('첫 일')
    })

    it('C3 참가자는 부른 대화의 폴더를 읽는다. 격리된 대화면 Codex만 열고, 다른 참가자는 받은 글만 본다', async () => {
      const at: Record<string, { cwd: string; prompt: string }[]> = { codex: [], gemini: [] }
      const others = { gemini: async function* (i: RunInput): AsyncGenerator<RunEvent> { at.gemini!.push(i); yield { type: 'text', text: '판정: 맞음 — 됨' }; yield { type: 'result', ok: true } } }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-debate-'))
      dirs.push(dir)
      const boxed: AgentRunner = Object.assign(async function* (): AsyncGenerator<RunEvent> { yield { type: 'session', id: 's' }; yield { type: 'result', ok: true } }, { side: async () => SUM })
      const chats = new DebateChats({ dir: path.join(dir, 'chats'), runner: boxed, limit: 4, project: (rid) => ({ repo: path.join(dir, rid), title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review: async (o) => { at.codex!.push(o); return '판정: 맞음 — 됨' }, others })
      const c = chats.create({ rid: 'p1', text: '첫 일' })
      await idle(chats, c.id)
      await ask(chats, c.id)
      expect([at.codex![0]!.cwd, at.gemini![0]!.cwd]).toEqual([path.join(dir, 'p1'), path.join(dir, 'p1')])
      expect(at.gemini![0]!.prompt).toContain('If you have tools that open files')
      box.on = true // 격리에 든 폴더
      try { await ask(chats, c.id) } finally { box.on = false }
      expect([at.codex!.at(-1)!.cwd, at.gemini!.at(-1)!.cwd]).toEqual([path.join(dir, 'p1'), path.join(dir, '_central')])
      Object.assign(chats['chats'].get(c.id)!, { isolated: true })
      await ask(chats, c.id)
      expect([at.codex!.at(-1)!.cwd, at.gemini!.at(-1)!.cwd]).toEqual([path.join(dir, 'p1'), path.join(dir, '_central')])
      expect(at.gemini!.at(-1)!.prompt).toContain('If you have tools that open files')
    })
  })

  it('정리의 고른 안 줄을 뽑는다', () => {
    expect(pickLine(SUM)).toBe('답 A — 부등호가 맞다')
    expect(pickLine('**고른 안:** B')).toBe('B')
    expect(pickLine('그냥 한 줄')).toBe('그냥 한 줄')
  })
  it('아무도 답하지 못하면 정리를 묻지 않고 오류로 멈춘다 (없는 답으로 「고른 안」을 지어내지 않게)', async () => {
    const { chats, asked } = make(() => { throw new Error('연결 안 됨') }, (p) => { if (stageOf(p) === 'sum') return SUM; throw new Error('로그인 필요') })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '/토론 식 (3)이 맞는지 @Codex @Gemini' })
    const line = chats.get(c.id).items.find((x) => x.kind === 'debate')
    if (line?.kind !== 'debate') throw new Error('토론 줄이 없다')
    await vi.waitFor(() => expect(chats.get(line.chat).state).toBe('error'))
    const d = chats.get(line.chat)
    expect(asked.some((a) => stageOf(a.o.prompt) === 'sum')).toBe(false)
    expect(d.items.some((x) => x.kind === 'member' && x.stage === 'sum')).toBe(false)
    expect(d.items.at(-1)).toMatchObject({ kind: 'error' })
    expect(d.debate?.step).toBe('done')
    const after = chats.get(c.id).items.find((x) => x.kind === 'debate')
    expect(after).toMatchObject({ state: 'done' })
    expect(after && 'line' in after ? after.line : undefined).toBeUndefined()
  })

})
