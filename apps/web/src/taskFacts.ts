import { awaitsFirstReport } from '@rw/core'
import type { Claim, ClaimEvidence, ClaimMarks, OpinionDelivery, RunRecord, TaskRuns, TaskStatus, TaskV2 } from '@rw/core/contract/tasks'
import { eulReul, josa, t } from './i18n'

/**
 * 작업 문서(TaskDoc.tsx)의 계산: 주장의 상태, 근거의 사실, 상태 이름 (명세 107 C2 · C5 · C10, 규칙은 명세 102 절 2 · 6 · 7).
 * 등급을 매기지 않는다: 실행 기록과 근거 칸에 적힌 것만 그 말 그대로 낸다. 모르는 것은 모른다고 적거나 빼고, 있는 것처럼 보이지 않는다.
 */

/** 주장의 상태. first = 블록을 맡겨 생긴 주장이 첫 보고를 기다린다 (에이전트 차례). sending = 의견을 모아 보내는 중(앱이 보내고 있으니 내 차례로 보이지 않는다) */
export type ClaimState = 'recheck' | 'judge' | 'first' | 'undelivered' | 'sending' | 'rereport' | 'approve' | 'discard' | 'reject' | 'pause'

/** resultAt = 그 작업의 마지막 보고 때 */
export function claimState(c: Claim, resultAt: string | undefined, marks?: ClaimMarks, delivery?: OpinionDelivery): ClaimState {
  if (!c.verdict) return awaitsFirstReport(c, resultAt) ? 'first' : 'judge'
  if (c.verdict === 'approve') return marks?.result === 'changed' ? 'recheck' : 'approve'
  if (c.verdict === 'send-back') return c.sentAt ? 'rereport' : delivery === 'waiting' ? 'sending' : 'undelivered'
  return c.verdict
}
/** 사용자 차례인 주장 */
export const claimMine = (s: ClaimState) => s === 'recheck' || s === 'judge' || s === 'undelivered'

type Dot = 'blocked' | 'in-progress' | 'solved' | 'stopped'
export const CLAIM_STATE: Record<ClaimState, { name: string; dot?: Dot; line?: boolean }> = {
  recheck: { name: t('재확인 필요', 'Recheck needed'), dot: 'blocked' },
  judge: { name: t('판정 대기', 'Awaiting verdict'), dot: 'blocked' },
  first: { name: t('첫 보고 대기', 'Awaiting first report'), dot: 'in-progress' },
  undelivered: { name: t('의견 전달 못 함', 'Comment not delivered'), dot: 'blocked' },
  sending: { name: t('의견 보내는 중', 'Sending comment'), dot: 'in-progress' },
  rereport: { name: t('재보고 대기', 'Awaiting new report'), dot: 'in-progress' },
  approve: { name: t('승인', 'Approved'), dot: 'solved' },
  discard: { name: t('폐기', 'Dropped'), dot: 'stopped', line: true },
  reject: { name: t('기각', 'Rejected'), dot: 'solved' },
  pause: { name: t('멈춤', 'Paused'), line: true },
}

/** 사용자가 고른 상태: 노트와 같은 이름과 색 (멈춤 주황 · 폐기 고리 · 해결 청록) */
export const CLOSED_FACE: Record<NonNullable<TaskV2['closed']>['kind'], { dot: Dot; name: string }> = {
  pause: { dot: 'blocked', name: t('멈춤', 'Paused') }, drop: { dot: 'stopped', name: t('폐기', 'Dropped') }, done: { dot: 'solved', name: t('해결', 'Solved') },
}

/** 완료 조건을 비운 작업이 보고한 뒤 (명세 156 PR 6): 사용자가 끝낼 때까지 */
export const IN_PROGRESS = t('진행 중', 'In progress')
/** 맡은 대화도 첫 보고도 없는 작업 (12/26): 만들기만 했다. 에이전트가 일하는 것처럼 보이지 않게 한다 */
export const NOT_STARTED = t('시작 전', 'Not started')
export const notStarted = (s: TaskStatus, chat: string | undefined): boolean => s.top === 'agent' && s.note === 'first-report' && !chat

/** 작업의 대표 상태: 점과 이름. chat = 이 작업을 맡은 대화 */
export function statusFace(s: TaskStatus, delivery: OpinionDelivery | undefined, chat: string | undefined): { dot: Dot; name: string } {
  if (notStarted(s, chat)) return { dot: 'stopped', name: NOT_STARTED }
  switch (s.top) {
    case 'closed': return CLOSED_FACE[closedKind(s.note)]
    case 'recheck': return { dot: 'blocked', name: CLAIM_STATE.recheck.name }
    case 'judge': return { dot: 'blocked', name: CLAIM_STATE.judge.name }
    case 'undelivered': return { dot: delivery === 'waiting' ? 'in-progress' : 'blocked', name: CLAIM_STATE[delivery === 'waiting' ? 'sending' : 'undelivered'].name }
    case 'confirm': return { dot: 'blocked', name: s.reasons.some((r) => r.kind === 'plan-confirm') ? t('계획 승인 대기', 'Awaiting plan approval') : t('완료 조건 확인 대기', 'Awaiting done-condition check') }
    case 'agent': return { dot: 'in-progress', name: s.note === 'rereport' ? t('에이전트 차례 · 재보고 대기', 'Agent\'s turn · awaiting new report') : s.note ? t('에이전트 차례 · 첫 보고 대기', 'Agent\'s turn · awaiting first report') : IN_PROGRESS }
    case 'held': return { dot: 'stopped', name: s.note === 'all-discarded' ? t('모두 폐기됨', 'All dropped') : t('멈춘 주장 있음', 'Has paused claims') }
    case 'done': return { dot: 'solved', name: t('해결', 'Solved') }
  }
}
const closedKind = (note: TaskStatus['note']) => (note === 'pause' || note === 'drop' ? note : 'done')

/** 「내 차례」의 사유: 「재확인 필요 · 판정 대기 2」. 보내는 중인 의견은 뺀다 */
export function turnReasons(s: TaskStatus, delivery?: OpinionDelivery): string[] {
  return s.reasons.filter((r) => !(r.kind === 'undelivered' && delivery === 'waiting')).map((r) => {
    const name = r.kind === 'plan-confirm' ? t('계획 승인', 'Approve the plan') : r.kind === 'end-confirm' ? t('완료 조건 확인', 'Confirm the done condition') : CLAIM_STATE[r.kind].name
    return r.count > 1 ? `${name} ${r.count}` : name
  })
}

/** 상태 메뉴의 네 상태 가운데 지금 것 (12/28). 닫지도 끝나지도 않았으면 진행이다: 판정 대기 · 재확인 필요 같은 이름은 계산한 것이라 고르지 않는다 */
export const pickedStatus = (s: TaskStatus): Dot => (s.top === 'closed' ? CLOSED_FACE[closedKind(s.note)].dot : s.top === 'done' ? 'solved' : 'in-progress')

// ---------- 근거의 사실 ----------

export interface EvidenceFact {
  kind: ClaimEvidence['kind']
  /** 실행 id (kind: run) */
  run?: string
  ref?: string
  note?: string
  /** 수치 · 기호 계산의 결과. 실행 번호 바로 뒤에 보인다 */
  finding?: { name: string; against: boolean }
  /** 보통 글 */
  facts: string[]
  /** 주의 태그 */
  cautions: string[]
  /** 선 태그 (주의가 아닌 표시) */
  tags: string[]
}

/** 실행이 적은 결과 글 (길면 파일의 자리) · 비교 기준 글 */
export const resultText = (r: RunRecord) => r.result ?? (r.resultFile ? t(`${r.resultFile.path} (${r.resultFile.bytes}바이트)`, `${r.resultFile.path} (${r.resultFile.bytes} bytes)`) : '')
export const compareText = (c: RunRecord['compare']) => (c === undefined ? undefined : typeof c === 'string' ? c : [c.rtol !== undefined && `rtol ${c.rtol}`, c.atol !== undefined && `atol ${c.atol}`].filter(Boolean).join(' · '))

/** 정정된 실행 id → 정정한 실행 id */
export const supersededBy = (runs: readonly RunRecord[]) => new Map(runs.flatMap((r) => (r.supersedes ? [[r.supersedes, r.id] as const] : [])))

/** 다시 돌린 대화가 원래와 다른가. 한쪽이라도 대화 id가 없으면 모른다(독립으로 세지 않는다) */
export const otherChat = (base: RunRecord | undefined, again: RunRecord): boolean | undefined => (base?.chat && again.chat ? base.chat !== again.chat : undefined)
const CHAT_SAID = (x: boolean | undefined) => (x === undefined ? t('대화를 모르는 채', 'in an unknown conversation') : x ? t('다른 대화가', 'in another conversation') : t('같은 대화가', 'in the same conversation'))

/** Lean의 허용 공리. 이 밖의 것(sorryAx · Lean.ofReduceBool · 직접 만든 axiom 등)은 「허용 공리 밖」이다 */
const ALLOWED_AXIOMS = new Set(['propext', 'Classical.choice', 'Quot.sound'])
/** `#print axioms` 출력: 허용 밖의 공리와, 목록을 끝까지 읽었는지. 잘린 출력(leanFile · 닫히지 않은 목록)으로는 통과라고 하지 않는다 */
export function axiomsOf(r: Pick<RunRecord, 'lean' | 'leanFile'>): { outside: string[]; complete: boolean } {
  const text = r.lean ?? ''
  const lists = [...text.matchAll(/depends on axioms:\s*\[([^\]]*)(\]?)/g)]
  // 닫히지 않은 목록의 마지막 이름은 잘린 조각일 수 있어 세지 않는다 (complete가 false로 남는다)
  const names = lists.flatMap((m) => (m[1] ?? '').split(',').slice(0, m[2] ? undefined : -1).map((x) => x.trim()).filter(Boolean))
  const outside = new Set(names.filter((x) => !ALLOWED_AXIOMS.has(x)))
  if (/declaration uses ['`‘]?sorry/.test(text)) outside.add('sorryAx')
  const listed = lists.length > 0 || /does not depend on any axioms/.test(text)
  return { outside: [...outside], complete: !r.leanFile && listed && lists.every((m) => m[2] === ']') }
}

export const CHECK_RESULT: Record<NonNullable<RunRecord['checks']>['result'], string> = {
  match: t('일치', 'Match'), mismatch: t('불일치', 'Mismatch'), unable: t('검산 불가', 'Could not check'), 'no-criterion': t('차이만 보고 (기준 없음)', 'Difference only (no criterion)'),
}

type Finding = NonNullable<RunRecord['finding']>
export const FINDING_METHOD: Record<Finding['method'], string> = { numeric: t('수치 계산', 'Numerical'), symbolic: t('기호 계산', 'Symbolic') }
/** 수치 · 기호 결과의 이름. 「반례 없음」에는 표본인지 범위 전체인지가 늘 붙는다 (명세 123) */
export function findingName(f: Finding): string {
  switch (f.result) {
    case 'none-found': return `${t('반례 없음', 'No counterexample')} · ${f.coverage === 'whole' ? t('범위 전체', 'Whole range') : t('표본', 'Sample')}`
    case 'counterexample': return t('반례 있음', 'Counterexample')
    case 'holds': return t('식 확인됨', 'Formula holds')
    case 'differs': return t('식이 다름', 'Formula differs')
    case 'undecided': return t('확인 못 함', 'Undecided')
  }
}
export const isAgainst = (f: Finding) => f.result === 'counterexample' || f.result === 'differs'
/** 근거의 세기를 알 수 있는 것: 범위 · 쓴 조건 · 반례나 다른 값 */
export const findingDetails = (f: Finding): string[] => [
  ...(f.range ? [t(`범위: ${f.range}`, `Range: ${f.range}`)] : []),
  ...(f.assumes ? [f.assumes.length ? t(`쓴 조건: ${f.assumes.join(', ')}`, `Assumes: ${f.assumes.join(', ')}`) : t('쓴 조건 없음', 'No assumptions')] : []),
  ...(f.at ? [f.result === 'differs' ? t(`다른 값: ${f.at}`, `Differs at: ${f.at}`) : t(`반례: ${f.at}`, `Counterexample: ${f.at}`)] : []),
]

/** 계산 근거 하나의 사실: 결과 · 커밋 · 다시 돌렸는지 · 형식 검증의 대응 */
function runFact(taskId: string, ref: string, record: TaskRuns | undefined): Pick<EvidenceFact, 'facts' | 'cautions' | 'tags' | 'finding'> {
  if (!record) return { facts: [], cautions: [], tags: [] }
  const same = record.runs.filter((r) => r.id === ref)
  const r = same[0]
  if (!r) return { facts: [], cautions: [t('실행 기록에 없음', 'Not in the run log')], tags: [] }
  // 두 기기가 같은 번호를 만들었으면 어느 실행인지 모른다: 한쪽의 사실을 골라 보이지 않는다
  if (record.duplicates.includes(ref) || same.length > 1) return { facts: [], cautions: [t('같은 번호의 실행이 둘 이상', 'More than one run has this number')], tags: [] }
  const fixed = supersededBy(record.runs)
  const facts: string[] = [], cautions: string[] = [], tags: string[] = []
  if (r.finding) facts.push(`${FINDING_METHOD[r.finding.method]} (${r.finding.tool})`, ...findingDetails(r.finding))
  if (r.result) facts.push(r.result)
  if (r.commit) facts.push(t(`커밋 ${r.commit.slice(0, 7)}`, `commit ${r.commit.slice(0, 7)}`))
  const agains = record.runs.filter((x) => x.checks?.runId === ref && x.checks.taskId === taskId && !fixed.has(x.id))
  if (r.checks) {
    const here = r.checks.taskId === taskId
    const base = here ? record.runs.find((x) => x.id === r.checks?.runId) : undefined
    const name = here ? r.checks.runId : `${r.checks.taskId} ${r.checks.runId}`
    facts.push(t(`${name}${eulReul(name)} ${CHAT_SAID(otherChat(base, r))} 다시 돌림`, `Reran ${name} ${CHAT_SAID(otherChat(base, r))}`))
    if (r.checks.result === 'mismatch') cautions.push(t(`${name}${josa(name, '과')} 불일치`, `Does not match ${name}`))
    else if (r.checks.result !== 'match') tags.push(CHECK_RESULT[r.checks.result])
  }
  for (const x of agains) {
    facts.push(t(`${CHAT_SAID(otherChat(r, x))} 다시 돌림 ${x.id}`, `Rerun ${CHAT_SAID(otherChat(r, x))}: ${x.id}`))
    if (x.checks?.result === 'mismatch') cautions.push(t(`${x.id} 불일치`, `${x.id} does not match`))
    else if (x.checks && x.checks.result !== 'match') tags.push(`${x.id} ${CHECK_RESULT[x.checks.result]}`)
  }
  if (!r.checks && !agains.length) facts.push(t('재실행 없음', 'Not rerun'))
  if (r.kind === 'formal') {
    const { outside, complete } = axiomsOf(r)
    if (outside.length) cautions.push(t(`허용 공리 밖: ${outside.join(', ')}`, `Outside the allowed axioms: ${outside.join(', ')}`))
    else facts.push(complete ? t('허용 공리만 (에이전트가 보고함)', 'Allowed axioms only (reported by the agent)') : t('공리 목록을 끝까지 읽지 못함', 'Axiom list not read in full'))
    facts.push(t('글과의 대응 미확인', 'Match with the text not checked'))
  }
  if (r.dirty) cautions.push(t('커밋하지 않은 코드로 돌림', 'Ran with uncommitted code'))
  const by = fixed.get(ref)
  if (by) tags.push(t(`${by}${josa(by, '로')} 정정됨`, `Corrected by ${by}`))
  return { facts, cautions, tags, ...(r.finding && { finding: { name: findingName(r.finding), against: isAgainst(r.finding) } }) }
}

export const EVIDENCE_NAME: Record<ClaimEvidence['kind'], string> = { run: t('계산', 'Computation'), lit: t('문헌', 'Literature'), reason: t('추론', 'Reasoning'), user: t('사용자 판단', 'Your judgment') }

/** 주장의 근거를 종류별로 묶는다 (계산 · 문헌 · 추론 · 사용자 판단). drift = 실행 뒤에 바뀐 파일 (서버가 견준 글 그대로) */
export function evidenceGroups(taskId: string, c: Pick<Claim, 'evidence'>, runs: TaskRuns | undefined, drift: ClaimMarks['drift'] = []): { kind: ClaimEvidence['kind']; rows: EvidenceFact[] }[] {
  const row = (e: ClaimEvidence): EvidenceFact => {
    const base = { kind: e.kind, ...(e.ref ? { ref: e.ref } : {}), ...(e.note ? { note: e.note } : {}), facts: [], cautions: [], tags: [] }
    if (e.kind === 'run' && e.ref) {
      const f = runFact(taskId, e.ref, runs)
      return { ...base, run: e.ref, ...f, cautions: [...f.cautions, ...drift.filter((d) => d.run === e.ref).map((d) => d.text)] }
    }
    // Evidence of the kind "your judgment" is always written by the agent's report (the screen has no way to add evidence), so it says so, like the other values the app did not check
    if (e.kind === 'user') return { ...base, facts: [t('에이전트가 보고함', 'Reported by the agent')] }
    // 확인 수준은 에이전트가 적은 값이다. 비어 있으면 표시하지 않는다
    if (e.level === 'abstract') return { ...base, cautions: [t('초록만 (에이전트가 보고함)', 'Abstract only (reported by the agent)')] }
    if (e.level === 'full') return { ...base, facts: [t('원문 확인 (에이전트가 보고함)', 'Full text read (reported by the agent)')] }
    return base
  }
  return (['run', 'lit', 'reason', 'user'] as const).flatMap((kind) => {
    const rows = c.evidence.filter((e) => e.kind === kind).map(row)
    return rows.length ? [{ kind, rows }] : []
  })
}

/** 판정 때와 달라진 것 · 견주지 못한 것의 글 (서버의 글 그대로) */
export function markTexts(m: ClaimMarks | undefined): { changed: string[]; unable: string[] } {
  const of = (now: 'changed' | 'unable') => [...new Set((m?.items ?? []).filter((i) => i.now === now).map((i) => i.text ?? i.name))]
  const unable = of('unable')
  return { changed: of('changed'), unable: m?.result === 'unable' && m.text ? [m.text, ...unable] : unable }
}

/** 「세 신호」의 수 (정보 칸): 그 종류의 근거가 있는 주장 수 · 판정 */
export function claimSignals(claims: readonly Claim[], resultAt: string | undefined, marks: readonly ClaimMarks[] | undefined) {
  const has = (kind: ClaimEvidence['kind']) => claims.filter((c) => c.evidence.some((e) => e.kind === kind)).length
  const states = claims.map((c) => claimState(c, resultAt, marks?.find((m) => m.id === c.id)))
  const n = (s: ClaimState) => states.filter((x) => x === s).length
  return { evidence: { run: has('run'), lit: has('lit'), reason: has('reason'), user: has('user') }, approve: n('approve') + n('recheck'), recheck: n('recheck'), judge: n('judge') }
}
