// 작업 형식 2를 읽는다 (명세 106 PR 1, 설계는 명세 102 절 1 · 2). 파일은 읽기만 한다. 쓰기는 PR 2가 더한다.
//   ---
//   format: 2
//   title: 임계 지수 대조
//   agent: claude-code
//   created: 2026-12-18 09:10
//   chat: c-ab12                     # 담당 대화 (앱 밖 에이전트 · 인계로 생긴 작업은 없음)
//   plan-by: agent                   # none · agent · user (1절을 누가 채웠나)
//   result-at: 2026-12-18 12:00
//   claims:
//     - id: C-01
//       statement: L=32에서 지수가 0.23이다
//       evidence: [{ kind: run, ref: R1 }]
//   next: [{ task: L=48 한 점 더 }]
//   ---
//   ## 1. 목표 · 끝낼 조건 · 계획      (사용자 구역)
//   ## 2. 결론                        (요약. 주장은 머리말 claims)
//   ## 3. 과정
//   ## 4. 남은 문제 · 다음 일          (다음 일은 머리말 next)
//   ## 5. 사용자 의견                  (사용자 구역)
import { legacyStateOf, taskStatus } from '@rw/core'
import { CLAIM_ID, CLOSED_KINDS, EVIDENCE_KINDS, HISTORY_BY, PLAN_BY, VERDICTS } from '@rw/core/contract/tasks'
import type { Claim, ClaimEvidence, ClaimHistory, Task, TaskNext, TaskSections, TaskV2 } from '@rw/core/contract/tasks'
import { t as tl } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Rec = Record<string, unknown>

/**
 * 형식 2 작업은 옛 쓰기 길(판단 · 답 · 다음 지시 · 옛 보고 · 「지금」 줄)로 쓰지 않는다 (명세 106 PR 1: 읽기만. 형식 2의 쓰기 길은 PR 2 · 명세 107이 더한다).
 * 검사한 뒤 다른 앱이 형식 2로 바꾼 파일도 옛 형식의 쓰기로 덮지 않는다. 형식 2의 state는 계산한 자리 값이라 STATUS의 옛 할 것(종결 조건 제안 · 수정 요청)도 붙이지 않는다.
 */
export const format2Error = () => new WorkbenchError(409, tl('형식 2 작업입니다. 이 쓰기 길은 옛 형식 작업만 받습니다. 이 판의 앱은 형식 2 작업을 읽기만 합니다.', 'This is a format 2 task. This write path takes old-format tasks only. This version of the app only reads format 2 tasks.'))
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const optText = (r: Rec, key: string) => r[key] === undefined || r[key] === null || typeof r[key] === 'string'
const oneOf = (v: unknown, values: readonly string[]): v is string => typeof v === 'string' && values.includes(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined)
const opt = <K extends string, V>(k: K, v: V | undefined) => (v === undefined ? {} : { [k]: v } as Record<K, V>)

/** 절 이름 (계약의 칸) — 번호 1…5의 차례 */
export const SECTION_KEYS = ['plan', 'summary', 'process', 'issues', 'opinion'] as const
/** 서버가 새 작업에 적는 절 머리. 읽을 때는 번호(`## 1.`)만 보고 뒤의 글은 보지 않는다 */
export const SECTION_HEADS = ['## 1. 목표 · 끝낼 조건 · 계획', '## 2. 결론', '## 3. 과정', '## 4. 남은 문제 · 다음 일', '## 5. 사용자 의견'] as const

export interface SectionSpan { n: number; /** 머리 줄의 시작 */ start: number; /** 머리 줄 다음(절 글의 시작) */ textStart: number; /** 절의 끝(다음 절 머리 줄의 시작이나 본문 끝) */ end: number }
export type SectionScan = { ok: true; spans: SectionSpan[] } | { ok: false; error: string }

/**
 * 본문에서 다섯 절의 자리를 찾는다. 절 머리는 줄 맨 앞의 `## <1–5>.`이고, 코드 울타리(``` · ~~~) 안의 줄은 머리로 세지 않는다.
 * 다섯 절이 한 번씩 1 → 5 차례로 있어야 한다. 없거나 겹치거나 차례가 다르면 까닭을 돌려주고, 그 작업은 본문을 쓰지 못한다 (명세 102 절 2).
 * 자리는 글자 위치라, 쓰는 쪽이 사용자 구역(1 · 5절)의 바이트를 건드리지 않고 한 절만 바꿀 수 있다.
 */
export function scanSections(body: string): SectionScan {
  const heads: { n: number; start: number; textStart: number }[] = []
  let fence: string | null = null
  let pos = 0
  while (pos <= body.length) {
    const nl = body.indexOf('\n', pos)
    const lineEnd = nl < 0 ? body.length : nl
    const line = body.slice(pos, lineEnd).replace(/\r$/, '')
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) { if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && !line.slice(f[0].length).trim()) fence = null }
    else if (f) fence = f[1]!
    else {
      const m = /^## ([1-5])\.(?:\s|$)/.exec(line)
      if (m) heads.push({ n: Number(m[1]), start: pos, textStart: nl < 0 ? body.length : nl + 1 })
    }
    if (nl < 0) break
    pos = nl + 1
  }
  const seen = heads.map((h) => h.n)
  for (let n = 1; n <= 5; n++) {
    const count = seen.filter((x) => x === n).length
    if (count === 0) return { ok: false, error: tl(`${n}절(\`## ${n}.\`)이 없습니다.`, `Section ${n} (\`## ${n}.\`) is missing.`) }
    if (count > 1) return { ok: false, error: tl(`${n}절(\`## ${n}.\`)이 ${count}번 나옵니다.`, `Section ${n} (\`## ${n}.\`) appears ${count} times.`) }
  }
  if (seen.join('') !== '12345') return { ok: false, error: tl(`절의 차례가 1 → 5가 아닙니다 (지금: ${seen.join(' · ')}).`, `The sections are not in order 1 → 5 (now: ${seen.join(' · ')}).`) }
  return { ok: true, spans: heads.map((h, i) => ({ ...h, end: heads[i + 1]?.start ?? body.length })) }
}

/** 다섯 절의 글 (머리 줄을 빼고 앞뒤 빈 줄을 다듬음) */
export function readSections(body: string): { sections?: TaskSections; error?: string } {
  const scan = scanSections(body)
  if (!scan.ok) return { error: scan.error }
  const out = {} as Record<(typeof SECTION_KEYS)[number], string>
  for (const s of scan.spans) out[SECTION_KEYS[s.n - 1]!] = body.slice(s.textStart, s.end).replace(/\r\n/g, '\n').trim()
  return { sections: out }
}

const evidenceOk = (v: unknown) => isRec(v) && oneOf(v.kind, EVIDENCE_KINDS) && optText(v, 'ref') && optText(v, 'note')
const historyOk = (v: unknown) => isRec(v) && oneOf(v.verdict, VERDICTS) && optText(v, 'reason') && isText(v.at) && optText(v, 'sent-at') && isText(v['ended-at']) && oneOf(v.by, HISTORY_BY)
const markOk = (v: unknown) => isRec(v) && typeof v.version === 'number' && optText(v, 'at') && Array.isArray(v.items) && v.items.every(isRec)
const fromOk = (v: unknown) => isRec(v) && isText(v.chat) && (v.turn === undefined || (Number.isInteger(v.turn) && Number(v.turn) >= 0))

/** 주장 하나의 모양이 틀린 까닭 (맞으면 null) */
function claimProblem(v: unknown): string | null {
  if (!isRec(v)) return tl('주장은 { id, statement, evidence } 꼴로 적어야 합니다.', 'A claim must be written as { id, statement, evidence }.')
  if (typeof v.id !== 'string' || !CLAIM_ID.test(v.id)) return tl('id는 C-01 꼴이어야 합니다.', 'id must look like C-01.')
  const where = v.id
  if (!isText(v.statement)) return tl(`${where}: statement(주장 문장)가 필요합니다.`, `${where}: statement is required.`)
  if (!Array.isArray(v.evidence)) return tl(`${where}: evidence는 목록이어야 합니다(비어도 됩니다).`, `${where}: evidence must be a list (it may be empty).`)
  if (!v.evidence.every(evidenceOk)) return tl(`${where}: 근거는 { kind, ref, note }이고 kind는 ${EVIDENCE_KINDS.join(' · ')} 중 하나입니다.`, `${where}: evidence is { kind, ref, note } and kind is one of ${EVIDENCE_KINDS.join(' · ')}.`)
  for (const key of ['condition', 'question', 'reason', 'judged-at', 'sent-at', 'replaced-by']) if (!optText(v, key)) return tl(`${where}: ${key}는 글로 적어야 합니다.`, `${where}: ${key} must be text.`)
  if (v.negative !== undefined && typeof v.negative !== 'boolean') return tl(`${where}: negative는 true · false입니다.`, `${where}: negative is true or false.`)
  if (v.verdict !== undefined && v.verdict !== null && !oneOf(v.verdict, VERDICTS)) return tl(`${where}: verdict는 ${VERDICTS.join(' · ')} 중 하나입니다.`, `${where}: verdict is one of ${VERDICTS.join(' · ')}.`)
  if (v.from !== undefined && !fromOk(v.from)) return tl(`${where}: from은 { chat, turn }입니다.`, `${where}: from is { chat, turn }.`)
  if (v.mark !== undefined && !markOk(v.mark)) return tl(`${where}: mark는 { version, at, items[] }입니다.`, `${where}: mark is { version, at, items[] }.`)
  if (v.history !== undefined && (!Array.isArray(v.history) || !v.history.every(historyOk))) return tl(`${where}: history는 { verdict, reason, at, sent-at, ended-at, by } 목록입니다.`, `${where}: history is a list of { verdict, reason, at, sent-at, ended-at, by }.`)
  return null
}

const nextOk = (v: unknown) => isText(v) || (isRec(v) && isText(v.task) && ['end-condition', 'started', 'near', 'gap', 'first'].every((k) => optText(v, k))
  && (v.dropped === undefined || typeof v.dropped === 'boolean') && (v.rests === undefined || (Array.isArray(v.rests) && v.rests.every(isText))))

/**
 * 형식 2 머리말의 모양 검사. 오류는 (칸 이름, 글)로 알린다: 오류가 있으면 그 작업은 읽기 전용이다 (명세 105와 같은 길).
 * 형식 2에서 없앤 칸(state · check · end-check · ask · answers · proposal)과 본문 · 주장으로 옮긴 칸(task · end-condition · avoid · conclusion · issues · judged)은
 * 파일에 있어도 읽지 않는다. 오류로 보지 않는다(모르는 선택 칸과 같이 그대로 둔다).
 */
export function inspectFormat2(data: Rec, issue: (key: string, message: string) => void): void {
  if (!isText(data.title)) issue('title', tl('title: 비어 있지 않은 글이 필요합니다.', 'title: non-empty text is required.'))
  for (const key of ['topic', 'agent', 'created', 'chat', 'checkpoint', 'checkpoint-at', 'plan-confirmed-at', 'result-at', 'end-confirmed-at']) {
    if (!optText(data, key)) issue(key, tl(`${key}: 글로 적어야 합니다.`, `${key}: must be text.`))
  }
  if (data.priority !== undefined && data.priority !== null && ![1, 2, 3].includes(data.priority as number)) issue('priority', tl('priority: 1(먼저) · 2(보통) · 3(나중) 중 하나로 적으세요.', 'priority: use 1 (first) · 2 (normal) · 3 (later).'))
  for (const key of ['references', 'outputs']) if (data[key] !== undefined && data[key] !== null && !(Array.isArray(data[key]) && (data[key] as unknown[]).every(isText))) issue(key, tl(`${key}: 글 목록으로 적어야 합니다.`, `${key}: must be a list of text.`))
  if (data['plan-by'] !== undefined && !oneOf(data['plan-by'], PLAN_BY)) issue('plan-by', tl(`plan-by: ${PLAN_BY.join(' · ')} 중 하나로 적으세요.`, `plan-by: use one of ${PLAN_BY.join(' · ')}.`))
  const closed = data.closed
  if (closed !== undefined && closed !== null && !(isRec(closed) && oneOf(closed.kind, CLOSED_KINDS) && isText(closed.at) && optText(closed, 'note'))) {
    issue('closed', tl(`closed: { kind: ${CLOSED_KINDS.join('|')}, at, note }로 적으세요.`, `closed: write { kind: ${CLOSED_KINDS.join('|')}, at, note }.`))
  }
  if (data.next !== undefined && data.next !== null && !(Array.isArray(data.next) && data.next.every(nextOk))) {
    issue('next', tl('next: 지시 글 또는 { task, end-condition, near, gap, rests[], first } 목록으로 적으세요.', 'next: give a list of instruction text or { task, end-condition, near, gap, rests[], first }.'))
  }
  const claims = data.claims
  if (claims === undefined || claims === null) return
  if (!Array.isArray(claims)) { issue('claims', tl('claims: 주장 목록으로 적어야 합니다.', 'claims: must be a list of claims.')); return }
  const ids = new Set<string>()
  for (const c of claims) {
    const problem = claimProblem(c)
    if (problem) { issue('claims', `claims: ${problem}`); return }
    const id = (c as Rec).id as string
    if (ids.has(id)) { issue('claims', tl(`claims: 주장 id ${id}가 겹칩니다.`, `claims: claim id ${id} appears twice.`)); return }
    ids.add(id)
  }
}

const parseEvidence = (v: Rec): ClaimEvidence => ({ kind: v.kind as ClaimEvidence['kind'], ...opt('ref', str(v.ref)), ...opt('note', str(v.note)) })
const parseHistory = (v: Rec): ClaimHistory => ({
  verdict: v.verdict as ClaimHistory['verdict'], ...opt('reason', str(v.reason)), at: str(v.at) ?? '', ...opt('sentAt', str(v['sent-at'])),
  endedAt: str(v['ended-at']) ?? '', by: v.by as ClaimHistory['by'],
})

function parseClaim(v: Rec): Claim {
  const from = isRec(v.from) ? { chat: str(v.from.chat) ?? '', ...opt('turn', typeof v.from.turn === 'number' ? v.from.turn : undefined) } : undefined
  const mark = isRec(v.mark) ? { version: v.mark.version as number, ...opt('at', str(v.mark.at)), items: v.mark.items as Rec[] } : undefined
  return {
    id: v.id as string,
    statement: (v.statement as string).trim(),
    evidence: (v.evidence as Rec[]).map(parseEvidence),
    ...opt('condition', str(v.condition)),
    ...(v.negative === true ? { negative: true } : {}),
    ...opt('question', str(v.question)),
    ...opt('from', from),
    ...opt('verdict', oneOf(v.verdict, VERDICTS) ? v.verdict as Claim['verdict'] : undefined),
    ...opt('reason', str(v.reason)),
    ...opt('judgedAt', str(v['judged-at'])),
    ...opt('sentAt', str(v['sent-at'])),
    ...opt('mark', mark),
    history: Array.isArray(v.history) ? (v.history as Rec[]).map(parseHistory) : [],
    ...opt('replacedBy', str(v['replaced-by'])),
  }
}

function parseNext2(v: unknown): TaskNext | null {
  if (typeof v === 'string') return v.trim() ? { task: v.trim() } : null
  if (!isRec(v) || !isText(v.task)) return null
  const rests = Array.isArray(v.rests) ? v.rests.map(str).filter((s): s is string => !!s) : []
  return {
    task: v.task.trim(), ...opt('endCondition', str(v['end-condition'])), ...opt('started', str(v.started)), ...(v.dropped === true ? { dropped: true } : {}),
    ...opt('near', str(v.near)), ...opt('gap', str(v.gap)), ...(rests.length ? { rests } : {}), ...opt('first', str(v.first)),
  }
}

const texts = (v: unknown) => (Array.isArray(v) ? v.map(str).filter((s): s is string => !!s) : [])

/**
 * 검사를 통과한 형식 2 머리말과 본문에서 작업을 만든다. 상태는 여기서 계산하고 파일에 없다.
 * plan-by 칸이 없는 형식 2 파일은 user로 읽는다: 모를 때는 에이전트가 1절을 쓰지 못하는 쪽이 안전하다.
 */
export function taskFromFormat2(base: Pick<Task, 'id' | 'file' | 'hash' | 'mtime'>, fm: Rec, body: string): Task {
  const claims = Array.isArray(fm.claims) ? (fm.claims as Rec[]).map(parseClaim) : []
  const closed = isRec(fm.closed) ? { kind: fm.closed.kind as NonNullable<TaskV2['closed']>['kind'], at: str(fm.closed.at) ?? '', ...opt('note', str(fm.closed.note)) } : undefined
  const planBy = oneOf(fm['plan-by'], PLAN_BY) ? fm['plan-by'] as TaskV2['planBy'] : 'user'
  const resultAt = str(fm['result-at'])
  const endConfirmedAt = str(fm['end-confirmed-at'])
  const { sections, error } = readSections(body)
  const status = taskStatus({ closed, planBy, resultAt, endConfirmedAt, claims })
  return {
    ...base,
    title: (fm.title as string).trim(),
    ...opt('topic', str(fm.topic)),
    ...(fm.priority === 1 || fm.priority === 2 || fm.priority === 3 ? { priority: fm.priority } : {}),
    agent: str(fm.agent) ?? '',
    created: str(fm.created) ?? '',
    state: legacyStateOf(status),
    task: sections?.plan ?? '',
    references: texts(fm.references),
    ...opt('resultAt', resultAt),
    ...opt('checkpoint', str(fm.checkpoint)),
    ...opt('checkpointAt', str(fm['checkpoint-at'])),
    asks: [], issues: [],
    next: (Array.isArray(fm.next) ? fm.next : []).map(parseNext2).filter((n): n is TaskNext => n !== null),
    outputs: texts(fm.outputs),
    check: {}, answers: [], judged: [],
    body,
    format: 2,
    v2: {
      planBy,
      ...opt('planConfirmedAt', str(fm['plan-confirmed-at'])),
      ...opt('endConfirmedAt', endConfirmedAt),
      ...opt('closed', closed),
      ...opt('chat', str(fm.chat)),
      ...opt('sections', sections),
      ...opt('sectionsError', error),
      claims,
      status,
    },
  }
}
