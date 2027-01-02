import type { ReactNode } from 'react'
import { countBadge } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { usePhone } from '../phoneLayout'
import { go, type Route } from '../router'
import { isTalk, TAB_ROOT, tabOf, type TabKey } from './screen'
import { useTabsAway } from './tabsAway'
import { researchTurns, stoppedChats, useTurns } from './turns'

/**
 * 폰의 아래 탭 다섯 (12/26 사용자 승인): 홈 · 프로젝트 · 에이전트 · 라이브러리 · 공부.
 * 앱의 일(피드백 · 앱 문서 · 설정)은 여기에 두지 않는다: 홈의 ⚙ 안 「관리」에 있다. 주황 수는 홈에만, 연구에서 나를 기다리며 멈춘 대화만 센다.
 * 대화 안에서는 없고(‹로 나간다), 다른 화면에서는 아래로 읽는 동안 숨었다가 위로 조금 올리면 나타난다 (2027-01-02 사용자 승인, tabsAway.ts).
 * 폰에서는 레일 대신 이것을 둔다(styles/phone.css가 레일을 숨긴다). 맥 폭에서는 아무것도 그리지 않는다.
 */
export function PhoneTabs({ route }: { route: Route }) {
  return usePhone() && !isTalk(route) ? <Tabs route={route} /> : null
}

const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
  { key: 'home', label: t('홈', 'Home'), icon: Icon.home },
  { key: 'projects', label: t('프로젝트', 'Projects'), icon: Icon.research },
  { key: 'agent', label: t('에이전트', 'Agents'), icon: Icon.sparkList },
  { key: 'library', label: t('라이브러리', 'Library'), icon: Icon.library },
  { key: 'study', label: t('공부', 'Study'), icon: Icon.study },
]

function Tabs({ route }: { route: Route }) {
  // 결정할 것 모두가 아니라 나를 기다리며 멈춘 대화만 (2027-01-02 사용자 승인): 모두 세면 늘 99+라 급한 것을 알 수 없었다
  const count = stoppedChats(researchTurns(useTurns().items)).length
  const on = tabOf(route)
  if (useTabsAway(JSON.stringify(route))) return null
  return (
    <nav className="ph-tabs" aria-label={t('화면', 'Screens')} data-ui="폰 탭 바">
      {TABS.map((x) => (
        <button key={x.key} className={`ph-tab${on === x.key ? ' on' : ''}`} aria-current={on === x.key ? 'page' : undefined} data-ui="폰 탭" data-ui-item={x.key}
          onClick={() => go(TAB_ROOT[x.key])}>
          <span className="ph-tab-icon">{x.icon}{x.key === 'home' && count > 0 && <span className="rail-count ph-n" aria-label={t(`나를 기다리는 대화 ${count}`, `${count} waiting for you`)}>{countBadge(count).children}</span>}</span>
          {x.label}
        </button>
      ))}
    </nav>
  )
}
