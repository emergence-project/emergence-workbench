// 새 대화의 시작 권한 · 모델 · 노력 (12/1 사용자 결정 「설정 값이 모든 종류 대화의 기본, 그 대화에서 직접 고른 것만 예외」,
// 시안 「에이전트 설정 탭 넷」 2절 대화 종류별 설정): 직접 고름(만드는 쪽이 보낸 값: 입력란에서 사용자가 바꾼 칸) > 대화 종류의 값 > 기본 줄 > 코드 기본.
// 대화 종류는 한 판별(convKindOf: 중앙 > 피드백 처리 > 기록 > 하위 > 앱 고치기 > 프로젝트). Codex · Gemini는 그 에이전트의 상한보다 넓게 시작하지 않는다(kindStart).
// 만들 때 한 번만 정한다: 설정을 바꿔도 열린 대화의 권한은 그대로다(도는 대화의 권한이 저절로 넓어지지 않게).
// 판정(agentPolicy.ts)은 바꾸지 않는다. 대화에 넣는 처음 값과 그 출처(modeBy · modelBy)만 여기서 정한다.
import { kindStart, type AgentSettings, type ConvKind } from '@rw/core'
import { startModel } from '@rw/core/contract/agentChats'
import type { ChatEffort, NewChatBody } from '@rw/core/contract/agentChats'

type By = 'pick' | 'kind'
export interface Start extends Pick<NewChatBody, 'write' | 'mode' | 'auto'> { modeBy: By; model: string; effort: ChatEffort; modelBy: By }

/** 계획은 승인할 것이 없는 읽기만 대화에서는 고치기 자동 수락으로 (읽기만의 mode는 자동 허용 기본값만 가른다) */
const readMode = (trust: string): NonNullable<NewChatBody['mode']> => (trust === 'ask' || trust === 'edit' || trust === 'auto' ? trust : 'edit')

/**
 * 만들 때 쓸 write · mode · auto와 model · effort, 그리고 그 출처.
 * - 중앙: 시작 권한은 고정(만드는 쪽이 정한 읽기만 · 고치기, agentCentral.ts). 모델 · 노력은 직접 고른 것 > 중앙 줄
 * - 직접 고름: b.mode가 있거나, 기록이 아닌 대화에서 write를 read로 보냄(입력란의 「읽기만」). 읽기만의 mode는 종류의 값에서
 * - 종류를 따름: 그 종류의 시작 권한. 「읽기만」이면 write를 read로. 만드는 쪽이 write를 read로 정한 기록의 질문은 넓히지 않는다(「질문은 늘 읽기만」),
 *   자동 허용(읽기 · 실행 · 웹)도 그때는 넣지 않는다. 설정 › 권한의 에이전트 자동 허용은 시작 권한이 그 에이전트의 권한과 같을 때만 (그 권한에 맞춰 고친 값이라)
 * settings가 없으면(시험 등) 예전 기본: 고치기 자동 수락, 모델은 그 에이전트의 처음 모델
 */
export function startOf(b: NewChatBody, kind: ConvKind, settings?: AgentSettings): Start {
  const agent = b.agent ?? 'claude-code'
  const ks = settings && kindStart(settings, kind, agent)
  const modelBy: By = b.model !== undefined || b.effort !== undefined ? 'pick' : 'kind'
  const model = startModel(agent, b.model ?? ks?.model), effort = b.effort ?? ks?.effort ?? 'medium'
  const m = { model, effort, modelBy }
  if (kind === 'central') return { write: b.write ?? 'read', mode: b.mode ?? 'edit', modeBy: 'kind', ...m }
  const picked = b.mode !== undefined || (b.write === 'read' && kind !== 'record')
  if (picked) {
    const mode = b.mode ?? (b.write === 'read' ? readMode(ks?.trust ?? 'edit') : 'edit')
    return { ...(b.write && { write: b.write }), mode, ...(b.auto && { auto: b.auto }), modeBy: 'pick', ...m }
  }
  if (!ks) return { ...(b.write && { write: b.write }), mode: 'edit', modeBy: 'kind', ...m }
  if (ks.trust === 'read') return { write: 'read', mode: 'edit', modeBy: 'kind', ...m }
  if (b.write === 'read') return { write: 'read', mode: readMode(ks.trust), modeBy: 'kind', ...m }
  const pref = settings.per[agent === 'codex' || agent === 'gemini' ? agent : 'claude-code']
  return { write: b.write ?? 'notes', mode: ks.trust, ...(pref.auto && pref.trust === ks.trust && { auto: { ...pref.auto } }), modeBy: 'kind', ...m }
}
