import { createContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Attach } from './api'
import { AutosaveContext, AutosaveGroup } from './autosave'
import { Icon } from './icons'
import { FigureUrlPreview } from './FigurePreview'
import { t } from './i18n'
import { pageView } from './markPage'
import { PickList, PickTitle, ringOf, usePinnedList } from './GalleryPicker'
import { usePhoneBack } from './phoneBack'
import { useStackedGallery } from './phoneLayout'
import { GalleryResize, useGallerySide } from './sideWidth'
import { store } from './store'
import { cx } from './parts/cx'
import { HeadBarAt, useHeadBar } from './parts/HeadBar'
import { PillBar, type PillComment } from './parts/PillBar'
import { Segmented } from './parts/Segmented'
import { stepZoom, ZOOM_MAX, ZOOM_MIN } from './viewZoom'
import { IconButton, TextButton } from './parts/Button'

/**
 * fit: 작은 그림(노트의 svg 등)도 창 폭에 맞춰 키운다. pdf: 첫 쪽을 그린다. figure: 그림 라이브러리의 그림이면 그 id ("작업물 화면에서 열기"를 보인다).
 * html: 같은 시안의 html 주소. 있으면 그림 대신 html만 칸 안에 띄운다
 * (11/23 피드백 "왜 두 개를 구분해야 해?": 그림은 그 html을 찍은 한 장이라 「html · 그림」 바꿔 보기를 없앴다).
 * 새 창은 작은 그림 아래 「html 새 창에서 열기 ↗」로만 연다: 칸 안에서 html을 그대로 누를 수 있어 크게 본 창에는 두지 않는다 (11/23 피드백).
 * tab: 위 줄의 짧은 이름(전 · 후). 하나라도 있으면 이름 대신 고르는 줄을 보인다
 * pick: 시안 목록의 한 줄(제목 · 파일 이름 · 붙인 시각, old = 같은 이름의 앞 판, note = 글의 목록(texts)에서 이름 아래에 적을 상태). 하나라도 있으면 고르는 줄 대신 제목과 목록을 보인다 (GalleryPicker.tsx)
 */
export interface GalleryPicture { pick?: { title: string; file: string; at?: string; old?: true; note?: string }; src: string; /** 그림 대신 그릴 본문 (조립한 카드의 한 장, AgentScreenCard.tsx) */ body?: ReactNode; label: string; alt: string; /** 이름 자리에 둘 태그링크 (병합 편집기의 파일) */ chip?: ReactNode; pdf?: boolean; figure?: string; fit?: boolean; html?: string; tab?: string; /** 에이전트가 읽을 경로 (그림 + 대화, PictureChat) */ path?: string; /** 대화에서 연 것이 있는 프로젝트 (chatOpen.tsx) */ rid?: string; /** 작업물이면 그 id */ output?: string; /** 그림 · PDF가 아닌 저장소 파일 */ file?: true; /** 댓글로 고른 영역을 자른 그림: 보기만 한다 (원본이 아니라 자리를 고르거나 붙일 수 없다) */ crop?: true }

/** 창을 닫거나 다른 것으로 바꾸기 전에: 본문에 저장하지 않은 수정이 있으면 먼저 묻고, 그만두면 go를 부르지 않는다 */
export function leaveEdits(edits: AutosaveGroup, go: () => void): void {
  if (!edits.pending) go()
  else void edits.prepareClose().then((ok) => { if (ok) go() })
}

/** 오른쪽 칸(foot)을 접을 수 있게 할 때: count는 접은 띠에 적을 글 수. 접은 뒤 늘면 띠에 점이 붙는다. shut = 접은 채로 열고 기억하지 않는다 (본문을 덮는 폰의 병합 편집기) */
export interface GalleryFold { count: number; shut?: boolean }

/** 본문의 결정 단추를 둘 자리: 오른쪽 칸의 맨 아래(대화 입력란 밑). 접었거나 대화가 아래로 가는 좁은 창이면 null이라 본문 아래에 둔다 (MergeView.tsx) */
export const GalleryActContext = createContext<HTMLElement | null>(null)
/** 본문이 지금 보는 곳을 옆 대화의 입력란에 붙인다. 없으면(undefined) 파일이 붙는다 */
export const GalleryHoldContext = createContext<((a: Attach | undefined) => void) | null>(null)

const FOLD_KEY = 'rw-gallery-folded'
/** 옛 '1'/'0'(수로 읽힘)과 새 참거짓을 다 읽는다 */
export const foldedAtStart = () => store.get(FOLD_KEY, false, (v) => v === true || v === 1)

/**
 * 그림 크게 보기 (10/13 피드백 "갤러리처럼 넘겨 보기"): 누른 그림 하나를 화면 위에 크게 띄우고,
 * 양옆 화살표 · ← → 키로 넘기고, Esc · × · 바깥 누르기로 닫는다. 위에 "전 1/2"처럼 지금 그림을 적는다.
 * 노트의 그림도 같은 창으로 띄운다(10/15 B′): 라이브러리 그림이면 머리에 "작업물 화면에서 열기".
 */
/** foot: 지금 그림 오른쪽에 둘 것 (피드백 전후 그림 · 시안의 대화와 답 칸, FeedbackViewer.tsx · 대화 시안의 지시 칸, Mockups.tsx).
 * 11/23 피드백 "논의는 오른쪽에 그림은 왼쪽": 아래에 두면 큰 그림이 글칸을 덮었다.
 * fold가 있으면 위 줄 단추로 그 칸을 접어 그림을 넓게 본다 (11/23 피드백 "대화영역을 접을 수도"): 접으면 오른쪽 끝에 말풍선과 글 수만 남고, 접은 상태는 기억한다 */
/** 위 줄 안에 알약 막대가 있다 (명세 122, 12/28부터 그림 위에서 위 줄로: parts/HeadBar.tsx): 확대/축소는 늘, 「댓글」(comment)은 받는 곳이 있을 때만.
 * 오른쪽 칸(foot)이 있으면 위 줄도 둘로 나뉜다 (12/23): 그림 쪽(이름 · tools)과 대화 쪽(「대화」 · 접기 · 닫기). 위 줄 아래와 두 칸 사이에 경계선이 있다.
 * layer: 그림 위에 겹칠 것 (댓글의 자리, PictureChat). tools: 위 줄 닫기 앞에 둘 단추 (대화 속 파일의 「파일 탭에서 열기」).
 * pager: 넘기는 것의 이름 (「파일」). 주면 양옆 화살표와 ← → 대신 위 줄의 「파일 ‹ 1 / 3 ›」으로 넘기고, 「1 / 3」을 누르면 이름의 목록에서 고른다: 본문이 글이라 화살표가 글을 가리고 ← →는 글 안에서 쓴다. 하나면 보이지 않는다.
 * texts: 넘기는 것이 그림이 아니라 글일 때 그 목록의 이름 (「충돌한 파일」, 병합 편집기). 본문이 글이라 화살표가 글을 가리고 ← →는 글 안에서 쓰므로, 양옆 화살표 대신 제목 옆의 ‹ ›로 넘긴다.
 * own: 그림이 아닌 본문 (작업물 · 파일, ChatItemBody.tsx). 막대까지 스스로 그리고 스스로 스크롤한다. 저장하지 않은 수정은 AutosaveContext에 알려, 닫거나 넘길 때 묻는다 */
export function PictureGallery({ pictures, start, onClose, onOpenFigure, foot, footTools, fold, layer, tools, comment, own, onShow, texts, edits: given }: { texts?: string; pictures: GalleryPicture[]; start: number; onClose(): void; onOpenFigure?(id: string): void; foot?(p: GalleryPicture): ReactNode; /** 위 줄의 대화 쪽 단추 (대화의 도구, PictureChat) */ footTools?: ReactNode; fold?: GalleryFold; layer?(p: GalleryPicture): ReactNode; own?(p: GalleryPicture): ReactNode | undefined; /** 보이는 것이 바뀔 때 */ onShow?(p: GalleryPicture): void; tools?(p: GalleryPicture): ReactNode; comment?: PillComment; /** 창 밖에서도 그림을 바꾸는 곳이 함께 볼 수정 (PictureTalk) */ edits?: AutosaveGroup }) {
  const [mineOnly] = useState(() => new AutosaveGroup()), edits = given ?? mineOnly
  const close = () => leaveEdits(edits, onClose)
  usePhoneBack(close)
  const [kept, setAt] = useState(start)
  const [folded, setFoldedState] = useState(() => !!fold && (fold.shut || foldedAtStart()))
  // 접을 때의 글 수: 그 뒤 새 글이 오면 띠에 점
  const seen = useRef(fold?.count ?? 0)
  const setFolded = (v: boolean) => {
    setFoldedState(v)
    seen.current = fold?.count ?? 0
    if (!fold?.shut) store.set(FOLD_KEY, v) // 저장 못 해도 이번에는 접힌다
  }
  const n = pictures.length
  // 그림 수가 줄면(시안을 뺌 · 처리가 바뀜) 마지막 그림으로, 하나도 없으면 닫는다 (11/26: 전에는 없는 그림에 머물러 창이 보이지 않는 채 열려 있었다)
  const at = Math.min(kept, n - 1)
  useEffect(() => { if (!n) onClose() }, [n, onClose])
  const step = (d: number) => leaveEdits(edits, () => setAt((k) => {
    const cur = Math.min(k, n - 1), ring = ringOf(pictures, cur)
    return ring[(ring.indexOf(cur) + d + ring.length) % ring.length] ?? cur
  }))
  const pick = (k: number) => leaveEdits(edits, () => setAt(k))
  const picks = pictures.some((x) => x.pick), stacked = useStackedGallery()
  const [pinnedList, setPinned] = usePinnedList()
  const pinned = picks && pinnedList && !stacked
  const list = { pictures, at, onPick: pick, pinned, onPin: stacked ? undefined : setPinned, texts }
  const paged = !texts && ringOf(pictures, at).length > 1
  const side = useGallerySide(), box = useRef<HTMLDivElement>(null), [act, setAct] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // 창 안 입력란이 이미 쓴 키 (Esc로 메뉴 닫기 · 에이전트 멈추기, PictureChat)
      if (e.defaultPrevented) return
      // 옆 대화의 링크가 이 위에 연 창이 있으면 그 창의 키다
      if ([...document.querySelectorAll('.overlay.gallery')].at(-1) !== box.current?.parentElement) return
      // 글칸(foot의 논의 · 본문의 편집기)에 적는 중이면 ← →는 글 안에서 움직인다
      const paging = n > 1 && !texts && !(e.target instanceof HTMLElement && e.target.closest('textarea, input, [contenteditable="true"]'))
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft' && paging) step(-1)
      else if (e.key === 'ArrowRight' && paging) step(1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [pictures, onClose, texts]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = pictures[at]
  const zoom = useMediaZoom(p?.html ?? p?.src ?? '')
  const head = useHeadBar()
  useEffect(() => { if (p) onShow?.(p) }, [p?.src]) // eslint-disable-line react-hooks/exhaustive-deps -- 넘길 때만
  if (!p) return null
  const mine = own?.(p)
  const fresh = folded && !!fold && fold.count > seen.current
  const foldTip = folded ? t('대화 펼치기', 'Show conversation') : t('대화 접기', 'Hide conversation')
  const closeButton = <IconButton type="button" data-tip={t('닫기 (Esc)', 'Close (Esc)')} aria-label={t('닫기', 'Close')} onClick={close}>{Icon.x}</IconButton>
  return (
    <div className="overlay gallery" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div ref={box} className={`gallery-box${foot ? ' with-foot' : ''}${foot && folded ? ' folded' : ''}`} style={side} role="dialog" aria-modal="true" aria-label={p.alt} data-ui="그림 크게 보기">
        <div className={cx('gallery-head', head.className)}>
          {picks ? <PickTitle {...list} steps={texts && <>
            <IconButton type="button" sm data-ui="앞 파일" data-tip={t('앞 파일', 'Previous file')} aria-label={t('앞 파일', 'Previous file')} disabled={at === 0} onClick={() => pick(at - 1)}>‹</IconButton>
            <IconButton type="button" sm data-ui="다음 파일" data-tip={t('다음 파일', 'Next file')} aria-label={t('다음 파일', 'Next file')} disabled={at === n - 1} onClick={() => pick(at + 1)}>›</IconButton>
          </>} /> : pictures.some((x) => x.tab)
            ? (
              <Segmented small className="gallery-tabs" role="tablist" data-ui="크게 보기 고르기" aria-label={t('볼 그림', 'Picture to view')}>
                {pictures.map((x, k) => <button key={x.src} type="button" role="tab" aria-selected={k === at} className={k === at ? 'on' : ''} title={x.alt} onClick={() => pick(k)}>{x.tab ?? x.label}</button>)}
              </Segmented>
            )
            : <span className="gallery-label" data-fit="name" title={p.label}>{p.chip ?? <span className="gallery-name">{p.label}</span>}{n > 1 && <span className="muted">{at + 1}/{n}</span>}</span>}
          {head.slot(!mine && <PillBar flat comment={comment} zoom={zoom.pill} />)}
          {tools?.(p)}
          {p.figure && onOpenFigure && <TextButton type="button" className="gallery-open" data-ui="작업물 화면에서 열기" onClick={() => onOpenFigure(p.figure!)}>{t('작업물 화면에서 열기', 'Open in Outputs')}</TextButton>}
          {!foot && closeButton}
        </div>
        {foot && (
          <div className="gallery-head gallery-head-side">
            {!folded && <b className="gallery-label">{t('대화', 'Conversation')}</b>}
            {!folded && footTools}
            {fold && <IconButton type="button" on={!folded} className="gallery-fold" data-ui="크게 보기 대화 접기" aria-pressed={!folded} data-tip={foldTip} aria-label={foldTip} onClick={() => setFolded(!folded)}>{Icon.panelRight}</IconButton>}
            {closeButton}
          </div>
        )}
        <div className={cx('gallery-view', pinned && 'with-list')}>
        {pinned && <PickList {...list} />}
        <div className="gallery-body">
          {paged && <IconButton type="button" className="gallery-nav prev" data-tip={t('이전 (←)', 'Previous (←)')} aria-label={t('이전 그림', 'Previous picture')} onClick={() => step(-1)}>{Icon.back}</IconButton>}
          {mine ? <div className={`gallery-own${paged ? ' paged' : ''}`} data-ui="크게 보기 본문"><AutosaveContext.Provider value={edits}><HeadBarAt value={head.at}><GalleryActContext.Provider value={act}>{mine}</GalleryActContext.Provider></HeadBarAt></AutosaveContext.Provider></div> : <div ref={zoom.scroll} className={`gallery-scroll${zoom.style ? ' gallery-zoomed' : ''}`}>
            <div ref={zoom.media} className={`gallery-media${p.html || p.pdf || p.fit ? ' wide' : ''}`} style={zoom.style}>{media(p, zoom.z)}{layer?.(p)}</div>
          </div>}
          {paged && <IconButton type="button" className="gallery-nav next" data-tip={t('다음 (→)', 'Next (→)')} aria-label={t('다음 그림', 'Next picture')} onClick={() => step(1)}>{Icon.forward}</IconButton>}
        </div>
        </div>
        {foot && (folded
          ? (
            <button type="button" className="gallery-rail" data-ui="접은 대화" aria-label={`${t('대화 펼치기', 'Show conversation')} · ${fold?.count ?? 0}`} title={t('대화 펼치기', 'Show conversation')} onClick={() => setFolded(false)}>
              {Icon.comment}<span>{fold?.count ?? 0}</span>{fresh && <i className="gallery-rail-dot" aria-label={t('새 글', 'New')} />}
            </button>
          )
          : <div className="gallery-foot">{foot(p)}{!stacked && <div ref={setAct} className="gallery-act" />}</div>)}
        {foot && !folded && !stacked && <GalleryResize />}
      </div>
    </div>
  )
}

/**
 * 크게 본 것의 확대: 100%는 창에 맞춘 크기다. 처음 키울 때 그 크기를 재어 두고 그 배수로 그린다. 다른 그림으로 넘기면 100%로 돌아온다.
 * 키우면 보던 가운데를 그대로 가운데에 둔다
 */
function useMediaZoom(key: string) {
  const [size, setSize] = useState({ key, z: 1, w: 0, h: 0 })
  const scroll = useRef<HTMLDivElement>(null), media = useRef<HTMLDivElement>(null)
  const center = useRef({ x: 0.5, y: 0.5 })
  const now = size.key === key && size.w ? size : { key, z: 1, w: 0, h: 0 }
  const to = (z: number) => {
    const el = scroll.current, box = media.current
    if (!el || !box) return
    if (now.w) center.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight }
    else center.current = { x: 0.5, y: 0.5 }
    setSize({ key, z, ...(now.w ? { w: now.w, h: now.h } : fitted(box)) })
  }
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el || !now.w) return
    el.scrollLeft = center.current.x * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = center.current.y * el.scrollHeight - el.clientHeight / 2
  }, [now.z, now.w])
  const style: CSSProperties | undefined = now.w && now.z !== 1 ? { width: now.w * now.z, height: now.h * now.z } : undefined
  return {
    scroll, media, z: now.z, style,
    pill: {
      label: `${Math.round(now.z * 100)}%`, canOut: now.z > ZOOM_MIN, canIn: now.z < ZOOM_MAX, fitTip: t('창에 맞춤', 'Fit window'),
      onStep: (d: 1 | -1) => to(stepZoom(now.z, d)), onFit: () => setSize({ key, z: 1, w: 0, h: 0 }),
    },
  }
}

/** 창에 맞춘 지금 크기. 그림은 칸 안에서 비율대로 줄어 있으니(object-fit) 보이는 크기로 잰다 */
function fitted(box: HTMLElement): { w: number; h: number } {
  const img = box.querySelector('img')
  if (!img?.naturalWidth || !img.naturalHeight) return { w: box.offsetWidth, h: box.offsetHeight }
  const k = Math.min(img.offsetWidth / img.naturalWidth, img.offsetHeight / img.naturalHeight)
  return { w: img.naturalWidth * k, h: img.naturalHeight * k }
}

const media = (p: GalleryPicture, zoom: number) => p.html ? <HtmlFrame key={p.html} src={p.html} still={p.src} title={p.alt} zoom={zoom} />
  : p.pdf ? <FigureUrlPreview key={zoom} url={p.src} pdf name={p.alt} className="gallery-pdf" />
    : <img src={p.src} alt={p.alt} className={p.fit ? 'gallery-fit' : undefined} />

/** 시안 html의 기준 폭: 시안은 1440 화면으로 그리므로, 칸이 더 좁으면 이 폭으로 그린 뒤 칸 폭에 맞춰 줄인다 */
const HTML_W = 1440

/** 크게 본 시안의 html: 출처 없는 틀(서버 머리와 같은 sandbox)에 띄워 그 안에서 스크롤 · 누르기가 된다. place=1: 스크롤한 자리를 댓글 층에 알린다 (markPage.ts).
 * still: 같은 시안의 그림. 화면 그림(screenCapture.ts)은 틀 안을 읽을 수 없어, 이 그림을 스크롤한 만큼(data-top) 올려 대신 그린다 */
function HtmlFrame({ src, still, title, zoom }: { src: string; still: string; title: string; zoom: number }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      const f = box.current?.querySelector('iframe'), view = f && e.source === f.contentWindow ? pageView(e.data) : undefined
      if (f && view) f.dataset.top = String(Math.round(view.y * view.size.h))
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 키워도 쪽의 폭(레이아웃)은 그대로 두고 그린 것만 키운다
  const w = Math.max(HTML_W, size.w / zoom)
  const s = size.w / w
  return (
    <div ref={box} className="gallery-html" data-ui="시안 html">
      {size.w > 0 && (
        <iframe title={title} src={`${src}${src.includes('?') ? '&' : '?'}place=1`} data-still={still} sandbox="allow-scripts allow-popups"
          style={{ width: w, height: size.h / s, transform: `scale(${s})`, transformOrigin: '0 0' }} />
      )}
    </div>
  )
}
