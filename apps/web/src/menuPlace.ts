/**
 * ⋯ 메뉴(MoreMenu)를 창 안에 둘 자리 (12/2 피드백 「사이드바 머리줄 ⋯ 메뉴가 화면 밖으로」).
 * 메뉴를 실제로 그린 뒤 잰 크기로 정한다: 버튼의 한쪽 끝(align)에 맞추되 창 왼쪽 · 오른쪽 끝을 넘으면 창 안으로 민다.
 * 아래(up이면 위)에 다 들어가지 않으면 자리가 더 넓은 쪽으로 열고, 그래도 넘치면 그 높이까지만 보이고 안에서 굴린다.
 * 예전에는 버튼 오른쪽 끝에 맞춘 채 메뉴 폭을 재지 않아, 긴 이름(대상 프로젝트)이 든 메뉴가 왼쪽 창 밖으로 나갔다.
 */
export type Anchor = { top: number; bottom: number; left: number; right: number }
export type MenuPlace = { left: number; top?: number; bottom?: number; maxHeight?: number }

const EDGE = 4
const GAP = 4

export function menuPlace(anchor: Anchor, menu: { width: number; height: number }, view: { width: number; height: number }, { align = 'end', up = false, side = 'below' }: { align?: 'start' | 'end'; up?: boolean; side?: 'below' | 'right' } = {}): MenuPlace {
  if (side === 'right') {
    // 기준 오른쪽, 위를 맞춘다 (레일의 숨은 프로젝트). 창 아래를 넘으면 올리고, 창보다 길면 그 높이까지만
    const room = view.height - 2 * EDGE
    return { left: Math.max(EDGE, Math.min(anchor.right + GAP, view.width - EDGE - menu.width)), top: Math.max(EDGE, Math.min(anchor.top, view.height - EDGE - menu.height)), ...(menu.height > room && { maxHeight: room }) }
  }
  const want = align === 'start' ? anchor.left : anchor.right - menu.width
  const left = Math.max(EDGE, Math.min(want, view.width - EDGE - menu.width))
  const below = view.height - anchor.bottom - GAP - EDGE
  const above = anchor.top - GAP - EDGE
  const fitsBelow = menu.height <= below
  const fitsAbove = menu.height <= above
  // up(입력란 아래 줄)은 위가 처음, 아니면 아래가 처음. 처음 쪽에 안 들어가면 들어가는 쪽, 둘 다 안 되면 넓은 쪽.
  // up이라도 버튼이 창 위쪽이고 아래에 다 들어가면 아래로 연다: 새 대화처럼 입력란이 위에 있으면 메뉴가 적던 글과 상단바를 덮는다 (12/26)
  const openUp = up ? (fitsAbove && !(fitsBelow && below > above)) || (!fitsBelow && above >= below) : !fitsBelow && (fitsAbove || above > below)
  const room = Math.max(0, openUp ? above : below)
  const cap = menu.height > room ? { maxHeight: room } : {}
  return openUp ? { left, bottom: view.height - anchor.top + GAP, ...cap } : { left, top: anchor.bottom + GAP, ...cap }
}
