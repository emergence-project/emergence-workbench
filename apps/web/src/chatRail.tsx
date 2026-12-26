// 대화를 연 에이전트 화면의 오른쪽 레일 (12/27 사용자 승인 시안 chat-rail-v2).
// 레일의 자리는 창(App.tsx)이 다른 화면과 같은 곳에 두고, 단추는 대화 화면(AgentPage)이 그 안에 그린다(createPortal):
// 어느 칸이 열렸는지는 대화 화면만 안다. 상단바의 사이드바 단추는 열렸는지만 읽고 여닫기를 부탁한다
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'
import { tiny } from './noteScreen'

/** 레일 단추 하나 = 오른쪽 사이드바의 칸 하나. ui는 피드백 부위 이름, tip은 가리킬 때의 설명 */
export type ChatRailItem = { key: string; ui: string; icon: ReactNode; tip: string; label: string; on: boolean; disabled?: boolean; onClick(): void }

const place = tiny<HTMLElement | null>(null)
const open = tiny<boolean>(false)
const TOGGLE = 'rw:toggle-chat-side'

/** 대화 화면의 오른쪽 사이드바(세부 패널이든 터미널이든)가 열려 있는지 */
export const useChatSideOpen = () => useSyncExternalStore(open.subscribe, open.get, open.get)
/** 상단바의 사이드바 단추와 ⌥⌘\ */
export const toggleChatSide = () => window.dispatchEvent(new Event(TOGGLE))

/** 대화 화면이 떠 있는 동안 여닫힘을 알리고, 여닫기 부탁을 받는다 */
export function useChatSideOwner(here: boolean, isOpen: boolean, toggle: () => void) {
  const act = useRef(toggle)
  act.current = toggle
  useEffect(() => { open.set(here && isOpen) }, [here, isOpen])
  useEffect(() => {
    if (!here) return
    const on = () => act.current()
    window.addEventListener(TOGGLE, on)
    return () => { window.removeEventListener(TOGGLE, on); open.set(false) }
  }, [here])
}

/** 레일의 자리 (App.tsx) */
export const ChatRailPlace = () => <nav className="rail rail-r" aria-label={t('이 대화의 보기', 'Views of this conversation')} data-ui="오른쪽 레일" ref={place.set} />

/** 단추들: above는 다른 화면에도 있는 것(정보), below는 대화 화면에만 있는 것. 켜진 단추를 다시 누르면 사이드바가 닫힌다 */
export function ChatRailButtons({ above, below }: { above: ChatRailItem[]; below: ChatRailItem[] }) {
  const button = (x: ChatRailItem) => (
    <button key={x.key} className={`rail-btn tip-left${x.on ? ' on' : ''}`} data-mode={x.key} data-ui={x.ui} aria-pressed={x.on} data-tip={x.tip} aria-label={x.label} disabled={x.disabled} onClick={x.onClick}>{x.icon}</button>
  )
  return <>{above.map(button)}<span className="rail-hr" />{below.map(button)}</>
}

/** 대화 화면 안에서 레일의 자리에 그린다. 자리가 없으면(폭 900px 이하) 아무것도 그리지 않는다 */
export function ChatRail(items: { above: ChatRailItem[]; below: ChatRailItem[] }) {
  const el = useSyncExternalStore(place.subscribe, place.get, place.get)
  return el && createPortal(<ChatRailButtons {...items} />, el)
}
