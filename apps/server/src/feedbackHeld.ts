// 관리자에게 보내기 전에 붙잡아 두는 피드백 (11/30 사용자 결정 「중앙 대화가 남긴 글은 확인 뒤에」):
// 중앙 대화가 사용자의 말로 남긴 항목(정보 줄 `- 남긴 이: 중앙 대화`)은 사용자가 진행으로 확인하기 전에는 중계 서버로 보내지도, 피드백 파일로 묶지도 않는다.
// 날짜 파일에서 그 항목만 빼고 보낸다. 확인하면 날짜 글이 달라져 다음 보내기에 그 날짜를 다시 보낸다(feedbackRelay.ts는 날짜 글의 해시로 보낸 것을 가린다).
// feedback.ts를 가져오지 않는다 (feedback.ts → feedbackBundle.ts → 여기로 이어져 돌지 않게). 확인의 규칙은 @rw/core centralConfirmed와 같다
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { centralConfirmed } from '@rw/core'
import { FEEDBACK_KINDS, FEEDBACK_VERDICTS, type FeedbackVerdict } from '@rw/core/contract/feedback'

const HEADING = new RegExp(`^## (\\d{2}:\\d{2}) · (?:${FEEDBACK_KINDS.join('|')}) · (.+)$`)
const META = /^- (?:화면|노트|가리킨 글자|창|앱 버전|그림|남긴 이): /
const CENTRAL = /^- 남긴 이: 중앙 대화\s*$/

/** reviews.yaml에서 진행으로 확인한 항목의 키 */
export function confirmedKeys(dir: string): Set<string> {
  const out = new Set<string>()
  let raw: unknown
  try { raw = YAML.parse(fs.readFileSync(path.join(dir, 'reviews.yaml'), 'utf8')) } catch { return out }
  if (!raw || typeof raw !== 'object') return out
  const verdict = (v: unknown) => {
    const x = v && typeof v === 'object' && 'verdict' in v ? v.verdict : undefined
    return FEEDBACK_VERDICTS.find((k): k is FeedbackVerdict => k === x)
  }
  for (const [key, v] of Object.entries(raw)) {
    const latest = verdict(v)
    if (!latest) continue
    const h: unknown = v && typeof v === 'object' && 'history' in v ? v.history : undefined
    const history = (Array.isArray(h) ? h : []).map(verdict).filter((x) => x !== undefined).map((x) => ({ verdict: x, at: '' }))
    if (centralConfirmed({ review: { verdict: latest, at: '', history } })) out.add(key)
  }
  return out
}

/** 날짜 파일 글에서 확인 전 중앙 대화의 항목을 뺀다 (키는 피드백 목록과 같다: 날짜 · 시각 · 부위, 같은 것이 또 있으면 " #2") */
export function withoutUnconfirmed(text: string, date: string, confirmed: Set<string>): string {
  const lines = text.split('\n')
  const keep: string[] = []
  const seen = new Map<string, number>()
  let i = 0
  while (i < lines.length) {
    const h = HEADING.exec(lines[i]!)
    if (!h) { keep.push(lines[i++]!); continue }
    let end = i + 1
    while (end < lines.length && !HEADING.test(lines[end]!)) end++
    const base = `${date} ${h[1]} ${h[2]}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    const key = n > 1 ? `${base} #${n}` : base
    let meta = i + 1
    let central = false
    while (meta < end && META.test(lines[meta]!)) central ||= CENTRAL.test(lines[meta++]!)
    if (!central || confirmed.has(key)) keep.push(...lines.slice(i, end))
    else if (keep.at(-1) === '') keep.pop() // 항목 앞의 빈 줄도 함께
    i = end
  }
  return keep.join('\n')
}

/** 피드백 폴더의 날짜 파일을 보낼 글로: 날짜 → 확인 전 중앙 대화의 항목을 뺀 글 */
export function shareableDays(dir: string): Record<string, string> {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort() : []
  const confirmed = confirmedKeys(dir)
  return Object.fromEntries(files.map((f) => [f.slice(0, 10), withoutUnconfirmed(fs.readFileSync(path.join(dir, f), 'utf8'), f.slice(0, 10), confirmed)]))
}
