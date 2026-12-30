// 바뀐 것 검사(agentChanges.ts, `pnpm agent:check`)의 형식 2 작업 규칙 (명세 106 C5).
// 서버는 에이전트가 파일을 직접 고치는 것을 막지 못한다. 그래서 고친 뒤에 알린다:
// 사용자 구역(1절 · 5절 · 판정 칸 · 닫음 · 확인 시각)이 MCP가 쓰는 꼴이 아니게 바뀌었으면 경고(`user-zone`)다.
// 기준 커밋과 지금 파일만 견주므로 사용자가 앱에서 한 판정도 걸린다: 말에 「사용자가 앱에서 한 것이면 그대로 둔다」를 적는다(그래서 오류가 아니다, 12/21 사용자 결정).
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import { readSections } from './taskFormat2.js'

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function parse(text: string | undefined): { fm: Rec; body: string } | undefined {
  const m = text === undefined ? null : frontMatter(text)
  if (!m) return undefined
  try { const fm: unknown = YAML.parse(m.yaml); return isRec(fm) ? { fm, body: m.body } : undefined } catch { return undefined }
}
const claimsOf = (fm: Rec | undefined): Rec[] => (Array.isArray(fm?.claims) ? fm.claims.filter(isRec) : [])
const VERDICT_KEYS = ['verdict', 'discard-why', 'reason', 'judged-at', 'sent-at', 'mark'] as const
const judged = (c: Rec | undefined) => VERDICT_KEYS.map((k) => c?.[k] ?? null)
const historyOf = (c: Rec | undefined): unknown[] => (Array.isArray(c?.history) ? c.history : [])

/** MCP의 재보고 · 새 주장으로 바뀜이 쓰는 꼴인가: 「의견 보내기」 판정이 지워지고 이력에 그 한 줄(by: rereport · replaced)만 덧붙었다 */
function lowered(before: Rec | undefined, after: Rec): boolean {
  if (before?.verdict !== 'send-back' || VERDICT_KEYS.some((k) => after[k] !== undefined)) return false
  const a = historyOf(after); const b = historyOf(before)
  const last = a.at(-1)
  return a.length === b.length + 1 && same(a.slice(0, -1), b) && isRec(last) && last.verdict === 'send-back' && (last.by === 'rereport' || last.by === 'replaced')
}

/**
 * 형식 2 작업 파일에서 MCP 밖에서 바뀐 사용자 구역의 이름들 (없으면 빈 목록). 지금 파일이 형식 2가 아니면 보지 않는다.
 * 옛 형식의 멈춘 작업을 옮기며 이어받은 멈춤(taskConvert.ts)은 세지 않는다.
 * before가 없으면 새 파일이다: 새 작업에 판정 · 5절 글 · 닫음이 이미 있으면 그것도 든다.
 */
export function userZoneChanges(before: string | undefined, after: string): string[] {
  const now = parse(after)
  if (!now || now.fm.format !== 2) return []
  const old = parse(before)
  const was = old?.fm.format === 2 ? old : undefined
  const out: string[] = []
  const s1 = readSections(now.body).sections; const s0 = was ? readSections(was.body).sections : undefined
  // 1절: 사용자가 확인하지 않은 작업(plan-by: none · agent)에 에이전트가 제안하거나 고쳐 내는 것만 MCP의 꼴이다. 새 파일의 1절은 만들 때 적는 글이다
  const planBy0 = was ? (typeof was.fm['plan-by'] === 'string' ? was.fm['plan-by'] : 'user') : undefined
  if (was && (s1?.plan ?? '') !== (s0?.plan ?? '') && !((planBy0 === 'none' || planBy0 === 'agent') && now.fm['plan-by'] === 'agent')) out.push('1절')
  if ((s1?.opinion ?? '') !== (s0?.opinion ?? '')) out.push('5절')
  if (was && !same(now.fm['plan-by'], was.fm['plan-by']) && !(planBy0 === 'none' && now.fm['plan-by'] === 'agent')) out.push('plan-by')
  const kept = !was && old?.fm.state === 'paused' && isRec(now.fm.closed) && now.fm.closed.kind === 'pause'
  for (const key of ['plan-confirmed-at', 'end-confirmed-at', 'types-by', 'checked-at', 'goal-result', 'frozen', ...(kept ? [] : ['closed'])]) if (!same(now.fm[key], was?.fm[key])) out.push(key)
  if (was?.fm['types-by'] === 'user' && !same(now.fm.types, was.fm.types)) out.push('types')
  // 물음: 에이전트는 답이 없는 새 물음을 더하기만 한다
  const asked = (fm: Rec | undefined): Rec[] => (Array.isArray(fm?.questions) ? fm.questions.filter(isRec) : [])
  const had = new Map(asked(was?.fm).map((q) => [String(q.id), q]))
  const kept2 = new Map(asked(now.fm).map((q) => [String(q.id), q]))
  if ([...had].some(([id, q]) => !same(q, kept2.get(id))) || [...kept2].some(([id, q]) => !had.has(id) && ['state', 'answer', 'answered-at'].some((k) => q[k] !== undefined))) out.push('questions')
  const prior = new Map(claimsOf(was?.fm).map((c) => [String(c.id), c]))
  const bad = claimsOf(now.fm).filter((c) => {
    const b = prior.get(String(c.id))
    if (same(judged(c), judged(b)) && same(historyOf(c), historyOf(b))) return false
    return !lowered(b, c)
  }).map((c) => String(c.id))
  const gone = [...prior.keys()].filter((id) => !claimsOf(now.fm).some((c) => String(c.id) === id))
  if (bad.length) out.push(`판정(${bad.join(', ')})`)
  if (gone.length) out.push(`주장 지움(${gone.join(', ')})`)
  return out
}
