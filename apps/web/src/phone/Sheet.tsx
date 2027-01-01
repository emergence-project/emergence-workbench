import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton } from '../parts/Button'
import { restoreFocus, trapTab } from '../parts/dialogFocus'
import { usePhoneBack } from '../phoneBack'

/** 뒤로 가기(폰의 밀기 · 버튼, phoneBack.ts)와 Esc로 시트만 닫는다 (12/22) */
function useSheetBack(onClose: () => void, held?: () => boolean) {
  usePhoneBack(onClose, { always: true })
  const close = useRef(onClose), hold = useRef(held)
  close.current = onClose
  hold.current = held
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented && !hold.current?.()) close.current() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}

/** 이만큼 내리면 닫는다. 덜 내리면 제자리로 돌아온다 */
const DRAG_CLOSE = 80
/** 손잡이와 머리를 아래로 끌면 닫힌다 (2027-01-02: 손잡이가 그려져 있는데 끌리지 않았다) */
function useSheetDrag(onClose: () => void, held?: () => boolean) {
  const from = useRef<number | null>(null)
  const put = (el: HTMLElement, y: number) => { el.style.transform = y > 0 ? `translateY(${y}px)` : '' }
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const on = e.target as Element
      if (on !== e.currentTarget && (!on.closest('.ph-sheet-head') || on.closest('button'))) return
      from.current = e.clientY
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (from.current !== null) put(e.currentTarget, e.clientY - from.current) },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const y = from.current === null ? 0 : e.clientY - from.current
      from.current = null
      if (y > DRAG_CLOSE && !held?.()) onClose()
      else put(e.currentTarget, 0)
    },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => { from.current = null; put(e.currentTarget, 0) },
  }
}

/** 시트가 열리면 초점을 시트로, 닫히면 열었던 단추로. 글 칸으로는 돌리지 않는다: 자판이 다시 올라온다 */
function useSheetFocus() {
  const box = useRef<HTMLDivElement>(null), opener = useRef(typeof document === 'undefined' ? null : document.activeElement)
  useEffect(() => {
    const el = box.current, from = opener.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if ((!now || now === document.body || el?.contains(now)) && !from?.matches('input, textarea, [contenteditable="true"]')) restoreFocus(from)()
    }
  }, [])
  return box
}

/** 폰의 아래에서 올라오는 시트. 바깥(어두운 곳) · × · 아래로 끌기 · 뒤로 가기 · Esc로 닫힌다 (내 차례 답 · 새 대화 · ＋ 메모) */
export function Sheet({ head, ui = '답 시트', onClose, held, children }: { head: ReactNode; ui?: string; onClose(): void; /** 참이면 바깥을 눌러도 · Esc에도 닫지 않는다: 적던 글이 사라지지 않게. ×와 뒤로 가기는 늘 닫는다 */ held?(): boolean; children: ReactNode }) {
  useSheetBack(onClose, held)
  const drag = useSheetDrag(onClose, held), box = useSheetFocus()
  return (
    <div className="ph-sheet-wrap" data-ui={ui}>
      <div className="ph-scrim" onClick={() => { if (!held?.()) onClose() }} />
      <div className="ph-sheet" ref={box} tabIndex={-1} {...drag} onKeyDown={(e) => trapTab(e, box.current)} role="dialog" aria-modal="true" aria-label={typeof head === 'string' ? head : undefined}>
        <div className="ph-sheet-head"><b>{head}</b><IconButton aria-label={t('닫기', 'Close')} onClick={onClose}>{Icon.x}</IconButton></div>
        <div className="ph-sheet-body">{children}</div>
      </div>
    </div>
  )
}

/** 시트를 닫은 뒤에 할 일: 시트가 이력의 제 자리를 거둔 뒤에 부른다. 먼저 부르면 새 화면이나 새 시트의 자리를 거둬 버린다 */
export function afterSheet(run: () => void): void {
  let done = false
  const go = () => { if (done) return; done = true; window.removeEventListener('popstate', go); window.setTimeout(run) }
  window.addEventListener('popstate', go)
  window.setTimeout(go, 200)
}
