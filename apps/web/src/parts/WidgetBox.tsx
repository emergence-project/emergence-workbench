import type { ReactNode, Ref } from 'react'
import { TextButton } from './Button'
import { cx } from './cx'
import { PaneHead } from './PageHead'

/**
 * 위젯의 틀과 머리줄 (12/28 사용자 결정 「안 B」, styles/parts/widget-grid.css): 홈과 프로젝트 첫 화면의 위젯은 모두 이 틀을 쓴다.
 * 머리줄 왼쪽은 제목(넓게 보는 화면이 있으면 「›」, 누르면 그 화면) · 옅은 글 · 고르기(pick), 오른쪽은 늘 「n개 더 보기」(more) → 넘기기 · 거르기 → ＋ → ⋯ 차례(actions).
 * 기호 뜻은 맨 아래 한 줄(foot). 안쪽 줄은 .wg-box가 제목과 같은 왼쪽 끝에 맞춘다
 */
export function WidgetBox({ title, h1, note, onOpen, openTip, pick, more, actions, folds, foot, ui, id, className, ref, children }: {
  title: string
  /** 제목이 그 화면의 이름이다 (프로젝트 소개) */
  h1?: boolean
  /** 제목 옆 옅은 글: 수 · 기간 */
  note?: ReactNode
  /** 넓게 보는 화면으로. 없으면 제목은 글이다 */
  onOpen?(): void
  /** 제목을 가리키면 보일 말 (어디로 가는지) */
  openTip?: string
  pick?: ReactNode
  more?: ReactNode
  actions?: ReactNode
  /** 단추가 많은 머리줄: 접은 화면의 좁은 한 칸에서 오른쪽 것을 둘째 줄로 내린다 */
  folds?: boolean
  foot?: ReactNode
  ui: string
  id?: string
  className?: string
  ref?: Ref<HTMLElement>
  children: ReactNode
}) {
  const Title = h1 ? 'h1' : 'h2'
  return (
    <section className={cx('wg-box', className)} data-ui={ui} id={id} ref={ref}>
      <PaneHead className={cx('wg-head', folds && 'folds')} ui="위젯 머리줄">
        <Title className="wg-title">{onOpen ? <TextButton inherit data-ui="위젯 넓게 보기" title={openTip} onClick={onOpen}><span className="wg-name">{title}</span> <span className="wg-go" aria-hidden>›</span></TextButton> : title}</Title>
        {note !== undefined && note !== '' && <span className="wg-note">{note}</span>}
        {pick}
        <span className="sp" />
        {more}
        {actions}
      </PaneHead>
      {children}
      {foot && <div className="wg-foot">{foot}</div>}
    </section>
  )
}
