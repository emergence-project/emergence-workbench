import { useEffect, useRef } from 'react'
import { phoneNow } from './phoneLayout'

/**
 * 폰의 뒤로 가기(밀기 · 단추)로 화면 위에 뜬 것만 닫는다: 시트(12/22)와, 가운데 창 · 메뉴 · 검색 · 덮는 목록(2027-01-02).
 * 전에는 시트 말고는 이력에 자리가 없어, 창을 연 채 뒤로 가면 창 아래의 화면이 바뀌고 적던 글이 사라졌다.
 *
 * 뜬 것이 하나라도 있으면 이력에 같은 주소의 자리 하나를 둔다. 뒤로 가면 맨 위의 것만 닫고, 남은 것이 있으면 자리를 다시 둔다.
 * 다른 길(× · 바깥 · 저장)로 모두 닫히면 그 자리를 거둔다. 메뉴가 닫히며 창이 뜨는 것처럼 바뀌는 사이에는 건드리지 않는다.
 */
interface Layer { close(): void; always: boolean }
const layers: Layer[] = []
const atSpot = (): boolean => {
  const state: { sheet?: unknown } | null = history.state
  return state?.sheet === true
}
/** 자리를 둔 주소: 같은 주소로 오면 뒤로 가기, 다른 주소면 뜬 것 안의 링크로 다른 화면에 간 것이다 (그때도 popstate가 온다) */
let spot = ''
let timer = 0
/** 자리를 거두는 중: 뒤로 가기는 나중에 끝난다. 그 사이에 또 거두면 앞 화면까지 가 버린다 */
let leaving = false
/** 쪽이 떠나는 중(새로 읽기 · 다른 주소): 그때 뒤로 가면 떠나던 것이 취소된다. 연결을 끊은 폰이 잠기지 않았다 */
let unloading = false
/** 한 박자 뒤에 이력을 맞춘다: 닫힘과 열림이 이어질 때, 개발 모드(StrictMode)가 떼었다 다시 붙일 때 */
const settle = () => {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (leaving || unloading) return
    if (layers.length && !atSpot()) { spot = location.href; history.pushState({ ...history.state, sheet: true }, '') }
    else if (!layers.length && atSpot()) { leaving = true; history.back() }
  })
}
const onPop = () => {
  // 거두는 사이에 새로 뜬 것이 있으면 자리를 다시 둔다
  if (leaving) { leaving = false; settle(); return }
  // 뜬 것 안의 링크로 다른 화면에 갔다가 뒤로 오면 빈 자리에 먼저 닿는다. 주소가 같아 한 번 헛도니 지나간다
  if (atSpot() || !layers.length) { settle(); return }
  // 다른 화면으로 갔으면 시트만 닫는다. 창은 저마다의 규칙을 따른다 (숨은 탭의 창은 초안을 지킨다)
  if (location.href !== spot) { for (const l of [...layers]) if (l.always) l.close(); return }
  layers.at(-1)?.close()
  settle()
}
let listening = false

/** 시트나 창을 닫은 뒤에 할 일: 이력의 제 자리를 거둔 뒤에 부른다. 먼저 부르면 새 화면이나 새 시트의 자리를 거둬 버린다 */
export function afterSheet(run: () => void): void {
  let done = false
  const go = () => { if (done) return; done = true; window.removeEventListener('popstate', go); window.setTimeout(run) }
  window.addEventListener('popstate', go)
  window.setTimeout(go, 200)
}
/** 이력에 자리를 둔 폰에서만 afterSheet, 아니면 바로 (askText.tsx: 이름을 받아 만든 것을 여는 화면이 곧바로 뒤로 밀려났다) */
export const afterSpot = (run: () => void): void => { if (atSpot()) afterSheet(run); else run() }

/** 떠 있는 동안(on) 뒤로 가기가 이것을 닫는다. always: 폰 폭이 아니어도 (시트) */
export function usePhoneBack(onClose: () => void, { on = true, always = false }: { on?: boolean; always?: boolean } = {}): void {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!on || (!always && !phoneNow())) return
    const layer: Layer = { close: () => close.current(), always }
    if (!listening) {
      listening = true
      window.addEventListener('popstate', onPop)
      window.addEventListener('beforeunload', () => { unloading = true })
    }
    unloading = false // 새로 뜨는 것이 있으면 떠나지 않은 것이다
    layers.push(layer)
    settle()
    return () => { layers.splice(layers.indexOf(layer), 1); settle() }
  }, [on, always])
}
