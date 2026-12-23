import type { Verdict } from '@rw/core/contract/tasks'
import { ConflictError, tasksApi } from './api'
import { t } from './i18n'
import { useApplyTask } from './taskDocData'

/** 주장의 판정 하나를 보낸다. 작업 문서와 기계 검증 칸이 함께 쓴다. say = 결과 한 줄을 알리는 곳 */
export function useVerdict(rid: string, id: string, say: (m: string) => void) {
  const apply = useApplyTask(rid)
  const failed = async (e: unknown) => {
    await apply()
    say(e instanceof ConflictError ? t('읽은 뒤 바뀌어 적지 않았습니다. 새 내용을 보고 다시 하세요', 'Not saved: it changed after you read it. Look at the new content and try again') : e instanceof Error ? e.message : String(e))
    return false
  }
  const verdict = async (claim: string, v: Verdict, reason: string | undefined, seen: string) => {
    try {
      const r = await tasksApi(rid).verdict(id, claim, { verdict: v, seen, ...(reason ? { reason } : {}) })
      void apply(r.task)
      say(v === 'approve' ? t(`${claim} 승인했습니다`, `${claim} approved`) : v === 'pause' ? t(`${claim} 멈춤으로 두었습니다`, `${claim} paused`) : v === 'discard' ? t(`${claim} 폐기했습니다. 주장은 지우지 않고 남깁니다`, `${claim} dropped. The claim itself stays`)
        : r.delivery === 'waiting' ? t(`${claim} 의견을 저장했습니다. 모아서 맡은 대화에 보냅니다`, `Comment on ${claim} saved. It goes to the conversation with the others`) : t(`${claim} 의견을 저장했습니다. 받을 대화가 없어 전달하지 못했습니다`, `Comment on ${claim} saved but not delivered: there is no conversation to receive it`))
      return true
    } catch (e) { return failed(e) }
  }
  return { failed, verdict }
}
