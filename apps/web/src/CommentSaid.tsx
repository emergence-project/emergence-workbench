// 대화 안에서 「수정 검토」의 댓글로 온 내 말의 머리와 인용 (12/28 사용자 결정, 시안 comment-receiver-3): 보통 말과 갈리고, 그 제안으로 돌아갈 수 있다
import { isTalkOf } from '@rw/core'
import type { CommentMark } from '@rw/core/contract/commentMark'
import { hm } from './AgentAskCards'
import { t } from './i18n'
import { Icon } from './icons'
import { openRight } from './noteScreen'
import { TextButton } from './parts/Button'
import { useAgentEdits } from './projectQueries'
import { useReviewItems } from './reviewData'
import type { ReviewItem } from './reviewItems'
import { go } from './router'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { routeOfTarget, showSuggestionSpot } from './suggestionView'

/** 아직 정하지 않은 그 제안 */
export const itemOfMark = (m: CommentMark, items: readonly ReviewItem[]): ReviewItem | undefined =>
  items.find((x) => (m.suggestion ? x.s?.id === m.suggestion : !!x.edit && x.edit.rv.key === m.key && isTalkOf(x.edit.h, { quote: m.quote, editBase: m.base })))

export function CommentSaidHead({ mark, at }: { mark: CommentMark; at: string }) {
  const scope = mark.target.kind === 'concept' ? LIBRARY_SCOPE : mark.target.rid
  const list = useAgentEdits(scope).data
  const rows = mark.suggestion ? [] : list?.reviews.filter((r) => r.key === mark.key) ?? []
  const { items, loading } = useReviewItems(scope, rows, list?.suggestions ?? [])
  const item = itemOfMark(mark, items)
  const what = mark.n ? t(`「${mark.title}」 제안 ${mark.n}의 댓글`, `Comment on suggestion ${mark.n} of “${mark.title}”`) : t(`「${mark.title}」 제안의 댓글`, `Comment on a suggestion of “${mark.title}”`)
  return <div className="ac-relay-head" data-ui="댓글 머리"><span className="ico" aria-hidden>{Icon.comment}</span><span>{what} · {hm(at)}</span>
    {item ? <TextButton type="button" sm data-ui="수정 검토에서 보기" onClick={() => showSuggestionSpot(item.id, item.target, item.edit ? item.after : item.before)}>{t('수정 검토에서 보기', 'Open in edit review')} ›</TextButton>
      // 이미 승인 · 거절했으면 그 노트의 기록으로
      : list && !loading && <TextButton type="button" sm data-ui="기록에서 보기" onClick={() => { go(routeOfTarget(mark.target)); openRight('records') }}>{t('기록에서 보기', 'Open in records')} ›</TextButton>}
  </div>
}
