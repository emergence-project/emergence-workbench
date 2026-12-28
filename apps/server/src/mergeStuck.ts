/**
 * 저절로 합치지 못한 피드백 PR의 까닭 (12/27 피드백 「PR 합치기」, agentFeedbackTick.ts가 쓴다).
 * 전에는 합치다 난 오류를 삼키고 1분마다 되풀이해, CI를 통과한 PR이 몇 시간 열려 있어도 까닭이 어디에도 없었다.
 * - 오류: 잇달아 세 번(1분 간격)째에 알린다. 한두 번은 잠깐의 오류(네트워크 · main이 막 바뀜)라 조용히 다시 한다.
 * - 같은 PR의 같은 까닭은 한 번만 알린다. 알린 것은 대화에 적어 앱을 다시 켜도 되풀이하지 않는다 (mergeSeen).
 * 알리기만 한다: 합칠지 말지와 다시 해 보는 간격은 바꾸지 않는다
 */
import type { AgentSettings } from '@rw/core'
import { errorTitle } from './appHistory.js'
import type { FeedbackListItem } from './feedback.js'
import { errText } from './ghRest.js'
import { t } from './i18n.js'
import { maskSecrets } from './mcpCentralRead.js'
import { WorkbenchError } from './workbench.js'

/** 알리기 전에 조용히 다시 해 보는 횟수 */
const RETRIES = 2
const WHY_MAX = 400

/** 대화에 적어 두는 것: 알린 까닭들 (「PR 번호:까닭」. 지금 PR의 것만 남긴다) */
export interface MergeSeen { mergeSeen?: string[] }
type StuckChat = MergeSeen & { id: string; pr?: { number: number } | undefined }

/** 사용자가 읽을 까닭 한 줄: gh의 오류 글이면 명령 줄을 뺀 GitHub의 말 */
export const whyOf = (e: unknown): string => maskSecrets(errText(e)).replace(/\s+/g, ' ').trim().slice(0, WHY_MAX) || t('까닭 글이 없는 오류', 'an error without a message')

/** 이 PR에서 이 까닭을 처음 알리면 true. 시각 · 번호만 다른 글은 같은 까닭이다 */
function first(c: StuckChat, why: string): boolean {
  const pr = `${c.pr?.number}:`, sig = pr + errorTitle(why).replace(/\d+/g, '#')
  const seen = (c.mergeSeen ?? []).filter((x) => x.startsWith(pr))
  if (seen.includes(sig)) return false
  c.mergeSeen = [...seen, sig]
  return true
}

/** 사용자가 이 항목들의 지금 처리를 모두 승인했나 */
export const approvedAll = (es: readonly (Pick<FeedbackListItem, 'review' | 'status'> | undefined)[]): boolean =>
  es.length > 0 && es.every((e) => !!e?.review && e.review.verdict === '승인' && (!e.status?.handled_at || e.review.at > e.status.handled_at))

/** 저절로 합치기가 main이 바뀌어 다시 합치기 바로 앞에: 그 사이 보류 · 설정 · 승인이 바뀌었으면 던진다 (12/28 독립 검토). approved = 지금 파일에서 새로 읽은 승인 */
export function stillWanted(hold: string | undefined, mode: AgentSettings['merge'] | undefined, approved: () => boolean): void {
  if (hold) throw new WorkbenchError(409, t(`합치는 사이 PR이 보류되어 합치지 않았습니다 (${hold})`, `The pull request was put on hold during the merge, so it was not merged (${hold})`))
  if (mode === 'green' || (mode === 'approved' && approved())) return
  throw new WorkbenchError(409, t('합치는 사이 합치기 설정이나 답의 승인이 바뀌어 합치지 않았습니다', 'The merge setting or the approval of the answer changed during the merge, so it was not merged'))
}

export class MergeStuck {
  /** 잇달아 난 오류의 수 (대화 → 확인하다 · 합치다 난 수). 따로 센다: 확인이 두 번 실패한 뒤 처음 실패한 합치기를 셋째로 세지 않게 */
  private misses = new Map<string, { check: number; merge: number }>()

  /** 이번 차례는 오류 없이 지났다 */
  ok(id: string): void { this.misses.delete(id) }

  /**
   * 오류가 났다. 지금 알릴 것이면 대화에 적을 글과 까닭. at은 agentFeedbackTick.ts mergeError.
   * refused = 앱의 관문이 거절했다 (고위험 · 승인을 취소한 명세 · 초안 등): 직접 합치라고 하지 않는다
   */
  failed(c: StuckChat, at: 'check' | 'merge', e: unknown): { text: string; why: string; refused: boolean } | undefined {
    const n = this.misses.get(c.id) ?? { check: 0, merge: 0 }
    n[at]++
    this.misses.set(c.id, n)
    if (n[at] <= RETRIES) return undefined
    const why = whyOf(e), refused = e instanceof WorkbenchError
    if (!first(c, at === 'check' ? `check ${why}` : why)) return undefined
    if (at === 'check') return { why, refused, text: t(
      `PR #${c.pr?.number}의 상태를 확인하지 못해, 합칠 수 있는지 아직 모릅니다. 까닭: ${why}\n1분마다 다시 확인합니다.`,
      `The state of PR #${c.pr?.number} could not be checked, so the app does not know yet whether it can be merged. Reason: ${why}\nThe app checks again every minute.`) }
    const byHand = refused ? '' : t(' 계속 안 되면 GitHub에서 직접 합쳐도 됩니다.', ' If it keeps failing, you can merge it on GitHub.')
    return { why, refused, text: t(
      `CI는 통과했지만 PR #${c.pr?.number}을 합치지 못했습니다. 까닭: ${why}\n1분마다 다시 해 보고, 되면 여기에 알립니다.`,
      `CI passed, but PR #${c.pr?.number} could not be merged. Reason: ${why}\nThe app tries again every minute and tells you here when it works.`) + byHand }
  }

  /** 깊은 검토 동안 보류한 PR이라 합치지 않았다. 처음이면 대화에 적을 글. 고위험인지 보기 전이라 합친다고 약속하지 않는다 */
  held(c: StuckChat, why: string): string | undefined {
    return first(c, `held ${why}`) ? t(
      `CI는 통과했지만 중앙 대화가 PR #${c.pr?.number}을 보류해 아직 합치지 않았습니다 (${why}). 보류가 풀리면 합칠 수 있는지 다시 봅니다. 고위험 PR은 그 뒤에도 사용자가 허락해야 합칩니다.`,
      `CI passed, but the central conversation holds PR #${c.pr?.number}, so it is not merged yet (${why}). When the hold is released, the app checks again whether it can be merged. A high-risk pull request still needs the user's approval then.`) : undefined
  }
}
