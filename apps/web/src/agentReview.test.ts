import { describe, expect, it } from 'vitest'
import { isReviewCommand, passTargets, pickedReviewers, reviewLines } from './AgentReview'
import { readyAgent } from './AgentPick'

describe('검토자 고르기 (12/31)', () => {
  it('모두 풀면 아무도 고르지 않은 채로 남는다', () => {
    expect(pickedReviewers([], ['codex', 'gemini'])).toEqual([])
  })
  it('기억한 검토자 가운데 쓸 수 있는 것만, 하나도 쓸 수 없으면 첫 검토자를 고른다', () => {
    expect(pickedReviewers(['codex', 'gemini'], ['claude-code', 'gemini'])).toEqual(['gemini'])
    expect(pickedReviewers(['codex'], ['claude-code', 'gemini'])).toEqual(['claude-code'])
    expect(pickedReviewers(['codex'], [])).toEqual([])
  })
})

describe('Codex 검토 (11/9)', () => {
  it('검토 글을 고칠 것 · 볼 것 · 없음으로 나눈다', () => {
    expect(reviewLines('고칠 것: 부호 (88행)\n- 볼 것：각주\n\n고칠 것 없음\n그 밖')).toEqual([
      { level: 'fix', text: '부호 (88행)' }, { level: 'look', text: '각주' }, { level: 'none', text: '고칠 것 없음' }, { level: 'other', text: '그 밖' },
    ])
  })
  it('/codex만 검토를 부른다 (/검토는 노트 검토)', () => {
    expect(isReviewCommand(' /codex ')).toBe(true)
    expect(isReviewCommand('/codex 봐 줘')).toBe(false)
    expect(isReviewCommand('/검토')).toBe(false)
  })
  it('검토자로 고른 에이전트도 깔려 있으면 새 대화를 맡는다 (12/1)', () => {
    const kinds = [{ id: 'claude-code' as const, installed: true }, { id: 'codex' as const, installed: true, login: true }]
    expect(readyAgent('codex', kinds)).toBeUndefined()
  })
})

describe('검토 카드의 받을 대화 고르기 (12/1)', () => {
  const row = (id: string, rid: string, updated: string, more: object = {}) => ({ id, rid, title: id, agent: 'claude', updated, ...more })
  const self = row('me', 'p1', '2026-12-01T03:00:00Z')
  const rows = [
    self, row('old', 'p1', '2026-12-01T01:00:00Z'), row('new', 'p1', '2026-12-01T02:00:00Z'), row('other', 'p2', '2026-12-01T04:00:00Z'),
    row('central', '_central', '2026-12-01T00:00:00Z'), row('app', '_app', '2026-12-01T05:00:00Z'), row('kept', 'p1', '2026-12-01T06:00:00Z', { archived: true }), row('far', 'p1', '2026-12-01T07:00:00Z', { machine: '다른 맥' }),
  ]
  const isProject = (rid: string) => rid === 'p1' || rid === 'p2'
  const ids = (xs: { id: string; def: boolean }[]) => xs.map((x) => (x.def ? `${x.id}*` : x.id))
  it('처음 값은 이 대화이고, 같은 프로젝트 · 다른 프로젝트 · 중앙 차례로 열린 대화만 보인다', () => {
    expect(ids(passTargets(rows, self, true, isProject))).toEqual(['me*', 'new', 'old', 'other', 'central'])
  })
  it('이 대화가 받을 수 없으면 같은 프로젝트의 가장 최근 대화, 그것도 없으면 중앙이 처음 값', () => {
    expect(ids(passTargets(rows, self, false, isProject))).toEqual(['new*', 'old', 'other', 'central'])
    expect(ids(passTargets(rows.filter((c) => c.rid !== 'p1'), self, false, isProject))).toEqual(['other', 'central*'])
    expect(ids(passTargets([self], self, false, isProject))).toEqual([])
  })
  it('목록이 길면 최근 것만 두고 중앙은 늘 끝에 둔다', () => {
    expect(ids(passTargets(rows, self, true, isProject, 2))).toEqual(['me*', 'new', 'central'])
  })
})
