// 설정이 덜 된 에이전트의 까닭과 그것을 고치는 설정 화면 (12/23 피드백 「모델 메뉴에서 바로 설정으로」, ModelPick.tsx)
import type { AgentKind } from './api'
import { t } from './i18n'
import type { Route } from './router'

/** 깔리지 않음 · 로그인 안 됨 · Gemini API 키 없음 · 더한 에이전트의 「연결 확인」이 로그인 말고 다른 까닭으로 실패 */
export type AgentTrouble = 'install' | 'login' | 'key' | 'connect'

/** 로그인을 모르면(login 없음) 문제로 보지 않는다 */
export function agentTrouble(k: { id: AgentKind; installed: boolean; login?: boolean; checked?: { state: string } } | undefined): AgentTrouble | undefined {
  if (!k) return undefined
  if (!k.installed) return 'install'
  if (k.checked?.state === 'error') return 'connect'
  return k.login === false ? (k.id === 'gemini' ? 'key' : 'login') : undefined
}

/** 답하지 못한 글에서 읽은 까닭: Gemini는 터미널의 옛 구글 로그인 파일만 있어도 로그인한 것으로 보여, 실제로는 키가 없다는 답이 온다 (12/28) */
export const answerTrouble = (a: AgentKind, error: string): AgentTrouble | undefined => (a === 'gemini' && /API[ _]?(key|키)/i.test(error) ? 'key' : undefined)

export const TROUBLE_NAME: Record<AgentTrouble, string> = { install: t('설치 안 됨', 'Not installed'), login: t('로그인 안 됨', 'Not signed in'), key: t('키 없음', 'No key'), connect: t('연결 실패', 'Could not connect') }

/** Gemini를 까는 명령만 「권한」의 에이전트 자세히에 있고, 나머지는 계정 화면에서 고친다 */
export const troubleRoute = (a: AgentKind, why: AgentTrouble): Route => ({ page: 'settings', part: 'agents', sub: a === 'gemini' && why === 'install' ? 'permissions' : 'accounts' })
