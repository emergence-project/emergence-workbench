/**
 * 손가락으로 글을 고르기를 마쳤을 때 (2027-01-02). 길게 눌러 고르면 mouseup이 오지 않아, mouseup만 듣던 곳들은 폰에서 메뉴가 뜨지 않았다.
 * 고른 글이 바뀌지 않은 채 잠깐 지나면 부른다: 양 끝을 옮길 틈을 둔다. 고른 글이 없어진 때에는 부르지 않는다(메뉴의 단추를 누르면 고른 글이 풀린다).
 * 돌려주는 것을 부르면 그만 듣는다
 */
export function onTouchPick(run: () => void): () => void {
  let wait: ReturnType<typeof setTimeout>
  const change = () => {
    clearTimeout(wait)
    if (!window.matchMedia?.('(pointer: coarse)').matches) return
    wait = setTimeout(() => { if (window.getSelection()?.isCollapsed === false) run() }, 900)
  }
  document.addEventListener('selectionchange', change)
  return () => { clearTimeout(wait); document.removeEventListener('selectionchange', change) }
}
