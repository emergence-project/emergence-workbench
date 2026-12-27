import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { byTurn, filterFeedback, firstPick, hiddenAgentTurn, inTurn, oneTurn, shownPicks, sortFeedback, turnRank, typeKey, type SortCol } from './feedbackListFilter'

const NOW = new Date('2026-10-31T12:00').getTime()
const entry = (key: string, time: string, overrides: Partial<FeedbackItem> = {}): FeedbackItem => ({
  key, date: '2026-10-31', time, kind: '제안', target: '피드백', text: key, n: 1, ...overrides,
})

describe('피드백 한 목록 (12/2 차례 칩 · 유형 깔때기 · 열 정렬)', () => {
  const asked = entry('물음', '09:00', { status: { state: '확인 필요', ask: '나눌까요?', handled_at: '2026-10-31T11:00' } })
  const fixed = entry('반영', '10:00', { kind: '수정', status: { state: '반영', note: '수정 완료 (#1)', handled_at: '2026-10-31T11:00' } })
  const waiting = entry('대기', '11:00', { kind: '질문' })
  const done = entry('끝', '08:00', { kind: '디자인', status: { state: '반영', note: '수정 완료 (#2)', handled_at: '2026-10-31T11:00' }, review: { verdict: '승인', at: '2026-10-31T11:30' } })
  const all = [asked, fixed, waiting, done]

  it('차례: 결정 필요 → 확인만 → 에이전트 차례 → 끝남', () => {
    expect(all.map((e) => turnRank(e, NOW))).toEqual([0, 1, 2, 4])
    expect(byTurn([done, waiting, fixed, asked], true, NOW).map((e) => e.key)).toEqual(['물음', '반영', '대기', '끝'])
  })
  it('같은 차례 안에서는 시각 순서를 따른다', () => {
    const later = entry('나중 물음', '10:30', { status: { state: '동의', note: '의견에 동의 (작음)', handled_at: '2026-10-31T11:00' } })
    expect(byTurn([asked, later], true, NOW).map((e) => e.key)).toEqual(['나중 물음', '물음'])
    expect(byTurn([asked, later], false, NOW).map((e) => e.key)).toEqual(['물음', '나중 물음'])
  })
  it('차례 칩: 모두는 끝남을 빼고, 내 차례 · 에이전트 차례 · 끝남은 그것만', () => {
    const keys = (pick: Parameters<typeof inTurn>[1]) => all.filter((e) => inTurn(e, pick, NOW)).map((e) => e.key)
    expect(keys('all')).toEqual(['물음', '반영', '대기'])
    expect(keys('mine')).toEqual(['물음', '반영'])
    expect(keys('agent')).toEqual(['대기'])
    expect(keys('done')).toEqual(['끝'])
  })
  it('처음 고른 차례는 내 차례가 있으면 내 차례, 없으면 모두', () => {
    expect(firstPick(all, NOW)).toBe('mine')
    expect(firstPick([waiting, done], NOW)).toBe('all')
  })
  it('방금 남긴 피드백은 에이전트 차례라, 「내 차례」로 열렸을 때 빠져 있음을 알린다 (12/26 「소개에서 남긴 코멘트가 보이지 않는다」)', () => {
    const fresh = entry('방금', '11:30')
    expect(filterFeedback([...all, fresh], firstPick([...all, fresh], NOW), new Set(), NOW)).not.toContain(fresh)
    expect(hiddenAgentTurn([...all, fresh], 'mine', NOW)).toEqual({ n: 2, latest: fresh })
    expect(hiddenAgentTurn(all, 'all', NOW)).toBeNull()
    expect(hiddenAgentTurn([asked, done], 'mine', NOW)).toBeNull()
  })
  it('다른 PR을 기다리는 항목은 에이전트 차례가 아니라 「기다림」이고, 「모두」에서는 에이전트 차례 뒤에 선다 (12/27)', () => {
    const onPr = entry('PR 기다림', '11:45', { status: { state: '확인 필요', note: '확인 필요', handled_at: '2026-10-31T11:50', waits_pr: 12 } })
    const list = [...all, onPr]
    const keys = (pick: Parameters<typeof inTurn>[1]) => filterFeedback(list, pick, new Set(), NOW).map((e) => e.key)
    expect(keys('agent')).toEqual(['대기'])
    expect(keys('wait')).toEqual(['PR 기다림'])
    expect(keys('done')).toEqual(['끝'])
    expect(byTurn(filterFeedback(list, 'all', new Set(), NOW), true, NOW).map((e) => e.key)).toEqual(['물음', '반영', '대기', 'PR 기다림'])
    expect(hiddenAgentTurn(list, 'mine', NOW)).toEqual({ n: 1, latest: waiting })
    const told = { ...onPr, comments: [{ at: '2026-10-31T11:55', note: '기다리지 말고 해 줘' }] }
    expect(inTurn(told, 'agent', NOW)).toBe(true)
    expect(inTurn(told, 'wait', NOW)).toBe(false)
  })
  it('차례 메뉴의 「기다림」 줄은 기다리는 항목이 있거나 그 줄을 고른 때만 보인다 (12/27)', () => {
    const counts = { all: 3, mine: 2, agent: 1, wait: 0, done: 1 }
    expect(shownPicks(counts, 'all')).toEqual(['all', 'mine', 'agent', 'done'])
    expect(shownPicks(counts, 'wait')).toContain('wait')
    expect(shownPicks({ ...counts, wait: 1 }, 'all')).toEqual(['all', 'mine', 'agent', 'wait', 'done'])
  })
  it('시각 ↓는 차례가 하나뿐인 목록에서만 맞다', () => {
    expect(oneTurn(filterFeedback(all, 'agent', new Set(), NOW), NOW)).toBe(true)
    expect(oneTurn(all, NOW)).toBe(false)
  })
  it('유형은 수정 · 질문 · 제안(없으면 없음), 깔때기에서 끈 유형을 뺀다', () => {
    expect(all.map(typeKey)).toEqual(['제안', '수정', '질문', '없음'])
    expect(filterFeedback(all, 'all', new Set(['질문']), NOW).map((e) => e.key)).toEqual(['물음', '반영'])
    expect(filterFeedback(all, 'done', new Set(), NOW).map((e) => e.key)).toEqual(['끝'])
  })
  it('정렬하지 않으면 차례 순서, 열을 고르면 그 열로만 (같으면 최근 것부터)', () => {
    const value = (e: FeedbackItem, col: SortCol) => (col === 'type' ? typeKey(e) : e.key)
    expect(sortFeedback(all, null, value, NOW).map((e) => e.key)).toEqual(['물음', '반영', '대기', '끝'])
    expect(sortFeedback(all, { col: 'when', desc: true }, value, NOW).map((e) => e.key)).toEqual(['대기', '반영', '물음', '끝'])
    expect(sortFeedback(all, { col: 'when', desc: false }, value, NOW).map((e) => e.key)).toEqual(['끝', '물음', '반영', '대기'])
    expect(sortFeedback(all, { col: 'type', desc: false }, value, NOW).map((e) => typeKey(e))).toEqual(['수정', '없음', '제안', '질문'])
  })
})
