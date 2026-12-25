import { describe, expect, it } from 'vitest'
import type { BoardKid } from './api'
import { boardCounts, boardRows, kidsShown, rowAttach } from './centralBoard'

const NOW = Date.parse('2026-12-23T12:00:00')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const kid = (id: string, o: Partial<BoardKid> = {}): BoardKid => ({ id, rid: 'app', title: id, state: 'running', archived: false, updated: ago(1), ...o })
const pr = (number: number) => ({ number, url: `https://example.org/${number}` })

describe('작업 현황의 줄 (명세 127)', () => {
  it('내 차례는 사용자를 기다리는 것만, 관리하는 대화는 멈춤 → 진행 중 → 검사 중 → 시작 전, 끝난 것은 오늘 것만', () => {
    const rows = boardRows({
      kids: [
        kid('queued', { state: 'queued' }),
        kid('ci', { state: 'idle', pr: pr(3), ci: 'pending' }),
        kid('run'),
        kid('limit', { state: 'error', limited: true, now: '사용량 한도로 멈춤. 13:20에 풀립니다', updated: ago(41) }),
        kid('crit', { state: 'waiting', wait: 'ask', turn: true, ask: { id: 'a', critical: '지우기' } }),
        kid('central', { state: 'waiting', wait: 'ask', ask: { id: 'b' } }),
        kid('merged', { state: 'idle', merged: 'abc', pr: pr(5) }),
        kid('old', { state: 'idle', archived: true, updated: '2026-12-21T10:00:00' }),
      ],
      held: [{ title: '대기', at: ago(3) }],
    }, NOW)
    expect(rows.map((r) => [r.group, r.key])).toEqual([
      ['turn', 'crit'], ['kids', 'limit'], ['kids', 'run'], ['kids', 'central'], ['kids', 'ci'], ['kids', 'held:0'], ['kids', 'queued'], ['done', 'merged'],
    ])
    expect(rows.find((r) => r.key === 'limit')).toMatchObject({ stage: '멈춤', mark: 'error', now: '사용량 한도로 멈춤. 13:20에 풀립니다' })
    expect(rows.find((r) => r.key === 'ci')).toMatchObject({ stage: '검사 중', mark: 'ci', pr: pr(3) })
  })

  it('한 대화는 한 줄이고, 내 차례의 수는 그 줄 수와 같다 (C4)', () => {
    const rows = boardRows({ kids: [
      kid('ask', { state: 'waiting', wait: 'ask', turn: true, ask: { id: 'a' } }),
      kid('plan', { state: 'waiting', wait: 'plan', turn: true, ask: { id: 'p' } }),
      kid('mock', { state: 'idle', wait: 'mockup', turn: true, ask: { id: 'm' } }),
      kid('asks', { state: 'idle', asks: true, turn: true }),
      kid('stop', { state: 'stopped' }),
      kid('run'),
    ] }, NOW)
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length)
    expect(boardCounts(rows)).toEqual({ turn: 4, stopped: 1, left: 6 })
    expect(Object.fromEntries(rows.filter((r) => r.group === 'turn').map((r) => [r.key, r.stage]))).toEqual({ ask: '허락 필요', plan: '계획 보기 ›', mock: '시안 고르기 ›', asks: '답하기 ›' })
  })

  it('오래 그대로면 「정체」로 멈춤에 올리고, 사용자를 기다리는 줄은 정체로 치지 않는다. 중앙이 답할 허락이 밀리면 내 차례에서 바로 답한다', () => {
    const rows = boardRows({ kids: [
      kid('slow', { updated: ago(25) }),
      kid('ci', { state: 'idle', pr: pr(3), ci: 'pending', updated: ago(25) }),
      kid('crit', { state: 'waiting', wait: 'ask', turn: true, ask: { id: 'a', critical: '합치기' }, updated: ago(300) }),
      kid('late', { state: 'waiting', wait: 'ask', ask: { id: 'b' }, updated: ago(11) }),
    ] }, NOW)
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect(by.slow).toMatchObject({ group: 'kids', rank: 0, stage: '정체', stalled: 25 })
    expect(by.ci!.stalled).toBeUndefined()
    expect(by.crit!.stalled).toBeUndefined()
    expect(by.late).toMatchObject({ group: 'turn', ask: 'b', mark: 'user' })
  })

  it('앱이 연 피드백 대화는 쉬면 「오늘 완료」에만, 맡긴 대화는 「차례 끝남」으로 남는다', () => {
    const rows = boardRows({ kids: [
      kid('loose', { state: 'idle', loose: true }),
      kid('past', { state: 'idle', loose: true, updated: '2026-12-22T10:00:00' }),
      kid('mine', { state: 'idle', noReport: true }),
    ] }, NOW)
    expect(rows.map((r) => [r.key, r.group, r.stage])).toEqual([['mine', 'kids', '차례 끝남'], ['loose', 'done', '완료']])
    expect(rows[0]!.noReport).toBe(true)
  })

  it('비정상 종료는 횟수와 함께 멈춤 맨 위', () => {
    const rows = boardRows({ kids: [kid('k', { state: 'error', crashes: 2 }), kid('e', { state: 'error' })] }, NOW)
    expect(rows.map((r) => r.stage).sort()).toEqual(['비정상 종료 2번째', '오류'])
    expect(rows.every((r) => r.rank === 0)).toBe(true)
  })

  it('물어보기는 그 줄의 이름 · 요청 · 단계 · 지금을 붙인다', () => {
    const [r] = boardRows({ kids: [kid('칩', { brief: '링크마다 다른 칩', now: '검사 결과를 기다립니다', state: 'idle', pr: pr(212), ci: 'pending' })] }, NOW)
    expect(rowAttach(r!)).toEqual({ kind: 'selection', ref: '작업 현황', label: '작업 · 칩', text: '칩\n요청: 링크마다 다른 칩\n단계: 검사 중\n지금: 검사 결과를 기다립니다\nPR #212' })
  })
})

describe('접힌 관리하는 대화', () => {
  it('멈춘 것은 모두, 모자라면 하는 중 → 시작 전으로 셋까지. 차례는 그대로다', () => {
    const rows = (...ks: BoardKid[]) => boardRows({ kids: ks }, NOW).filter((r) => r.group === 'kids')
    const ids = (r: ReturnType<typeof rows>) => kidsShown(r).map((x) => x.id)
    expect(ids(rows(kid('q', { state: 'queued' }), kid('a'), kid('b'), kid('s', { state: 'stopped' })))).toEqual(['s', 'a', 'b'])
    expect(ids(rows(...['1', '2', '3', '4'].map((x) => kid(x, { state: 'stopped' })), kid('a')))).toHaveLength(4)
  })
})
