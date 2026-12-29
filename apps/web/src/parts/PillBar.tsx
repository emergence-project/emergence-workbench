import type { ReactNode } from 'react'
import { Icon } from '../icons'
import { t } from '../i18n'
import { cx } from './cx'
import { MoreMenu, type MoreItem } from './MoreMenu'

/**
 * 알약 막대 (명세 122): 그림 · 표 · 글 · PDF를 보는 곳마다 같은 막대. 자리는 늘 「댓글 | 확대/축소 | 그곳의 것 | ⋯」 차례이고, 쓰지 않는 자리는 뺀다.
 * 막대는 머리줄 안에 두어(flat, HeadBar.tsx) 보는 것을 가리거나 내리지 않는다. 무엇을 하는지는 쓰는 곳이 준다: 여기에는 모양과 차례만 둔다
 */
export interface PillComment { on: boolean; count: number; tip: string; /** 지금은 못 쓴다: 옅게 두고 까닭을 tip으로 (PillOff) */ off?: boolean; onToggle(at: Element): void }
export interface PillZoom { label: string; canOut: boolean; canIn: boolean; onStep(d: 1 | -1): void; onFit(): void; fitTip?: string }

/** 셋째 자리의 단추. 고른 글을 쓰는 단추라 누를 때 고름을 풀지 않는다 */
export function PillButton({ children, ui, tip, icon, on, strong, disabled, onClick }: { children: ReactNode; ui: string; tip: string; /** 아이콘만 있는 단추: 이름은 tip */ icon?: boolean; /** 둘 가운데 하나인 단추(보기/편집)의 지금 것 */ on?: boolean; /** 지금 할 일 (저장) */ strong?: boolean; disabled?: boolean; onClick(e: { currentTarget: Element }): void }) {
  return <button type="button" className={cx('pill-btn', icon && 'icon', on && 'on', strong && 'strong')} aria-pressed={on} aria-label={icon ? tip : undefined} data-ui={ui} title={tip} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
}

/** 지금은 못 쓰는 단추 (12/28, 넣기 전 논문): 있는 줄은 알게 옅게 두고, 가리키거나 초점이 가면 까닭을 툴팁으로. disabled가 아니라 aria-disabled라 키보드로도 까닭을 본다 */
export function PillOff({ children, ui, name, tip }: { children: ReactNode; ui: string; /** 글이 숨는 좁은 칸에서도 읽히는 이름 */ name: string; tip: string }) {
  return <button type="button" className="pill-btn" data-ui={ui} aria-disabled aria-label={`${name}: ${tip}`} data-tip={tip}>{children}</button>
}

/** 색 하나를 고르는 동그라미 (슬라이드의 글 색) */
export function PillColor({ color, tip, on, disabled, onClick }: { color: string; tip: string; on: boolean; disabled?: boolean; onClick(): void }) {
  return <button type="button" className="pill-color" style={{ background: color }} aria-pressed={on} aria-label={tip} title={tip} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick} />
}

export function PillBar({ comment, zoom, more, moreTip, flat, className, ui = '알약 막대', tools, children }: {
  comment?: PillComment; zoom?: PillZoom; more?: MoreItem[]; moreTip?: string; /** 머리줄 한 줄 안에 들 때(PDF): 테두리 없이 머리줄의 아이콘 버튼과 같은 모양 */ flat?: boolean; className?: string; ui?: string
  /** 셋째 자리: 그곳에만 있는 것 (작업물의 보기/편집, 문헌의 하이라이트 · 코멘트) */
  children?: ReactNode
  /** 셋째 자리의 앞에 놓이는 고치는 도구: .pill-group들. 나타나고 사라져도 「보기 · 수정 · 저장」은 제자리에 있다. 좁으면 이 자리만 옆으로 구른다 */
  tools?: ReactNode
}) {
  return (
    <div className={cx('pill-bar', flat && 'flat', className)} role="toolbar" data-ui={ui} aria-label={t('보기 도구', 'View tools')}>
      {comment && <div className="pill-group">
        {comment.off ? <PillOff ui="댓글" name={t('댓글', 'Ask')} tip={comment.tip}>{t('댓글', 'Ask')}</PillOff> : <button type="button" className={cx('pill-btn', 'pill-comment', comment.on && 'on')} data-ui="댓글" aria-pressed={comment.on} data-tip={comment.tip}
          onMouseDown={(e) => e.preventDefault() /* 이미 고른 글이 풀리지 않게 */} onClick={(e) => comment.onToggle(e.currentTarget)}>
          {t('댓글', 'Ask')}{comment.count > 0 && <b className="pill-n" aria-label={t(`모은 댓글 ${comment.count}개`, `${comment.count} collected`)}>{comment.count}</b>}
        </button>}
      </div>}
      {zoom && <div className="pill-group pill-zoom">
        <button type="button" className="pill-btn icon" data-ui="축소" data-tip={t('축소', 'Zoom out')} aria-label={t('축소', 'Zoom out')} disabled={!zoom.canOut} onClick={() => zoom.onStep(-1)}>{Icon.minus}</button>
        <button type="button" className="pill-btn pill-pct" data-ui="폭에 맞춤" data-tip={zoom.fitTip ?? t('폭에 맞춤', 'Fit width')} onClick={zoom.onFit}>{zoom.label}</button>
        <button type="button" className="pill-btn icon" data-ui="확대" data-tip={t('확대', 'Zoom in')} aria-label={t('확대', 'Zoom in')} disabled={!zoom.canIn} onClick={() => zoom.onStep(1)}>{Icon.plus}</button>
      </div>}
      {tools && <div className="pill-group pill-tools">{tools}</div>}
      {children && <div className="pill-group">{children}</div>}
      {!!more?.length && <div className="pill-group"><MoreMenu small items={more} ui="막대 메뉴" tip={moreTip} /></div>}
    </div>
  )
}
