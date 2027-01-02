import type { ReactNode } from 'react'
import { useChatList } from '../AgentChats'
import { CENTRAL_RID } from '../api'
import { useCentralId } from '../CentralChat'
import { countBadge } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { usePhone } from '../phoneLayout'
import { go, type Route } from '../router'
import { isTalk, tabOf, tabRoute, type TabKey } from './screen'
import { useTabsAway } from './tabsAway'
import { researchTurns, stoppedChats, useTurns } from './turns'

/**
 * 폰의 아래 탭 다섯 (2027-01-02 사용자 승인): 홈 · 대화 · 중앙 · 둘러보기(프로젝트 · 라이브러리 · 공부) · 관리(설정 · 계정 · 앱 수정).
 * 앱의 일은 맨 끝의 관리에 있고 수를 붙이지 않는다. 주황 수는 홈에만, 연구에서 나를 기다리며 멈춘 대화만 센다.
 * 중앙 말고 다른 대화 안에서는 없고(‹로 나간다), 나머지 화면에서는 아래로 읽는 동안 숨었다가 위로 조금 올리면 나타난다 (2027-01-02 사용자 승인, tabsAway.ts).
 * 폰에서는 레일 대신 이것을 둔다(styles/phone.css가 레일을 숨긴다). 맥 폭에서는 아무것도 그리지 않는다.
 */
export function PhoneTabs({ route }: { route: Route }) {
  return usePhone() ? <Tabs route={route} /> : null
}

const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
  { key: 'home', label: t('홈', 'Home'), icon: Icon.home },
  { key: 'agent', label: t('대화', 'Chats'), icon: Icon.chats },
  { key: 'central', label: t('중앙', 'Central'), icon: Icon.hub },
  { key: 'browse', label: t('둘러보기', 'Browse'), icon: Icon.browse },
  { key: 'manage', label: t('관리', 'Manage'), icon: Icon.settings },
]

function Tabs({ route }: { route: Route }) {
  // 결정할 것 모두가 아니라 나를 기다리며 멈춘 대화만 (2027-01-02 사용자 승인): 모두 세면 늘 99+라 급한 것을 알 수 없었다
  const count = stoppedChats(researchTurns(useTurns().items)).length
  const central = useCentralId(), on = tabOf(route, central), chats = useChatList().data
  // 중앙을 쓸 수 없는 앱(앱 저장소가 없고 하던 중앙 대화도 없음)에는 그 탭을 두지 않는다
  const tabs = chats && !chats.app && !chats.chats.some((c) => c.rid === CENTRAL_RID) ? TABS.filter((x) => x.key !== 'central') : TABS
  const away = useTabsAway(JSON.stringify(route), on === 'central')
  if (away || (isTalk(route) && on !== 'central')) return null
  return (
    <nav className="ph-tabs" aria-label={t('화면', 'Screens')} data-ui="폰 탭 바">
      {tabs.map((x) => (
        <button key={x.key} className={`ph-tab${on === x.key ? ' on' : ''}`} aria-current={on === x.key ? 'page' : undefined} data-ui="폰 탭" data-ui-item={x.key}
          onClick={() => go(tabRoute(x.key, central))}>
          <span className="ph-tab-icon">{x.icon}{x.key === 'home' && count > 0 && <span className="rail-count ph-n" aria-label={t(`나를 기다리는 대화 ${count}`, `${count} waiting for you`)}>{countBadge(count).children}</span>}</span>
          {x.label}
        </button>
      ))}
    </nav>
  )
}
