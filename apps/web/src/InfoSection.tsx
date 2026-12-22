import { useState, type ReactNode } from 'react'
import { store, strings } from './store'

/** 접어 둔 칸 (data-ui 이름). 이 브라우저에 기억해 다른 노트를 열어도 접힌 채다 */
const FOLD_KEY = 'rw-rs-folded'
const foldedNow = () => new Set(store.get<string[]>(FOLD_KEY, [], strings))

/**
 * 칸 하나: 이름 옆 개수(또는 짧은 도움말), 칸마다 접을 수 있다 (10/5 시안 "오른쪽 사이드바").
 * 목록이 있는 절만 이것으로 접는다(11/30 「화면 결정 모음」 8d). 한 줄 값뿐인 절은 DocInfo.tsx의 InfoFacts.
 * 고치기는 머리줄의 연필 하나로 켠다(11/28). 평소에는 값만 보이고 빈 칸은 보이지 않는다.
 * 확장이 낸 절(item = 플러그인/절)은 이름 오른쪽에 ⋯(act)이 온다
 */
export function InfoSection({ label, count, hint, className, children, ui, item, act }: {
  label: string; count?: number; hint?: string; className?: string; children: ReactNode; ui: string; item?: string; act?: ReactNode
}) {
  const fold = item ? `${ui}:${item}` : ui
  const [open, setOpen] = useState(() => !foldedNow().has(fold))
  const toggle = (next: boolean) => {
    setOpen(next)
    const f = foldedNow()
    if (next) f.delete(fold); else f.add(fold)
    store.set(FOLD_KEY, [...f])
  }
  return (
    <details className={`rs-sec${className ? ` ${className}` : ''}`} open={open} data-ui={ui} data-ui-item={item} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== open) toggle(o) }}>
      <summary className="rs-label" title={hint}>
        {label}{count !== undefined && <span className="rs-n">· {count}</span>}
        {act && <span className="rs-sec-act">{act}</span>}
        <span className="chev" aria-hidden>›</span>
      </summary>
      <div className="rs-sec-body">{children}</div>
    </details>
  )
}
