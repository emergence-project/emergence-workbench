/**
 * 저절로 합치지 못한 피드백 PR의 까닭 (12/27 피드백 「PR 합치기」, agentFeedbackTick.ts가 쓴다).
 * 전에는 합치다 난 오류를 삼키고 1분마다 되풀이해, CI를 통과한 PR이 몇 시간 열려 있어도 까닭이 어디에도 없었다.
 * - 오류: 잇달아 세 번(1분 간격)째에 알린다. 한두 번은 잠깐의 오류(네트워크 · main이 막 바뀜)라 조용히 다시 한다.
 * - 같은 PR의 같은 까닭은 한 번만 알린다. 알린 것은 대화에 적어 앱을 다시 켜도 되풀이하지 않는다 (mergeSeen).
 * 알리기만 한다: 합칠지 말지와 다시 해 보는 간격은 바꾸지 않는다
 */
import { errorTitle } from './appHistory.js'
import { errText } from './ghRest.js'
import { t } from './i18n.js'
import { maskSecrets } from './mcpCentralRead.js'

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

export class MergeStuck {
  /** 잇달아 난 오류의 수 (대화 → 수) */
  private misses = new Map<string, number>()

  /** 이번 차례는 오류 없이 지났다 */
  ok(id: string): void { this.misses.delete(id) }

  /** 합치다(또는 합치기 앞에서 확인하다) 오류가 났다. 지금 알릴 것이면 대화에 적을 글과 까닭 */
  failed(c: StuckChat, e: unknown): { text: string; why: string } | undefined {
    const n = (this.misses.get(c.id) ?? 0) + 1
    this.misses.set(c.id, n)
    if (n <= RETRIES) return undefined
    const why = whyOf(e)
    if (!first(c, why)) return undefined
    return { why, text: t(
      `CI는 통과했지만 PR #${c.pr?.number}을 합치지 못했습니다. 까닭: ${why}\n1분마다 다시 해 보고, 되면 여기에 알립니다. 계속 안 되면 GitHub에서 직접 합쳐도 됩니다.`,
      `CI passed, but PR #${c.pr?.number} could not be merged. Reason: ${why}\nThe app tries again every minute and tells you here when it works. If it keeps failing, you can merge it on GitHub.`) }
  }

  /** 깊은 검토 동안 보류한 PR이라 합치지 않았다. 처음이면 대화에 적을 글 */
  held(c: StuckChat, why: string): string | undefined {
    return first(c, `held ${why}`) ? t(
      `CI는 통과했지만 중앙 대화가 PR #${c.pr?.number}을 보류해 아직 합치지 않았습니다 (${why}). 보류가 풀리면 앱이 합칩니다.`,
      `CI passed, but the central conversation holds PR #${c.pr?.number}, so it is not merged yet (${why}). The app merges it when the hold is released.`) : undefined
  }
}
