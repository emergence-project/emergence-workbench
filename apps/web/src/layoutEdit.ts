// 첫 화면 위젯의 「배치 고치기」 (12/26): 단추는 오른쪽 레일 맨 아래에, 고치는 상태는 격자에 있어 둘이 함께 읽는 작은 상태
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'

export interface LayoutEditor { editing: boolean; toggle(): void }

/** 지금 화면에 있는 고칠 수 있는 격자. 둘 이상이면 나중에 열린 것이 맨 뒤이고, 레일은 그것을 고친다 */
let editors: readonly LayoutEditor[] = []
const listeners = new Set<() => void>()
const change = (next: readonly LayoutEditor[]) => { editors = next; for (const f of listeners) f() }

export const currentLayoutEditor = (): LayoutEditor | null => editors[editors.length - 1] ?? null

/** 격자를 알린다. 돌려주는 함수로 뺀다 */
export function addLayoutEditor(e: LayoutEditor): () => void {
  change([...editors, e])
  return () => change(editors.filter((x) => x !== e))
}

/** 격자가 부른다: 고칠 수 있는 동안(can) 레일에 단추가 보인다 */
export function useLayoutEditor(can: boolean, editing: boolean, toggle: () => void): void {
  const run = useRef(toggle)
  run.current = toggle
  useLayoutEffect(() => can ? addLayoutEditor({ editing, toggle: () => run.current() }) : undefined, [can, editing])
}

/** 레일이 읽는다: 고칠 격자가 없으면 null */
export const useCurrentLayoutEditor = (): LayoutEditor | null =>
  useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, currentLayoutEditor, currentLayoutEditor)
