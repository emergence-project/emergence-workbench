import type { ComponentProps } from 'react'
import { useDocTurns, turnCount } from '../appdocs/turns'
import { t } from '../i18n'
import { Icon } from '../icons'
import { usePhone } from '../phoneLayout'
import { go } from '../router'
import { settingsName, SettingsPage, SettingsSide } from '../SettingsPage'
import { useScreenBar } from './screen'
import { PhoneGroup, PhoneLine } from './lines'
import { feedbackTurns, turnSum, useTurns } from './turns'

/** 설정: 폰에서 묶음을 고르지 않은 주소(#/settings)와 에이전트의 하위를 고르지 않은 주소(#/settings/agents)는 맥의 왼쪽 목록이 한 화면이다 */
export function SettingsScreen(p: ComponentProps<typeof SettingsPage>) {
  const phone = usePhone(), agents = p.part === 'agents' && !p.sub
  useScreenBar(phone && p.part ? { title: settingsName(p.part, p.sub) } : null)
  if (!phone || (p.part && !agents)) return <SettingsPage {...p} />
  return <main className={`stage full ph-settings${agents ? ' is-agents' : ''}`} data-ui="폰 설정 목록"><SettingsSide part={p.part} /></main>
}

/**
 * 관리 탭 (2027-01-02 사용자 승인, 그 전에는 홈의 ⚙): 설정 먼저(계정이 맨 위), 그 아래 앱 수정(피드백 · 앱 문서 · 개발 현황).
 * 까닭: 이 앱은 지식 · 연구 · 공부 · 프로젝트를 위한 앱이라, 앱 자체의 일은 앞자리에 두지 않는다. 그래서 탭은 맨 끝이고, 수는 이 안에서만 옅게 보인다.
 */
export function PhoneManage() {
  const feedback = turnSum(feedbackTurns(useTurns().items)), docs = turnCount(useDocTurns())
  return (
    <main className="stage full ph-turns ph-manage" data-ui="관리">
      <PhoneGroup title={t('설정', 'Settings')} ui="관리 설정">
        <PhoneLine ui="관리 줄" item="계정" icon={Icon.network} title={t('계정', 'Account')} sub={t('GitHub · 구글 · 캘린더', 'GitHub · Google · calendar')} onClick={() => go({ page: 'account' })} />
        <PhoneLine ui="관리 줄" item="에이전트" icon={Icon.sparkList} title={t('에이전트', 'Agents')} sub={t('계정 · 환경 · 대화', 'Accounts · environments · conversations')} onClick={() => go({ page: 'settings', part: 'agents' })} />
        <PhoneLine ui="관리 줄" item="알림" icon={Icon.bell} title={t('알림', 'Notifications')} onClick={() => go({ page: 'settings', part: 'alerts' })} />
        <PhoneLine ui="관리 줄" item="화면" icon={Icon.screen} title={t('화면', 'Display')} sub={t('언어 · 테마 · 글자 크기', 'Language · theme · text size')} onClick={() => go({ page: 'settings', part: 'screen' })} />
        <PhoneLine ui="관리 줄" item="모든 설정" icon={Icon.settings} title={t('모든 설정', 'All settings')} sub={t('동기화 · 백업 · 저장 공간', 'Sync · backup · storage')} onClick={() => go({ page: 'settings' })} />
      </PhoneGroup>
      <PhoneGroup title={t('앱 수정', 'Improve the app')} ui="관리 앱 수정">
        <PhoneLine ui="관리 줄" item="피드백" icon={Icon.feedback} title={t('피드백', 'Feedback')} sub={t('고칠 점과 에이전트 제안', 'Fixes and agent proposals')} end={feedback} pale onClick={() => go({ page: 'feedback' })} />
        <PhoneLine ui="관리 줄" item="앱 문서" icon={Icon.manuscript} title={t('앱 문서', 'App docs')} sub={t('명세 · 목표 · 할 일', 'Specs · goals · to-dos')} end={docs} pale onClick={() => go({ page: 'docs' })} />
        <PhoneLine ui="관리 줄" item="개발 현황" icon={Icon.bars} title={t('개발 현황', 'Dev status')} sub={t('하는 중인 일과 맡긴 명세', 'Work in progress and entrusted specs')} onClick={() => go({ page: 'docs', view: 'status' })} />
      </PhoneGroup>
    </main>
  )
}
