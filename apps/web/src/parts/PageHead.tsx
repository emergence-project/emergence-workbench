import type { ComponentProps, ReactNode } from 'react'
import { t } from '../i18n'
import { cx } from './cx'
import { Segmented } from './Segmented'
import { Select } from './Select'

/** 목록의 보기: 표 · 카드 */
export type ListView = 'list' | 'cards'

/**
 * 목록 페이지 머리 (목록 페이지 부품, 12/5): 맨 위 가운데 찾기 칸(있으면), 그 아래 세 구역 머리줄 (styles/parts/page-head.css).
 * 왼쪽 무엇 · 수(거르기 상자도), 가운데 보기 전환(표 · 카드), 오른쪽 정렬 · 열 고르기 · 행동 (디자인 시스템 6절 세 구역).
 * 정렬은 한 규칙: 표는 머리를 누르고(ListTable), 카드는 오른쪽 「정렬」 고르기 상자 하나(HeadPick)
 */
export function PageHead({ find, title, titleClass, view, onView, mid, children, ui = '머리줄', className }: {
  /** 찾기 칸 (FindBox를 그리는 지식 · 논문 · 그림 찾기) */
  find?: ReactNode
  /** 왼쪽: 무엇 · 수 */
  title: ReactNode
  titleClass?: string
  /** 표 · 카드 보기 전환 (가운데). 없으면 그리지 않는다 */
  view?: ListView
  onView?(v: ListView): void
  /** 가운데에 보기 전환 대신 두는 것 (공부 주제 목록의 상태 알약, 명세 181) */
  mid?: ReactNode
  /** 오른쪽 */
  children?: ReactNode
  ui?: string
  className?: string
}) {
  return <>
    {find && <div className="page-find">{find}</div>}
    <PaneHead className={cx('bar3 lib-head', className)} ui={ui}>
      <span className={cx('lib-head-left', titleClass)}>{title}</span>
      {view && onView && <Segmented small className="lib-head-mid" role="radiogroup" aria-label={t('보기', 'View')} data-ui="보기 전환">
        <button className={view === 'list' ? 'on' : ''} role="radio" aria-checked={view === 'list'} onClick={() => onView('list')}>{t('표', 'Table')}</button>
        <button className={view === 'cards' ? 'on' : ''} role="radio" aria-checked={view === 'cards'} onClick={() => onView('cards')}>{t('카드', 'Cards')}</button>
      </Segmented>}
      {mid && <div className="lib-head-mid">{mid}</div>}
      <div className="lib-head-right">{children}</div>
    </PaneHead>
  </>
}

type HeadProps = ComponentProps<'div'> & {
  /** 피드백 모드의 부위 이름 (data-ui) */
  ui?: string
}

/**
 * 패널 머리줄 (12/14): 패널 맨 위 한 줄, 높이 --head-h (styles/base.css `.pane-head`).
 * 목록 페이지는 이것을 세 구역으로 채운 PageHead를 쓴다. 왼쪽 · 오른쪽 사이드바 머리줄은 SideTabs.
 */
export function PaneHead({ ui, className, ...rest }: HeadProps) {
  return <div className={cx('pane-head', className)} data-ui={ui} {...rest} />
}

/** 절 머리 (12/14): 한 화면 안의 절 이름(h2)과 그 옆 수 · 행동 (styles/base.css `.sec-head`) */
export function SecHead({ ui, className, ...rest }: HeadProps) {
  return <div className={cx('sec-head', className)} data-ui={ui} {...rest} />
}

/** 머리줄의 이름 붙은 작은 고르기 상자 (「보기」 거르기 · 카드 「정렬」) */
export function HeadPick({ label, ui, children, ...select }: ComponentProps<'select'> & { label: string; ui: string }) {
  return <label className="head-pick" data-ui={ui}>{label}<Select mini {...select}>{children}</Select></label>
}
