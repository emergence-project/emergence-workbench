// 고른 글 메뉴의 「수정」과 「의견」 (12/27 통일안, 명세 177): 고칠 수 있는 글이 열려 있으면 그 화면이 고른 곳을 여는 법을 알린다. 메뉴는 앱에 하나다 (PagePick.tsx)
import { useEffect, useRef } from 'react'
import { tiny } from './noteScreen'

/** 고른 글이 시작하는 요소와 그 글. 여기서 고칠 수 없는 자리면 null */
export type PickEdit = (start: Element, text: string) => (() => void) | null
type Owner = ReturnType<typeof tiny<PickEdit | null>>
const editing: Owner = tiny<PickEdit | null>(null), saying: Owner = tiny<PickEdit | null>(null)
export const pickEditNow = (): PickEdit | null => editing.get()
/** 고른 글에 의견을 적을 수 있는 화면 (명세 177) */
export const pickSayNow = (): PickEdit | null => saying.get()
/** 글이 열려 있는 동안 알린다. null이면 이 글은 고칠 수 없다 */
export const usePickEditOwner = (edit: PickEdit | null) => useOwner(editing, edit)
export const usePickSayOwner = (say: PickEdit | null) => useOwner(saying, say)
function useOwner(owner: Owner, edit: PickEdit | null) {
  const now = useRef(edit), on = edit !== null
  now.current = edit
  useEffect(() => {
    if (!on) return
    const mine: PickEdit = (start, text) => now.current?.(start, text) ?? null
    owner.set(mine)
    return () => { if (owner.get() === mine) owner.set(null) }
  }, [on, owner])
}
