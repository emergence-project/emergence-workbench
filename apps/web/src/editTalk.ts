import { splitNoteFixes } from '@rw/core'
import type { CommentEntry } from './api'
import { plural, t } from './i18n'

/** 의견의 답은 before/after 고침을 빼고 설명만: 고친 글은 그 제안의 글에 보인다 */
export function answerText(body: string): string {
  const { text, fixes } = splitNoteFixes(body)
  return fixes.length ? `${text.trim()}\n\n${t(`(고친 ${fixes.length}곳은 위 제안의 글에 있습니다)`, `(${plural(fixes.length, 'change')} shown in the suggestion above)`)}`.trim() : body
}

export { talksOf } from '@rw/core'

/** 사용자 차례: 마지막으로 물은 것에 답이 왔다 (주황 수). 에이전트 차례: 마지막 것이 아직 대기 */
export function talkTurn(talks: CommentEntry[]): 'user' | 'agent' | null {
  const last = talks[talks.length - 1]
  if (!last) return null
  return last.state === '대기' ? 'agent' : last.state === '답함' ? 'user' : null
}

/** 기록 id(c-YYYYMMDD-HHMM)와 답 시각(YYYY-MM-DD HH:MM)을 "10/14 13:37"로 */
export function talkWhen(s: string): string {
  const id = /^c-\d{4}(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(s)
  if (id) return `${id[1]}/${id[2]} ${id[3]}:${id[4]}`
  const at = /^\d{4}-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(s)
  return at ? `${at[1]}/${at[2]} ${at[3]}` : s
}
