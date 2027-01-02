import { useState } from 'react'
import { t } from './i18n'
import { Button } from './parts/Button'

/**
 * 「확인만 모두 승인」 (11/30 사용자 결정 「내 차례는 한 목록」): 내 차례를 결정 필요 · 확인만 두 묶음 머리로 나누지 않고
 * 한 목록에 결정 필요 먼저, 확인만은 그 아래 옅게 둔다. 한꺼번에 승인은 묶음 머리 대신 목록 둘째 줄(수 · 필터 · 정렬 · 선택 줄)의 행동이다.
 * 되돌릴 수 있는 일이라 확인 창 없이 바로 한다(디자인 기준: 확인은 지우기만). 하나씩 차례로 승인한다.
 * 피드백 › 확인 필요의 머리줄, 기록 화면의 둘째 줄, 폰 › 내 차례의 수 줄이 같이 쓴다.
 */
export function ApproveConfirmAll({ count, onApprove, className = '', label }: { count: number; onApprove(): Promise<unknown>; className?: string; /** 확인할 것만 모은 보기(폰)에서는 짧은 이름. 크기도 옆의 고르기 상자와 같게 */ label?: string }) {
  const [busy, setBusy] = useState(false)
  if (!count) return null
  const run = async () => { setBusy(true); try { await onApprove() } finally { setBusy(false) } }
  return <Button sm={!label} className={className} data-ui="확인만 모두 승인" disabled={busy} title={t(`승인 한 번이면 끝나는 ${count}개를 모두 승인합니다`, `Approve all ${count} that only need an approval`)} onClick={() => void run()}>{label ?? t('확인만 모두 승인', 'Approve all confirm-only')}</Button>
}

/** 나란히 놓는 두 수: 결정 수는 진하게, 확인만 수는 옅게 (0이면 그 수를 빼고, 둘 다 0이면 아무것도) */
export function TurnCounts({ decide, confirm, className = '' }: { decide: number; confirm: number; className?: string }) {
  const tip = t(`결정 ${decide} · 확인 ${confirm}`, `Decide ${decide} · Confirm ${confirm}`)
  return <>
    {decide > 0 && <span className={`rail-count ${className}`} title={tip}>{decide}</span>}
    {confirm > 0 && <span className={`rail-count pale ${className}`} title={tip}>{confirm}</span>}
  </>
}

/** 차례로 승인한다 (하나가 실패해도 나머지는 계속) */
export async function approveEach<T>(list: readonly T[], approve: (x: T) => Promise<unknown>): Promise<void> {
  for (const x of list) { try { await approve(x) } catch { /* 각 승인이 스스로 알린다 */ } }
}
