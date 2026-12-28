import { describe, expect, it } from 'vitest'
import { CENTRAL_ASK, centralConfirmation, doneLineChecked, doneLineMark, partlyDone } from '@rw/core'
import type { FeedbackItem } from './api'
import { APP_STAGE, confirmOnly, passedFirst, passedLabel, primaryOf, rowState, stageDone, stageOf, waitName } from './feedbackRowState'

const NOW = new Date('2026-10-31T12:00').getTime()
const entry = (key: string, overrides: Partial<FeedbackItem> = {}): FeedbackItem => ({
  key, date: '2026-10-31', time: '09:00', kind: '수정', target: '피드백', text: key, n: 1, ...overrides,
})
const AT = '2026-10-31T11:00'

describe('피드백 상태 이름 (12/2 시안 2절: 내가 할 일)', () => {
  it('사용자 차례: 진행 승인 · 반영 확인(#PR) · 답 확인 · 답 필요', () => {
    expect(rowState(entry('계획', { status: { state: '동의', note: '의견에 동의 (작음)', handled_at: AT } }), undefined, NOW)).toEqual({ state: '진행 승인', mine: true })
    expect(rowState(entry('질의', { status: { state: '확인 필요', ask: '나눌까요?', handled_at: AT } }), undefined, NOW).state).toBe('진행 승인')
    expect(rowState(entry('보류', { status: { state: '보류', ask: '어느 쪽?', handled_at: AT } }), undefined, NOW).state).toBe('진행 승인')
    expect(rowState(entry('반영', { status: { state: '반영', note: '수정 완료 (#940)', handled_at: AT } }), undefined, NOW)).toEqual({ state: '반영 확인', mine: true, extra: '#940' })
    expect(rowState(entry('커밋만', { status: { state: '반영', commit: 'abcdef123', handled_at: AT } }), undefined, NOW)).toEqual({ state: '반영 확인', mine: true })
    expect(rowState(entry('답변', { kind: '질문', status: { state: '답변', note: '답변: 있음', handled_at: AT } }), undefined, NOW).state).toBe('답 확인')
    expect(rowState(entry('거절', { status: { state: '거절', handled_at: AT } }), undefined, NOW).state).toBe('답 확인')
    expect(rowState(entry('묻는 답변', { kind: '질문', status: { state: '답변', ask: '이렇게 할까요?', handled_at: AT } }), undefined, NOW).state).toBe('답 필요')
    expect(rowState(entry('중앙', { by: 'central', status: { state: '확인 필요', ask: CENTRAL_ASK, by: 'app' } }), undefined, NOW)).toEqual({ state: '답 필요', mine: true })
  })
  it('다른 PR을 기다리면 「#n을 기다림」, 누구의 차례도 아니고 주 버튼(진행)이 없다. 새 말을 보내면 에이전트 차례 (명세 145)', () => {
    const e = (over: Partial<FeedbackItem> = {}) => entry('기다림', { status: { state: '확인 필요', note: '확인 필요', handled_at: AT, waits_pr: 1478 }, ...over })
    const row = rowState(e(), undefined, NOW)
    expect(row).toEqual({ state: '기다림', mine: false, waits: 1478 })
    expect(waitName(row.waits!)).toBe('#1478을 기다림')
    expect(primaryOf(row)).toBeNull()
    // 단계의 주황은 합치기를 요청할 수 있는 동안만
    expect(stageOf(e(), row, true)).toEqual({ now: 1, mine: true })
    expect(stageOf(e(), row)).toEqual({ now: 1, mine: false })
    expect(rowState(e({ comments: [{ at: '2026-10-31T11:30', note: '바로 해 줘' }] }), undefined, NOW).state).toBe('에이전트 차례')
    expect(rowState(e({ review: { verdict: '중단', at: '2026-10-31T11:30' } }), undefined, NOW).state).toBe('끝남')
  })
  it('완료 조건이 남은 반영은 일부 반영이고 주 버튼은 진행, 다 되면 반영 확인 (12/23 피드백)', () => {
    const fixed = (...pr: boolean[]) => entry('반영', { status: { state: '반영', note: '수정 완료 (#940)', handled_at: AT, done_when: pr.map((ok, i) => ({ text: `조건 ${i}`, ...(ok ? { pr: true } : {}) })) } })
    const part = rowState(fixed(true, true, false), undefined, NOW)
    expect(part).toEqual({ state: '일부 반영', mine: true, extra: 'PR 2/3' })
    expect(primaryOf(part)).toBe('진행')
    expect(confirmOnly(part)).toBe(false)
    expect(stageOf(fixed(true, false), part)).toEqual({ now: 4, mine: true })
    expect(rowState(fixed(true, true), undefined, NOW)).toEqual({ state: '반영 확인', mine: true, extra: '#940' })
  })
  it('남은 것이 「내가 확인」뿐이면 반영 확인이고 주 버튼은 승인, 에이전트가 할 것이 남으면 그 수만 센다 (12/28)', () => {
    const fixed = (rest: object[], inApp?: boolean) => entry('반영', { inApp, status: { state: '반영', note: '수정 완료 (#940)', handled_at: AT, done_when: [{ text: 'ㄱ', pr: true }, { text: '맥 앱 창', user: true }, ...rest] as never } })
    const row = rowState(fixed([]), undefined, NOW)
    expect(row).toEqual({ state: '반영 확인', mine: true, extra: '#940' })
    expect(primaryOf(row)).toBe('승인')
    expect(rowState(fixed([{ text: 'ㄷ' }]), undefined, NOW)).toEqual({ state: '일부 반영', mine: true, extra: 'PR 1/2' })
    // 고침이 앱에 없을 때만 통과한 것을 먼저 승인해 합치게 한다
    expect(passedFirst(fixed([], false))).toEqual(['ㄱ'])
    expect(passedFirst(fixed([], true))).toEqual([])
    // 승인하면 사라지고, 그 뒤 다시 처리하면(새 PR) 다시 나온다
    const said = (at: string) => ({ ...fixed([], false), review: { verdict: '승인' as const, at, approved: ['ㄱ'] } })
    expect(passedFirst(said('2026-10-31T11:30'))).toEqual([])
    expect(passedFirst(said('2026-10-31T10:30'))).toEqual(['ㄱ'])
    // 처리와 같은 분의 승인은 합치기가 세지 않으므로 다시 누를 수 있다
    expect(passedFirst(said(AT))).toEqual(['ㄱ'])
    // 전체를 승인해 닫은 항목에는 없다
    expect(passedFirst({ ...fixed([], false), review: { verdict: '승인', at: '2026-10-31T11:30' } })).toEqual([])
  })
  it('수 · ✓ · 단계 줄 「앱에 반영」이 한 규칙 (12/25 피드백 13:44 「일부 반영 9/10인데 체크가 하나도 없어」)', () => {
    const done = [...Array.from({ length: 9 }, (_, i) => ({ text: `조건 ${i}`, pr: true as const })), { text: '남은 조건' }]
    const fixed = (inApp?: boolean) => entry('반영', { inApp, status: { state: '반영', note: '수정 완료 (#940)', handled_at: AT, done_when: done } })
    // 수는 PR에서 통과한 줄이라고 이름을 붙인다: ✓ 수가 아니다 (표는 좁아 「PR 9/10」, 단계 줄 · 폰은 「PR 통과 9/10」)
    expect(passedLabel(partlyDone(fixed())!)).toBe('PR 통과 9/10')
    expect(rowState(fixed(), undefined, NOW).extra).toBe('PR 9/10')
    expect(partlyDone(fixed())).toEqual({ met: 9, total: 10 })
    const checks = (e: FeedbackItem) => e.status!.done_when!.filter((d) => doneLineChecked(doneLineMark(d, { inApp: e.inApp }))).length
    for (const inApp of [undefined, false]) {
      const e = fixed(inApp)
      expect(checks(e)).toBe(0)
      const st = stageOf(e, rowState(e, undefined, NOW))!
      expect(stageDone(e, st, APP_STAGE)).toBe(false)
      expect(stageDone(e, st, 2)).toBe(true)
    }
    const shipped = fixed(true)
    expect(checks(shipped)).toBe(9)
    expect(stageDone(shipped, stageOf(shipped, rowState(shipped, undefined, NOW))!, APP_STAGE)).toBe(true)
    // 수는 앱에 들어 있든 아니든 같다 (PR에서 통과한 줄은 업데이트를 기다릴 뿐 남은 일이 아니다, 12/23)
    expect(rowState(shipped, undefined, NOW).extra).toBe('PR 9/10')
  })
  it('에이전트 차례: 맡은 대화가 일하면 만드는 중(PR #n), 아니면 에이전트 차례. 끝나면 끝남', () => {
    const fresh = entry('새것')
    expect(rowState(fresh, undefined, NOW)).toEqual({ state: '에이전트 차례', mine: false })
    expect(rowState(fresh, { running: true, pr: 951 }, NOW)).toEqual({ state: '만드는 중', mine: false, extra: 'PR #951' })
    expect(rowState(fresh, { running: false, pr: 951 }, NOW).state).toBe('에이전트 차례')
    const stopped = entry('중단', { status: { state: '동의', handled_at: AT }, review: { verdict: '중단', at: '2026-10-31T11:30' } })
    expect(rowState(stopped, undefined, NOW)).toEqual({ state: '끝남', mine: false, stopped: true })
  })
  it('확인만(옅은 점): 반영 확인 · 답 확인. 진행 승인 · 답 필요는 진한 주황 (12/8 피드백)', () => {
    expect(confirmOnly({ state: '반영 확인', mine: true })).toBe(true)
    expect(confirmOnly({ state: '답 확인', mine: true })).toBe(true)
    expect(confirmOnly({ state: '진행 승인', mine: true })).toBe(false)
    expect(confirmOnly({ state: '답 필요', mine: true })).toBe(false)
  })
  it('주 버튼: 진행 승인은 진행, 반영 확인 · 답 확인은 승인, 그 밖은 없음', () => {
    expect(primaryOf({ state: '진행 승인', mine: true })).toBe('진행')
    expect(primaryOf({ state: '반영 확인', mine: true })).toBe('승인')
    expect(primaryOf({ state: '답 확인', mine: true })).toBe('승인')
    expect(primaryOf({ state: '답 필요', mine: true })).toBeNull()
    // 자동 처리를 켰으면 답은 대화에서: 답 필요에도 이대로 진행 (12/23)
    expect(primaryOf({ state: '답 필요', mine: true }, true)).toBe('진행')
    expect(primaryOf({ state: '에이전트 차례', mine: false }, true)).toBeNull()
    expect(primaryOf({ state: '만드는 중', mine: false })).toBeNull()
  })
})

describe('보고서의 단계 줄 (12/2 시안 3절, 지금 있는 기록으로 셈)', () => {
  const stage = (e: FeedbackItem, running = false) => stageOf(e, rowState(e, { running }, NOW))
  it('처리 전은 보고서, 계획을 물으면 진행 승인, 일하는 중이면 만드는 중, 반영이면 반영 확인, 끝나면 모두 지남', () => {
    expect(stage(entry('새것'))).toEqual({ now: 0, mine: false })
    expect(stage(entry('계획', { status: { state: '동의', handled_at: AT } }))).toEqual({ now: 1, mine: true })
    expect(stage(entry('일함'), true)).toEqual({ now: 2, mine: false })
    expect(stage(entry('진행 받음', { status: { state: '동의', handled_at: AT }, review: { verdict: '진행', at: '2026-10-31T11:30' } }))).toEqual({ now: 2, mine: false })
    expect(stage(entry('반영', { status: { state: '반영', handled_at: AT } }))).toEqual({ now: 4, mine: true })
    expect(stage(entry('끝', { status: { state: '반영', handled_at: AT }, review: { verdict: '승인', at: '2026-10-31T11:30' } }))).toEqual({ now: 5, mine: false })
  })
  it('앱의 대화가 카드로 올린 글의 진행은 글 확인이라 만드는 중이 아니다 (12/2 피드백 「단계 줄」)', () => {
    const filed = { by: 'central' as const, review: { verdict: '진행' as const, at: '2026-10-31T11:30' } }
    // 제안 · 수정 모두 사용자가 직접 남긴 새 항목처럼 보고서 (수정은 진행 승인 없이 만드는 유형: 맡은 대화가 일하면 만드는 중)
    expect(stage(entry('제안 카드', { ...filed, kind: '제안' }))).toEqual({ now: 0, mine: false })
    expect(stage(entry('수정 카드', { ...filed, kind: '수정' }))).toEqual({ now: 0, mine: false })
    expect(stage(entry('그 밖 대화 카드', { ...filed, by: 'chat', kind: '제안' }))).toEqual({ now: 0, mine: false })
    expect(stage(entry('수정 카드 일함', { ...filed, kind: '수정' }), true)).toEqual({ now: 2, mine: false })
    // 질문은 여전히 단계 줄이 없다
    expect(stage(entry('질문 카드', { ...filed, kind: '질문' }))).toBeNull()
    // 에이전트가 동의로 답한 뒤 사용자가 진행을 누르면 그때가 진행 승인: 만드는 중
    const approved = entry('동의 뒤 진행', { by: 'central', kind: '제안', status: { state: '동의', handled_at: AT }, review: { verdict: '진행', at: '2026-10-31T11:40', history: [{ verdict: '진행', at: '2026-10-31T10:00' }] } })
    expect(stage(approved)).toEqual({ now: 2, mine: false })
    // 사용자가 직접 남긴 글의 진행은 그대로 진행 승인
    expect(stage(entry('내 글 진행', { kind: '제안', status: { state: '동의', handled_at: AT }, review: { verdict: '진행', at: '2026-10-31T11:30' } }))).toEqual({ now: 2, mine: false })
    // 받은 항목(source)은 보낸 쪽이 확인한 것이라 글 확인으로 보지 않는다
    expect(centralConfirmation({ by: 'central', source: 'other', review: { verdict: '진행', at: '2026-10-31T11:30' } })).toBeUndefined()
    expect(centralConfirmation({ by: 'central', review: { verdict: '논의', at: '2026-10-31T11:30' } })).toBeUndefined()
  })
  it('사실을 묻고 답한 항목은 단계 줄이 없다', () => {
    expect(stage(entry('질문', { kind: '질문' }))).toBeNull()
    expect(stage(entry('답변', { status: { state: '답변', handled_at: AT } }))).toBeNull()
    expect(stage(entry('거절', { status: { state: '거절', handled_at: AT } }))).toBeNull()
  })
})
