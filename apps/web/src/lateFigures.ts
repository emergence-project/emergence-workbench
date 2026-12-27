import { useLayoutEffect, type RefObject } from 'react'
import { FIGURES_CHANGED } from './figureEmbed'
import { t } from './i18n'

const GONE = 'md-img-gone'

/** 그림 자리에 적을 말. none = 파일이 없다(404), 아니면 다른 까닭으로 읽지 못했다 */
export const figureGap = (name: string, none: boolean): string => (none
  ? t(`그림 파일이 아직 없음 · ${name}\n다른 컴퓨터에서 넣은 그림은 동기화로 받으면 자동으로 보입니다`, `No figure file yet · ${name}\nA figure added on another computer appears once it is synced`)
  : t(`그림을 불러오지 못함 · ${name}`, `Could not load the figure · ${name}`))

const noFile = async (src: string): Promise<boolean> => {
  if (new URL(src, location.href).origin !== location.origin) return false
  try { return (await fetch(src)).status === 404 } catch { return false }
}

/**
 * 노트 본문에서 읽지 못한 그림: 깨진 아이콘 대신 까닭을 적고, 그림 파일이 바뀌면(FIGURES_CHANGED) 다시 읽는다.
 * 다른 컴퓨터에서 넣은 그림은 노트를 연 뒤에 올 수 있는데, 브라우저는 실패한 <img>를 다시 읽지 않는다 (피드백 12/27 19:04).
 * 까닭은 CSS로 그린다(data-text): 본문의 글이 늘면 고른 글의 기록 자리가 어긋난다.
 */
export function useLateFigures(ref: RefObject<HTMLElement | null>, html: string): void {
  // 그림의 error는 이 뒤에 오므로 놓치지 않게 layout effect에서 건다
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const gapOf = (img: Element) => { const n = img.nextElementSibling; return n instanceof HTMLElement && n.classList.contains('md-fig-gap') ? n : null }
    const onError = (e: Event) => {
      const img = e.target
      if (!(img instanceof HTMLImageElement)) return
      const name = img.alt || t('이름 없음', 'unnamed')
      const say = (none: boolean) => {
        const text = figureGap(name, none)
        const gap = gapOf(img) ?? Object.assign(document.createElement('span'), { className: 'md-fig-missing md-fig-gap' })
        gap.dataset.text = text
        gap.setAttribute('role', 'img')
        gap.setAttribute('aria-label', text)
        if (!gap.isConnected) img.after(gap)
      }
      img.classList.add(GONE)
      if (!gapOf(img)) say(false)
      void noFile(img.src).then((none) => { if (img.isConnected && img.classList.contains(GONE)) say(none) })
    }
    const onLoad = (e: Event) => {
      if (!(e.target instanceof HTMLImageElement) || !e.target.classList.contains(GONE)) return
      e.target.classList.remove(GONE)
      gapOf(e.target)?.remove()
    }
    const again = () => { for (const img of root.querySelectorAll<HTMLImageElement>(`img.${GONE}`)) img.src = img.getAttribute('src')! }
    root.addEventListener('error', onError, true)
    root.addEventListener('load', onLoad, true)
    window.addEventListener(FIGURES_CHANGED, again)
    return () => {
      root.removeEventListener('error', onError, true)
      root.removeEventListener('load', onLoad, true)
      window.removeEventListener(FIGURES_CHANGED, again)
    }
  }, [ref, html])
}
