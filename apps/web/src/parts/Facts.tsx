import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/** 사실 줄: 왼쪽 이름(dt), 오른쪽 값(dd). 흐름의 근거 · 작업 문서의 주장 카드가 같이 쓴다 (styles/parts/facts.css, 명세 107 H2) */
export function Facts({ className, ...p }: ComponentProps<'dl'>) {
  return <dl {...p} className={cx('pb-facts', className)} />
}

/**
 * 주장 미리보기: 주장 하나의 첫 줄(head)과 그 아래 사실 줄. 흐름의 점 미리보기에서 옮겼다 (명세 107 H2).
 * statement를 주면 카드 안의 꼴이다: 테두리 없이 주장 문장을 크게 쓰고 사실 줄을 줄이지 않는다 (작업 문서의 주장 카드).
 */
export function ClaimPeek({ head, statement, className, children, ...p }: Omit<ComponentProps<'div'>, 'children'> & {
  head?: ReactNode; statement?: ReactNode
  /** 사실 줄의 dt · dd */
  children: ReactNode
}) {
  if (statement !== undefined) return <div {...p} className={cx('claim-peek', className)}><div className="claim-text">{statement}</div><Facts>{children}</Facts></div>
  return (
    <div {...p} className={cx('pb-peek', className)}>
      <div className="pb-peek-head">{head}</div>
      <Facts className="pb-peek-facts">{children}</Facts>
    </div>
  )
}

/** 근거 줄 묶음: 한 줄에 근거 하나 (명세 107 H1) */
export function EvidenceList({ className, ...p }: ComponentProps<'ul'>) {
  return <ul {...p} className={cx('ev-list', className)} />
}

/** 근거 줄: 칩 · 사실 · 태그를 한 줄에, 넘치면 다음 줄로 */
export function EvidenceRow({ className, ...p }: ComponentProps<'li'>) {
  return <li {...p} className={cx('ev-row', className)} />
}
