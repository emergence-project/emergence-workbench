import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { citeKeys } from './citeKeys'
import { pickCite, useCitePick, useCitesSlot, useCiteCountOwner, useVisibleCites, setVisibleCites } from './noteScreen'
import { Segmented } from './parts/Segmented'
import { TextButton } from './parts/Button'
import { store } from './store'
import { t } from './i18n'

/**
 * 정보 칸의 「인용한 논문」 보기 (명세 70 정보 패널, 12/12 시안 2판 「오른쪽 단추로」): 개념노트와 프로젝트 Markdown 노트가 함께 쓴다.
 * 논문 하나는 한 줄 「[n] 저자 연도 · 제목」과 오른쪽 「n줄」. 고른 줄만 펼쳐 행동(detail)과 「인용한 줄」을 보인다.
 * 열 편이 넘으면 찾기 칸, 둘 이상이면 순서(본문 순서 · 저자 · 연도)를 둔다. 본문에 지금 보이는 부분에서 인용한 논문에는 파란 점.
 * 목록은 노트 본문이 정보 칸의 자리(useCitesSlot)에 그린다(NoteCitesPortal): 본문의 글과 bib을 가진 쪽이 그린다.
 * 원고(.tex) 화면은 그대로 본문 아래 붙박이 칸(Materials.tsx의 CitedPapers)을 쓴다.
 */
export interface CiteItem {
  key: string
  /** 본문 순서의 번호 [n] */
  num: number
  /** 「Kim 2021」: bib에 없으면 키 */
  label: string
  title?: string
  /** 저자 순서로 늘어놓을 때 (첫 저자의 성) */
  sortAuthor?: string
  year?: string
}

type Order = 'body' | 'author' | 'year'
const ORDER_KEY = 'rw-cite-order'
const isOrder = (v: string): v is Order => v === 'body' || v === 'author' || v === 'year'
/** 찾기 칸을 두는 편 수 */
const FIND_FROM = 10

export function NoteCites({ items, lines, detail, onLine, unsorted = [] }: {
  items: CiteItem[]
  /** 그 키를 인용한 본문 줄 번호 (1부터) */
  lines(key: string): number[]
  /** 펼친 줄의 행동 · 서지 */
  detail(key: string): ReactNode
  /** 「인용한 줄」의 i번째를 누르면 본문의 그 인용으로 */
  onLine?(key: string, i: number): void
  /** bib 키로 아직 바꾸지 못한 출처 글 (개념노트) */
  unsorted?: string[]
}) {
  const [query, setQuery] = useState('')
  const [order, setOrderState] = useState<Order>(() => { const v = store.get<string>(ORDER_KEY, 'body'); return isOrder(v) ? v : 'body' })
  const setOrder = (v: Order) => { setOrderState(v); store.set(ORDER_KEY, v) }
  const pick = useCitePick()
  const [own, setOwn] = useState<string | null>(null)
  // 본문의 [n]을 누르면 그 논문을 고른다. 목록에서 다시 고르면 그것이 앞선다
  useEffect(() => { if (pick) setOwn(pick.key) }, [pick])
  const cur = own && items.some((x) => x.key === own) ? own : null
  const visible = new Set(useVisibleCites().split(' ').filter(Boolean))
  const list = useRef<HTMLUListElement>(null)
  // 고른 줄이 보이게 내리고 잠깐 표시한다 ([n]을 눌러 왔을 때)
  useEffect(() => {
    if (!pick) return
    const row = list.current?.querySelector<HTMLElement>(`[data-ui-item="${CSS.escape(pick.key)}"]`)
    row?.scrollIntoView({ block: 'nearest' })
    row?.classList.remove('flash'); void row?.offsetWidth; row?.classList.add('flash')
  }, [pick])
  const q = query.trim().toLowerCase()
  const shown = useMemo(() => {
    const hit = q ? items.filter((x) => [x.label, x.title, x.key, x.year].some((s) => s?.toLowerCase().includes(q))) : items
    const by = order === 'author' ? (a: CiteItem, b: CiteItem) => (a.sortAuthor ?? a.label).localeCompare(b.sortAuthor ?? b.label) || a.num - b.num
      : order === 'year' ? (a: CiteItem, b: CiteItem) => (a.year ?? '9999').localeCompare(b.year ?? '9999') || a.num - b.num
      : (a: CiteItem, b: CiteItem) => a.num - b.num
    return [...hit].sort(by)
  }, [items, q, order])
  if (!items.length && !unsorted.length) return <p className="muted nc-empty">{t('이 노트가 인용한 논문이 없습니다. 본문에 [@인용 키]를 적으면 여기에 모입니다', 'This note cites no papers yet. Write [@citation key] in the text and they gather here')}</p>
  return (
    <div className="nc" data-ui="인용한 논문 목록">
      {(items.length > FIND_FROM || items.length > 1) && <div className="nc-tools">
        {items.length > FIND_FROM && <input className="nc-find" type="search" data-ui="인용 찾기" value={query} placeholder={t('저자 · 연도 · 제목 · 키로 찾기', 'Find by author, year, title, or key')} aria-label={t('인용한 논문 찾기', 'Find cited papers')} onChange={(e) => setQuery(e.target.value)} />}
        {items.length > 1 && <Segmented small role="radiogroup" aria-label={t('순서', 'Order')} data-ui="인용 순서">
          {([['body', t('본문 순서', 'Text order')], ['author', t('저자', 'Author')], ['year', t('연도', 'Year')]] as const).map(([v, label]) =>
            <button key={v} role="radio" aria-checked={order === v} className={order === v ? 'on' : ''} onClick={() => setOrder(v)}>{label}</button>)}
        </Segmented>}
      </div>}
      {q && !shown.length && <p className="muted nc-empty">{t('찾는 논문이 없습니다', 'No matching papers')}</p>}
      <ul ref={list} className="nc-list" role="listbox" aria-label={t('인용한 논문', 'Cited papers')}>
        {shown.map((x) => {
          const on = cur === x.key
          const ls = lines(x.key)
          return (
            <li key={x.key} className={`nc-item${on ? ' on' : ''}`} data-ui="인용 논문" data-ui-item={x.key}>
              <button className="nc-row" role="option" aria-selected={on} aria-expanded={on} onClick={() => { setOwn(on ? null : x.key); if (on) pickCite(null) }}>
                <span className="nc-num">[{x.num}]</span>
                <span className="nc-label">{x.label}{x.title && <span className="nc-title"> · {x.title}</span>}</span>
                {visible.has(x.key) && <span className="nc-seen" title={t('본문에 지금 보이는 부분에서 인용했습니다', 'Cited in the part of the text now in view')} aria-label={t('지금 보는 곳에서 인용', 'Cited in view')} />}
                {ls.length > 0 && <span className="nc-n">{t(`${ls.length}줄`, `${ls.length} ${ls.length === 1 ? 'line' : 'lines'}`)}</span>}
              </button>
              {on && <div className="nc-detail" data-ui="인용 논문 자세히">
                {detail(x.key)}
                {ls.length > 0 && <div className="nc-lines"><span className="muted">{t('인용한 줄', 'Cited on lines')}</span>
                  {ls.map((n, i) => onLine ? <TextButton key={n} onClick={() => onLine(x.key, i)}>{t(`${n}줄`, String(n))}</TextButton> : <span key={n} className="muted">{t(`${n}줄`, String(n))}</span>)}
                </div>}
              </div>}
            </li>
          )
        })}
      </ul>
      {unsorted.length > 0 && <details className="nc-unsorted" data-ui="bib 키로 바꾸지 못한 출처">
        <summary className="muted">{t('bib 키로 아직 바꾸지 못한 출처', 'Sources not yet turned into bib keys')} {unsorted.length}</summary>
        <ul>{unsorted.map((s, i) => <li key={i}>{s}</li>)}</ul>
      </details>}
    </div>
  )
}

/** 그 키를 인용한 줄 번호 (1부터, text 안에서) */
export function citeLines(text: string, key: string): number[] {
  return text.split('\n').flatMap((l, i) => (citeKeys(l).includes(key) ? [i + 1] : []))
}

/**
 * 노트 본문이 인용 목록을 정보 칸의 「인용한 논문」 자리에 그린다. active(지금 칸에서 보이는 노트)일 때만 그리고 인용 수를 알린다
 */
export function NoteCitesPortal({ active, count, children }: { active: boolean; count: number; children: ReactNode }) {
  const slot = useCitesSlot()
  useCiteCountOwner(active ? count : null)
  return active && slot ? createPortal(children, slot) : null
}

/** 본문의 인용 표시 (.ob-cite). data-keys는 빈칸으로 나눈 키 */
const citeEls = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.ob-cite')]
const keysOf = (el: HTMLElement) => (el.getAttribute('data-keys') ?? '').split(' ').filter(Boolean)

/** 본문에서 그 키의 i번째 인용으로 내려 잠깐 표시한다 */
export function revealCite(root: HTMLElement | null, key: string, i: number) {
  const el = root && citeEls(root).filter((x) => keysOf(x).includes(key))[i]
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash')
}

/**
 * 본문 화면에 지금 보이는 인용 키를 알린다 (인용 목록의 파란 점). active일 때만, 본문이 다시 그려지면 다시 센다
 */
export function useCitesInView(scroller: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const root = scroller.current
    if (!active || !root || typeof IntersectionObserver === 'undefined') return
    const seen = new Set<HTMLElement>()
    const publish = () => setVisibleCites([...seen].flatMap(keysOf))
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (!(e.target instanceof HTMLElement)) continue; if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target) }
      publish()
    }, { root })
    const watch = () => { io.disconnect(); seen.clear(); citeEls(root).forEach((el) => io.observe(el)); publish() }
    watch()
    // 본문은 나중에 그려지거나(수식 · 그림) 다시 그려진다
    let timer: number | undefined
    const mo = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(watch, 150) })
    mo.observe(root, { childList: true, subtree: true })
    return () => { io.disconnect(); mo.disconnect(); window.clearTimeout(timer); setVisibleCites([]) }
  }, [scroller, active])
}
