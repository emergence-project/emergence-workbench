import { useState, type ReactNode } from 'react'
import { flash } from './flash'
import { t } from './i18n'
import { useMyTurn } from './myTurn'
import { TextButton } from './parts/Button'
import { reviewStatusLabel } from './reviewStatus'
import { go } from './router'
import { chooseTaskFilter } from './taskList'
import { approveTasks } from './TurnConfirmTasks'
import { chooseRecordFilter } from './workRecords'

/**
 * 오른쪽 기록 칸의 카드 위 한 줄 「기록 밖의 내 차례」 (12/27 사용자 결정): 판단할 작업과 검토할 문서의 수, 누르면 그 목록.
 * 제목을 줄줄이 두면 기록 카드가 밀려난다. 이 칸의 수는 기록만 세므로, 왼쪽 「기록」의 수와 다른 까닭을 이 줄이 보인다
 */
export function OtherTurns({ rid }: { rid: string }) {
  const my = useMyTurn(rid)
  return <OtherTurnsLine tasks={my.decide.length} docs={my.reviews.length}
    onTasks={() => { chooseTaskFilter('turn'); go({ page: 'tasks', rid }) }}
    onDocs={() => { chooseRecordFilter('전체'); go({ page: 'records', rid }) }} />
}
export function OtherTurnsLine({ tasks, docs, onTasks, onDocs }: { tasks: number; docs: number; onTasks(): void; onDocs(): void }) {
  if (!tasks && !docs) return null
  return <div className="records-other-turns" data-ui="기록 밖의 내 차례">
    <span className="muted">{t('기록 밖의 내 차례', 'Your turn elsewhere')}</span>
    {tasks > 0 && <span><span className="turn-dot" aria-hidden /><TextButton data-ui="내 차례 작업 보기" onClick={onTasks}>{t(`작업 ${tasks} ›`, `Tasks ${tasks} ›`)}</TextButton></span>}
    {docs > 0 && <span><span className="turn-dot" aria-hidden /><TextButton data-ui="검토할 문서 보기" onClick={onDocs}>{t(`문서 ${docs} ›`, `Documents ${docs} ›`)}</TextButton></span>}
  </div>
}

/**
 * 폰 기록 목록의 맨 위 묶음 (명세 59): 판단할 지시 · 검토할 문서와 「확인만 모두 승인」을 보인다. 맥의 기록 칸은 OtherTurns 한 줄이다 (12/27).
 * RecordBoard의 top으로 넘겨 기록 화면 · 사이드바 기록 줄과 같은 수가 된다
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
          {my.decide.map((x) => <li key={`t:${x.id}`}><span className="turn-dot" aria-hidden /><span className="records-side-turn-title"><TextButton data-ui="판단할 작업" onClick={() => go({ page: 'task', rid, task: x.id })}>{x.title}</TextButton></span><span className="muted records-side-turn-kind">{t('판단할 작업', 'Task to decide')}</span></li>)}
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
