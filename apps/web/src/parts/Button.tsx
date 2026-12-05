import type { ComponentProps } from 'react'
import { cx } from './cx'

/**
 * 버튼 셋 (디자인 문서 3절 「부품」, 견본은 소개 › 화면 기준 › 부품 견본). 모양은 styles/base.css · styles/parts/button.css.
 * `href`를 주면 같은 모양의 링크(<a>)가 된다. 툴팁은 data-tip, 화면마다의 자리(여백 · 줄지 않게)는 className으로 준다.
 */
type AsButton = ComponentProps<'button'> & { href?: undefined }
type AsLink = ComponentProps<'a'> & { href: string }
type Pressable = AsButton | AsLink

function Press({ look, ...p }: Pressable & { look: string }) {
  const className = cx(look, p.className)
  return p.href === undefined ? <button {...p} className={className} /> : <a {...p} className={className} />
}

type ButtonLook = {
  /** 화면에서 가장 중요한 행동 하나 */
  primary?: boolean
  /** 테두리 없이 (가벼운 행동) */
  ghost?: boolean
  /** 지우기 · 제거: 되돌리기 어려운 일에만 */
  danger?: boolean
  /** 작은 줄 · 좁은 칸 */
  sm?: boolean
  /** 열림 · 고름 */
  on?: boolean
}

/** 테두리 버튼. 화면의 가장 중요한 행동 하나만 primary */
export function Button({ primary, ghost, danger, sm, on, ...p }: Pressable & ButtonLook) {
  return <Press {...p} look={cx('btn', sm && 'sm', primary && 'primary', ghost && 'ghost', danger && 'danger', on && 'on')} />
}

/** 아이콘만 있는 버튼 (28px, sm은 22px). 이름은 aria-label과 data-tip으로 */
export function IconButton({ sm, on, ...p }: Pressable & { sm?: boolean; on?: boolean }) {
  return <Press {...p} look={cx('icon-btn', sm && 'sm', on && 'on')} />
}

type TextLook = {
  /** 작은 글자 (카드 아래 · 머리줄의 작은 행동) */
  sm?: boolean
  /** 옅게: 덜 중요한 행동 (펼치기 · 더 보기) */
  muted?: boolean
  /** 진하게: 이름 자체가 링크인 곳 */
  strong?: boolean
  /** 주변 글자의 크기 · 굵기 · 색을 그대로 (제목 · 정렬 기준) */
  inherit?: boolean
  /** 열림 · 고름 */
  on?: boolean
}

/** 글 사이의 가벼운 행동 · 이동. 무채색, 가리키면 밑줄. 크기는 주변 글자를 따른다 */
export function TextButton({ sm, muted, strong, inherit, on, ...p }: Pressable & TextLook) {
  return <Press {...p} look={cx('a', sm && 'sm', muted && 'muted', strong && 'strong', inherit && 'inherit', on && 'on')} />
}
