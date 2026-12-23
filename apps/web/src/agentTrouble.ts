// 설정이 덜 된 에이전트의 까닭과 그것을 고치는 설정 화면 (12/23 피드백 「모델 메뉴에서 바로 설정으로」, ModelPick.tsx)
import type { AgentKind } from './api'
import { t } from './i18n'
import type { Route } from './router'

/** 깔리지 않음 · 로그인 안 됨 · Gemini API 키 없음 */
export type AgentTrouble = 'install' | 'login' | 'key'

/** 로그인을 모르면(login 없음) 문제로 보지 않는다 */
export function agentTrouble(k: { id: AgentKind; installed: boolean; login?: boolean } | undefined): AgentTrouble | undefined {
  if (!k) return undefined
  if (!k.installed) return 'install'
  return k.login === false ? (k.id === 'gemini' ? 'key' : 'login') : undefined
}

export const TROUBLE_NAME: Record<AgentTrouble, string> = { install: t('설치 안 됨', 'Not installed'), login: t('로그인 안 됨', 'Not signed in'), key: t('키 없음', 'No key') }

/** Gemini를 까는 명령만 「권한」의 에이전트 자세히에 있고, 나머지는 계정 화면에서 고친다 */
export const troubleRoute = (a: AgentKind, why: AgentTrouble): Route => ({ page: 'settings', part: 'agents', sub: a === 'gemini' && why === 'install' ? 'permissions' : 'accounts' })
