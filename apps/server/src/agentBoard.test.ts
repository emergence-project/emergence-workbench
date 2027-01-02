// 작업 현황의 「관리하는 대화」 (12/23, 명세 127): 한 피드백에 한 줄 · 사용량 한도 · 「지금」의 차례 · 주 대화가 연 대화, 그리고 중앙에게 주는 목록은 그대로임
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CENTRAL_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { afterEach, describe, expect, it } from 'vitest'
import { boardKid, boardOf, firstLine, limitOf } from './agentBoard.js'
import { CentralChats } from './agentCentral.js'
import type { Stored } from './agentChats.js'

const at = '2026-12-23T03:00:00.000Z'
const user = (text: string, o: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at, text, ...o })
const said = (text: string): ChatItem => ({ kind: 'text', at, text })
const error = (text: string): ChatItem => ({ kind: 'error', at, text })
const ask = (o: Partial<Extract<ChatItem, { kind: 'ask' }>> = {}): ChatItem => ({ kind: 'ask', at, id: 'a1', tool: 'Bash', summary: 'pnpm test', does: 'run', ...o })
const chat = (id: string, o: Partial<Stored> = {}): Stored => ({ id, rid: '_app', title: id, state: 'idle', scope: { kind: 'app' }, changed: [], todos: [], claims: [], items: [], created: at, updated: at, mode: 'auto', model: 'opus', effort: 'medium', write: 'notes', agent: 'claude-code', ...o }) as Stored
const central = chat('central', { rid: CENTRAL_RID })
const none = new Map<string, string>()
const ids = (b: { kids: { id: string }[] }) => b.kids.map((k) => k.id).sort()

describe('중앙이 관리하는 대화', () => {
  it('맡긴 대화와 앱이 연 피드백 대화를 보이고, 같은 피드백은 한 줄만: 답을 기다리는 것이 먼저, 다음은 열린 것 (C1)', () => {
    const all = [
      central,
      chat('kid', { parent: 'central', feedback: 'f1' }),
      chat('kid-old', { feedback: 'f1', archived: true, updated: '2026-12-23T04:00:00.000Z' }),
      chat('fb', { feedback: 'f2' }),
      chat('fb-asking', { feedback: 'f2', wait: 'mockup', items: [ask({ mockup: { files: ['a'], options: [] } })] } as Partial<Stored>),
      chat('bundled', { feedback: 'f3', bundle: ['f4'] }),
      chat('in-bundle', { feedback: 'f4', archived: true }),
      chat('other'),
    ]
    const b = boardOf(central, all, new Map([['f3', '묶음으로 고칠 것']]))
    expect(ids(b)).toEqual(['bundled', 'fb-asking', 'kid'])
    expect(b.kids.find((k) => k.id === 'kid')!.loose).toBeUndefined()
    expect(b.kids.find((k) => k.id === 'bundled')).toMatchObject({ loose: true, brief: '묶음으로 고칠 것' })
    expect(b.kids.find((k) => k.id === 'fb-asking')).toMatchObject({ turn: true, wait: 'mockup' })
  })

  it('같은 피드백을 맡은 두 대화: 쉬는 옛 대화가 더 늦게 움직였어도 일하는 · 줄 선 · 오류로 멈춘 하위 대화가 남는다 (C1)', () => {
    const later = '2026-12-23T03:05:00.000Z'
    for (const state of ['running', 'queued', 'error', 'stopped'] as const) {
      const b = boardOf(central, [central, chat('kid', { parent: 'central', feedback: 'f1', state }), chat('old-idle', { feedback: 'f1', updated: later })], none)
      expect(b.kids.map((k) => [k.id, k.state, k.loose]), state).toEqual([['kid', state, undefined]])
    }
    // 둘 다 쉬면 중앙이 맡긴 대화가 앞이다
    expect(ids(boardOf(central, [central, chat('kid', { parent: 'central', feedback: 'f1' }), chat('old-idle', { feedback: 'f1', updated: later })], none))).toEqual(['kid'])
    // 다시 맡아 PR을 올리고 쉬는 하위 대화(검사 대기)는 오류 · 멈춤으로 남은 옛 대화에 가려지지 않는다
    for (const state of ['error', 'stopped'] as const) {
      const kid = chat('kid', { parent: 'central', feedback: 'f1', pr: { number: 12, url: 'https://example.test/pr/12' }, ci: 'pending', updated: '2026-12-23T05:00:00.000Z' })
      const b = boardOf(central, [central, kid, chat('old', { feedback: 'f1', state, updated: '2026-12-22T01:00:00.000Z' })], none)
      expect(b.kids.map((k) => [k.id, k.state]), state).toEqual([['kid', 'idle']])
    }
    // 맡긴 대화가 없으면 오류 · 멈춤으로 남은 대화가 더 늦게 움직인 쉬는 대화보다 앞이다
    expect(ids(boardOf(central, [central, chat('fb-error', { feedback: 'f1', state: 'error' }), chat('fb-idle', { feedback: 'f1', updated: later })], none))).toEqual(['fb-error'])
    // 답을 기다리는 카드는 여전히 맨 앞이다
    const asking = chat('old-asking', { feedback: 'f1', wait: 'mockup', items: [ask({ mockup: { files: ['a'], options: [] } })] } as Partial<Stored>)
    expect(ids(boardOf(central, [central, chat('kid', { parent: 'central', feedback: 'f1', state: 'running' }), asking], none))).toEqual(['old-asking'])
  })

  it('프로젝트의 주 대화는 제가 연 대화만, 보통 대화는 맡긴 것이 없으면 비어 있다', () => {
    const main = chat('main', { rid: 'p', main: true } as Partial<Stored>)
    const all = [main, central, chat('opened', { rid: 'p', items: [user('표 2를 견줘 줘', { from: { id: 'main', title: '주 대화', what: 'open' } } as Partial<Extract<ChatItem, { kind: 'user' }>>)] }), chat('mine', { rid: 'p' }), chat('fb', { feedback: 'f1' })]
    expect(ids(boardOf(main, all, none))).toEqual(['opened'])
    expect(boardOf(all[3]!, all, none)).toEqual({ kids: [] })
  })

  it('중앙이 답할 허락은 사용자 차례가 아니고, 크리티컬 · 중앙이 답하지 않는 대화 · 다시 켠 뒤 남은 카드는 사용자 차례다', () => {
    const k = (o: Partial<Stored>, items: ChatItem[], c = true) => boardKid(chat('k', { state: 'waiting', items, ...o }), { central: c }).turn
    expect(k({}, [ask()])).toBeUndefined()
    expect(k({}, [ask({ critical: 'outside' })])).toBe(true)
    expect(k({}, [ask()], false)).toBe(true)
    expect(k({}, [ask({ plan: '1. 하나' })])).toBe(true)
  })

  it('질문 카드는 바로 사용자 차례이고, 허락 카드로 펼치지 않게 wait · ask를 주지 않는다 (12/27 피드백)', () => {
    const questions = [{ question: '어느 쪽으로 할까요?', header: '쪽', multi: false, options: [{ label: 'A' }, { label: 'B' }] }]
    const row = boardKid(chat('k', { state: 'waiting', items: [ask({ tool: 'AskUserQuestion', summary: '어느 쪽으로 할까요?', does: undefined, questions } as Partial<Extract<ChatItem, { kind: 'ask' }>>)] }), { central: true })
    expect(row).toMatchObject({ turn: true, now: '어느 쪽으로 할까요?' })
    expect(row).not.toHaveProperty('wait')
    expect(row).not.toHaveProperty('ask')
  })
})

describe('지금 하는 일', () => {
  const now = (o: Partial<Stored>) => boardKid(chat('k', o), { central: true })

  it('사용량 한도로 멈추면 풀리는 때를 24시간으로 보인다 (C3)', () => {
    const text = 'You\'ve hit your 5-hour limit · resets 1:20pm (Asia/Seoul)'
    expect(limitOf(text)).toEqual({ until: '13:20' })
    expect(limitOf('Claude usage limit reached. Your limit will reset at 9am (Asia/Seoul)')).toEqual({ until: '09:00' })
    expect(limitOf('API Error: 500')).toBeUndefined()
    expect(now({ state: 'error', items: [user('고쳐'), error(text)] })).toMatchObject({ limited: true, now: '사용량 한도로 멈춤. 13:20에 풀립니다' })
  })

  it('카드 → 오류 → PR 검사 → 마지막 글의 차례로 고른다', () => {
    const pr = { number: 3, url: '' }
    expect(now({ state: 'waiting', items: [user('고쳐'), said('찾는 중'), ask()], ci: 'pending', pr }).now).toContain('pnpm test')
    expect(now({ state: 'error', items: [user('고쳐'), error('API Error: 500')], ci: 'pending', pr }).now).toBe('API Error: 500')
    expect(now({ items: [user('고쳐'), said('올렸습니다')], ci: 'pending', pr }).now).toBe('검사 결과를 기다립니다')
    expect(now({ state: 'running', items: [user('고쳐'), said('## 진행\n\n색을 고칩니다.\n둘째 줄')] }).now).toBe('색을 고칩니다.')
  })

  it('줄 선 대화는 무엇을 기다리는지 적는다 (12/26)', () => {
    expect(boardKid(chat('k', { state: 'queued' }), { central: true, why: 'cpu' }).now).toBe('막 시작한 대화의 몫까지 CPU에 여유가 생기면 시작합니다')
    expect(now({ state: 'queued' }).now).toBe('자리가 나면 시작합니다')
    // 업데이트 기다림: 화면 입력란(AgentChats.tsx)과 같은 말
    expect(boardKid(chat('k', { state: 'queued' }), { central: true, why: 'restart' }).now).toBe('업데이트 기다림이 끝나면 시작합니다')
  })

  it('새 지시를 받은 뒤에는 앞 차례의 마지막 글을 보이지 않는다: 진행 중인 할 일을 보인다', () => {
    const step: ChatItem = { kind: 'step', at, tool: 'Bash', summary: 'pnpm test' }
    const todos = [{ text: '둘째 고치기', state: 'in_progress' as const }]
    expect(now({ state: 'running', todos, items: [user('고쳐줘'), said('PR을 올렸습니다'), user('하나 더 고쳐줘'), step] }).now).toBe('둘째 고치기')
    expect(now({ state: 'running', items: [user('고쳐줘'), said('PR을 올렸습니다'), user('하나 더 고쳐줘'), step] }).now).toBeUndefined()
    // 앱이 보낸 알림(auto)과 아직 줄 선 말(queued)은 새 지시가 아니다: 앞의 마지막 글이 그대로다
    expect(now({ state: 'running', todos, items: [user('고쳐줘'), said('PR을 올렸습니다'), user('검사가 실패했습니다', { auto: true }), step] }).now).toBe('PR을 올렸습니다')
    expect(now({ state: 'running', todos, items: [user('고쳐줘'), said('고치는 중입니다'), user('하나 더', { queued: true })] }).now).toBe('고치는 중입니다')
  })

  it('글의 첫 줄은 제목 · 머리 줄 · 목록 표시를 건너뛴다', () => {
    expect(firstLine('# 제목\n할 일:\n- **칩**을 `나누기`', 100)).toBe('칩을 나누기')
    expect(firstLine('  \n', 100)).toBeUndefined()
  })
})

describe('중앙 에이전트에게 주는 목록은 그대로 (C2)', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  it('피드백 대화를 더해도 하위 대화 목록이 같고, 작업 현황에만 보인다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-board-'))
    dirs.push(dir)
    const state = (more: Stored[]) => {
      for (const c of [chat('2026-12-23-central1', { rid: CENTRAL_RID }), chat('2026-12-23-kid00001', { parent: '2026-12-23-central1' }), ...more]) fs.writeFileSync(path.join(dir, `${c.id}.json`), JSON.stringify(c))
      const chats = new CentralChats({ dir, runner: async function* () { yield { type: 'result', ok: true } }, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
      const r = { kids: chats.centralState().kids, board: ids(chats.board('2026-12-23-central1')) }
      chats.stopAll()
      return r
    }
    const before = state([]), after = state([chat('2026-12-23-fb000001', { feedback: 'f1' })])
    expect(before.board).toEqual(['2026-12-23-kid00001'])
    expect(after.board).toEqual(['2026-12-23-fb000001', '2026-12-23-kid00001'])
    expect(after.kids).toEqual(before.kids)
  })
})
