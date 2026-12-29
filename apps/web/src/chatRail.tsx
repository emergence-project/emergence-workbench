// 대화를 연 에이전트 화면의 오른쪽 레일 (12/27 사용자 승인 시안 chat-rail-v2, 단추는 모든 화면과 같은 부품 railButtons.tsx).
// 레일의 자리는 창(App.tsx)이 다른 화면과 같은 곳에 두고, 단추는 대화 화면(AgentPage)이 그 안에 그린다(createPortal):
// 어느 칸이 보이는지는 대화 화면만 안다. 열렸는지는 다른 화면과 같은 상태다 (rightSide.ts)
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'
import { tiny } from './noteScreen'
import { RailButtons, type RailItem } from './railButtons'

const place = tiny<HTMLElement | null>(null)

/** 레일의 자리 (App.tsx) */
export const ChatRailPlace = () => <nav className="rail rail-r" aria-label={t('이 대화의 보기', 'Views of this conversation')} data-ui="오른쪽 레일" ref={place.set} />

/** 대화 화면 안에서 레일의 자리에 그린다. 자리가 없으면(폭 900px 이하) 아무것도 그리지 않는다 */
export function ChatRail(items: { common: RailItem[]; own: RailItem[]; exts: RailItem[] }) {
  const el = useSyncExternalStore(place.subscribe, place.get, place.get)
  return el && createPortal(<RailButtons {...items} />, el)
}
