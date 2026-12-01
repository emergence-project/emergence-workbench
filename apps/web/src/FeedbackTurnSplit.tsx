import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, type FeedbackItem } from './api'
import { userTurn } from '@rw/core'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { approveEach } from './TurnGroup'

/** 표의 줄 끝에 붙일 단추. open은 그 줄을 펼친다. 없으면(null) 그 줄의 칸은 비운다 */
export type FeedbackRowAct = (e: FeedbackItem, open: () => void) => ReactNode

/** 확인만(반영이 끝나 의견 보내기 · 승인만 남은 것)인가 */
export const isConfirmOnly = (e: FeedbackItem) => userTurn(e) === 'confirm'

/**
 * 피드백 › 확인 필요는 한 표 (11/30 사용자 결정 「내 차례는 한 목록」, 11/23 두 묶음 머리 turn-split ①을 바꿈):
 * 결정 필요(답할 것: 동의 · 질의 · 진행 여부)가 먼저, 확인만은 그 아래 옅은 줄로 두고 줄 끝에 의견 보내기(줄을 펼쳐 쓴다) · 승인.
 * 한꺼번에 승인은 머리줄의 「확인만 모두 승인」(ApproveConfirmAll)이 approveAll을 부른다.
 */
export function useFeedbackConfirm(list: FeedbackItem[]) {
  const client = useQueryClient()
  const confirm = list.filter(isConfirmOnly)
  const done = () => void client.invalidateQueries({ queryKey: qk.feedback })
  const approve = (e: FeedbackItem) => api.reviewFeedback(e.key, '승인')
  const approveAll = async () => {
    let ok = 0
    await approveEach(confirm, async (e) => { try { await approve(e); ok++ } catch (err) { flash(err instanceof Error ? err.message : String(err), undefined, { error: true }) } })
    done()
    flash(t(`${ok}개를 승인했습니다`, `Approved ${ok}`))
  }
  const act: FeedbackRowAct | undefined = confirm.length ? (e, open) => isConfirmOnly(e) ? <span className="fbp-turn-act">
    {/* 판단의 행동 쌍은 어디서나 「의견 보내기 · 승인」(12/1, 그 전 「반려 · 승인」). 의견 보내기는 줄을 펼쳐 입력란에 적는다. data-ui는 예전 이름 그대로 */}
    <button className="icon-btn sm" data-ui="반려" data-tip={t('의견 보내기', 'Send comment')} aria-label={t('의견 보내기', 'Send comment')} onClick={(ev) => { ev.stopPropagation(); open() }}>{Icon.comment}</button>
    <button className="btn sm" data-ui="승인" onClick={(ev) => { ev.stopPropagation(); void approve(e).then(done, (err: Error) => flash(err.message, undefined, { error: true })) }}>{t('승인', 'Approve')}</button>
  </span> : null : undefined
  return { count: confirm.length, approveAll, act }
}
