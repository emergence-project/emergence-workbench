import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode, Ref } from 'react'
import { t } from '../i18n'
import { IconButton, TextButton } from './Button'
import { cx } from './cx'
import { MoreMenu } from './MoreMenu'

/**
 * 카드 틀 (12/1 사용자 결정 「카드 통일」): 자리 넷 — 미리보기 칸(여는 카드만) · 상단줄 · 본문줄 · 하단줄. 빈 줄은 그리지 않는다.
 * - 상단줄: 이것은 무엇이고 지금 무엇을 할 수 있나. 늘 한 줄. 왼쪽 차례 점 · 표지 · 상태 태그 하나 · 덧붙임, 오른쪽 주요 행동 둘까지와 끝 자리 ⋯
 * - 본문줄: 무슨 내용인가. 종류(kind)마다 모양이 다르다
 * - 하단줄: 쓴 이 · 시각 · 상태 글 · 딸린 것 ›. 행동 단추는 두지 않는다
 * 값은 tokens.css의 --card-*, 모양은 styles/parts/card.css의 .kcard (디자인 문서 3절 「카드 틀」)
 */
export type CardKind = 'ask' | 'memo' | 'todo' | 'task' | 'permit' | 'plan' | 'suggest' | 'history' | 'claim'

export interface CardLook {
  /** 본문줄의 종류별 값을 고른다 (data-kind) */
  kind?: CardKind
  /** 누르면 열리는 카드: 가리키면 진한 테두리 + 그림자 */
  link?: boolean
  /** 고름 · 펼침: 바탕 --bg-hover */
  on?: boolean
  /** 떠 있는 카드: 그림자 */
  float?: boolean
  /** 접힌 한 줄 */
  line?: boolean
  /** 미리보기 칸을 왼쪽에 (프로젝트 · 사람) */
  pvLeft?: boolean
  /** 넓은 화면: 주요 행동을 아이콘 + 이름으로 */
  wide?: boolean
  className?: string
}

/** 카드 틀의 클래스 이름. article이 아닌 요소(접힌 한 줄의 button)에 틀을 입힐 때 쓴다 */
export function cardClass({ link, on, float, line, pvLeft, wide, className }: CardLook): string {
  return ['kcard', link && 'is-link', on && 'is-on', float && 'is-float', line && 'is-line', pvLeft && 'pv-left', wide && 'is-wide', className].filter(Boolean).join(' ')
}

const filled = (x: ReactNode) => x !== null && x !== undefined && x !== false && x !== ''

export function Card({ kind, link, on, float, line, pvLeft, wide, className, agent, preview, top, bottom, bottomTip, children, ref, ...rest }: CardLook & Omit<HTMLAttributes<HTMLElement>, 'className'> & {
  /** 검토 카드: 테두리를 그 에이전트 색으로 (data-agent) */
  agent?: string
  preview?: ReactNode; top?: ReactNode; bottom?: ReactNode
  /** 하단줄에 마우스를 올리면 보이는 글 (줄여 보인 속성의 전부) */
  bottomTip?: string
  ref?: Ref<HTMLElement>
}) {
  return <article ref={ref} className={cardClass({ link, on, float, line, pvLeft, wide, className })} data-kind={kind} data-agent={agent} {...rest}>
    {filled(preview) && <div className="kcard-pv">{preview}</div>}
    {filled(top) && <div className="kcard-top">{top}</div>}
    {filled(children) && <div className="kcard-body">{children}</div>}
    {filled(bottom) && <div className="kcard-bot" title={bottomTip}>{bottom}</div>}
  </article>
}

/** 상단줄 ① 차례 점: 내 차례만. pale = 확인만(승인 한 번이면 끝남). name = 점의 다른 이름(소개 이력의 「확인 전」) */
export function CardTurn({ pale = false, tip, name: named }: { pale?: boolean; tip?: string; name?: string }) {
  const name = named ?? (pale ? t('확인만', 'Confirm only') : t('내 차례', 'Your turn'))
  return <span className="kcard-turn" data-tip={tip ?? name}><span className={`turn-dot${pale ? ' pale' : ''}`} role="img" aria-label={name} /></span>
}

/** 상단줄 ② 표지: 종류 아이콘 + 이름 */
export function CardLabel({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <span className="kcard-label">{icon && <span className="kcard-ico" aria-hidden>{icon}</span>}<span className="kcard-name">{children}</span></span>
}

/** 상단줄 오른쪽: 주요 행동 둘까지와 끝 자리 하나(⋯ · 별 · ×) */
export function CardActions({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className="kcard-act" {...rest}>{children}</div>
}

/**
 * 넘기기 「‹ 1 / 3 ›」 (11/30 답할 카드 묶음에서 시작, 12/13 질문 카드도 같은 것을 쓴다): 여러 장을 한 자리에서 하나씩 보일 때.
 * 이름(prev · next)은 무엇을 넘기는지 쓴다 (앞 카드 · 앞 질문)
 */
export function CardPager({ at, count, onMove, prev, next, list, ...rest }: Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & { /** 있으면 「1 / 3」을 눌러 이름과 상태의 목록에서 고른다 (1/1, 병합 편집기의 파일) */ list?: { tip: string; items: { id: string; label: string; note?: string }[] }; at: number; count: number; onMove(i: number): void; prev: string; next: string }) {
  return (
    <span className="kcard-pager" {...rest}>
      <IconButton sm aria-label={prev} disabled={at === 0} onClick={() => onMove(at - 1)}>‹</IconButton>
      {list ? <MoreMenu pop ui="넘기기 목록" menuUi="넘기기 목록 항목" tip={`${list.tip} ${at + 1} / ${count}`} chip={{ label: <span className="mono">{at + 1} / {count}</span>, className: 'small' }}
        items={list.items.map((x, i) => ({ id: x.id, label: x.label, note: x.note, radio: { group: list.tip }, checked: i === at, onClick: () => onMove(i) }))} />
        : <span className="mono">{at + 1} / {count}</span>}
      <IconButton sm aria-label={next} disabled={at === count - 1} onClick={() => onMove(at + 1)}>›</IconButton>
    </span>
  )
}

/**
 * 주요 행동 단추 (하면 내 차례가 끝나는 것: 답하기 · 끝내기 · 의견 보내기 · 승인). 채우지 않은 모양만.
 * 좁은 카드는 아이콘만(이름은 툴팁), 넓은 카드(.is-wide)는 아이콘 + 이름
 */
export function CardAct({ icon, label, tip, className, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: ReactNode; label: string; tip?: string }) {
  return <IconButton type="button" sm className={cx('kcard-do', className)} data-tip={tip ?? label} aria-label={label} {...rest}>{icon}<span className="kcard-do-name">{label}</span></IconButton>
}

/** 본문줄의 딸린 답: 글 바로 밑 「ㄴ」자 선. 줄 하나가 여러 부품이면 .kcard-thread-row로 감싼다 */
export function CardThread({ children, className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('kcard-thread', className)} {...rest}>{children}</div>
}

/**
 * 상단줄 ② 표지 자리의 제목 (이력 카드: 바뀐 것의 제목). 접힌 카드는 한 줄로 넘치면 말줄임, 전문은 툴팁.
 * full: 펼친 카드(「전후 보기 ›」)는 제목 전문을 여러 줄로 (12/1 사용자 결정)
 */
export function CardTitle({ children, full }: { children: string; full?: boolean }) {
  return full ? <span className="kcard-title is-full">{children}</span> : <span className="kcard-title" title={children}>{children}</span>
}

/** 하단줄 맨 끝의 번호 하나 (이력 카드, 12/1 「번호는 하나만」): PR이 있으면 #PR, 없으면 커밋 일곱 자. 다른 번호는 툴팁 */
export function CardNum({ children, tip, href }: { children: string; tip?: string; href?: string }) {
  return href
    ? <TextButton className="kcard-num" href={href} title={tip} onClick={(e) => e.stopPropagation()}>{children}</TextButton>
    : <span className="kcard-num" title={tip}>{children}</span>
}
