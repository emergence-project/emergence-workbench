// 명세 106 C2: 형식 2 작업의 상태 계산이 명세 102 절 7의 표와 같다.
// 이 파일은 대화 저장소 · 파일 · 서버를 쓰지 않는다: 계산은 작업 파일에서 읽은 칸과 지문 비교 결과만 받는다.
import { describe, expect, it } from 'vitest'
import { legacyStateOf, planByOf, taskStatus, type TaskStatusClaim, type TaskStatusInput } from './task-status.js'

const c = (id: string, verdict?: TaskStatusClaim['verdict'], sentAt?: string): TaskStatusClaim => ({ id, verdict, sentAt })
const task = (over: Partial<TaskStatusInput> = {}): TaskStatusInput => ({ planBy: 'user', claims: [], ...over })
const kinds = (s: ReturnType<typeof taskStatus>) => s.reasons.map((r) => r.kind)

describe('대표 상태 여덟 (절 7의 차례)', () => {
  it('1 닫음: 멈춤 · 버림 · 이대로 끝냄. 남은 판정 대기와 전달 못 한 의견은 차례에서 뺀다', () => {
    for (const kind of ['pause', 'drop', 'done'] as const) {
      const s = taskStatus(task({ closed: { kind }, claims: [c('C-01'), c('C-02', 'send-back')] }))
      expect(s).toEqual({ top: 'closed', note: kind, reasons: [], mine: false, cautions: [] })
    }
  })
  it('닫은 작업의 근거가 바뀌면 차례가 아니라 주의 태그다', () => {
    const s = taskStatus(task({ closed: { kind: 'done' }, claims: [c('C-01', 'approve')] }), { 'C-01': 'changed' })
    expect(s.top).toBe('closed')
    expect(s.mine).toBe(false)
    expect(s.cautions).toEqual([{ kind: 'closed-changed', claims: ['C-01'] }])
  })
  it('2 재확인 필요: 승인한 주장의 지문이 바뀜', () => {
    const s = taskStatus(task({ claims: [c('C-01', 'approve'), c('C-02')] }), { 'C-01': 'changed' })
    expect(s.top).toBe('recheck')
    expect(s.mine).toBe(true)
    expect(s.reasons).toEqual([{ kind: 'recheck', count: 1, claims: ['C-01'] }, { kind: 'judge', count: 1, claims: ['C-02'] }])
  })
  it('재확인 필요는 승인한 주장만: 멈춤 · 폐기 · 의견을 보낸 주장은 지문이 바뀌어도 사유가 아니다', () => {
    const marks = { 'C-01': 'changed', 'C-02': 'changed', 'C-03': 'changed', 'C-04': 'changed' } as const
    const s = taskStatus(task({ claims: [c('C-01', 'pause'), c('C-02', 'discard'), c('C-03', 'send-back', '2026-12-18 10:00'), c('C-04', 'send-back')] }), marks)
    expect(kinds(s)).not.toContain('recheck')
    expect(s.top).toBe('undelivered')
  })
  it('지문을 비교하지 못한 승인 주장은 차례가 아니라 주의 태그이고 「끝남」을 막지 않는다', () => {
    const s = taskStatus(task({ claims: [c('C-01', 'approve')] }), { 'C-01': 'unable' })
    expect(s.top).toBe('done')
    expect(s.cautions).toEqual([{ kind: 'mark-unable', claims: ['C-01'] }])
  })
  it('3 판정 대기: 판정이 없는 주장', () => {
    const s = taskStatus(task({ claims: [c('C-01'), c('C-02'), c('C-03', 'approve')] }))
    expect(s.top).toBe('judge')
    expect(s.reasons).toEqual([{ kind: 'judge', count: 2, claims: ['C-01', 'C-02'] }])
  })
  it('블록을 맡겨 생긴 주장은 첫 보고 전에는 에이전트 차례다', () => {
    const given = { id: 'C-01', evidence: [], block: 'a1b2c' }
    expect(taskStatus(task({ claims: [given] }))).toMatchObject({ top: 'agent', note: 'first-report', mine: false, reasons: [] })
    expect(taskStatus(task({ claims: [given], resultAt: '2026-12-18 10:00' })).top).toBe('judge')
    expect(taskStatus(task({ claims: [{ ...given, block: undefined }] })).top).toBe('judge')
    expect(taskStatus(task({ claims: [{ ...given, evidence: [{}] }] })).top).toBe('judge')
  })
  it('4 의견 전달 못 함: 「의견 보내기」인데 전달 시각이 없음', () => {
    const s = taskStatus(task({ claims: [c('C-01', 'send-back'), c('C-02', 'approve')] }))
    expect(s.top).toBe('undelivered')
    expect(s.reasons).toEqual([{ kind: 'undelivered', count: 1, claims: ['C-01'] }])
  })
  it('5 완료 조건 확인 대기 · 6 에이전트 차례 · 7 멈춘 주장 있음/모두 폐기됨 · 8 끝남', () => {
    expect(taskStatus(task({ planBy: 'agent' })).top).toBe('confirm')
    expect(taskStatus(task()).top).toBe('agent')
    expect(taskStatus(task({ claims: [c('C-01', 'pause'), c('C-02', 'approve')] }))).toMatchObject({ top: 'held', note: 'paused-claims', mine: false })
    expect(taskStatus(task({ claims: [c('C-01', 'discard'), c('C-02', 'discard')] }))).toMatchObject({ top: 'held', note: 'all-discarded', mine: false })
    expect(taskStatus(task({ claims: [c('C-01', 'approve')] })).top).toBe('done')
  })
  it('대표 상태는 차례로 먼저 맞는 것 하나이고, 사유 목록은 맞는 것을 모두 담는다', () => {
    const s = taskStatus(task({ planBy: 'agent', claims: [c('C-01', 'approve'), c('C-02'), c('C-03', 'send-back')] }), { 'C-01': 'changed' })
    expect(s.top).toBe('recheck')
    expect(kinds(s)).toEqual(['recheck', 'judge', 'undelivered', 'plan-confirm'])
  })
})

describe('5와 6의 경계', () => {
  it('「1절 확인」: plan-by agent이면 보고 전이라도', () => {
    const s = taskStatus(task({ planBy: 'agent' }))
    expect(s).toMatchObject({ top: 'confirm', mine: true, reasons: [{ kind: 'plan-confirm', count: 1 }] })
  })
  it('plan-by none이면 보고한 뒤에도 승인을 기다리지 않고 진행 중이다 (명세 156 C15)', () => {
    const reported = taskStatus(task({ planBy: 'none', resultAt: '2026-12-18 10:00' }))
    expect(reported).toMatchObject({ top: 'agent', mine: false, reasons: [] })
    expect(reported.note).toBeUndefined()
    expect(taskStatus(task({ planBy: 'none', resultAt: '2026-12-18 10:00', claims: [c('C-01', 'approve')] })).top).toBe('agent')
    expect(taskStatus(task({ planBy: 'none', claims: [c('C-01', 'send-back', '2026-12-18 10:00')] }))).toMatchObject({ top: 'agent', note: 'rereport' })
    // 판정할 주장이 있으면 판정 대기다
    const withClaim = taskStatus(task({ planBy: 'none', claims: [c('C-01')] }))
    expect(withClaim.top).toBe('judge')
    expect(kinds(withClaim)).toEqual(['judge'])
  })
  it('plan-by none이고 주장도 보고도 없으면 5가 아니라 6 첫 보고 대기', () => {
    expect(taskStatus(task({ planBy: 'none' }))).toMatchObject({ top: 'agent', note: 'first-report', mine: false, reasons: [] })
  })
  it('「완료 조건 확인」: plan-by user · 주장 0개 · result-at 있음 · end-confirmed-at이 없거나 더 이름', () => {
    expect(taskStatus(task({ resultAt: '2026-12-18 10:00' })).reasons).toEqual([{ kind: 'end-confirm', count: 1 }])
    expect(taskStatus(task({ resultAt: '2026-12-18 10:00', endConfirmedAt: '2026-12-18 09:59' })).top).toBe('confirm')
  })
  it('주장이 하나라도 있으면 end-confirmed-at을 읽지 않는다', () => {
    const s = taskStatus(task({ resultAt: '2026-12-18 10:00', claims: [c('C-01', 'approve')] }))
    expect(kinds(s)).not.toContain('end-confirm')
    expect(s.top).toBe('done')
  })
  it('재보고를 기다리는 주장이 있어도 1절이 미확인이면 5다', () => {
    const sent = [c('C-01', 'send-back', '2026-12-18 10:00')]
    expect(taskStatus(task({ planBy: 'agent', claims: sent }))).toMatchObject({ top: 'confirm', mine: true })
    expect(taskStatus(task({ planBy: 'user', claims: sent }))).toMatchObject({ top: 'agent', note: 'rereport', mine: false })
  })
  it('첫 보고 대기는 주장도 보고도 없을 때만', () => {
    expect(taskStatus(task())).toMatchObject({ top: 'agent', note: 'first-report' })
    expect(taskStatus(task({ claims: [c('C-01')] })).top).toBe('judge')
    expect(taskStatus(task({ resultAt: '2026-12-18 10:00' })).top).toBe('confirm')
  })
})

describe('「끝남」의 조건', () => {
  it('(가) 주장이 모두 승인이나 폐기이고 승인이 하나 이상이며 재확인 사유가 없음', () => {
    expect(taskStatus(task({ claims: [c('C-01', 'approve'), c('C-02', 'discard')] }))).toEqual({ top: 'done', reasons: [], mine: false, cautions: [] })
    expect(taskStatus(task({ claims: [c('C-01', 'approve')] }), { 'C-01': 'match' }).top).toBe('done')
    expect(taskStatus(task({ claims: [c('C-01', 'approve')] }), { 'C-01': 'changed' }).top).toBe('recheck')
    expect(taskStatus(task({ claims: [c('C-01', 'discard')] })).top).toBe('held')
  })
  it('(나) 주장이 없으면 result-at이 있고 end-confirmed-at이 그보다 늦거나 같음', () => {
    expect(taskStatus(task({ resultAt: '2026-12-18 10:00', endConfirmedAt: '2026-12-18 10:00' })).top).toBe('done')
    expect(taskStatus(task({ resultAt: '2026-12-18 10:00', endConfirmedAt: '2026-12-19 08:00' })).top).toBe('done')
  })
  it('주장을 다 판정했어도 1절이 미확인이면 「끝남」이 아니라 「완료 조건 확인 대기」다', () => {
    expect(taskStatus(task({ planBy: 'agent', claims: [c('C-01', 'approve')] })).top).toBe('confirm')
  })
  it('「끝남」은 잠그지 않는다: 다시 보고해 result-at이 더 늦어지면 5로, 새 주장이 오면 3으로 돌아간다', () => {
    expect(taskStatus(task({ resultAt: '2026-12-19 09:00', endConfirmedAt: '2026-12-18 10:00' })).top).toBe('confirm')
    expect(taskStatus(task({ claims: [c('C-01', 'approve'), c('C-02')] })).top).toBe('judge')
  })
})

describe('재보고', () => {
  it('전달한 의견을 받은 주장은 재보고 전까지 에이전트 차례(재보고 대기)다', () => {
    expect(taskStatus(task({ claims: [c('C-01', 'send-back', '2026-12-18 10:00'), c('C-02', 'approve')] }))).toMatchObject({ top: 'agent', note: 'rereport', mine: false })
  })
  it('에이전트가 고쳐 판정이 이력으로 내려간 주장(판정 없음)은 판정 대기로 돌아온다', () => {
    expect(taskStatus(task({ claims: [c('C-01'), c('C-02', 'approve')] }))).toMatchObject({ top: 'judge', mine: true })
  })
})

describe('옛 화면에 주는 값', () => {
  it('대표 상태를 옛 상태 값으로 옮긴다', () => {
    expect(legacyStateOf({ top: 'closed', note: 'pause' })).toBe('paused')
    expect(legacyStateOf({ top: 'closed', note: 'drop' })).toBe('stopped')
    expect(legacyStateOf({ top: 'closed', note: 'done' })).toBe('done')
    for (const top of ['recheck', 'judge', 'undelivered', 'confirm'] as const) expect(legacyStateOf({ top })).toBe('result')
    expect(legacyStateOf({ top: 'agent', note: 'rereport' })).toBe('working')
    expect(legacyStateOf({ top: 'held', note: 'paused-claims' })).toBe('paused')
    expect(legacyStateOf({ top: 'held', note: 'all-discarded' })).toBe('stopped')
    expect(legacyStateOf({ top: 'done' })).toBe('done')
  })
  it('plan-by 칸이 없는 옛 형식 작업은 user로 본다', () => {
    expect(planByOf({})).toBe('user')
    expect(planByOf({ v2: { planBy: 'none' } })).toBe('none')
  })
})
