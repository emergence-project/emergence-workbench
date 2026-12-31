// 아직 에이전트에게 닿지 않은 「의견 보내기」의 의견 (명세 102 절 7).
// 규칙: 닿지 않은 의견은 잃지 않는다. 에이전트가 그 주장을 고치거나 새 주장으로 바꾸려면 의견을 먼저 받아야 한다.
// 의견을 받았다는 증거는 baseHash의 판정 마디다: 지금 값과 같은 마디는 의견의 글과 함께만 건넨다(task_read · 아래 409).
// 다른 답(보고의 응답 · 다른 409)에는 글이 없으므로, 받지 않은 의견이 있으면 에이전트가 이미 알던 마디를 그대로 돌려준다.
import type { Task } from '@rw/core/contract/tasks'
import { t as tl } from './i18n.js'
import { ConflictError } from './workbench.js'

/** 아직 담당 대화에 넣지 않은 의견들. 닫은 작업의 의견은 보내지 않는다 */
export const unsentOpinions = (t: Task): { id: string; statement: string; reason: string; judgedAt: string | undefined; /** 의견을 쓴 뒤 사용자가 문장을 고쳤다 */ edited?: true }[] =>
  (t.v2 && !t.v2.closed ? t.v2.claims.flatMap((c) => (c.verdict === 'send-back' && !c.sentAt ? [{ id: c.id, statement: c.statement, reason: c.reason ?? '', judgedAt: c.judgedAt, ...(c.editedAt && { edited: true as const }) }] : [])) : [])

const verdictPart = (hash: string | undefined) => hash?.split('.')[3]
/** 이 baseHash를 가진 에이전트가 지금의 판정과 의견을 읽었는가 */
export const hasReadOpinions = (t: Task, baseHash: string | undefined) => !!t.v2 && verdictPart(baseHash) === verdictPart(t.v2.reportHash)

/** 의견의 글 없이 건네는 답에 실을 해시. read = 에이전트가 이 보고를 보낼 때 지금의 의견을 읽은 상태였나 */
export function hashWithoutOpinions(t: Task, baseHash: string | undefined, read = hasReadOpinions(t, baseHash)): string {
  const now = t.v2?.reportHash ?? ''
  if (read || !unsentOpinions(t).length) return now
  return [...now.split('.').slice(0, 3), verdictPart(baseHash) ?? 'unread'].join('.')
}

/** 닿지 않은 의견이 있는 주장(ids)을 의견을 읽지 않은 채 바꾸려 하면 409. 답에 의견 전부와, 다시 보낼 baseHash를 싣는다: 그대로 다시 보내면 받는다 */
export function needOpinionsRead(t: Task, baseHash: string | undefined, ids: readonly string[]): void {
  const unsent = unsentOpinions(t)
  if (hasReadOpinions(t, baseHash) || !unsent.some((o) => ids.includes(o.id))) return
  const now = t.v2?.reportHash ?? ''
  const list = unsent.map((o) => `${o.id}: ${o.reason}`).join('\n\n')
  throw new ConflictError(tl(`저장하지 않았습니다. 사용자가 의견을 보냈는데 아직 읽지 않았습니다. 의견을 반영한 뒤 baseHash: ${now}로 다시 보내세요.\n\n${list}`, `Not saved. The user sent comments you have not read yet. Act on them, then send the report again with baseHash: ${now}.\n\n${list}`), now)
}
