import { useEffect, useState, type KeyboardEvent, type RefObject } from 'react'

/**
 * 입력란에서 / · @를 치면 열리는 고르기 메뉴 (에이전트 입력란에서 꺼냄, 12/23 피드백 09:12).
 * 에이전트 입력란(ChatComposer.tsx)이 쓴다. ListArea로 만든 글 입력란의 @ · [[ 참조는 RefMenu.tsx다. 무엇을 보이고 고르면 무엇을 하는지는 부르는 쪽이 정한다.
 * 부르는 쪽은 입력란과 이 메뉴를 position: relative인 상자에 함께 둔다.
 */
export type CaretToken = { kind: '/' | '@'; start: number; query: string }
export type MenuPick = { key: string; label: string; meta?: string; run(): void }

/** 커서 앞의 / 명령(맨 앞에서만) · @ 붙이기 낱말 */
export function menuAt(text: string, caret: number): CaretToken | null {
  const before = text.slice(0, caret)
  const m = /(^|\s)([/@])([^\s/@]*)$/.exec(before)
  if (!m) return null
  const start = before.length - m[3]!.length - 1
  if (m[2] === '/' && before.slice(0, start).trim()) return null
  return { kind: m[2] as '/' | '@', start, query: m[3]! }
}

/** 메뉴의 고른 줄과 키: ↑ ↓ 옮기기, Enter · Tab 고르기, Esc 닫기. onKey가 true면 메뉴가 그 키를 썼다 */
export function useCaretMenu(menu: CaretToken | null, picks: MenuPick[], close: () => void) {
  const [hi, setHi] = useState(0)
  useEffect(() => setHi(0), [menu?.kind, menu?.query])
  const onKey = (e: KeyboardEvent): boolean => {
    if (!menu) return false
    if (picks.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((hi + 1) % picks.length); return true }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((hi - 1 + picks.length) % picks.length); return true }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); picks[hi]?.run(); return true }
    }
    if (e.key === 'Escape') { e.preventDefault(); close(); return true }
    return false
  }
  return { hi, setHi, onKey }
}

/** 입력란 위에 메뉴가 들어갈 높이 (.ac-menu의 max-height + 여백). 모자라면 아래로 연다 */
const ROOM_ABOVE = 320

export function CaretMenu({ box, picks, hi, setHi, command, none, ui }: {
  box: RefObject<HTMLElement | null>
  picks: MenuPick[]
  hi: number
  setHi(i: number): void
  /** / 명령 메뉴: 이름을 고정폭 칸으로 */
  command?: boolean
  /** 고를 것이 없을 때의 글 */
  none: string
  ui: string
}) {
  return (
    <div className={`ac-menu${(box.current?.getBoundingClientRect().top ?? 999) < ROOM_ABOVE ? ' down' : ''}`} role="listbox" data-ui={ui}>
      {picks.length
        ? picks.map((p, i) => (
          <button type="button" key={p.key} role="option" aria-selected={i === hi} className={`ac-menu-item${i === hi ? ' on' : ''}`} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => p.run()}>
            <span className={command ? 'mono ac-menu-cmd' : 'ac-menu-label'}>{p.label}</span>
            {p.meta && <span className="muted ac-menu-meta">{p.meta}</span>}
          </button>
        ))
        : <div className="muted ac-menu-none">{none}</div>}
    </div>
  )
}
