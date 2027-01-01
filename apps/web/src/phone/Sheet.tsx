import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton } from '../parts/Button'

/** 열린 시트 하나가 이력에 두는 자리의 이름 */
const marked = (): unknown => {
  const state: { sheet?: unknown } | null = history.state
  return state?.sheet
}
let opened = 0
/** 지금 떠 있는 시트들 */
const live = new Set<unknown>()
// 시트 안의 링크로 다른 화면에 갔다가 뒤로 오면 닫힌 시트의 자리에 먼저 닿는다. 주소가 같아 「뒤로」가 한 번 헛돌았다 (2027-01-02): 그 자리는 지나간다
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { const at = marked(); if (at !== undefined && !live.has(at)) history.back() })

/**
 * 뒤로 가기(폰의 밀기 · 버튼)와 Esc로 시트만 닫는다 (12/22). 전에는 뒤로 가기가 시트 아래 화면을 앞 화면으로 바꿨다.
 * 시트를 열 때 같은 주소의 자리를 이력에 하나 더하고, 다른 길(× · 바깥 · 저장)로 닫으면 그 자리를 거둔다.
 * 시트 안의 링크로 다른 화면에 가면 이력이 이미 옮겨 갔으니 거두지 않는다.
 */
function useSheetBack(onClose: () => void, held?: () => boolean) {
  const close = useRef(onClose), hold = useRef(held)
  close.current = onClose
  hold.current = held
  useEffect(() => {
    const id = `sheet-${++opened}`
    // 한 박자 뒤에: 개발 모드(StrictMode)가 곧바로 떼었다 다시 붙일 때 이력을 건드리지 않게
    let pushed = false
    const timer = window.setTimeout(() => { pushed = true; live.add(id); history.pushState({ ...history.state, sheet: id }, '') })
    const back = () => { if (pushed && marked() !== id) close.current() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented && !hold.current?.()) close.current() }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', key)
    return () => {
      window.clearTimeout(timer)
      live.delete(id)
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', key)
      if (pushed && marked() === id) history.back()
    }
  }, [])
}

/** 폰의 아래에서 올라오는 시트. 바깥(어두운 곳) · × · 뒤로 가기 · Esc로 닫힌다 (내 차례 답 · 새 대화 · ＋ 메모) */
export function Sheet({ head, ui = '답 시트', onClose, held, children }: { head: ReactNode; ui?: string; onClose(): void; /** 참이면 바깥을 눌러도 · Esc에도 닫지 않는다: 적던 글이 사라지지 않게. ×와 뒤로 가기는 늘 닫는다 */ held?(): boolean; children: ReactNode }) {
  useSheetBack(onClose, held)
  return (
    <div className="ph-sheet-wrap" data-ui={ui}>
      <div className="ph-scrim" onClick={() => { if (!held?.()) onClose() }} />
      <div className="ph-sheet" role="dialog" aria-modal="true" aria-label={typeof head === 'string' ? head : undefined}>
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
