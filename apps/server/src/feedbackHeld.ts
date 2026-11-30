// 관리자에게 보내기 전에 붙잡아 두는 피드백 (11/30 사용자 결정 「중앙 대화가 남긴 글은 확인 뒤에」):
// 중앙 대화가 사용자의 말로 남긴 항목(정보 줄 `- 남긴 이: 중앙 대화`)은 사용자가 진행으로 확인하기 전에는 중계 서버로 보내지도, 피드백 파일로 묶지도 않는다.
// 날짜 파일에서 그 항목만 빼고 보낸다. 확인하면 날짜 글이 달라져 다음 보내기에 그 날짜를 다시 보낸다(feedbackRelay.ts는 날짜 글의 해시로 보낸 것을 가린다).
// feedback.ts를 가져오지 않는다 (feedback.ts → feedbackBundle.ts → 여기로 이어져 돌지 않게). 확인의 규칙은 @rw/core centralConfirmed와 같다
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { centralConfirmed } from '@rw/core'
import { FEEDBACK_VERDICTS, type FeedbackVerdict } from '@rw/core/contract/feedback'
import { dayBlocks } from './feedbackDay.js'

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

/**
 * 날짜 파일 글에서 확인 전 중앙 대화의 항목을 뺀다 (키는 피드백 목록과 같다: 날짜 · 시각 · 부위, 같은 것이 또 있으면 " #2").
 * 항목은 머리 줄부터 다음 머리 줄 앞까지(뒤의 빈 줄 포함)를 통째로 뺀다: appendFeedback이 덧붙인 그대로라, 뺀 글은 그 항목을 남기기 전의 날짜 글과
 * 글자 하나까지 같다 (보낸 날짜의 해시가 그대로라 다시 보내지 않는다). 정보 줄은 화면 목록과 같은 규칙으로 읽는다 (feedbackDay.ts)
 */
export function withoutUnconfirmed(text: string, date: string, confirmed: Set<string>): string {
  const lines = text.split('\n')
  const seen = new Map<string, number>()
  const drop = dayBlocks(text).filter((b) => {
    const base = `${date} ${b.time} ${b.target}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return b.central && !confirmed.has(n > 1 ? `${base} #${n}` : base)
  })
  if (!drop.length) return text
  return lines.filter((_, i) => !drop.some((b) => i >= b.start && i < b.end)).join('\n')
}

/** 피드백 폴더의 날짜 파일을 보낼 글로: 날짜 → 확인 전 중앙 대화의 항목을 뺀 글 */
export function shareableDays(dir: string): Record<string, string> {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort() : []
  const confirmed = confirmedKeys(dir)
  return Object.fromEntries(files.map((f) => [f.slice(0, 10), withoutUnconfirmed(fs.readFileSync(path.join(dir, f), 'utf8'), f.slice(0, 10), confirmed)]))
}
