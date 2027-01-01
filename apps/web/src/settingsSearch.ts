import { AGENT_SUB_NAME } from './AgentSettings'
import { t } from './i18n'
import { AGENT_SUBS, type Route } from './router'
import { SETTINGS_PARTS } from './SettingsPage'

/**
 * 전역 검색이 찾는 설정 쪽: 설정 사이드바의 줄(하위 줄까지) 하나가 하나.
 * 이름은 사이드바와 같은 곳에서 읽고, 그 쪽에서 무엇을 정하는지만 여기 적는다(이 글로도 찾는다).
 */
const HOLDS: Record<string, string> = {
  update: t('버전 · 업데이트와 그 주기 · 업데이트 중 작업 유지 · 시작하기 · 설치', 'Version, updates and their intervals, keeping agents working through updates, first steps and installation'),
  backup: t('개인 저장소 · 구글 드라이브 · 지금 맞추기', 'Personal repository, Google Drive and Sync now'),
  sync: t('올리기 · 받기 주기 · 프로젝트와 앱의 저장소', 'Push and pull intervals, and repositories of projects and the app'),
  storage: t('캐시 · 컴파일 결과 · 오래된 대화의 크기', 'Size of caches, compiled files and old conversations'),
  features: t('Lean 4 검증 같은 기능을 설치하고 켜고 끄기', 'Install features such as Lean 4 checks, and turn them on or off'),
  library: t('공용 라이브러리 폴더 · 논문 PDF 폴더', 'Shared library folder, and the paper PDF folder'),
  screen: t('언어 · 테마(다크) · 글자 크기 · 밀도 · 색 · 버튼 모양', 'Language, theme (dark), font size, density, colors and button look'),
  alerts: t('대화 · 피드백 알림과 소리', 'Conversation and feedback notifications, and sound'),
  formats: t('에이전트가 만드는 형식(보고서 · 표 · 그림 · 슬라이드) · csv · html · tex · pdf · svg', 'Formats agents make (reports, tables, figures, slides), csv, html, tex, pdf and svg'),
  latex: t('LaTeX · TeX 패키지 · 편집기 글꼴 · 서식 · 명령어', 'LaTeX, TeX packages, editor font, templates and macros'),
}

/** 여러 기기로 쓰기를 켰을 때만 그 쪽에 있는 것 */
const DEVICES_ON = t('서버 · 기기 목록 · 폰에서 보기 · 잠자지 않기 · 다른 컴퓨터의 프로젝트', 'Server, device list, On your phone, staying awake, and projects on your other computers')

export function settingsScreens(multi: boolean, admin: boolean): { key: string; title: string; where: string; to: Route }[] {
  const settings = t('설정', 'Settings')
  const row = (key: string, title: string, to: Route, under = settings) => {
    const holds = key === 'devices' && multi ? DEVICES_ON : HOLDS[key]
    return { key: `settings:${key}`, title, where: holds ? `${under} · ${holds}` : under, to }
  }
  return SETTINGS_PARTS.filter((p) => admin || p.key !== 'admin').flatMap((p) => p.key === 'agents'
    ? AGENT_SUBS.map((sub) => row(`agents/${sub}`, AGENT_SUB_NAME[sub](), { page: 'settings', part: 'agents', sub }, `${settings} › ${p.label}`))
    : [row(p.key, p.label, { page: 'settings', part: p.key })])
}
