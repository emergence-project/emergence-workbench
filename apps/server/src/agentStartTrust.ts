// 새 대화의 시작 권한 (12/1 사용자 결정 「설정 값이 모든 종류 대화의 기본, 그 대화에서 직접 고른 것만 예외」, 시안 E8eUvtr1hE7hxxUf9vXzQz 1 · 2절 A):
// 직접 고름(만드는 쪽이 mode를 보냄: 입력란의 새 대화 · 중앙) > 설정 › 에이전트의 그 에이전트 값(하위 · 피드백 · 기록) > 코드 기본(고치기 자동 수락).
// 만들 때 한 번만 정한다: 설정을 바꿔도 열린 대화의 권한은 그대로다(도는 대화의 권한이 저절로 넓어지지 않게).
// 판정(agentPolicy.ts)은 바꾸지 않는다. 대화에 넣는 처음 값만 여기서 정한다.
import type { AgentSettings } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'

type Start = Pick<NewChatBody, 'write' | 'mode' | 'auto'>

/**
 * 만들 때 쓸 write · mode · auto. b.mode가 있으면 직접 고른 것이라 그대로 둔다.
 * 없으면 설정의 그 에이전트 시작 권한: 「읽기만」이면 write를 read로, 아니면 그 권한을 mode로.
 * 만드는 쪽이 write를 read로 정한 대화(기록의 질문)는 넓히지 않는다: 자동 허용(읽기 · 실행 · 웹)도 그때는 넣지 않는다.
 */
export function startTrust(b: NewChatBody, settings?: AgentSettings): Start {
  if (b.mode !== undefined) return { ...(b.write && { write: b.write }), mode: b.mode, ...(b.auto && { auto: b.auto }) }
  // 설정을 받지 않는 곳(시험 등)은 예전 기본: 고치기 자동 수락
  if (!settings) return { ...(b.write && { write: b.write }), mode: 'edit' }
  const pref = settings.per[b.agent ?? 'claude-code']
  if (pref.trust === 'read') return { write: 'read', mode: 'edit' }
  // 읽기만인 대화의 계획은 승인할 것이 없어 고치기 자동 수락으로
  if (b.write === 'read') return { write: 'read', mode: pref.trust === 'plan' ? 'edit' : pref.trust }
  return { write: b.write ?? 'notes', mode: pref.trust, ...(pref.auto && { auto: { ...pref.auto } }) }
}
