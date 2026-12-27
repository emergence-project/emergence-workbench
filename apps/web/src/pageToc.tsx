/* 가운데 화면의 제목 목차 (11/30 사용자 결정 「모든 왼쪽 사이드바에 목록 · 목차 두 버튼, 목차 = 가운데 화면의 제목들」 · 「설정의 절 제목을 목차로」):
 * 화면마다 목차를 따로 만들지 않는다. 프로젝트 밖 화면(설정 · 그림 · 네트워킹 · 지식 · 논문 …)은 본문의 제목을 이 한 곳이 읽어 왼쪽 사이드바 목차 보기에 알린다(noteScreen의 publishPageToc).
 * 노트 · 연 논문 · 소개처럼 자기 목차를 알리는 화면(publishToc)이 있으면 그것이 앞선다. 본문에 제목이 둘보다 적으면 목차 단추가 흐리다(SectionToc.tsx) */
import { useEffect, useRef } from 'react'
import { publishPageToc } from './noteScreen'

/**
 * 목차에 쓸 제목 글자. KaTeX는 수식을 MathML(TeX 원문 포함)과 HTML 두 벌로 그려 textContent가 "nnn", "ctotc_\text{tot}ctot"처럼 겹친다:
 * 화면에 보이는 HTML 쪽만 쓰고, KaTeX가 넣는 폭 없는 빈칸은 뺀다
 */
export function headingTitle(h: Element, drop?: string): string {
  const c = h.cloneNode(true) as Element
  // .rv-foreign: 수정 검토가 제목 안에 끼워 보인 글 (diffWeave.ts)
  c.querySelectorAll(['.katex-mathml', '.rv-foreign', ...(drop ? [drop] : [])].join(', ')).forEach((m) => m.remove())
  return (c.textContent ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim()
}

/** 목차에 드는 제목: 본문의 h2와 설정 절의 소제목(.set-h3), 그 밖은 data-toc를 단 요소(값 "3"이면 들여 쓰고, data-toc-title이 있으면 그것이 이름).
 *  data-toc-lead를 단 목록에서는 글 맨 앞이 굵은 글(<b>)인 항목의 그 굵은 글이 항목 이름이다(소개 절의 「정의 — …」, 12/2). 안쪽 목록의 항목은 들여 쓴다.
 *  오른쪽 사이드바 · 메뉴 · 창 · 대화 줄(role=log) · data-toc-off 안은 뺀다 */
const LEAD = '[data-toc-lead] li > b:first-child'
const HEADS = `h2, h3.set-h3, [data-toc], ${LEAD}`
const SKIP = 'aside, dialog, [role="dialog"], [role="log"], .menu, [data-toc-off]'
/** 제목 옆에 붙은 수 · 덧붙임 글 · 태그 · 점은 목차 이름에서 뺀다 (「통계 5개」 → 「통계」) */
const EXTRA = '.count, .kh-h-n, .muted, .tag, .rail-count, .turn-dot, [data-toc-skip]'
/** 항목 이름은 항목 글의 맨 앞일 때만 (글 중간의 굵은 말은 아님) */
const isLead = (h: HTMLElement) => h.matches(LEAD)
const leadOk = (h: HTMLElement) => !isLead(h) || h.parentElement?.firstChild === h
const levelOf = (h: HTMLElement) => isLead(h) ? (h.parentElement?.parentElement?.closest('[data-toc-lead] li') ? 3 : 2)
  : (h.dataset.toc === '3' || (h.tagName === 'H3' && h.dataset.toc !== '2') ? 3 : 2)
/** 이름은 data-toc-title이 있으면 그것. 항목 이름 끝의 마침표 · 쌍점(「나누는 까닭.」)은 뺀다 */
const titleOf = (h: HTMLElement) => h.dataset.tocTitle ?? (isLead(h) ? headingTitle(h, EXTRA).replace(/\s*[.:：]$/, '') : headingTitle(h, EXTRA))

/** el을 실제로 스크롤하는 칸 (root까지). 배치에 따라 스크롤하는 칸이 바뀌므로(개념노트의 정보 칸 등) 잴 때마다 찾는다. 넘치지 않으면 null */
export function scrollParent(el: HTMLElement, root: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

/**
 * 프로젝트 밖 화면의 본문(바로 앞 형제 요소) 제목을 읽어 목차로 알린다. App.tsx가 그 화면 바로 뒤에 한 번 둔다.
 * 본문이 바뀌면(늦게 받은 자료, 다른 쪽) 다시 읽고, 스크롤을 따라 지금 절을 고른다. 누르면 그 제목으로 스크롤한다
 */
export function PageHeadingToc() {
  const mark = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const here = mark.current
    const box = here?.parentElement
    if (!here || !box) return
    let root: Element | null = null
    let heads: HTMLElement[] = []
    let frame = 0
    const jump = (i: number) => heads[i]?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    const scan = () => {
      frame = 0
      const prev = here.previousElementSibling
      const next = prev && !prev.matches('aside, nav') ? prev : null
      if (next !== root) { inner.disconnect(); root = next; if (root) inner.observe(root, { childList: true, subtree: true, characterData: true }) }
      heads = root ? [...root.querySelectorAll<HTMLElement>(HEADS)].filter((h) => !h.closest(SKIP) && leadOk(h) && h.getClientRects().length > 0 && titleOf(h)) : []
      if (!heads.length) { publishPageToc(null); return }
      let current = 0
      heads.forEach((h, i) => {
        const sp = scrollParent(h, root!)
        const top = sp ? sp.getBoundingClientRect().top : 0
        if (h.getBoundingClientRect().top <= top + 24) current = i
        if (sp && i === heads.length - 1 && sp.scrollTop > 0 && sp.scrollTop + sp.clientHeight >= sp.scrollHeight - 4) current = i
      })
      publishPageToc({ owner: 'page', sections: heads.map((h) => ({ title: titleOf(h), level: levelOf(h) })), current, jump })
    }
    const later = () => { if (!frame) frame = requestAnimationFrame(scan) }
    const inner = new MutationObserver(later)
    const outer = new MutationObserver(later)
    outer.observe(box, { childList: true })
    box.addEventListener('scroll', later, { capture: true, passive: true })
    window.addEventListener('resize', later)
    scan()
    return () => {
      cancelAnimationFrame(frame); inner.disconnect(); outer.disconnect()
      box.removeEventListener('scroll', later, { capture: true })
      window.removeEventListener('resize', later)
      publishPageToc(null)
    }
  }, [])
  return <span ref={mark} hidden />
}
