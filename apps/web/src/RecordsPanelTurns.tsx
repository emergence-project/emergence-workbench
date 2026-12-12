import { useState, type ReactNode } from 'react'
import { flash } from './flash'
import { t } from './i18n'
import { useMyTurn } from './myTurn'
import { TextButton } from './parts/Button'
import { reviewStatusLabel } from './reviewStatus'
import { go } from './router'
import { approveTasks } from './TurnConfirmTasks'

/**
 * 오른쪽 기록 칸의 맨 위 묶음 (명세 59): 프로젝트 기록을 볼 때 판단할 지시 · 검토할 문서와 「확인만 모두 승인」을 보인다.
 * 기록 칸에는 지시 카드가 없어 내 차례가 기록 화면보다 적었다. RecordBoard의 top으로 넘겨 기록 화면 · 사이드바 기록 줄과 같은 수가 된다
 * (turns = 판단할 지시 + 검토할 문서, 물은 기록은 RecordBoard가 센다). 줄을 누르면 그 지시 · 문서를 연다
 */
export function usePanelTurnTop(rid: string, enabled: boolean): { node: ReactNode; count: number; turns: number } | null {
  const my = useMyTurn(rid, enabled)
  const [busy, setBusy] = useState(false)
  const turns = my.decide.length + my.reviews.length
  const count = turns + my.confirm.length
  if (!enabled || !count) return null
  const approveAll = () => {
    setBusy(true)
    void approveTasks(rid, my.confirm, (m) => flash(m), () => my.scan.refetch()).finally(() => setBusy(false))
  }
  return {
    count, turns, node: (
      <section className="todo-sec records-side-turns" data-ui="기록 칸 내 차례">
        <ul>
          {my.decide.map((x) => <li key={`t:${x.id}`}><span className="turn-dot" aria-hidden /><span className="records-side-turn-title"><TextButton data-ui="판단할 지시" onClick={() => go({ page: 'task', rid, task: x.id })}>{x.title}</TextButton></span><span className="muted records-side-turn-kind">{t('판단할 지시', 'Instruction to decide')}</span></li>)}
          {my.reviews.map((d) => <li key={`d:${d.file}`}><span className="turn-dot" aria-hidden /><span className="records-side-turn-title"><TextButton data-ui="기록 칸 검토 문서" onClick={() => go({ page: 'file', rid, path: d.file })}>{d.title}</TextButton></span><span className="muted records-side-turn-kind">{t(`검토할 문서 · ${reviewStatusLabel(d.status)}`, `Document to review · ${reviewStatusLabel(d.status)}`)}</span></li>)}
        </ul>
        {my.confirm.length > 0 && <div className="records-side-confirm" data-ui="확인만 줄">
          <span className="turn-dot pale" aria-hidden /> <span className="muted">{t(`확인만 ${my.confirm.length}개`, `${my.confirm.length} to confirm`)}</span>
          {' '}<TextButton data-ui="확인만 모두 승인" disabled={busy} onClick={approveAll}>{t('모두 승인', 'Approve all')}</TextButton>
        </div>}
      </section>
    ),
  }
}
