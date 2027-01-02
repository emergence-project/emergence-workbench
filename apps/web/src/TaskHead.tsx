import type { ReactNode } from 'react'
import type { BlockStatus } from '@rw/core'
import type { OpinionDelivery, TaskStatus, TaskV2 } from '@rw/core/contract/tasks'
import { type Task } from './api'
import { askConfirm, askText } from './askText'
import type { FlashAction } from './flash'
import { t as tr } from './i18n'
import { NoteStatus } from './NoteStatus'
import { Button } from './parts/Button'
import { DecideBar } from './parts/DecideBar'
import { PaneHead } from './parts/PageHead'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'
import { pickedStatus, statusFace, turnReasons } from './taskFacts'

/** 완료 조건을 마지막 보고 뒤에 확인했나 (규칙은 core task-status와 같다: 시각은 글 차례로 견준다) */
export const endConfirmed = (t: Task, v2: TaskV2) => !v2.claims.length && !!v2.endConfirmedAt && !!t.resultAt && v2.endConfirmedAt >= t.resultAt

type CloseKind = 'done' | 'pause' | 'drop'
export interface TaskMoves {
  /** start = 「승인하고 시작」 */
  approvePlan(start: boolean): void
  endConfirm(): Promise<void>
  endCancel(): Promise<void>
  close(kind: CloseKind, note: string): Promise<void>
  reopen(): Promise<void>
}

/**
 * 승인한 뒤의 알림 (12/28): 「계획 승인」만으로는 대화를 깨우지 않는다. 맡은 대화가 쉬든 바쁘든 없든 맞는 말만 적는다. 이미 보고한 작업이면 시작할 것이 없다.
 * started = 「승인하고 시작」을 눌렀을 때 대화에 보냈는지
 */
export const approvedNotice = (t: Task, open: () => void, started?: boolean): [string, FlashAction?] => {
  if (started === undefined && t.resultAt) return [tr('계획을 승인했습니다', 'Plan approved')]
  const text = started ? tr('계획을 승인하고 대화에 시작하라고 보냈습니다', 'Plan approved. The conversation was asked to start')
    : started === false ? tr('계획은 승인했지만 대화에 보내지 못했습니다. 시작은 오른쪽 에이전트 칸에서 말해 주세요', 'Plan approved, but the conversation did not get the start. Ask for it in the agent panel on the right')
    : tr('계획을 승인했습니다. 시작은 오른쪽 에이전트 칸에서 말해 주세요', 'Plan approved. Ask for the start in the agent panel on the right')
  return [text, { label: tr('대화 열기', 'Open conversation'), run: open }]
}

/**
 * 작업 문서의 머리줄 (12/28): 왼쪽은 상태, 오른쪽은 지금 할 일 하나. 글을 내려도 그대로 있다. 아직 보고가 없는 계획의 승인만 단추가 둘이다: 「계획 승인」 · 「승인하고 시작」.
 * 상태 이름을 누르면 노트와 같은 네 상태에서 고른다. 판정 대기 · 재확인 필요 같은 이름은 앱이 계산한 것이라 고르지 않는다.
 * 판정은 주장 카드에서 한다: 판정할 것이 있으면 여기에 단추가 없다.
 */
export function TaskHead({ task: t, v2, status, delivery, canWrite, busy, canApprove, canStart, moves, children }: {
  task: Task; v2: TaskV2; status: TaskStatus; delivery: OpinionDelivery | undefined; canWrite: boolean; busy: boolean
  /** 승인할 1절 글이 있고 고치는 중이 아니다 */
  canApprove: boolean
  /** 아직 보고가 없고, 시작하라는 말을 받을 대화가 이 컴퓨터에 있다 */
  canStart: boolean
  moves: TaskMoves; children?: ReactNode
}) {
  const picked = pickedStatus(status)
  const confirmed = endConfirmed(t, v2)
  const endWaits = status.reasons.some((r) => r.kind === 'end-confirm')
  const confirmEnd = async () => {
    const empty = !v2.sections?.summary.trim()
    if (empty && !await askConfirm({
      title: tr('결론이 비어 있습니다. 그래도 확인할까요?', 'The conclusion is empty. Confirm anyway?'),
      hint: tr('에이전트가 결론을 적지 않았습니다. 확인하면 작업이 「해결」이 됩니다. 나중에 확인을 취소할 수 있습니다.', 'The agent wrote no conclusion. Confirming marks the task "Solved". You can cancel the confirmation later.'),
      ok: tr('완료 조건 확인', 'Confirm the done condition'),
    })) return
    await moves.endConfirm()
  }
  const close = async (kind: CloseKind) => {
    const [title, ok] = kind === 'done' ? [tr('이대로 끝낼까요?', 'Finish as is?'), tr('이대로 끝냄', 'Finish as is')]
      : kind === 'pause' ? [tr('작업을 멈출까요?', 'Pause this task?'), tr('작업 멈추기', 'Pause task')] : [tr('작업을 폐기할까요?', 'Drop this task?'), tr('작업 폐기', 'Drop task')]
    const note = await askText({ optional: true, title, label: tr('메모 한 줄 (비워도 됩니다)', 'Note in one line (optional)'), hint: tr('판정과 주장은 그대로 남습니다. 나중에 다시 열 수 있습니다.', 'Verdicts and claims stay. You can reopen it later.'), ok })
    if (note !== null) await moves.close(kind, note.trim())
  }
  const pick = (to: BlockStatus) => {
    if (to === picked) return
    if (to === 'in-progress') void (v2.closed ? moves.reopen() : moves.endCancel())
    // 완료 조건의 확인만 남았으면 해결은 그 확인이다
    else if (to === 'solved') void (endWaits && status.reasons.length === 1 ? confirmEnd() : close('done'))
    else void close(to === 'blocked' ? 'pause' : 'drop')
  }
  const off = (to: BlockStatus) => to === 'in-progress' && picked === 'solved' && !v2.closed && !confirmed
    ? tr('주장을 모두 판정해 해결된 작업입니다. 주장의 판정을 바꾸면 다시 진행이 됩니다.', 'Solved because every claim is judged. Change a verdict to set it back in progress.') : undefined
  const approve = canWrite && !v2.closed && canApprove
  const act = !canWrite ? null
    : v2.closed ? <Button sm disabled={busy} data-ui="다시 열기" onClick={() => void moves.reopen()}>{tr('다시 열기', 'Reopen')}</Button>
    : approve ? <>
      <Button sm primary={!canStart} disabled={busy} data-ui="계획 승인" onClick={() => moves.approvePlan(false)}>{tr('계획 승인', 'Approve the plan')}</Button>
      {canStart && <Button sm primary disabled={busy} data-ui="승인하고 시작" onClick={() => moves.approvePlan(true)}>{tr('승인하고 시작', 'Approve and start')}</Button>}
    </>
    : endWaits ? <Button sm primary disabled={busy} data-ui="완료 조건 확인" onClick={() => void confirmEnd()}>{tr('완료 조건 확인', 'Confirm the done condition')}</Button>
    : confirmed ? <Button sm disabled={busy} data-ui="완료 조건 확인 취소" onClick={() => void moves.endCancel()}>{tr('확인 취소', 'Cancel confirmation')}</Button> : null
  // 단추가 말하는 사유는 되풀이하지 않는다
  const said = approve ? 'plan-confirm' : canWrite && endWaits ? 'end-confirm' : ''
  const why = turnReasons({ ...status, reasons: status.reasons.filter((r) => r.kind !== said) }, delivery)
  const phone = usePhone()
  useScreenBar(phone && canWrite ? { items: [
    v2.closed && { label: tr('다시 열기', 'Reopen'), ui: '다시 열기', disabled: busy, onClick: () => void moves.reopen() },
    !v2.closed && !approve && !endWaits && confirmed && { label: tr('완료 조건 확인 취소', 'Cancel the confirmation'), ui: '완료 조건 확인 취소', disabled: busy, onClick: () => void moves.endCancel() },
  ] } : null)
  return (<>
    <PaneHead className="td-bar" ui="작업 머리줄">
      <span data-ui="작업 상태"><NoteStatus status={picked} face={statusFace(status, delivery, v2.chat)} off={off} disabled={busy} onChange={canWrite ? pick : undefined} /></span>
      {why.length > 0 && <span className="crumb" data-ui="내 차례 사유">{tr('내 차례', 'Your turn')}: <b>{why.join(' · ')}</b></span>}
      {children}
      <span className="sp" />
      {!phone && act}
    </PaneHead>
    {/* 폰: 정할 일은 아래에 고정하고(styles/phone.css), 되돌리는 일은 머리줄의 ⋯에 (2027-01-02 사용자 승인 시안 phone-first-top) */}
    {phone && act && (approve || endWaits) && <DecideBar title={approve ? tr('계획을 승인할 차례입니다', 'Approve the plan') : tr('완료 조건을 확인할 차례입니다', 'Confirm the done condition')}>{act}</DecideBar>}
  </>)
}
