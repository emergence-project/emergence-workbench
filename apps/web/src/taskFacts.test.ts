// 작업 문서의 계산 (명세 107 C2 · C5 · C10 · C16): 주장의 상태, 근거의 사실, 사유의 글
import { describe, expect, it } from 'vitest'
import type { Claim, ClaimMarks, RunRecord, TaskRuns } from '@rw/core/contract/tasks'
import { axiomsOf, claimMine, claimSignals, claimState, evidenceGroups, markTexts, otherChat, pickedStatus, statusFace, turnReasons } from './taskFacts'

const claim = (x: Partial<Claim> = {}): Claim => ({ id: 'C-01', statement: 's', evidence: [], history: [], ...x })
const run = (x: Partial<RunRecord> = {}): RunRecord => ({ id: 'R1', kind: 'calc', at: '2026-12-20 10:00', agent: 'claude-code', cmd: 'python a.py', env: { host: 'mac', locks: [] }, ...x }) as RunRecord
const runs = (...r: RunRecord[]): TaskRuns => ({ runs: r, duplicates: [], skipped: 0 })
const one = (r: TaskRuns | undefined, ref = 'R1') => evidenceGroups('t', claim({ evidence: [{ kind: 'run', ref }] }), r)[0]!.rows[0]!
const marks = (x: Partial<ClaimMarks>): ClaimMarks => ({ id: 'C-01', seen: 'x', items: [], ...x }) as ClaimMarks

const AT = '2026-12-20 09:00'
describe('주장의 상태', () => {
  it('승인은 판정 때의 지문이 바뀐 때만 재확인이고, 비교 못 함은 승인 그대로다', () => {
    const c = claim({ verdict: 'approve' })
    expect(claimState(c, AT, marks({ result: 'changed' }))).toBe('recheck')
    expect(claimState(c, AT, marks({ result: 'unable' }))).toBe('approve')
    expect(claimState(c, AT)).toBe('approve')
  })
  it('의견은 전달 전 · 보내는 중 · 전달 뒤가 갈리고, 보내는 중은 내 차례가 아니다', () => {
    const c = claim({ verdict: 'send-back', reason: 'r' })
    expect(claimState(c, AT, undefined, 'no-chat')).toBe('undelivered')
    expect(claimState(c, AT, undefined, 'waiting')).toBe('sending')
    expect(claimState({ ...c, sentAt: '2026-12-20 10:00' }, AT)).toBe('rereport')
    expect((['recheck', 'judge', 'undelivered', 'sending', 'rereport', 'approve'] as const).filter(claimMine)).toEqual(['recheck', 'judge', 'undelivered'])
  })
  it('대표 상태와 사유: 보내는 중인 의견은 내 차례 사유에서 뺀다', () => {
    const s = { top: 'undelivered', reasons: [{ kind: 'undelivered', count: 1 }, { kind: 'judge', count: 2 }] } as never
    expect(turnReasons(s, 'no-chat')).toEqual(['의견 전달 못 함', '판정 대기 2'])
    expect(turnReasons(s, 'waiting')).toEqual(['판정 대기 2'])
    expect(statusFace(s, 'waiting', 'chat-1').dot).toBe('in-progress')
  })
  it('만들기만 한 작업은 「시작 전」, 대화가 맡으면 첫 보고 대기다 (12/26)', () => {
    const s = { top: 'agent', note: 'first-report', reasons: [] } as never
    expect(statusFace(s, undefined, undefined)).toEqual({ dot: 'stopped', name: '시작 전' })
    expect(statusFace(s, undefined, 'chat-1').name).toBe('에이전트 차례 · 첫 보고 대기')
  })
  it('고른 상태는 노트와 같은 이름과 색이고, 계산한 이름은 메뉴에서 진행이다 (12/28)', () => {
    const at = (top: string, note?: string, reasons: object[] = []) => { const s = { top, note, reasons } as never; const face = statusFace(s, undefined, 'chat-1'); return [face.name, face.dot, pickedStatus(s)] }
    expect(at('closed', 'pause')).toEqual(['멈춤', 'blocked', 'blocked'])
    expect(at('closed', 'drop')).toEqual(['폐기', 'stopped', 'stopped'])
    expect(at('closed', 'done')).toEqual(['해결', 'solved', 'solved'])
    expect(at('done')).toEqual(['해결', 'solved', 'solved'])
    expect(at('confirm', undefined, [{ kind: 'plan-confirm', count: 1 }])).toEqual(['계획 승인 대기', 'blocked', 'in-progress'])
    expect(at('confirm', undefined, [{ kind: 'end-confirm', count: 1 }])).toEqual(['완료 조건 확인 대기', 'blocked', 'in-progress'])
    expect(at('judge')[2]).toBe('in-progress')
  })
})

describe('근거의 사실', () => {
  it('재실행 없음 · 커밋하지 않은 코드 · 정정됨', () => {
    expect(one(runs(run({ result: '0.23', commit: 'abcdef1234', dirty: true })))).toMatchObject({ run: 'R1', facts: ['0.23', '커밋 abcdef1', '재실행 없음'], cautions: ['커밋하지 않은 코드로 돌림'] })
    expect(one(runs(run(), run({ id: 'R2', supersedes: 'R1' }))).tags).toEqual(['R2로 정정됨'])
  })
  it('다시 돌린 대화가 같은지 다른지 갈라 적고, 모르면 모른다고 적는다', () => {
    const again = (chat?: string, result = 'match') => run({ id: 'R2', chat, checks: { taskId: 't', runId: 'R1', result } } as never)
    expect(one(runs(run({ chat: 'a' }), again('b'))).facts).toContain('다른 대화가 다시 돌림 R2')
    expect(one(runs(run({ chat: 'a' }), again('a'))).facts).toContain('같은 대화가 다시 돌림 R2')
    expect(one(runs(run(), again('b'))).facts).toContain('대화를 모르는 채 다시 돌림 R2')
    expect(one(runs(run({ chat: 'a' }), again('b', 'mismatch'))).cautions).toEqual(['R2 불일치'])
    expect(otherChat(run(), run({ chat: 'b' }))).toBeUndefined()
  })
  it('조사: 검산한 실행의 이름 뒤에 을/를을 맞춘다', () => {
    const r = one(runs(run({ chat: 'a' }), run({ id: 'R2', chat: 'b', checks: { taskId: 't', runId: 'R1', result: 'match' } } as never)), 'R2')
    expect(r.facts).toContain('R1을 다른 대화가 다시 돌림')
  })
  it('형식 검증은 글과의 대응 미확인을 늘 적고, 허용 공리 밖은 주의로, 잘린 목록은 통과라고 하지 않는다', () => {
    const lean = (x: string) => one(runs(run({ kind: 'formal', lean: x })))
    expect(lean("'a' depends on axioms: [propext, Quot.sound]").facts).toEqual(expect.arrayContaining(['허용 공리만 (에이전트가 보고함)', '글과의 대응 미확인']))
    expect(lean("'a' depends on axioms: [propext, sorryAx]").cautions).toEqual(['허용 공리 밖: sorryAx'])
    expect(lean("'a' depends on axioms: [propext, Quot").facts).toContain('공리 목록을 끝까지 읽지 못함')
    expect(axiomsOf(run({ lean: "warning: declaration uses 'sorry'" })).outside).toEqual(['sorryAx'])
  })
  it('수치 · 기호 결과는 근거의 세기를 함께 보이고, 증명됐다고 하지 않는다', () => {
    const found = (finding: unknown) => one(runs(run({ finding } as never)))
    const numeric = { method: 'numeric', result: 'none-found', range: '[0, 1]', tool: 'Arb' }
    expect(found({ ...numeric, coverage: 'sample' })).toMatchObject({ finding: { name: '반례 없음 · 표본', against: false } })
    expect(found({ ...numeric, coverage: 'whole' })).toMatchObject({ finding: { name: '반례 없음 · 범위 전체', against: false } })
    expect(found({ ...numeric, coverage: 'whole' }).facts.slice(0, 2)).toEqual(['수치 계산 (Arb)', '범위: [0, 1]'])
    expect(found({ method: 'numeric', result: 'counterexample', at: 'x = 0.3', tool: 'NumPy' })).toMatchObject({ finding: { name: '반례 있음', against: true } })
    const symbolic = { method: 'symbolic', tool: 'SymPy' }
    expect(found({ ...symbolic, result: 'holds', assumes: ['x > 0', 'n ≥ 1'] })).toMatchObject({ finding: { name: '식 확인됨', against: false } })
    expect(found({ ...symbolic, result: 'holds', assumes: ['x > 0', 'n ≥ 1'] }).facts).toContain('쓴 조건: x > 0, n ≥ 1')
    expect(found({ ...symbolic, result: 'holds', assumes: [] }).facts).toContain('쓴 조건 없음')
    const differs = found({ ...symbolic, result: 'differs', at: 'x = -1' })
    expect(differs.finding).toEqual({ name: '식이 다름', against: true })
    expect(differs.facts).toContain('다른 값: x = -1')
    expect(found({ ...symbolic, result: 'undecided' })).toMatchObject({ finding: { name: '확인 못 함', against: false } })
  })
  it('기록에 없는 실행 · 같은 번호 둘은 사실을 고르지 않고 주의로, 아직 못 읽은 기록은 아무 말도 하지 않는다', () => {
    expect(one(runs()).cautions).toEqual(['실행 기록에 없음'])
    expect(one({ ...runs(run(), run()), duplicates: ['R1'] })).toMatchObject({ facts: [], cautions: ['같은 번호의 실행이 둘 이상'] })
    expect(one(undefined)).toMatchObject({ facts: [], cautions: [] })
  })
  it('문헌은 원문 확인 · 초록만을 갈라 적고, 종류 차례로 묶는다', () => {
    const g = evidenceGroups('t', claim({ evidence: [{ kind: 'reason' }, { kind: 'lit', ref: 'A', level: 'abstract' }, { kind: 'lit', ref: 'B', level: 'full' }] }), runs())
    expect(g.map((x) => x.kind)).toEqual(['lit', 'reason'])
    expect(g[0]!.rows.map((r) => [r.facts, r.cautions])).toEqual([[[], ['초록만 (에이전트가 보고함)']], [['원문 확인 (에이전트가 보고함)'], []]])
  })
  it('사용자 판단은 에이전트가 보고한 것이라고 적는다: 기록을 가리키든 아니든', () => {
    const g = evidenceGroups('t', claim({ evidence: [{ kind: 'user', note: '사용자가 받아들임' }, { kind: 'user', ref: '2026-12-20 10:00' }] }), runs())
    expect(g.map((x) => x.kind)).toEqual(['user'])
    expect(g[0]!.rows.map((r) => r.facts)).toEqual([['에이전트가 보고함'], ['에이전트가 보고함']])
  })
})

describe('지문의 글과 세 신호', () => {
  it('서버의 글을 그대로, 바뀐 것과 비교 못 한 것을 갈라 낸다', () => {
    const m = marks({ result: 'changed', items: [{ kind: 'run', name: '실행 R1', now: 'changed', text: '실행 R1이 정정됨' }, { kind: 'file', name: 'a.csv', now: 'unable', text: '이 기기에 파일 없음' }, { kind: 'claim', name: '주장 문장', now: 'match' }] as never })
    expect(markTexts(m)).toEqual({ changed: ['실행 R1이 정정됨'], unable: ['이 기기에 파일 없음'] })
  })
  it('재확인 필요한 승인은 승인에도 센다', () => {
    const n = claimSignals([claim({ verdict: 'approve', evidence: [{ kind: 'run', ref: 'R1' }] }), claim({ id: 'C-02' })], AT, [marks({ result: 'changed' })])
    expect(n).toMatchObject({ approve: 1, recheck: 1, judge: 1, evidence: { run: 1, lit: 0 } })
  })
})
