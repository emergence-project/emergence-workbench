import { phoneNow } from './phoneLayout'

/**
 * 폰의 자판이 가린 높이 (12/29). iOS 27.3 전의 사파리는 자판만큼 화면을 줄이는 설정(phoneStart.ts의 fitKeyboard)을 모른다:
 * 자판은 화면 위에 덮이고 페이지의 높이는 그대로라, 아래에 붙은 시트의 입력란과 단추가 자판 뒤에 남았다.
 * 설정을 아는 브라우저에서는 화면이 이미 줄어 가린 높이가 0이다.
 * 가린 높이를 --kb로, 자판이 떠 있는지를 <html data-keyboard>로 알리고, 자리는 styles/phone.css가 잡는다.
 */
/** 이보다 적게 줄면 주소 막대가 드나든 것이다 */
const MIN = 120
interface View { height: number; offsetTop: number; scale: number }
/** 두 손가락으로 확대한 것은 자판이 아니다 */
const isOpen = (layout: number, v: View) => v.scale < 1.05 && layout - v.height > MIN
/** 브라우저가 입력란을 보이려고 화면을 밀어 올린 만큼(offsetTop)은 이미 보인다 */
export const keyboardHeight = (layout: number, v: View): number => (isOpen(layout, v) ? Math.max(0, Math.round(layout - v.height - v.offsetTop)) : 0)

export function watchKeyboard(): void {
  const v = window.visualViewport
  if (!v) return
  const root = document.documentElement
  const read = () => {
    const open = phoneNow() && isOpen(root.clientHeight, v)
    root.toggleAttribute('data-keyboard', open)
    if (open) root.style.setProperty('--kb', `${keyboardHeight(root.clientHeight, v)}px`)
    else root.style.removeProperty('--kb')
  }
  v.addEventListener('resize', read); v.addEventListener('scroll', read)
}
