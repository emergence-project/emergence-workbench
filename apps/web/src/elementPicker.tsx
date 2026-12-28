import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { uiShown } from './uiNames'
import { t } from './i18n'
import { Icon } from './icons'
import type { Attach } from './api'
import { Button } from './parts/Button'
import { letterKey } from './letterKey'
import { readableHash } from './screenView'
import { formulaText, texOf } from './selectedText'

/**
 * 화면 부위 고르기: 피드백 모드, 기록의 가리키기, 대화에 화면 요소 붙이기가 함께 쓴다 (한 곳을 고치면 셋 다 바뀌게).
 * 화면 부위(data-ui가 붙은 요소)에 마우스를 올리면 이름표가 뜨고, 누르면 그 부위를 돌려준다. 누른 순간의 앱 동작(버튼, 편집기 커서 등)은 막는다.
 * 부위 이름은 바깥 부위부터 이어 붙인다: data-ui="블록" > data-ui="속성 표" > data-ui="다른 시도"
 *   → "블록 › 속성 표 › 다른 시도"
 */

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** 같은 종류가 여럿인 부위(카드, 블록 칩 등)는 data-ui-item으로 어느 것인지 덧붙인다: 카드 “Cor 3.9.1 거리 보존” */
export function uiPath(el: Element | null): string {
  const names: string[] = []
  for (let cur = el; cur; cur = cur.parentElement) {
    const n = cur.getAttribute('data-ui')
    if (!n) continue
    const item = cur.getAttribute('data-ui-item')
    names.push(item ? `${n} “${clip(item, 24)}”` : n)
  }
  return names.reverse().join(' › ')
}

/** 가리킨 부위의 글자. 요소 사이 글자가 붙지 않게(<b>다음</b>Prop → 다음 Prop) 글자 조각마다 띄운다. 수식은 겹쳐 그린 글자 대신 $TeX$ 한 조각으로 읽는다 (12/28) */
export function snippetOf(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return clip(el.value.trim(), 80)
  const parts: string[] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let read: Element | null = null // 이미 읽은 수식
  for (let n = walker.nextNode(); n && parts.join(' ').length < 120; n = walker.nextNode()) {
    const formula = n.parentElement?.closest('.katex') ?? null, tex = formula && texOf(formula)
    if (tex && formula === read) continue
    if (tex) read = formula
    parts.push(tex || (n.textContent ?? ''))
  }
  return clip(parts.join(' ').replace(/\s+/g, ' ').trim(), 80)
}

/** text = 가리킨 글(부위 안의 글 한 덩이나 끌어 고른 글). 있으면 이름표에 함께 보인다 */
export interface PickHover { rect: DOMRect; path: string; text?: string }
/** 누른 부위: 이름, 글자, 누른 자리, 부위의 지금 상자(measure: 보낼 곳을 고르는 사이 화면이 움직여도 그 부위를 찍는다) */
export interface Picked { path: string; snippet: string; x: number; y: number; measure(): DOMRect }
/** 부위의 지금 상자. 그 사이 사라졌으면 누른 순간의 상자 */
function measureOf(now: () => DOMRect): () => DOMRect {
  const first = now()
  return () => { const r = now(); return r.width * r.height > 0 ? r : first }
}

const BLOCKED = ['dblclick'] as const
const STOPPED = ['pointerdown', 'pointerup'] as const

/**
 * 부위가 화면의 이만큼보다 크면 그 안의 글 한 덩이를 가리킨다 (12/13 피드백 14:03 「노란 상자가 잘 안 보임」).
 * 화면 전체가 부위 하나(피드백 · 설정 등)인 곳이 많아, 상자가 화면 테두리에 붙어 보이지 않았다 (피드백 화면은 가리킨 자리의 3/4)
 */
const HUGE = 0.25
/** 글 한 덩이로 보는 요소: 줄 · 칸 · 제목 · 단추 · 링크 · 그림 */
const CHUNK = 'p, li, tr, th, td, dt, dd, h1, h2, h3, h4, h5, h6, label, button, a, pre, blockquote, figure, img, summary, [role="row"], [role="button"], [role="menuitem"]'

/**
 * 요소의 상자. display: contents인 부위(보고서 줄 등)는 제 상자가 없어(0×0) 상자가 왼쪽 위 구석에 점으로 그려졌다 (12/13 피드백 14:03):
 * 그런 부위는 자식들의 상자를 합친다
 */
export function rectOf(el: Element): DOMRect {
  const r = el.getBoundingClientRect()
  if (r.width * r.height > 0 || getComputedStyle(el).display !== 'contents') return r
  const kids = [...el.children].map(rectOf).filter((k) => k.width * k.height > 0)
  if (!kids.length) return r
  const left = Math.min(...kids.map((k) => k.left)), top = Math.min(...kids.map((k) => k.top))
  return new DOMRect(left, top, Math.max(...kids.map((k) => k.right)) - left, Math.max(...kids.map((k) => k.bottom)) - top)
}

/** 상자에서 화면에 보이는 부분: 스크롤 칸에 가려진 곳을 잘라 낸다 (긴 답이나 끄는 사이 스크롤된 글). 다 가려졌으면 그대로 */
export function shownPart(r: DOMRect, from: Element | null): DOMRect {
  let { left, top, right, bottom } = r
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    const cs = getComputedStyle(el)
    if (cs.overflow !== 'visible' && !/^(inline|contents)$/.test(cs.display)) {
      const c = el.getBoundingClientRect()
      left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom)
    }
    if (cs.position === 'fixed') break
  }
  return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : r
}
const boxOf = (el: Element) => shownPart(rectOf(el), el.parentElement)
const elementOf = (n: Node) => (n instanceof Element ? n : n.parentElement)
const rangeBox = (r: Range) => shownPart(r.getBoundingClientRect(), elementOf(r.commonAncestorContainer))

/** 가리킨 곳: 부위(이름이 되는 data-ui)와 상자를 그릴 요소. 부위가 크면 그 안의 글 한 덩이에 상자를 그린다 */
export function pickTarget(raw: Element | null): { ui: Element; box: Element } | null {
  const ui = raw?.closest('[data-ui]')
  if (!raw || !ui) return null
  const r = rectOf(ui)
  if (r.width * r.height <= innerWidth * innerHeight * HUGE) return { ui, box: ui }
  const chunk = raw.closest(CHUNK)
  if (!chunk || !ui.contains(chunk) || chunk === ui) return { ui, box: ui }
  const c = chunk.getBoundingClientRect()
  return c.width * c.height > 0 && c.width * c.height <= innerWidth * innerHeight * HUGE ? { ui, box: chunk } : { ui, box: ui }
}

/** 화면의 한 점에 있는 글자 자리 */
const caretAt = (p: { x: number; y: number }) => document.caretRangeFromPoint?.(p.x, p.y) ?? null

/** 끄는 점을 시작한 스크롤 칸 안으로 묶는다: 목록 밖(입력란 · 옆 칸)으로 나가면 끝점이 그 칸의 글자로 튀어 사이의 글이 모두 골라졌다 (12/26 반려) */
function insideScroller(from: Element | null, p: { x: number; y: number }): { x: number; y: number } {
  let box = from
  // 옆으로만 구르는 칸(코드 · 넓은 표)도 overflowY가 auto로 읽힌다: 위아래로 구를 것이 있는 칸만 (12/27: 코드에서 시작한 끌기가 코드 밖으로 나가지 못했다)
  while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement
  if (!box) return p
  const r = box.getBoundingClientRect()
  return { x: Math.min(Math.max(p.x, r.left + 2), r.left + box.clientWidth - 2), y: Math.min(Math.max(p.y, r.top + 2), r.top + box.clientHeight - 2) }
}

/** 누른 글자부터 지금 점까지의 글을 고른다. 시작은 좌표가 아니라 글자로 기억한다: 끄는 사이 스크롤돼도 시작점이 그대로다 (12/26 반려) (피드백 모드는 누르기를 막아 브라우저가 글을 고르지 못하므로 직접 고른다) */
function rangeBetween(ra: Range | null, b: { x: number; y: number }, skip: string): Range | null {
  const rb = ra && caretAt(insideScroller(elementOf(ra.startContainer), b))
  // 화면 위에 뜬 자기 창(입력란 등)에 닿으면 지난 범위를 그대로 둔다
  if (!ra || !rb || elementOf(rb.startContainer)?.closest(skip)) return null
  const r = document.createRange()
  const backward = ra.compareBoundaryPoints(Range.START_TO_START, rb) > 0
  const [s, e] = backward ? [rb, ra] : [ra, rb]
  r.setStart(s.startContainer, s.startOffset)
  r.setEnd(e.startContainer, e.startOffset)
  return r
}

/**
 * skip: 고르지 않는 자기 창(막대, 입력 창)의 선택자. 그 위의 누르기는 앱 동작 그대로 둔다.
 * hold: 참인 동안 이름표를 옮기지 않는다 (피드백 창을 연 동안). 누르면 다시 고른다
 */
export function usePickElement(o: { skip: string; bodyClass: string; onPick(p: Picked): void; onEscape(): void; hold?(): boolean; /** Esc를 스스로 쓰는 입력란(고치기 칸): 거기서 누른 Esc는 넘긴다 */ ownEscape?: string }) {
  const [hover, setHover] = useState<PickHover | null>(null)
  const hoverEl = useRef<Element | null>(null)
  const latest = useRef(o)
  latest.current = o
  const { skip, bodyClass } = o
  useEffect(() => {
    const own = (e: Event) => e.target instanceof Element && !!e.target.closest(skip)
    const raw = (e: Event) => (e.target instanceof Element ? e.target : null)
    const show = (t: { ui: Element; box: Element } | null) => {
      hoverEl.current = t?.box ?? null
      setHover(t ? { rect: boxOf(t.box), path: uiPath(t.ui), ...(t.box !== t.ui && { text: snippetOf(t.box) }) } : null)
    }
    // 끌어서 글 고르기 (12/13 피드백 14:03 「텍스트도 선택할 수 있게」): 누른 자리에서 4px 넘게 끌면 그 사이 글을 고르고, 놓으면 그 글로 고른다
    let down: { x: number; y: number; caret: Range | null } | null = null
    let last = { x: 0, y: 0 }
    let dragged: { range: Range; text: string } | null = null
    let swallowClick = false
    const drag = () => {
      const range = rangeBetween(down?.caret ?? null, last, skip)
      if (!range) return
      const text = (formulaText(range) ?? range.toString()).replace(/\s+/g, ' ').trim()
      if (!text) return
      dragged = { range, text }
      const sel = getSelection()
      // 복사본을 준다: 선택에 넣은 범위는 메뉴를 누르거나 입력란으로 갈 때 브라우저가 시작 · 끝을 바꾼다 (12/26 반려)
      sel?.removeAllRanges(); sel?.addRange(range.cloneRange())
      const ui = elementOf(range.commonAncestorContainer)?.closest('[data-ui]')
      hoverEl.current = null
      setHover({ rect: rangeBox(range), path: ui ? uiPath(ui) : '', text: clip(text, 120) })
    }
    const move = (e: MouseEvent) => {
      if (down && e.buttons & 1) {
        if (!dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return
        last = { x: e.clientX, y: e.clientY }
        drag()
        return
      }
      if (latest.current.hold?.()) return
      if (own(e)) { if (hoverEl.current) show(null); return }
      const t = pickTarget(raw(e))
      // 같은 상자 안에서 움직이면 다시 그리지 않는다 (스크롤하면 refresh가 상자를 옮긴다)
      if ((t?.box ?? null) !== hoverEl.current) show(t)
    }
    const block = (e: Event) => { if (own(e)) return; e.preventDefault(); e.stopPropagation() }
    // pointerdown을 막으면(preventDefault) 브라우저가 뒤따르는 mousedown · 끌기를 보내지 않아 글을 고를 수 없다: 앱에 닿지 않게만 한다
    const stop = (e: Event) => { if (!own(e)) e.stopPropagation() }
    const press = (e: MouseEvent) => {
      if (own(e)) return
      block(e)
      if (e.button !== 0) return
      swallowClick = false
      down = { x: e.clientX, y: e.clientY, caret: caretAt({ x: e.clientX, y: e.clientY }) }; dragged = null
      getSelection()?.removeAllRanges()
    }
    const release = (e: MouseEvent) => {
      block(e)
      const d = dragged
      down = null; dragged = null
      if (!d) return // 고르지 않는 자기 창(입력란 등) 위에서 놓아도 끌어 고른 글로 끝낸다
      swallowClick = true
      const ui = elementOf(d.range.commonAncestorContainer)?.closest('[data-ui]')
      latest.current.onPick({ path: ui ? uiPath(ui) : '', snippet: clip(d.text, 120), x: e.clientX, y: e.clientY, measure: measureOf(() => rangeBox(d.range)) })
    }
    const click = (e: MouseEvent) => {
      if (own(e)) return
      block(e)
      if (swallowClick) { swallowClick = false; return }
      const t = pickTarget(raw(e))
      // 누른 부위에 상자를 둔다: hold인 동안 다른 부위를 눌러도 상자가 따라간다 (12/4 피드백 「남길 때 노란 박스가 사라짐」)
      if (t) show(t)
      if (t) latest.current.onPick({ path: uiPath(t.ui), snippet: snippetOf(t.box), x: e.clientX, y: e.clientY, measure: measureOf(() => boxOf(t.box)) })
    }
    const refresh = () => {
      if (down && dragged) return drag() // 끄는 채로 스크롤하면 끝점만 따라간다
      const el = hoverEl.current
      if (el) setHover((h) => (h ? { ...h, rect: boxOf(el) } : h))
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (latest.current.ownEscape && e.target instanceof Element && e.target.closest(latest.current.ownEscape)) return
      // 뒤에 열린 대화상자까지 닫히지 않게 여기서 멈춘다
      e.preventDefault()
      e.stopPropagation()
      latest.current.onEscape()
    }
    window.addEventListener('mousemove', move, true)
    window.addEventListener('mousedown', press, true)
    window.addEventListener('mouseup', release, true)
    for (const name of BLOCKED) window.addEventListener(name, block, true)
    for (const name of STOPPED) window.addEventListener(name, stop, true)
    window.addEventListener('click', click, true)
    window.addEventListener('scroll', refresh, true)
    window.addEventListener('resize', refresh)
    window.addEventListener('keydown', key, true)
    document.body.classList.add(bodyClass)
    return () => {
      window.removeEventListener('mousemove', move, true)
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('mouseup', release, true)
      for (const name of BLOCKED) window.removeEventListener(name, block, true)
      for (const name of STOPPED) window.removeEventListener(name, stop, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('scroll', refresh, true)
      window.removeEventListener('resize', refresh)
      window.removeEventListener('keydown', key, true)
      document.body.classList.remove(bodyClass)
    }
  }, [skip, bodyClass])
  /** 다른 곳에서 고른 부위(그 자리와 이름)에 상자를 둔다. 그 자리에 그 부위가 없으면 두지 않는다 */
  const mark = useCallback((p: { path: string; x: number; y: number }) => {
    const t = pickTarget(document.elementFromPoint(p.x, p.y))
    if (t && uiPath(t.ui) === p.path) { hoverEl.current = t.box; setHover({ rect: rectOf(t.box), path: p.path, ...(t.box !== t.ui && { text: snippetOf(t.box) }) }); return }
    const el = document.elementsFromPoint(p.x, p.y).map((x) => x.closest('[data-ui]')).find((x) => x && uiPath(x) === p.path)
    if (el) { hoverEl.current = el; setHover({ rect: rectOf(el), path: p.path }) }
  }, [])
  return { hover, clear: () => { hoverEl.current = null; setHover(null) }, mark }
}

/** 마우스 아래 부위의 상자와 이름표. named = false면 상자만 (피드백 창이 이름을 보일 때) */
export function PickHighlight({ hover, named = true }: { hover: PickHover | null; named?: boolean }) {
  if (!hover) return null
  const { rect } = hover
  return <>
    <div className="fb-box" data-picker-ui style={{ left: rect.left - 2, top: rect.top - 2, width: rect.width + 4, height: rect.height + 4 }} />
    {named && <div className="fb-label" data-picker-ui style={{ left: Math.max(4, rect.left - 2), top: rect.top > 28 ? rect.top - 24 : rect.bottom + 4 }}>{uiShown(hover.path)}{hover.text && <span className="fb-label-text"> · “{clip(hover.text, 40)}”</span>}</div>}
  </>
}

/**
 * 한 번 고르고 끝나는 고르기 (기록의 가리키기, 대화에 화면 요소 붙이기): 상자와 이름표, 아래 막대(제목 · 안내 · 취소).
 * skip에 더 준 선택자 위는 고르지 않는다 (대화 입력란 등). 사이드바 안에서 열어도 화면 기준으로 뜨게 body에 그린다
 */
export function ElementPicker({ title, hint, skip, onPick, onCancel }: { title: string; hint: string; skip?: string; onPick(p: Picked): void; onCancel(): void }) {
  const { hover } = usePickElement({ skip: skip ? `[data-picker-ui], ${skip}` : '[data-picker-ui]', bodyClass: 'element-picking', onPick, onEscape: onCancel })
  return createPortal(<>
    <PickHighlight hover={hover} />
    <div className="fb-bar" data-picker-ui role="status">
      <b>{title}</b><span>{hint}</span>
      <Button sm onClick={onCancel}>{t('취소', 'Cancel')}</Button>
    </div>
  </>, document.body)
}

/** 고른 뒤 보낼 곳 (11/30 시안 2절 안 A 「고르기 하나, 고른 뒤 보낼 곳」): 열린 대화에 붙이기 · 피드백으로 남기기 */
export type PickDest = 'chat' | 'feedback'
/** 대화 입력란에서 고른 부위를 피드백으로 남기라는 알림 (App.tsx가 그 부위로 피드백 모드를 연다) */
export const PICK_TO_FEEDBACK = 'rw-pick-to-feedback'
export interface PickToFeedback { path: string; snippet: string; x: number; y: number; route: string }

/**
 * 고른 자리 옆의 작은 메뉴: 들어온 곳(first)이 첫 줄이고 Enter로 고른다. F는 피드백, Esc는 그만두기.
 * chat이 거짓이면(붙일 대화 입력란이 없는 화면) 「대화에 붙이기」는 흐리다
 */
export function PickSendMenu({ at, first, chat, onChoose, onCancel }: { at: { x: number; y: number }; first: PickDest; chat: boolean; onChoose(d: PickDest): void; onCancel(): void }) {
  const box = useRef<HTMLDivElement>(null)
  const order: PickDest[] = first === 'chat' ? ['chat', 'feedback'] : ['feedback', 'chat']
  const pick = (d: PickDest) => { if (d === 'chat' && !chat) return; onChoose(d) }
  const ok = useRef({ pick, onCancel, first })
  ok.current = { pick, onCancel, first }
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ok.current.onCancel() }
      else if (letterKey(e, 'f')) { e.preventDefault(); ok.current.pick('feedback') }
    }
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) ok.current.onCancel() }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', outside, true)
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true) }
  }, [])
  const name: Record<PickDest, string> = { chat: t('열린 대화에 붙이기', 'Attach to the open conversation'), feedback: t('피드백으로 남기기', 'Leave as feedback') }
  const keyOf: Record<PickDest, string> = { chat: first === 'chat' ? '↵' : '', feedback: first === 'feedback' ? '↵ · F' : 'F' }
  return createPortal(
    // 부품 예외: 피드백 부위 고르기의 보낼 곳 메뉴. 누른 자리에 body로 띄우고, 고르기 중 키 · 바깥 누르기를 자기가 맡는다(Popover의 Esc · 닫기와 겹친다)
    <div ref={box} className="menu pick-send" data-picker-ui data-feedback-ui role="menu" data-ui="보낼 곳 메뉴" style={{ left: Math.max(8, Math.min(at.x + 8, innerWidth - 248)), top: Math.max(8, Math.min(at.y + 8, innerHeight - 120)) }}>
      <div className="pick-send-h muted">{t('이 부위를', 'Send this part')}</div>
      {order.map((d) => (
        <button key={d} role="menuitem" disabled={d === 'chat' && !chat} data-tip={d === 'chat' && !chat ? t('이 화면에는 붙일 대화 입력란이 없습니다', 'No conversation input on this screen') : undefined} onClick={() => pick(d)}>
          {d === 'chat' ? Icon.comment : Icon.feedback}<span>{name[d]}</span><span className="muted pick-send-k">{keyOf[d]}</span>
        </button>
      ))}
    </div>, document.body)
}

/** 고른 부위를 대화 첨부 하나로: 경로 한 줄 + 요소 글 200자 (11/30 댓글 「입력 context는 concise」, 대화 입력란 · 피드백 모드가 함께 쓴다) */
export function elementAttach(p: Pick<Picked, 'path' | 'snippet'>, ref = readableHash()): Attach {
  const text = p.snippet ? `${p.path}\n${p.snippet.replace(/\s+/g, ' ').trim().slice(0, 200)}` : p.path
  return { kind: 'element', ref, label: uiShown(p.path).split(' › ').pop()!.slice(0, 200), text }
}

/** App: 대화 입력란에서 「피드백으로 남기기」를 고른 부위를 받아 피드백 모드를 그 부위로 연다 (open). 돌려주는 값은 그 부위와 지우기 */
export function usePickToFeedback(open: () => void): [PickToFeedback | undefined, () => void] {
  const [at, setAt] = useState<PickToFeedback | undefined>()
  const opener = useRef(open)
  opener.current = open
  useEffect(() => {
    const on = (e: Event) => { if (e instanceof CustomEvent) { setAt(e.detail); opener.current() } }
    window.addEventListener(PICK_TO_FEEDBACK, on)
    return () => window.removeEventListener(PICK_TO_FEEDBACK, on)
  }, [])
  return [at, () => setAt(undefined)]
}
