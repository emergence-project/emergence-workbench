// 설정이 덜 된 에이전트의 까닭과 그것을 고치는 설정 화면 (12/23 피드백 「모델 메뉴에서 바로 설정으로」, ModelPick.tsx)
import type { AgentKind } from './api'
import { isCustomAgent } from './agentKind'
import { t } from './i18n'
import type { Route } from './router'

/** 대화가 도는 컴퓨터의 목록에 더하지 않음 · 깔리지 않음 · 로그인 안 됨 · Gemini API 키 없음 · 더한 에이전트의 「연결 확인」이 로그인 말고 다른 까닭으로 실패 */
export type AgentTrouble = 'absent' | 'install' | 'login' | 'key' | 'connect'

/** 로그인을 모르면(login 없음) 문제로 보지 않는다 */
export function agentTrouble(k: { id: AgentKind; installed: boolean; login?: boolean; checked?: { state: string } } | undefined): AgentTrouble | undefined {
  if (!k) return undefined
  if (!k.installed) return 'install'
  if (k.checked?.state === 'error') return 'connect'
  return k.login === false ? (k.id === 'gemini' ? 'key' : 'login') : undefined
}

/** 그 컴퓨터의 목록(kinds)에서 본 까닭. 더한 에이전트는 목록이 컴퓨터마다라 없을 수 있다. 목록을 아직 못 받았으면 모름 */
export const troubleIn = (kinds: readonly (Parameters<typeof agentTrouble>[0] & { id: AgentKind })[] | undefined, a: AgentKind): AgentTrouble | undefined => {
  const k = kinds?.find((x) => x.id === a)
  return kinds && !k && isCustomAgent(a) ? 'absent' : agentTrouble(k)
}

/** 새 대화에서 본 까닭: 고른 에이전트가 새 일을 받지 않으면(API 키 없는 Gemini CLI, 12/30) 키 없음. 시작한 대화는 troubleIn으로 본다 */
export const troubleForNew = (kinds: readonly (Parameters<typeof agentTrouble>[0] & { id: AgentKind; existingOnly?: boolean })[] | undefined, a: AgentKind): AgentTrouble | undefined =>
  troubleIn(kinds, a) ?? (kinds?.find((x) => x.id === a)?.existingOnly ? 'key' : undefined)

/**
 * 새 대화를 보내지 못하는 까닭과 고칠 곳 (12/30 검토): 전에 골라 기억한 Gemini CLI에 API 키가 없으면, 고른 것은 그대로 두고 보내기를 막는다. 서버도 거절한다(agentKinds.ts keyForNew).
 * 목록을 아직 못 받았으면 막지 않는다: 그때는 서버의 답이 까닭을 보인다. server = 대화가 서버에서 돌 때의 서버 이름 (키는 그 컴퓨터에 넣는다)
 */
export function holdNew(kinds: Parameters<typeof troubleForNew>[0], a: AgentKind, server?: string): { text: string; to?: Route } | undefined {
  if (troubleForNew(kinds, a) !== 'key') return undefined
  return server
    ? { text: t(`Gemini CLI로 새 대화를 열려면 Gemini API 키가 필요합니다. ${server}의 앱에서 설정 › 에이전트의 「API 키」에 넣거나, 다른 에이전트를 고르세요.`, `A new Gemini CLI conversation needs a Gemini API key. Add it in the app on ${server}, under Settings › Agents › API keys, or pick another agent.`) }
    : { text: t('Gemini CLI로 새 대화를 열려면 Gemini API 키가 필요합니다. 키를 넣거나 다른 에이전트를 고르세요.', 'A new Gemini CLI conversation needs a Gemini API key. Add a key or pick another agent.'), to: troubleRoute(a, 'key') }
}

/** 답하지 못한 글에서 읽은 까닭: Gemini는 터미널의 옛 구글 로그인 파일만 있어도 로그인한 것으로 보여, 실제로는 키가 없다는 답이 온다 (12/28) */
export const answerTrouble = (a: AgentKind, error: string): AgentTrouble | undefined => (a === 'gemini' && /API[ _]?(key|키)/i.test(error) ? 'key' : undefined)

export const TROUBLE_NAME: Record<AgentTrouble, string> = { absent: t('추가 안 됨', 'Not added'), install: t('설치 안 됨', 'Not installed'), login: t('로그인 안 됨', 'Not signed in'), key: t('키 없음', 'No key'), connect: t('연결 실패', 'Could not connect') }

/** Gemini를 까는 명령만 「권한」의 에이전트 자세히에 있고, 나머지는 계정 화면에서 고친다 */
export const troubleRoute = (a: AgentKind, why: AgentTrouble): Route => ({ page: 'settings', part: 'agents', sub: a === 'gemini' && why === 'install' ? 'permissions' : 'accounts' })
