// 토론 (11/20 「토론 + 정해진 4단계」): 각자 답 → 서로 비판(이름 가림) → 고친 답(새 근거) → 정리, 끝내면 기록 · 중앙 결론 · 보관
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { DebateChats, pickLine } from './agentDebate.js'
import type { OtherRunners } from './agentOthers.js'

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
  const make = (codex: (p: string) => string, side: (p: string) => string, wait: () => Promise<void> = async () => {}, others: OtherRunners = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-debate-'))
    dirs.push(dir)
    const asked: { who: 'codex' | 'side'; o: Ask }[] = []
    const runner = Object.assign(fake, { side: async (o: Ask) => { asked.push({ who: 'side', o }); await wait(); return side(o.prompt) } })
    const review = vi.fn(async (o: Ask) => { asked.push({ who: 'codex', o }); await wait(); return codex(o.prompt) })
    const chats = new DebateChats({ dir: path.join(dir, 'chats'), runner, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, review, ...others })
    return { chats, dir, asked }
  }
  const stageOf = (p: string) => (p.includes('sum up a debate') ? 'sum' : p.includes('This is the critique step') ? 'critique' : p.includes('This is the revise step') ? 'revise' : 'answer')
  const SUM = '동의: (3)의 꼴\n갈린 곳: 없음\n고른 안: 답 A — 부등호가 맞다'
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

  it('/토론은 따로 연 대화에서 네 단계를 돈다: 각자 답은 서로 못 보고, 비판은 이름을 가리고, 판정을 바꾸면 입장 바꿈 · 새 근거가 없으면 표시', async () => {
    const { chats, asked } = make(
      (p) => ({ answer: '판정: 틀림 — 부등호가 반대', critique: '→ 답 B: 부등호 방향을 확인하지 않음', revise: '판정: 맞음 — 다시 보니\n새 근거: 쪽 4의 정의' })[stageOf(p) as 'answer'] ?? '',
      (p) => (stageOf(p) === 'sum' ? SUM : stageOf(p) === 'critique' ? '→ 답 A: 정의를 잘못 읽음' : '판정: 맞음 — (3)이 나옴'),
    )
    const { central, id } = await open(chats, '/토론 식 (3)이 맞는지 판정해 줘 @Codex @Gemini')
    expect(turns).toHaveLength(1) // 방장은 토론에 끼지 않는다
    const c = chats.get(id)
    expect(c.rid).toBe('_debate')
    expect(c.debate).toMatchObject({ q: '식 (3)이 맞는지 판정해 줘', seats: [{ agent: 'codex' }, { agent: 'gemini' }], rounds: 1, skip: true, step: 'done' })
    const ms = c.items.flatMap((x) => (x.kind === 'member' ? [x] : []))
    expect(ms.map((x) => `${x.stage}:${x.by}:${x.label ?? ''}`)).toEqual(['answer:codex:A', 'answer:gemini:B', 'critique:codex:A', 'critique:gemini:B', 'revise:codex:A', 'revise:gemini:B', 'sum:claude-code:'])
    const prompts = asked.map((a) => a.o.prompt)
    for (const p of prompts.slice(0, 2)) { expect(p).toContain('cannot see the others'); expect(p).not.toContain('부등호가 반대'); expect(p).not.toContain('(3)이 나옴') }
    const crit = prompts.find((p) => stageOf(p) === 'critique' && p.includes('Your own answer is 답 A'))!
    expect(crit).toContain('답 B:\n판정: 맞음')
    expect(crit).not.toMatch(/Gemini|Codex/)
    expect(ms[4]).toMatchObject({ verdict: 'yes', prev: 'no' })
    expect(ms[4]!.bare).toBeUndefined()
    expect(ms[6]).toMatchObject({ votes: ['yes', 'yes'], changed: 1, text: SUM })
    expect(ms[6]!.verdict).toBeUndefined()
    const sum = prompts.at(-1)!
    expect(sum).toContain('do not vote')
    expect(sum).toContain('답 A (changed position after critique)')
    expect(sum).not.toMatch(/Gemini|Codex/)
    expect(chats.get(central).items.find((x) => x.kind === 'debate')).toMatchObject({ state: 'done', votes: ['yes', 'yes'], changed: 1, line: '답 A — 부등호가 맞다' })
  })

  it('토론방은 대화 만들기로 열지 못한다: 프로젝트 도구를 받는 길이 된다 (12/5)', () => {
    const { chats } = make(() => '', () => '')
    expect(() => chats.create({ rid: '_debate', text: '물음' })).toThrow(/\/토론/)
  })

  it('새 근거 없이 판정을 바꾸면 근거 없는 바꿈(bare)', async () => {
    const { chats } = make(
      (p) => (stageOf(p) === 'answer' ? '판정: 틀림 — 반대' : stageOf(p) === 'revise' ? '판정: 맞음 — 다들 맞다니' : '→ 답 B: 없음'),
      (p) => (stageOf(p) === 'sum' ? SUM : stageOf(p) === 'critique' ? '→ 답 A: 틀림' : '판정: 맞음 — 됨'),
    )
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    const rev = chats.get(id).items.find((x) => x.kind === 'member' && x.stage === 'revise' && x.by === 'codex')
    expect(rev).toMatchObject({ prev: 'no', bare: true })
  })

  it('모두 같은 판정이면 비판을 건너뛰고 바로 정리, 비판 0번이면 정리만', async () => {
    const { chats } = make(() => '판정: 맞음 — 됨', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'))
    const { id } = await open(chats, '/debate 맞아? @codex @gemini')
    expect(chats.get(id).items.flatMap((x) => (x.kind === 'member' ? [x.stage] : []))).toEqual(['answer', 'answer', 'sum'])
  })

  it('설정: 회수 · 참가자 · 정리 모델과 생각은 이 토론에 쓰이고 다음 토론의 기본이 된다', async () => {
    const { chats, asked, dir } = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    expect(asked.at(-1)?.o).toMatchObject({ model: 'opus', effort: 'medium' }) // 처음 기본: 정리는 Opus
    expect(() => chats.debateSettings(id, { seats: [{ agent: 'codex' }, { agent: 'codex' }] })).toThrow(/두 번/)
    chats.debateSettings(id, { rounds: 0, seats: [{ agent: 'codex', model: 'gpt-x', effort: 'high' }, { agent: 'gemini' }], judge: { agent: 'claude-code', model: 'sonnet', effort: 'low' } })
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'agent-room.json'), 'utf8')).debate).toMatchObject({ rounds: 0, judge: { model: 'sonnet' }, seats: [{ agent: 'codex', model: 'gpt-x' }, { agent: 'gemini' }] })
    asked.length = 0
    chats.send(id, { text: '다시 봐 줘' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asked.find((a) => a.who === 'codex')?.o).toMatchObject({ model: 'gpt-x', effort: 'high' })
    expect(asked.at(-1)?.o).toMatchObject({ model: 'sonnet', effort: 'low' })
    expect(asked.find((a) => a.who === 'codex')?.o.prompt).toContain('Summary: 동의')
    expect(asked.filter((a) => stageOf(a.o.prompt) === 'critique')).toHaveLength(0)
    // 다음 토론은 고른 값으로 시작한다
    const { id: next } = await open(chats, '/토론 또 맞아? @codex @gemini')
    expect(chats.get(next).debate).toMatchObject({ rounds: 0, judge: { model: 'sonnet' }, seats: [{ agent: 'codex', model: 'gpt-x', effort: 'high' }, { agent: 'gemini' }] })
  })

  it('정리에 「기본 모델」을 고르면 Claude의 기본 모델(default)로 묻는다: 모델을 빼면 곁 질문의 작은 모델(haiku)로 돌았다', async () => {
    const { chats, asked } = make(() => '판정: 틀림 — 아님', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'))
    const { id } = await open(chats, '/토론 맞아? @codex @gemini')
    chats.debateSettings(id, { rounds: 0, judge: { agent: 'claude-code' } })
    asked.length = 0
    chats.send(id, { text: '다시' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asked.at(-1)).toMatchObject({ who: 'side', o: { model: 'default' } })
    expect(asked.find((a) => a.who === 'codex')?.o.model).toBeUndefined()
  })

  it('토론 끝내기: 기록에 한 줄, 중앙 줄에 결론, 대화는 보관함. 방장은 다음 차례에 결론을 받는다. 더 물으면 꺼내 다시 돈다', async () => {
    const { chats } = make(() => '판정: 맞음 — 됨', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'))
    const { central, id } = await open(chats, '/토론 맞아? @codex @gemini')
    const ended = chats.endDebate(id)
    expect(ended.archived).toBe(true)
    expect(chats.roomState().log.recent[0]).toMatchObject({ q: '맞아?', mode: 'debate', chat: id, rounds: 0, line: '답 A — 부등호가 맞다', votes: [{ agent: 'codex', v: 'yes' }, { agent: 'gemini', v: 'yes' }] })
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
    const { chats } = make(() => '판정: 맞음 — 됨', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'))
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(() => chats.send(c.id, { text: '/토론 맞아? @codex' })).toThrow(/둘 이상/)
    expect(() => chats.send(c.id, { text: '/토론 @codex @gemini' })).toThrow(/물음/)
    // 열지 못한 말은 중앙에 남지 않는다 (입력란에 그대로 있어 다시 보내면 두 번 남았다)
    expect(chats.get(c.id).items.filter((x) => x.kind === 'user').map((x) => x.kind === 'user' && x.text)).toEqual(['시작'])
    expect(chats.openDebate('맞아?', 'host').debate?.seats.map((s) => s.agent)).toEqual(['codex', 'claude-code'])
    chats.invite('gemini', 'user', 'talk')
    expect(chats.openDebate('맞아?', 'host').debate?.seats.map((s) => s.agent)).toEqual(['codex', 'gemini'])
  })

  it('멈춘 바로 뒤 더 물어도 앞 차례는 되살아나지 않는다: 정리는 한 번만', async () => {
    const gates: (() => void)[] = []
    let gate = Promise.resolve()
    const hold = () => { gate = new Promise<void>((r) => { gates.push(r) }) }
    const { chats, asked } = make(() => '판정: 맞음 — 됨', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 그렇다'), () => gate)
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

    it('붙인 것은 각자 답 · 비판 · 고친 답에 모두 가고, 더 물을 때도 다시 간다', async () => {
      const { chats, asked } = make((p) => (stageOf(p) === 'critique' ? '→ 답 B: 틀림' : '판정: 틀림 — 아님'), (p) => (stageOf(p) === 'sum' ? SUM : stageOf(p) === 'critique' ? '→ 답 A: 틀림' : '판정: 맞음 — 됨'))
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

    it('빈 답을 한 참가자는 비판과 정리에 들지 않는다', async () => {
      const { chats, asked } = make(() => '', (p) => (stageOf(p) === 'sum' ? SUM : '판정: 맞음 — 됨'))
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
