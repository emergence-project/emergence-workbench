import type { Task } from './api'
import type { FlashAction } from './flash'
import { t } from './i18n'
import { approveEach } from './TurnGroup'
import { sendJudgment } from './WorkTasks'

type Saved = (message: string, action?: FlashAction) => void

/**
 * 확인만인 맡긴 일(완료 조건을 통과해 승인 한 번이면 끝나는 결과)을 한꺼번에 승인한다: 기록 화면 둘째 줄의 「확인만 모두 승인」.
 * 확인만은 작업 목록(TaskListPage)에서 옅은 점이다. 알림은 한 번만: 실패한 것만 그 말을 보이고, 끝에 승인한 수를 알린다
 */
export async function approveTasks(rid: string, list: readonly Task[], onSaved: Saved, reload: () => unknown) {
  let ok = 0
  const fails: string[] = []
  await approveEach(list, (tk) => sendJudgment(rid, tk, 'approve', {}, (m) => { if (m === t('승인했습니다', 'Approved')) ok++; else fails.push(m) }, () => undefined))
  await reload()
  onSaved(fails[0] ?? t(`${ok}개를 승인했습니다`, `Approved ${ok}`))
}
