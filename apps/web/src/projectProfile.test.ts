import { describe, expect, it } from 'vitest'
import { noteKindChoices } from './noteKinds'
import { filterProjects, issueTip, kindFilters, kindId, lastWorkMs, moveId, pullStuck, railFit, railProjects, stateCounts } from './projectProfile'

const P = (id: string, kind: 'research' | 'work', state: 'active' | 'paused' | 'done') => ({ id, kind, state })
const list = [P('alpha', 'research', 'active'), P('ops', 'work', 'active'), P('ns', 'research', 'paused'), P('old', 'research', 'done')]

describe('홈 거르기 (유형 · 진행 상태)', () => {
  it('유형으로 거른 뒤 진행 상태마다 센다', () => {
    expect(stateCounts(list, 'all')).toEqual({ active: 2, paused: 1, done: 1 })
    expect(stateCounts(list, '업무')).toEqual({ active: 1, paused: 0, done: 0 })
  })
  it('두 거르기를 함께 쓰고 순서는 그대로 둔다', () => {
    expect(filterProjects(list, 'all', 'active').map((r) => r.id)).toEqual(['alpha', 'ops'])
    expect(filterProjects(list, '연구', 'active').map((r) => r.id)).toEqual(['alpha'])
    expect(filterProjects(list, '업무', 'done')).toEqual([])
  })
  it('더한 유형은 그 이름으로 거르고, 쓰지 않는 유형은 거르기에 없다', () => {
    const own = [...list, { ...P('exam', 'research', 'active'), kindName: '시험 준비' }]
    expect(filterProjects(own, '시험 준비', 'active').map((r) => r.id)).toEqual(['exam'])
    expect(filterProjects(own, '연구', 'active').map((r) => r.id)).toEqual(['alpha'])
    expect(kindFilters([{ id: 'research', used: 3 }, { id: 'work', name: '회사 일', used: 0 }, { id: '시험 준비', name: '시험 준비', used: 1 }, { id: '독서', name: '독서', used: 0 }])).toEqual(['all', '연구', '회사 일', '시험 준비'])
  })
  it('처음 둘의 이름만 고친 것은 처음 둘의 유형이다', () => {
    const kinds = [{ id: 'research', used: 1 }, { id: 'work', name: '회사 일', used: 1 }]
    expect(kindId({ kind: 'work', kindName: '회사 일' }, kinds)).toBe('work')
    expect(kindId({ kind: 'research', kindName: '시험 준비' }, kinds)).toBe('시험 준비')
  })
})

describe('끌어서 순서 바꾸기', () => {
  it('뒤에서 앞으로 끌면 그 앞에, 앞에서 뒤로 끌면 그 뒤에 놓는다', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c'])
    expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
  })
  it('거른 화면에서 끌어도 보이지 않는 것의 자리는 그대로', () => {
    // b가 숨어 있을 때 d를 a 위로
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 'a')).toEqual(['d', 'a', 'b', 'c'])
    expect(moveId(['a', 'b'], 'a', 'a')).toEqual(['a', 'b'])
    expect(moveId(['a', 'b'], 'x', 'a')).toEqual(['a', 'b'])
  })
})

describe('확인 필요 · 받지 못함과 최근 시각', () => {
  const S = { branch: 'main', ahead: 0, behind: 0, conflicts: [] as string[], conflictCount: 0, canUpdate: false }
  it('저절로 받을 수 있거나 받을 것이 없으면 「받지 못함」이 없다', () => {
    expect(pullStuck(null)).toBeNull()
    expect(pullStuck(S)).toBeNull()
    expect(pullStuck({ ...S, ahead: 2 })).toBeNull()
    expect(pullStuck({ ...S, behind: 3, canUpdate: true })).toBeNull()
  })
  it('저절로 받지 못하면 까닭을 말한다: 양쪽 커밋 · 겹치는 파일 · 다른 브랜치', () => {
    expect(pullStuck({ ...S, ahead: 1, behind: 3 })).toMatch(/새 커밋 3개 · 이 컴퓨터에도 올리지 않은 커밋/)
    expect(pullStuck({ ...S, behind: 1, conflicts: ['a.md'], conflictCount: 3 })).toMatch(/겹치는 파일: a\.md 외 2개/)
    expect(pullStuck({ ...S, branch: 'draft', defaultBranch: 'main' })).toMatch(/main 브랜치가 아니라 draft 브랜치/)
  })
  it('확인 필요의 내역', () => {
    expect(issueTip(0)).toBe('확인할 것 없음')
    expect(issueTip(1)).toBe('판단할 작업 1개')
    expect(issueTip(3, 1)).toBe('판단할 작업 3개 · 검토할 노트 1개')
  })
  it('최근 시각은 노트를 고친 때와 일지 기록 중 늦은 것', () => {
    const at = new Date('2026-10-05T09:52:00').getTime()
    expect(lastWorkMs([{ date: '2026-10-05', time: '09:52' }], [at - 1000])).toBe(at)
    expect(lastWorkMs([{ date: '2026-10-05', time: '09:52' }], [at + 1000])).toBe(at + 1000)
    expect(lastWorkMs([])).toBeUndefined()
  })
})

describe('노트 성격 고르기', () => {
  it('설계는 업무 프로젝트에서만 고른다', () => {
    expect(noteKindChoices('work')).toContain('design')
    expect(noteKindChoices('research')).not.toContain('design')
  })
})

describe('railProjects', () => {
  it('왼쪽 띠에는 진행 중인 것, 띠에 보이기를 켠 것, 지금 연 것만 홈 순서대로 (10/10 12:59)', () => {
    const list = [
      { id: 'a', state: 'active' as const, rail: false },
      { id: 'b', state: 'done' as const, rail: false },
      { id: 'c', state: 'paused' as const, rail: true },
      { id: 'd', state: 'paused' as const, rail: false },
    ]
    expect(railProjects(list).map((r) => r.id)).toEqual(['a', 'c'])
    expect(railProjects(list, 'd').map((r) => r.id)).toEqual(['a', 'c', 'd'])
  })
})

describe('railFit', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('keeps every project when they fit with the add button', () => {
    expect(railFit(ids, 6)).toEqual({ shown: ids, hidden: [], add: true })
    expect(railFit(ids, Infinity)).toEqual({ shown: ids, hidden: [], add: true })
  })
  it('leaves one slot for "more" when they overflow', () => {
    expect(railFit(ids, 5)).toEqual({ shown: ['a', 'b', 'c'], hidden: ['d', 'e'], add: true })
  })
  it('never hides the open project while there is room for one', () => {
    expect(railFit(ids, 5, 'e')).toEqual({ shown: ['a', 'b', 'e'], hidden: ['c', 'd'], add: true })
    expect(railFit(ids, 5, 'b').shown).toEqual(['a', 'b', 'c'])
  })
  it('moves the add button into "more" on a very short screen', () => {
    expect(railFit(ids, 2, 'c')).toEqual({ shown: ['c'], hidden: ['a', 'b', 'd', 'e'], add: false })
    expect(railFit(ids, 1)).toEqual({ shown: [], hidden: ids, add: false })
  })
})
