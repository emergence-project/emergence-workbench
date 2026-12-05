import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { uiShown } from './uiNames'
import { t } from './i18n'
import { Icon } from './icons'
import type { Attach } from './api'
import { Button } from './parts/Button'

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

/** 가리킨 부위의 글자. 요소 사이 글자가 붙지 않게(<b>다음</b>Prop → 다음 Prop) 글자 조각마다 띄운다 */
export function snippetOf(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return clip(el.value.trim(), 80)
  const parts: string[] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n && parts.join(' ').length < 120; n = walker.nextNode()) parts.push(n.textContent ?? '')
  return clip(parts.join(' ').replace(/\s+/g, ' ').trim(), 80)
}

export interface PickHover { rect: DOMRect; path: string }
/** 누른 부위: 이름, 글자, 누른 자리, 그 순간의 상자 */
export interface Picked { path: string; snippet: string; x: number; y: number; rect: DOMRect }

const BLOCKED = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick'] as const

/**
 * skip: 고르지 않는 자기 창(막대, 입력 창)의 선택자. 그 위의 누르기는 앱 동작 그대로 둔다.
 * hold: 참인 동안 이름표를 옮기지 않는다 (피드백 창을 연 동안). 누르면 다시 고른다
 */
export function usePickElement(o: { skip: string; bodyClass: string; onPick(p: Picked): void; onEscape(): void; hold?(): boolean }) {
  const [hover, setHover] = useState<PickHover | null>(null)
  const hoverEl = useRef<Element | null>(null)
  const latest = useRef(o)
  latest.current = o
  const { skip, bodyClass } = o
  useEffect(() => {
    const own = (e: Event) => e.target instanceof Element && !!e.target.closest(skip)
    const target = (e: Event) => (e.target instanceof Element ? e.target.closest('[data-ui]') : null)
    const show = (el: Element | null) => { hoverEl.current = el; setHover(el ? { rect: el.getBoundingClientRect(), path: uiPath(el) } : null) }
    const move = (e: MouseEvent) => {
      if (latest.current.hold?.()) return
      if (own(e)) { if (hoverEl.current) show(null); return }
      const el = target(e)
      // 같은 부위 안에서 움직이면 다시 그리지 않는다 (스크롤하면 refresh가 상자를 옮긴다)
      if (el !== hoverEl.current) show(el)
    }
    const block = (e: Event) => { if (own(e)) return; e.preventDefault(); e.stopPropagation() }
    const click = (e: MouseEvent) => {
      if (own(e)) return
      block(e)
      const el = target(e)
      // 누른 부위에 상자를 둔다: hold인 동안 다른 부위를 눌러도 상자가 따라간다 (12/4 피드백 「남길 때 노란 박스가 사라짐」)
      if (el) show(el)
      if (el) latest.current.onPick({ path: uiPath(el), snippet: snippetOf(el), x: e.clientX, y: e.clientY, rect: el.getBoundingClientRect() })
    }
    const refresh = () => { const el = hoverEl.current; if (el) setHover({ rect: el.getBoundingClientRect(), path: uiPath(el) }) }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // 뒤에 열린 대화상자까지 닫히지 않게 여기서 멈춘다
      e.preventDefault()
      e.stopPropagation()
      latest.current.onEscape()
    }
    window.addEventListener('mousemove', move, true)
    for (const name of BLOCKED) window.addEventListener(name, block, true)
    window.addEventListener('click', click, true)
    window.addEventListener('scroll', refresh, true)
    window.addEventListener('keydown', key, true)
    document.body.classList.add(bodyClass)
    return () => {
      window.removeEventListener('mousemove', move, true)
      for (const name of BLOCKED) window.removeEventListener(name, block, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('scroll', refresh, true)
      window.removeEventListener('keydown', key, true)
      document.body.classList.remove(bodyClass)
    }
  }, [skip, bodyClass])
  /** 다른 곳에서 고른 부위(그 자리와 이름)에 상자를 둔다. 그 자리에 그 부위가 없으면 두지 않는다 */
  const mark = useCallback((p: { path: string; x: number; y: number }) => {
    const el = document.elementsFromPoint(p.x, p.y).map((x) => x.closest('[data-ui]')).find((x) => x && uiPath(x) === p.path)
    if (el) { hoverEl.current = el; setHover({ rect: el.getBoundingClientRect(), path: p.path }) }
  }, [])
  return { hover, clear: () => { hoverEl.current = null; setHover(null) }, mark }
}

/** 마우스 아래 부위의 상자와 이름표. named = false면 상자만 (피드백 창이 이름을 보일 때) */
export function PickHighlight({ hover, named = true }: { hover: PickHover | null; named?: boolean }) {
  if (!hover) return null
  const { rect } = hover
  return <>
    <div className="fb-box" data-picker-ui style={{ left: rect.left - 2, top: rect.top - 2, width: rect.width + 4, height: rect.height + 4 }} />
    {named && <div className="fb-label" data-picker-ui style={{ left: Math.max(4, rect.left - 2), top: rect.top > 28 ? rect.top - 24 : rect.bottom + 4 }}>{uiShown(hover.path)}</div>}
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
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); ok.current.pick('feedback') }
    }
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) ok.current.onCancel() }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', outside, true)
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true) }
  }, [])
  const name: Record<PickDest, string> = { chat: t('열린 대화에 붙이기', 'Attach to the open conversation'), feedback: t('피드백으로 남기기', 'Leave as feedback') }
  const keyOf: Record<PickDest, string> = { chat: first === 'chat' ? '↵' : '', feedback: first === 'feedback' ? '↵ · F' : 'F' }
  return createPortal(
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
export function elementAttach(p: Pick<Picked, 'path' | 'snippet'>, ref = location.hash || '#/'): Attach {
  const text = p.snippet ? `${p.path}\n${p.snippet.replace(/\s+/g, ' ').trim().slice(0, 200)}` : p.path
  return { kind: 'element', ref: ref.slice(0, 400), label: uiShown(p.path).split(' › ').pop()!.slice(0, 200), text }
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
