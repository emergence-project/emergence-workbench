import { useEffect, useImperativeHandle, useRef, type ComponentProps, type Ref } from 'react'
import { t } from '../i18n'
import { Icon } from '../icons'
import { cx } from './cx'

/**
 * 찾기 칸 (목록 페이지 부품, 12/5): 42px · 움푹한 바탕 · 돋보기 · 바로 가는 키 「/」 (styles/parts/find-box.css).
 * 무엇을 찾고 결과를 어디에 보일지는 쓰는 부품(지식 · 논문 · 그림 찾기)이 정한다. 칸 아래 결과 창은 그 부품의 몫이다.
 * 「/」: 이 칸이 보이는 동안 앱 전체 검색 대신 이 칸으로 온다 (글을 쓰는 중이거나 창이 떠 있으면 그대로 둔다)
 */
export function FindBox({ ref, value, slash = true, className, ...input }: Omit<ComponentProps<'input'>, 'type' | 'value'> & {
  value: string; ref?: Ref<HTMLInputElement>
  /** 「/」로 이 칸에 온다 (견본처럼 화면의 주 찾기 칸이 아니면 끈다) */
  slash?: boolean
}) {
  const own = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => own.current!, [])
  useEffect(() => {
    if (!slash) return
    const on = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el instanceof HTMLElement && (/^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName) || el.isContentEditable)) return
      if (document.querySelector('[role="dialog"]') || !own.current?.offsetParent) return
      e.preventDefault(); e.stopPropagation()
      own.current.focus()
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [slash])
  return (
    <label className={cx('pf-box', className)}>
      <span className="pf-icon" aria-hidden>{Icon.search}</span>
      <input ref={own} type="search" value={value} {...input} />
      {slash && !value && <kbd className="kbd pf-kbd" title={t('「/」를 누르면 이 입력란으로 옵니다', 'Press / to jump here')}>/</kbd>}
    </label>
  )
}
