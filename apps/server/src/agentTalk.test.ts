// 대화끼리 말하기 (명세 111): 두 층 · 부탁과 알림 · 깨우기 예산 · 깨우기 예외. 규칙마다 시험 하나
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { TALK_TURNS, TALK_WAIT_MIN, type TalkLine, type TurnsCard } from '@rw/core/contract/agentTalk'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'
import { relayedFromShare, shareItems } from './agentShare.js'
import { TalkLedger } from './talkLedger.js'

type User = Extract<ChatItem, { kind: 'user' }>
const OVER = TALK_WAIT_MIN * 60_000 + 1000

describe('대화끼리 말하기 (명세 111)', () => {
  const dirs: string[] = []
  const made: CentralChats[] = []
  const seen: RunInput[] = []
  let release: (() => void) | undefined
  // [hold] = release까지 일하는 중 · [card] = 허락 카드를 띄우고 기다림
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { release = r })
    if (input.prompt.includes('[card]')) await input.canUseTool('Bash', { command: 'rm out.txt' })
    yield { type: 'text', text: '끝' }
    yield { type: 'result', ok: true }
  }
  const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-talk-'))) => {
    if (!dirs.includes(dir)) dirs.push(dir)
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 5
    chats.talkMs = 5
    made.push(chats)
    return { chats, dir }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const open = async (chats: CentralChats, title: string, rid = 'chiral', text = title) => {
    const c = chats.create({ rid, text, title })
    if (!text.includes('[')) await idle(chats, c.id)
    return c.id
  }
  const say = (chats: CentralChats, id: string, text: string) => chats.send(id, { text, typed: true } as SendBody)
  const users = (chats: CentralChats, id: string) => chats.get(id).items.filter((i): i is User => i.kind === 'user')
  const lines = (chats: CentralChats, id: string) => chats.get(id).items.filter((i): i is TalkLine => i.kind === 'talk')
  const cards = (chats: CentralChats, id: string) => chats.get(id).items.filter((i): i is TurnsCard => i.kind === 'turns')
  const prompts = (text: string) => seen.filter((s) => s.prompt.includes(text)).map((s) => s.prompt)
  const quiet = () => new Promise((r) => setTimeout(r, 40))
  const ledger = (dir: string) => new TalkLedger(path.join(dir, 'talks.ledger'))
  /** 예산을 다 쓴다: 부탁 하나가 두 차례 */
  const spend = async (chats: CentralChats, from: string, to: string) => {
    for (let i = 0; i < TALK_TURNS / 2; i++) expect(chats.message(from, { kind: 'ask', to, text: `부탁 ${i}` }).result).toBe('sent')
    await vi.waitFor(() => expect(prompts(`부탁 ${TALK_TURNS / 2 - 1}`).length).toBeGreaterThan(0))
    await idle(chats, to)
  }
  afterEach(() => { release?.(); for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; release = undefined })

  describe('두 층', () => {
    it('C1 · C2 주 대화만 대화를 열고, 요청에 다른 프로젝트 값이 있어도 그 대화의 프로젝트에 연다', async () => {
      const { chats } = make()
      const main = await open(chats, '키랄')
      expect(() => chats.openByMain(main, { title: '가', task: '일' })).toThrow(/주 대화만|main conversation/)
      markMain(chats, main)
      const r = chats.openByMain(main, { title: '경계 조건', task: '경계를 확인', project: 'other', rid: 'other' } as { title: string; task: string })
      const kid = chats.get(r.id!)
      expect(kid).toMatchObject({ rid: 'chiral', title: '경계 조건', openedBy: { kind: 'chat', id: main, title: '키랄' } })
      expect(kid.main).toBeUndefined()
      expect(users(chats, kid.id)[0]).toMatchObject({ relayed: true, from: { id: main, what: 'open' } })
      await vi.waitFor(() => expect(prompts('경계를 확인')[0]).toContain('never the user\'s approval'))
      // 하위 대화는 열지 못한다
      expect(() => chats.openByMain(kid.id, { title: '셋째 층', task: '일' })).toThrow(/주 대화만|main conversation/)
      expect(chats.list().filter((c) => c.rid === 'other')).toEqual([])
    })
  })

  it('명세 168 C11 주 대화의 검토는 자기가 연 하위 대화의 마지막 보고를 함께 읽는다. 하위 대화의 검토에는 들지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-talk-')), read: string[] = []
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, review: async (o) => { read.push(o.prompt); return '고칠 것 없음' }, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.talkMs = 5
    made.push(chats)
    const main = await open(chats, '키랄')
    markMain(chats, main)
    const kid = chats.openByMain(main, { title: '경계 조건', task: '경계를 확인' }).id!
    await idle(chats, kid)
    await idle(chats, main)
    const reviewed = async (id: string) => { chats.review(id, false, ['codex']); await vi.waitFor(() => expect(chats.get(id).items.filter((x) => x.kind === 'review').every((x) => x.kind === 'review' && x.text)).toBe(true)); return read.at(-1)! }
    expect(await reviewed(main)).toContain('Report of "경계 조건":')
    expect(chats.get(main).items.some((x) => x.kind === 'review' && x.reports === 1)).toBe(true)
    // 이미 본 보고는 다음 검토에 다시 넣지 않는다
    expect(await reviewed(main)).not.toContain('Report of')
    expect(await reviewed(kid)).not.toContain('Report of')
  })

  it('명세 168 C4 하위 대화의 검토가 모두 끝나면 주 대화에 한 줄만 남기고 깨우지 않는다. 주 대화는 다음 차례에 수만 읽는다', async () => {
    const answers = new Map<string, (v: string) => void>()
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-talk-'))
    dirs.push(dir)
    const late = (name: string): AgentRunner => async function* (): AsyncIterable<RunEvent> { const text = await new Promise<string>((r) => answers.set(name, r)); if (text) yield { type: 'text', text }; yield { type: 'result', ok: true } }
    const chats = new CentralChats({ dir, runner: fake, others: { gemini: late('gemini') }, review: () => new Promise<string>((r) => answers.set('codex', r)), limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.talkMs = 5
    made.push(chats)
    const main = await open(chats, '키랄')
    markMain(chats, main)
    const kid = chats.openByMain(main, { title: '경계 조건', task: '경계를 확인' }).id!
    await idle(chats, kid)
    const turns = seen.length, was = lines(chats, main).length
    chats.review(kid, false, ['codex', 'gemini'])
    await vi.waitFor(() => expect(answers.size).toBe(2))
    answers.get('codex')!('고칠 것: 비밀 부호\n볼 것: 가정')
    await quiet()
    expect(lines(chats, main)).toHaveLength(was) // 하나가 남았다
    answers.get('gemini')!('')
    await vi.waitFor(() => expect(lines(chats, main)).toHaveLength(was + 1))
    expect(lines(chats, main).at(-1)).toMatchObject({ what: 'review', to: { id: kid, title: '경계 조건' }, reviews: [{ by: 'codex', fix: 1, look: 1 }, { by: 'gemini', fix: 0, look: 0, failed: true }] })
    await quiet()
    expect(seen).toHaveLength(turns) // 깨우지 않았다
    say(chats, main, '이어서')
    await vi.waitFor(() => expect(prompts('Codex: 1 to fix, 1 to double-check; Gemini: failed')).toHaveLength(1))
    expect(prompts('이어서')[0]).not.toContain('비밀 부호')
    await idle(chats, main)
    // 주 대화가 열지 않은 대화의 검토는 줄을 남기지 않는다
    const loose = await open(chats, '따로')
    chats.review(loose, false, ['codex'])
    await quiet()
    answers.get('codex')!('고칠 것 없음')
    await quiet()
    expect(lines(chats, main)).toHaveLength(was + 1)
  })

  describe('부탁 · 답 · 알림', () => {
    it('부탁은 받는 쪽을, 그 답은 부탁한 쪽을 깨운다. 두 쪽에 무엇으로 왔는지 남는다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      const { ask } = chats.message(a, { kind: 'ask', to: b, text: '식 (3)이 맞나' })
      await vi.waitFor(() => expect(prompts('식 (3)이 맞나')).toHaveLength(1))
      expect(prompts('식 (3)이 맞나')[0]).toContain(`replyTo: ${ask}`)
      await idle(chats, b)
      expect(users(chats, b).at(-1)).toMatchObject({ text: '식 (3)이 맞나', relayed: true, from: { id: a, title: '가', what: 'ask' } })
      expect(users(chats, b).at(-1)!.point).toBeUndefined() // 되돌리기는 사용자 말에만
      expect(lines(chats, a)).toMatchObject([{ id: ask, what: 'ask', state: 'wait', to: { id: b } }])
      chats.message(b, { kind: 'tell', to: a, text: '맞다', replyTo: ask! })
      await vi.waitFor(() => expect(prompts('맞다')).toHaveLength(1))
      await idle(chats, a)
      expect(users(chats, a).at(-1)).toMatchObject({ text: '맞다', from: { id: b, what: 'answer' } })
      expect(lines(chats, a)[0]!.state).toBe('answered')
    })

    it('쉬는 대화에는 부탁도 답도 기다리지 않고 바로 전한다 (차례 뒤 모으는 시간은 일하던 대화에만)', async () => {
      const { chats } = make()
      chats.talkMs = 60_000
      const a = await open(chats, '가'), b = await open(chats, '나')
      const { ask } = chats.message(a, { kind: 'ask', to: b, text: '묻는다' })
      await vi.waitFor(() => expect(prompts('묻는다')).toHaveLength(1)); await idle(chats, b)
      chats.message(b, { kind: 'tell', to: a, text: '답한다', replyTo: ask! })
      await vi.waitFor(() => expect(prompts('답한다')).toHaveLength(1))
    })

    it('알림은 깨우지 않고 다음 차례에 읽힌다. 알림에는 답하지 못한다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      expect(chats.message(a, { kind: 'tell', to: b, text: '표를 고쳤다' })).toEqual({ result: 'sent', to: '나' })
      await quiet()
      expect(prompts('표를 고쳤다')).toHaveLength(0)
      expect(users(chats, b).at(-1)).toMatchObject({ text: '표를 고쳤다', from: { what: 'tell' } }) // 화면에는 바로
      say(chats, b, '이어서 해')
      await vi.waitFor(() => expect(prompts('표를 고쳤다')).toHaveLength(1))
      expect(prompts('표를 고쳤다')[0]).toMatch(/표를 고쳤다[\s\S]*\[The user writes:\]\n이어서 해/)
      await idle(chats, b)
      say(chats, b, '한 번 더')
      await vi.waitFor(() => expect(prompts('한 번 더')).toHaveLength(1))
      expect(prompts('표를 고쳤다')).toHaveLength(1) // 한 번만
      expect(() => chats.message(b, { kind: 'tell', to: a, text: '고마워', replyTo: lines(chats, a)[0]!.id })).toThrow(/알림에는|no answer/)
    })

    it('다른 프로젝트의 대화 · 자기 자신 · 앱 고치기와 중앙 대화는 거절한다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), other = await open(chats, '밖', 'other')
      expect(() => chats.message(a, { kind: 'ask', to: other, text: '?' })).toThrow(/다른 프로젝트|another project/)
      expect(() => chats.message(a, { kind: 'ask', to: a, text: '?' })).toThrow()
      const c = chats.talk('시작')
      await idle(chats, c.id)
      expect(() => chats.message(c.id, { kind: 'ask', to: a, text: '?' })).toThrow(/프로젝트 대화끼리|Only conversations/)
      expect(lines(chats, a)).toEqual([])
    })
  })

  describe('깨우기 예산', () => {
    it('이어진 부탁은 한 예산을 함께 쓴다: 받은 대화가 또 부탁해도 뿌리의 차례를 쓴다', async () => {
      const { chats, dir } = make()
      const a = await open(chats, '가'), b = await open(chats, '나'), c = await open(chats, '다')
      chats.message(a, { kind: 'ask', to: b, text: '첫째' })
      await vi.waitFor(() => expect(prompts('첫째')).toHaveLength(1)); await idle(chats, b)
      chats.message(b, { kind: 'ask', to: c, text: '둘째' })
      expect(ledger(dir).used(a)).toBe(4)
      expect(ledger(dir).used(b)).toBe(0)
    })

    it('모자라면 보내기 전에 막고 뿌리 대화에 카드 하나를 연다. 막힌 말은 그 카드에 모인다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      await spend(chats, a, b)
      expect(chats.message(a, { kind: 'ask', to: b, text: '넘침' }).result).toBe('limit')
      expect(chats.message(b, { kind: 'ask', to: a, text: '거꾸로' }).result).toBe('limit')
      chats.message(b, { kind: 'ask', to: a, text: '거꾸로' })
      await quiet()
      expect(prompts('넘침')).toHaveLength(0)
      expect(cards(chats, b)).toEqual([])
      expect(cards(chats, a)).toMatchObject([{ blocked: [{ from: a, to: b, text: '넘침' }, { from: b, to: a, text: '거꾸로' }] }])
      expect(chats.list().find((x) => x.id === a)!.waiting?.text).toContain('더 주고받게')
    })

    it('답 차례는 미리 예약해 두어, 예산을 다 쓴 뒤에도 온 답은 부탁한 쪽을 깨운다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      await spend(chats, a, b)
      chats.message(b, { kind: 'tell', to: a, text: '답이다', replyTo: lines(chats, a)[0]!.id })
      await vi.waitFor(() => expect(prompts('답이다')).toHaveLength(1))
    })

    it('부탁 하나에 첫 답만 깨운다. 두 번째 답은 저장만 한다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      const { ask } = chats.message(a, { kind: 'ask', to: b, text: '묻는다' })
      await vi.waitFor(() => expect(prompts('묻는다')).toHaveLength(1)); await idle(chats, b)
      chats.message(b, { kind: 'tell', to: a, text: '첫 답', replyTo: ask! })
      await vi.waitFor(() => expect(prompts('첫 답')).toHaveLength(1)); await idle(chats, a)
      expect(chats.message(b, { kind: 'tell', to: a, text: '둘째 답', replyTo: ask! }).result).toBe('late')
      await quiet()
      say(chats, a, '이어')
      await vi.waitFor(() => expect(prompts('이어')).toHaveLength(1))
      expect(prompts('둘째 답')).toHaveLength(0)
      expect(users(chats, a).find((u) => u.text === '둘째 답')).toMatchObject({ from: { late: true } })
    })

    it('기한이 지나면 「답 없음」으로 닫고 부탁한 쪽에 한 번 알린다. 늦은 답은 저장만 한다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      const { ask } = chats.message(a, { kind: 'ask', to: b, text: '묻는다' })
      await vi.waitFor(() => expect(prompts('묻는다')).toHaveLength(1)); await idle(chats, b)
      chats.expireTalks()
      expect(lines(chats, a)[0]!.state).toBe('wait') // 기한 전
      chats.expireTalks(Date.now() + OVER)
      expect(lines(chats, a)[0]!.state).toBe('none')
      await vi.waitFor(() => expect(prompts('No answer to your request')).toHaveLength(1)); await idle(chats, a)
      expect(users(chats, a).at(-1)).toMatchObject({ auto: true })
      expect(chats.message(b, { kind: 'tell', to: a, text: '늦은 답', replyTo: ask! }).result).toBe('late')
      await quiet()
      expect(prompts('늦은 답')).toHaveLength(0)
      expect(lines(chats, a)[0]!.state).toBe('none')
    })

    it('상관없는 대화에 사용자가 말해도 예산이 되돌아오지 않고, 뿌리 대화에 말하면 새 예산이 생기고 카드가 닫힌다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나'), c = await open(chats, '다')
      await spend(chats, a, b)
      expect(chats.message(a, { kind: 'ask', to: b, text: '넘침' }).result).toBe('limit')
      say(chats, c, '딴 이야기'); await idle(chats, c)
      expect(chats.message(a, { kind: 'ask', to: b, text: '넘침' }).result).toBe('limit')
      say(chats, a, '계속해'); await idle(chats, a)
      expect(cards(chats, a)).toMatchObject([{ answer: 'spoke' }])
      expect(chats.message(a, { kind: 'ask', to: b, text: '새로' }).result).toBe('sent')
    })

    it('카드: 「10차례 더」면 앱이 막힌 말을 보내고, 「여기서 멈춤」이면 사용자가 말할 때까지 더 묻지 않는다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      await spend(chats, a, b)
      chats.message(a, { kind: 'ask', to: b, text: '막힌 부탁' })
      chats.answerTurns(a, { card: cards(chats, a)[0]!.id, answer: 'more' })
      await vi.waitFor(() => expect(prompts('막힌 부탁')).toHaveLength(1)); await idle(chats, b)
      expect(() => chats.answerTurns(a, { card: cards(chats, a)[0]!.id, answer: 'stop' })).toThrow()
      for (let i = 1; i < TALK_TURNS / 2; i++) chats.message(a, { kind: 'ask', to: b, text: `더 ${i}` })
      chats.message(a, { kind: 'ask', to: b, text: '또 막힘' })
      chats.answerTurns(a, { card: cards(chats, a)[1]!.id, answer: 'stop' })
      expect(chats.message(a, { kind: 'ask', to: b, text: '다시 막힘' }).result).toBe('limit')
      expect(cards(chats, a)).toHaveLength(2)
    })

    it('사용자가 기록에 단 글이 오면 그 대화의 예산이 새로 찬다. 앱이 보낸 말로는 차지 않는다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      await spend(chats, a, b)
      const over = () => chats.message(a, { kind: 'ask', to: b, text: '넘침' }).result
      expect(over()).toBe('limit')
      chats.send(a, { text: '앱이 보낸 말' }); await idle(chats, a)
      expect(over()).toBe('limit')
      const wrote: SendBody = { text: '기록에 단 글', ask: { rid: 'chiral', target: 'project', id: 'c-1', seen: 0 } }
      chats.send(a, wrote); await idle(chats, a)
      expect(over()).toBe('sent')
    })

    it('기록을 넘기려다 예산에 막히면, 「10차례 더」 뒤에 연 대화가 그 기록을 맡는다', async () => {
      const { chats } = make()
      const main = await open(chats, '키랄'), b = await open(chats, '나'), record = { target: 'project', id: 'c-1' }
      markMain(chats, main)
      await spend(chats, main, b)
      const stored = (Reflect.get(chats, 'chats') as Map<string, { originAsks?: object[] }>).get(main)!
      expect(() => chats.openByMain(main, { title: '긴 일', task: '맡은 일', record })).toThrow(/record|기록/)
      stored.originAsks = [{ rid: 'chiral', ...record, prompt: 'x', seen: 0 }]
      expect(chats.openByMain(main, { title: '긴 일', task: '맡은 일', record }).result).toBe('limit')
      delete stored.originAsks // 그 차례는 끝났다
      chats.answerTurns(main, { card: cards(chats, main)[0]!.id, answer: 'more' })
      await vi.waitFor(() => expect(chats.list().find((c) => c.title === '긴 일')).toMatchObject({ record }))
    })

    it('앱을 다시 켜도 쓴 차례 · 기다리는 부탁 · 전하지 못한 말이 이어진다', async () => {
      const first = make()
      const a = await open(first.chats, '가'), b = await open(first.chats, '나')
      say(first.chats, b, '[card] 올려'); await vi.waitFor(() => expect(first.chats.get(b).state).toBe('waiting'))
      first.chats.message(a, { kind: 'ask', to: b, text: '묻는다' })
      await quiet()
      first.chats.stopAll()
      const { chats, dir } = make(first.dir)
      expect(ledger(dir).used(a)).toBe(2)
      chats.resumeRestarted()
      for (let i = 1; i < TALK_TURNS / 2; i++) expect(chats.message(a, { kind: 'ask', to: b, text: `이어 ${i}` }).result).toBe('sent')
      expect(chats.message(a, { kind: 'ask', to: b, text: '넘침' }).result).toBe('limit')
      say(chats, b, '이제 해')
      await vi.waitFor(() => expect(prompts('묻는다')).toHaveLength(1))
    })
  })

  describe('깨우기 예외', () => {
    it('받는 쪽이 일하는 중이면 모았다가 차례가 끝난 뒤 한 번에 전한다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), c = await open(chats, '다'), b = await open(chats, '나', 'chiral', '[hold] 일')
      await vi.waitFor(() => expect(release).toBeDefined())
      chats.message(a, { kind: 'ask', to: b, text: '하나' })
      chats.message(c, { kind: 'ask', to: b, text: '둘' })
      await quiet()
      expect(prompts('하나')).toHaveLength(0)
      expect(users(chats, b)).toHaveLength(1)
      release!()
      await vi.waitFor(() => expect(prompts('하나')).toHaveLength(1))
      expect(prompts('하나')[0]).toContain('둘')
      await idle(chats, b)
      expect(users(chats, b).slice(1).map((u) => [u.text, u.from?.id])).toEqual([['하나', a], ['둘', c]])
    })

    it('사용자의 허락을 기다리거나 사용자가 멈춘 대화는 깨우지 않는다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나', 'chiral', '[card] 올려')
      await vi.waitFor(() => expect(chats.get(b).state).toBe('waiting'))
      chats.message(a, { kind: 'ask', to: b, text: '하나' })
      await quiet()
      expect(prompts('하나')).toHaveLength(0)
      chats.stop(b, 'user')
      await vi.waitFor(() => expect(chats.get(b).state).toBe('stopped'))
      await quiet()
      expect(prompts('하나')).toHaveLength(0)
      say(chats, b, '다시')
      await vi.waitFor(() => expect(prompts('하나')).toHaveLength(1))
    })

    it('보관한 대화는 되살리지 않고 「받을 대화 없음」을 돌려준다. 예산을 쓰지 않는다', async () => {
      const { chats, dir } = make()
      const a = await open(chats, '가'), b = await open(chats, '나')
      chats.archive(b, true)
      expect(chats.message(a, { kind: 'ask', to: b, text: '있나' })).toMatchObject({ result: 'gone', why: 'archived' })
      expect(chats.message(a, { kind: 'ask', to: 'nope', text: '있나' })).toMatchObject({ result: 'gone', why: 'missing' })
      expect(chats.get(b).archived).toBe(true)
      expect(lines(chats, a)).toMatchObject([{ state: 'gone', why: 'archived' }, { state: 'gone', why: 'missing' }])
      expect(ledger(dir).used(a)).toBe(0)
    })

    it('전하기 전에 받는 대화가 보관되면 부탁한 쪽에 알린다', async () => {
      const { chats } = make()
      const a = await open(chats, '가'), b = await open(chats, '나', 'chiral', '[card] 올려')
      await vi.waitFor(() => expect(chats.get(b).state).toBe('waiting'))
      chats.message(a, { kind: 'ask', to: b, text: '하나' })
      chats.stop(b, 'user')
      await vi.waitFor(() => expect(chats.get(b).state).toBe('stopped'))
      chats.archive(b, true)
      await vi.waitFor(() => expect(prompts('was not delivered')).toHaveLength(1))
      expect(lines(chats, a)[0]).toMatchObject({ state: 'gone', why: 'archived' })
      expect(chats.get(b).archived).toBe(true)
    })
  })

  it('다른 컴퓨터로 올릴 때 새 칸 없이 글 머리로 올리고, 읽을 때 되돌린다', async () => {
    const { chats } = make()
    const a = await open(chats, '가 [1]'), b = await open(chats, '나')
    chats.message(a, { kind: 'tell', to: b, text: '표를 고쳤다' })
    const shared = shareItems(chats.get(b).items).filter((i): i is User => i.kind === 'user').at(-1)!
    expect(shared.from).toBeUndefined()
    expect(shared.text).toContain('[다른 대화가 전함: 알림')
    expect(relayedFromShare(shared)).toMatchObject({ text: '표를 고쳤다', relayed: true, from: { id: a, what: 'tell' } })
  })
})

/** 주 대화로 만든다: 프로젝트를 처음 열 때 앱이 하는 일 (라우트는 하위 대화를 올리지 않는다) */
function markMain(chats: CentralChats, id: string): void {
  const stored: unknown = Reflect.get(chats, 'chats')
  if (stored instanceof Map) stored.get(id).main = true
}
