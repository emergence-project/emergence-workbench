import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatRow } from './api'
import { isUnseenIn, isWatching, myTurn, putOnScreen, seenWith, shownState, toAnswer, todosNow, type Seen } from './agentSeen'
import { newlyAsks } from './chatSound'
import { cloudLine } from './cloudName'

const base: Seen = { since: '2026-11-16T00:00:00Z', ids: {} }
const chat = (o: Partial<{ id: string; state: 'idle' | 'running' | 'waiting' | 'queued' | 'stopped' | 'error'; archived: boolean; updated: string; tasks: number; unopened: boolean }> = {}) =>
  ({ id: 'a', state: 'idle' as const, archived: false, updated: '2026-11-16T01:00:00Z', ...o })

describe('확인하지 않은 대화', () => {
  it('처음 쓰기 전에 끝난 대화는 본 것으로 친다', () => {
    expect(isUnseenIn(base, chat({ updated: '2026-11-15T23:00:00Z' }))).toBe(false)
    expect(isUnseenIn(base, chat())).toBe(true)
  })
  it('끝난 대화만: 일하는 중 · 백그라운드 명령이 도는 중 · 멈춤 · 보관은 세지 않는다', () => {
    expect(isUnseenIn(base, chat({ state: 'running' }))).toBe(false)
    expect(isUnseenIn(base, chat({ state: 'stopped' }))).toBe(false)
    expect(isUnseenIn(base, chat({ state: 'error' }))).toBe(true) // 오류로 멈춘 것도 끝난 것: 열어 보기 전까지
    expect(isUnseenIn(base, chat({ archived: true }))).toBe(false)
    expect(isUnseenIn(base, chat({ tasks: 1 }))).toBe(false)
    expect(isUnseenIn(base, chat({ unopened: true }))).toBe(false) // 열어 보지 않은 주 대화는 시작 전
  })
  it('열어 본 뒤에 다시 바뀌면 다시 확인 안 함', () => {
    const seen = seenWith(base, 'a', '2026-11-16T01:00:00Z')
    expect(isUnseenIn(seen, chat())).toBe(false)
    expect(isUnseenIn(seen, chat({ updated: '2026-11-16T02:00:00Z' }))).toBe(true)
  })
  it('더 오래된 시각으로는 되돌리지 않는다', () => {
    const seen = seenWith(base, 'a', '2026-11-16T02:00:00Z')
    expect(seenWith(seen, 'a', '2026-11-16T01:00:00Z')).toBe(seen)
  })
})

describe('클라우드에서 도는 대화 (명세 154)', () => {
  const since = '2026-12-27T10:00:00Z', after = (min: number) => Date.parse(since) + min * 60_000
  const at = (state: NonNullable<ChatRow['cloud']>['state']) => ({ cloud: { kind: 'claude' as const, state, since } })
  it('결과가 오기 전에는 작업 중이고 확인할 것으로 세지 않는다. 결과가 오면 센다', () => {
    for (const s of ['enter', 'working'] as const) {
      expect(shownState({ state: 'idle', ...at(s) })).toBe('running')
      expect(isUnseenIn(base, { ...chat(), ...at(s) })).toBe(false)
    }
    for (const s of ['ready', 'merged', 'local'] as const) {
      expect(shownState({ state: 'idle', ...at(s) })).toBe('idle')
      expect(isUnseenIn(base, { ...chat(), ...at(s) })).toBe(true)
    }
  })
  it('목록 줄에는 클라우드의 이름과 지난 시간을, 결과가 왔으면 이름만 보인다', () => {
    expect(cloudLine(at('working'), after(0.5))).toBe('Claude 클라우드')
    expect(cloudLine(at('working'), after(4))).toBe('Claude 클라우드 · 4분째')
    expect(cloudLine(at('working'), after(130))).toBe('Claude 클라우드 · 2시간째')
    expect(cloudLine(at('enter'), after(130))).toBe('Claude 클라우드 · Enter 기다림')
    expect(cloudLine({ cloud: { ...at('working').cloud, news: { ask: '무엇?' } } }, after(4))).toBe('Claude 클라우드 · 물어볼 것 있음')
    expect(cloudLine(at('ready'), after(130))).toBe('Claude 클라우드')
    for (const s of ['local', 'dropped', 'merged'] as const) expect(cloudLine(at(s), after(4))).toBeNull()
    expect(cloudLine({}, after(4))).toBeNull()
  })
})

describe('내 차례인 대화 (레일의 수)', () => {
  const row = (o: Partial<ChatRow>) => ({ id: 'a', state: 'running', archived: false, updated: '2026-11-16T01:00:00Z', ...o }) as ChatRow
  it('오류는 사용자가 로그인해야 풀리는 것만 풀릴 때까지 내 차례다. 보관하면 세지 않는다 (할 일 104)', () => {
    const at = '2026-11-16T00:00:00Z' // 처음 쓰는 날보다 앞이라 이미 열어 본 대화
    expect(myTurn(row({ state: 'error', fix: 'login', updated: at }))).toBe(true)
    expect(toAnswer(row({ state: 'error', fix: 'login', updated: at }))).toBe(true)
    expect(myTurn(row({ state: 'error', fix: 'login', archived: true }))).toBe(false)
    expect(myTurn(row({ state: 'error', updated: at }))).toBe(false)
    expect(toAnswer(row({ state: 'error' }))).toBe(false)
  })
})

describe('끝난 대화의 할 일 (12/26)', () => {
  const todos = [{ text: '읽기', state: 'completed' as const }, { text: '계산', state: 'in_progress' as const }]
  const states = (c: Parameters<typeof todosNow>[0]) => todosNow(c).map((x) => x.state)
  it('끝나거나 멈춘 대화에는 하는 중인 단계가 없다', () => {
    for (const state of ['idle', 'stopped', 'error'] as const) expect(states({ state, todos })).toEqual(['completed', 'pending'])
  })
  it('도는 대화, 답을 기다리는 대화, 백그라운드 명령이 도는 대화는 그대로', () => {
    expect(states({ state: 'running', todos })).toEqual(['completed', 'in_progress'])
    expect(states({ state: 'stopped', wait: 'ask', todos } as never)).toEqual(['completed', 'in_progress'])
    expect(states({ state: 'idle', tasks: 1, todos })).toEqual(['completed', 'in_progress'])
  })
})

describe('보고 있는 대화는 소리를 내지 않는다', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const look = (visibilityState: string, focus: boolean) => vi.stubGlobal('document', { visibilityState, hasFocus: () => focus })
  const fresh = () => newlyAsks(new Map([['a', false], ['b', false]]), new Map([['a', true], ['b', true]]), isWatching)
  it('앱 창을 보고 있고 그 대화가 화면에 떠 있을 때만 뺀다', () => {
    const off = putOnScreen('a')
    look('visible', true)
    expect(fresh()).toEqual(['b'])
    look('visible', false) // 다른 앱이 앞
    expect(fresh()).toEqual(['a', 'b'])
    look('hidden', true) // 다른 탭 · 최소화
    expect(fresh()).toEqual(['a', 'b'])
    look('visible', true)
    off() // 다른 화면으로 옮김
    expect(fresh()).toEqual(['a', 'b'])
  })
  it('두 곳에 떠 있으면 한 곳을 닫아도 보고 있는 것이다', () => {
    look('visible', true)
    const one = putOnScreen('a'), two = putOnScreen('a')
    one()
    expect(isWatching('a')).toBe(true)
    two()
    expect(isWatching('a')).toBe(false)
  })
})
