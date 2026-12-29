import { describe, expect, it } from 'vitest'
import { editNotes, editNoteSub, editReviewCount, myTurnCount, turnParts, turnTip } from './turnCounts'
import { readFileSync } from 'node:fs'

// Flows left the user's turn (spec 113) but the tooltip still showed 「흐름 결정 0」 and pointed at a Flow line that counts nothing
describe('내 차례 툴팁: 흐름은 차례가 아니다', () => {
  it('확장이 내는 차례가 0이면 「흐름 결정」을 보이지 않고, 있으면 그 수를 보인다', () => {
    expect(turnTip({ ask: 2, task: 1, flow: 0, edit: 3 })).not.toMatch(/흐름|flow/i)
    expect(turnTip({ ask: 2, task: 1, flow: 0, edit: 3, review: 4 })).toMatch(/2.*1.*4.*3/)
    expect(turnTip({ ask: 2, task: 1, flow: 5, edit: 3 })).toMatch(/흐름 결정 5|5 flow decisions/)
  })
  it('사이드바 기록 줄의 툴팁은 흐름 줄을 가리키지 않는다', () => {
    const src = readFileSync(new URL('./Sidebar.tsx', import.meta.url), 'utf8')
    expect(src).not.toMatch(/흐름 줄에서 셉니다|counted on the Flow line/)
    expect(src).toContain('turnTip={turnTip(')
  })
  // docs/names.yaml: a task file is 「작업」, and 「지시」 is only the record kind
  it('폰의 내 차례가 읽지 못한 것의 이름: 작업 파일은 「작업」, 수 자료는 「수정 검토」', () => {
    const src = readFileSync(new URL('./phone/turns.ts', import.meta.url), 'utf8')
    expect(src).toContain("tasks.some((q) => q.isError) && t('작업', 'tasks')")
    expect(src).toContain("issues.isError && t('수정 검토', 'edit reviews')")
  })
})

describe('프로젝트의 내 차례 수: 한 가지는 한 줄에서만 센다 (11/26)', () => {
  it('기록 줄은 흐름 결정을 더하지 않는다: 흐름은 흐름 줄에서만', () => {
    const p = turnParts({ ask: 3, task: 1, flow: 1, edit: 0 })
    expect(p).toEqual({ tasks: 1, records: 3, flow: 1, edit: 0, total: 5 })
  })
  it('줄의 합이 전체(레일의 프로젝트 배지)와 같다', () => {
    const p = turnParts({ ask: 2, task: 3, flow: 4, edit: 5, review: 1 })
    expect(p.tasks + p.records + p.flow + p.edit).toBe(p.total)
    expect(p.total).toBe(15)
  })
  it('내 차례는 물은 기록 + 판단할 작업 + 검토할 문서이다 (명세 59)', () => {
    expect(myTurnCount({ ask: 2, task: 1, review: 3 })).toBe(6)
    expect(myTurnCount({ ask: 2, task: 1 })).toBe(3)
  })
  it('판단할 작업은 「작업」 줄에서만, 물은 기록과 검토할 문서는 「기록」 줄에서만 센다 (12/28)', () => {
    expect(turnParts({ ask: 0, task: 3, flow: 0, edit: 0 })).toMatchObject({ tasks: 3, records: 0 })
    expect(turnParts({ ask: 2, task: 0, flow: 0, edit: 0, review: 1 })).toMatchObject({ tasks: 0, records: 3 })
  })
  it('수정 검토는 노트로 센다: 바뀐 곳과 제안이 한 노트에 여럿이어도 하나다 (제안의 수가 아니다)', () => {
    const list = { reviews: [{ key: 'a', changes: 3 }], attempts: [{ key: 'b' }], suggestions: [{ key: 'a' }, { key: 'b' }, { key: 'b' }] } as unknown as Parameters<typeof editReviewCount>[0]
    expect(editReviewCount(list)).toBe(2)
    expect(editReviewCount(undefined)).toBe(0)
    const five = { reviews: [61, 43, 35, 33, 9].map((changes) => ({ key: `n${changes}`, changes })), attempts: [], suggestions: [] } as unknown as Parameters<typeof editReviewCount>[0]
    expect(editReviewCount(five)).toBe(5)
  })
  it('홈 위젯의 줄: 노트마다 하나로 모아 무엇이 몇인지 적는다', () => {
    const list = { reviews: [{ key: 'a', title: 'A', changes: 3 }], attempts: [{ key: 'c', title: 'C' }, { key: 'd', title: 'D', summary: '부호 고침' }], suggestions: [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }, { key: 'b', title: 'B' }] } as unknown as Parameters<typeof editNotes>[0]
    expect(editNotes(list).map((n) => `${n.title}: ${editNoteSub(n)}`)).toEqual(['A: 제안 4', 'C: 수정 요청', 'D: 수정 요청 · 부호 고침', 'B: 제안 2'])
  })
})
