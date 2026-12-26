import { AGENT_SUB_NAME } from './AgentSettings'
import { t } from './i18n'
import { AGENT_SUBS, type Route } from './router'
import { ADVANCED_PARTS, SETTINGS_PARTS } from './SettingsPage'

/**
 * 전역 검색이 찾는 설정 쪽: 설정 사이드바의 줄(하위 줄까지) 하나가 하나.
 * 이름은 사이드바와 같은 곳에서 읽고, 그 쪽에서 무엇을 정하는지만 여기 적는다(이 글로도 찾는다).
 */
const HOLDS: Record<string, string> = {
  update: t('버전 · 업데이트 · 시작하기', 'Version, updates and first steps'),
  backup: t('마지막 백업 · 지금 백업', 'Last backup and Back up now'),
  repos: t('프로젝트와 앱의 저장소', 'Repositories of projects and the app'),
  storage: t('캐시 · 컴파일 결과 · 오래된 대화의 크기', 'Size of caches, compiled files and old conversations'),
  features: t('기능 켜고 끄기', 'Turn features on or off'),
  library: t('저장 위치 · 논문 PDF 폴더', 'Where files are kept, and the paper PDF folder'),
  screen: t('언어 · 테마(다크) · 글자 크기 · 밀도 · 색 · 버튼 모양', 'Language, theme (dark), font size, density, colors and button look'),
  alerts: t('대화 · 피드백 알림과 소리', 'Conversation and feedback notifications, and sound'),
  latex: t('TeX 패키지 · 편집기 글꼴 · 서식 · 명령어', 'TeX packages, editor font, templates and macros'),
}

export function settingsScreens(multi: boolean, admin: boolean): { key: string; title: string; where: string; to: Route }[] {
  const settings = t('설정', 'Settings')
  const row = (key: string, title: string, to: Route, under = settings) => ({ key: `settings:${key}`, title, where: HOLDS[key] ? `${under} · ${HOLDS[key]}` : under, to })
  return SETTINGS_PARTS.filter((p) => admin || p.key !== 'admin').flatMap((p) => {
    if (p.key === 'agents') return AGENT_SUBS.map((sub) => row(`agents/${sub}`, AGENT_SUB_NAME[sub](multi), { page: 'settings', part: 'agents', sub }, `${settings} › ${p.label}`))
    if (p.key === 'advanced') return ADVANCED_PARTS.filter((a) => multi || a.key !== 'phone').map((a) => row(a.key, a.label, { page: 'settings', part: a.key }, `${settings} › ${p.label}`))
    return [row(p.key, p.label, { page: 'settings', part: p.key })]
  })
}
