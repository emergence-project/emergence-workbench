import { phoneNow } from './phoneLayout'

/**
 * 폰의 자판이 가린 높이 (12/29). iOS 27.3 전의 사파리는 자판만큼 화면을 줄이는 설정(phoneStart.ts의 fitKeyboard)을 모른다:
 * 자판은 화면 위에 덮이고 페이지의 높이는 그대로라, 아래에 붙은 시트의 입력란과 단추가 자판 뒤에 남았다.
 * 설정을 아는 브라우저에서는 화면이 이미 줄어 가린 높이가 0이다.
 * 가린 높이를 --kb로, 브라우저가 밀어 올려 위로 나간 높이를 --kb-top으로, 자판이 떠 있는지를 <html data-keyboard>로 알리고, 자리는 styles/phone.css가 잡는다.
 */
/** 이보다 적게 줄면 주소 막대가 드나든 것이다 */
const MIN = 120
interface View { height: number; offsetTop: number; scale: number }
/** 자판이 없으면 null. bottom = 자판이 가린 높이, top = 입력란을 보이려고 브라우저가 화면을 밀어 올려 위로 나간 높이 */
export function keyboardPlace(layout: number, v: View): { top: number; bottom: number } | null {
  // 두 손가락으로 확대하면 height가 배율만큼 준다. 배율을 곱하면 확대하기 전의 높이라, 남은 차이는 자판뿐이다
  const hidden = layout - v.height * v.scale
  if (hidden <= MIN) return null
  // 확대한 동안의 offsetTop은 손가락으로 옮겨 보는 자리다: 따라가면 창이 손가락과 함께 움직인다
  const top = v.scale < 1.05 ? Math.min(hidden, Math.max(0, v.offsetTop)) : 0
  return { top: Math.round(top), bottom: Math.round(hidden - top) }
}

export function watchKeyboard(): void {
  const v = window.visualViewport
  if (!v) return
  const root = document.documentElement
  const read = () => {
    const at = phoneNow() ? keyboardPlace(root.clientHeight, v) : null
    root.toggleAttribute('data-keyboard', !!at)
    for (const [name, px] of [['--kb', at?.bottom], ['--kb-top', at?.top]] as const) {
      if (px === undefined) root.style.removeProperty(name)
      else root.style.setProperty(name, `${px}px`)
    }
  }
  v.addEventListener('resize', read); v.addEventListener('scroll', read)
}
