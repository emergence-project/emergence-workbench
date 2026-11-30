import { describe, expect, it } from 'vitest'
import type { CentralState } from './api'
import { boardCounts, boardRows, FEEDBACK_MAX } from './centralBoard'

type Kid = CentralState['kids'][number]
const NOW = Date.parse('2026-11-19T12:00:00')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const kid = (id: string, o: Partial<Kid>): Kid => ({ id, rid: 'app', title: id, state: 'running', archived: false, updated: ago(1), ...o })

describe('중앙의 작업 현황', () => {
  it('단계마다 묶음: 사용자 결정 · 오류 · 차례 끝남은 내 차례, CI 통과는 합칠 준비, 합쳐진 것은 오늘 것만 끝남', () => {
    const { rows } = boardRows({
      kids: [
        kid('run', {}),
        kid('crit', { state: 'waiting', wait: 'ask', ask: { id: 'a', critical: '지우기' } }),
        kid('ask', { state: 'waiting', wait: 'ask', ask: { id: 'b' } }),
        kid('ci', { state: 'idle', pr: { number: 3, url: '' }, ci: 'pending' }),
        kid('ok', { state: 'idle', pr: { number: 4, url: '' }, ci: 'passed' }),
        kid('end', { state: 'idle' }),
        kid('merged', { state: 'idle', merged: 'abc', pr: { number: 5, url: '' } }),
        kid('old', { state: 'idle', archived: true, updated: '2026-11-17T10:00:00Z' }),
      ],
    }, NOW)
    const g = Object.fromEntries(rows.map((r) => [r.key, r.group]))
    expect(g).toEqual({ run: 'doing', crit: 'turn', ask: 'doing', ci: 'doing', ok: 'ready', end: 'turn', merged: 'done' })
    expect(rows.find((r) => r.key === 'ci')!.extras).toContain('PR #3')
  })

  it('오래 그대로인 줄은 정체로 내 차례에 올리고, 사용자 결정은 정체로 치지 않는다', () => {
    const { rows } = boardRows({
      kids: [
        kid('slow', { updated: ago(25) }),
        kid('ci', { state: 'idle', pr: { number: 3, url: '' }, ci: 'pending', updated: ago(25) }),
        kid('crit', { state: 'waiting', ask: { id: 'a', critical: '합치기' }, updated: ago(300) }),
      ],
    }, NOW)
    expect(rows.find((r) => r.key === 'slow')).toMatchObject({ group: 'turn', stalled: 25 })
    expect(rows.find((r) => r.key === 'ci')!.stalled).toBeUndefined()
    expect(rows.find((r) => r.key === 'crit')!.stalled).toBeUndefined()
    expect(boardCounts(rows)).toEqual({ left: 3, turn: 2, stalled: 1, decide: 1, stopped: 1 })
  })

  it('피드백은 내 차례에 다섯 개까지, 묶음 안은 오래된 것이 위, 자리 기다림은 진행 중', () => {
    const feedback = Array.from({ length: FEEDBACK_MAX + 2 }, (_, i) => ({ key: `f${i}`, target: 'x', text: `f${i}`, at: ago(100 - i) }))
    const { rows, moreFeedback } = boardRows({ kids: [kid('end', { state: 'idle', updated: ago(200) })], feedback, held: [{ title: '대기', at: ago(3) }] }, NOW)
    expect(moreFeedback).toBe(2)
    expect(rows.map((r) => r.key)).toEqual(['end', 'fb:f0', 'fb:f1', 'fb:f2', 'fb:f3', 'fb:f4', 'held:0'])
    expect(boardCounts(rows, moreFeedback)).toEqual({ left: 9, turn: 8, stalled: 0, decide: 7, stopped: 1 })
  })

  it('계획 · 시안 카드는 사용자만 (11/30): 내 차례에 「계획 기다림 (사용자)」 · 「시안 기다림 (사용자)」, 정체로 치지 않고, 일반 허락만 중앙이 답한다', () => {
    const { rows } = boardRows({
      kids: [
        kid('plan', { state: 'waiting', wait: 'plan', ask: { id: 'p' }, updated: ago(60) }),
        kid('mock', { state: 'waiting', wait: 'mockup', ask: { id: 'm' }, updated: ago(60) }),
        kid('ended', { state: 'idle', wait: 'mockup', ask: { id: 'm2' } }),
        kid('ask', { state: 'waiting', wait: 'ask', ask: { id: 'a' }, updated: ago(1) }),
      ],
    }, NOW)
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect(by.plan).toMatchObject({ stage: '계획 기다림 (사용자)', mark: 'user', group: 'turn' })
    expect(by.mock).toMatchObject({ stage: '시안 기다림 (사용자)', mark: 'user', group: 'turn' })
    expect(by.ended).toMatchObject({ stage: '시안 기다림 (사용자)', group: 'turn' })
    expect(by.plan!.stalled).toBeUndefined()
    expect(by.mock!.stalled).toBeUndefined()
    expect(by.ask).toMatchObject({ stage: '허락 기다림 (중앙이 답함)', group: 'doing' })
    expect(boardCounts(rows).decide).toBe(3)
  })

  it('보고 없음(11/30): 다시 부탁해도 보고가 없으면 줄에 표시만 붙고, 사용자 결정(주황)으로 올리지 않는다', () => {
    const { rows } = boardRows({ kids: [kid('quiet', { state: 'idle', pr: { number: 7, url: '' }, ci: 'passed', noReport: true }), kid('fine', { state: 'idle', pr: { number: 8, url: '' }, ci: 'passed' })] }, NOW)
    const q = rows.find((r) => r.key === 'quiet')!
    expect(q).toMatchObject({ noReport: true, group: 'ready', mark: 'ready' })
    expect(rows.find((r) => r.key === 'fine')!.noReport).toBeUndefined()
    expect(boardCounts(rows).decide).toBe(0)
  })

  it('비정상 종료: 하위 대화는 「비정상 종료」와 횟수, 하위 대화가 아닌 대화도 내 차례에 그 대화로 가는 줄', () => {
    const { rows } = boardRows({
      kids: [kid('k', { state: 'error', crashes: 2 }), kid('e', { state: 'error' })],
      crashed: [{ id: 'p1', rid: 'proj', title: '다른 대화', at: ago(5), text: 'Claude Code process exited with code 1', count: 1 }],
    }, NOW)
    expect(rows.find((r) => r.key === 'k')).toMatchObject({ stage: '비정상 종료', group: 'turn', extras: ['2번째'] })
    expect(rows.find((r) => r.key === 'e')!.stage).toBe('오류')
    expect(rows.find((r) => r.key === 'crash:p1')).toMatchObject({ id: 'p1', stage: '비정상 종료', mark: 'error', group: 'turn', extras: [] })
  })
})
