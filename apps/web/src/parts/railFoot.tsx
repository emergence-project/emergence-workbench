import { useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 오른쪽 레일의 맨 아래 자리 (RightRail.tsx, 12/26): 사이드바를 바꾸지 않고 지금 연 화면 자체를 고치는 버튼이 온다 (첫 화면의 배치 고치기) */
let foot: HTMLElement | null = null
const listeners = new Set<() => void>()
export const setRailFoot = (el: HTMLElement | null) => { foot = el; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

/** 지금 화면의 버튼을 오른쪽 레일 맨 아래에 그린다. 레일이 없는 화면에서는 그리지 않는다 */
export function RailFoot({ children }: { children: ReactNode }) {
  const el = useSyncExternalStore(subscribe, () => foot)
  return el && createPortal(children, el)
}
