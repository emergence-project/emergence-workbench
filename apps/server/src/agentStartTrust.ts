// 새 대화의 시작 권한 · 모델 · 노력 (12/1 사용자 결정 「설정 값이 모든 종류 대화의 기본, 그 대화에서 직접 고른 것만 예외」,
// 시안 「에이전트 설정 탭 넷」 2절 대화 종류별 설정): 직접 고름(만드는 쪽이 보낸 값: 입력란에서 사용자가 바꾼 칸) > 대화 종류의 값 > 기본 줄 > 코드 기본.
// 대화 종류는 한 판별(convKindOf: 중앙 > 피드백 처리 > 기록 > 하위 > 앱 고치기 > 프로젝트). Codex · Gemini는 그 에이전트의 상한과 축마다 좁은 쪽(kindStart).
// 만들 때 정한다. 설정을 넓혀도 열린 대화의 권한은 그대로다(도는 대화의 권한이 저절로 넓어지지 않게). 좁히면 종류를 따르는 열린 대화도 좁아진다(agentTrustNarrow.ts, 12/1).
// 판정(agentPolicy.ts)은 바꾸지 않는다. 대화에 넣는 처음 값과 그 출처(modeBy · modelBy)만 여기서 정한다.
import { AGENT_TRUSTS, andAuto, kindStart, presetAuto, type AgentSettings, type ConvKind } from '@rw/core'
import { startModel } from '@rw/core/contract/agentChats'
import type { ChatEffort, NewChatBody } from '@rw/core/contract/agentChats'
import type { ProjectChatStart } from '@rw/core/contract/research'
import { startsIsolated } from './agentIsolation.js'

type By = 'pick' | 'kind'
export interface Start extends Pick<NewChatBody, 'write' | 'mode' | 'auto'> { modeBy: By; model: string; effort: ChatEffort; modelBy: By }

/** 읽기만 대화의 mode: 계획은 승인할 것이 없어 고치기 자동 수락으로 (읽기만의 mode는 자동 허용 기본값만 가른다) */
const readMode = (mode: string): NonNullable<NewChatBody['mode']> => (mode === 'ask' || mode === 'edit' || mode === 'auto' ? mode : 'edit')
/**
 * 읽기만 대화의 자동 허용: 읽기만의 기본값(presetAuto)보다 넓히지 않는다(main은 넣지 않았다). 주어진 값이 기본값보다 좁으면 그 좁은 값만 둔다
 * (Codex 상한이 읽기를 묻게 한 경우 등, 12/1 검토)
 */
function readAuto(mode: NonNullable<NewChatBody['mode']>, given?: NewChatBody['auto']): { auto?: { read: boolean; run: boolean; web: boolean } } {
  if (!given) return {}
  const preset = presetAuto('read', mode)
  const auto = andAuto(preset, { read: given.read ?? preset.read, run: given.run ?? preset.run, web: given.web ?? preset.web })
  return auto.read !== preset.read || auto.run !== preset.run || auto.web !== preset.web ? { auto } : {}
}
const BASIC_EFFORTS: ChatEffort[] = ['low', 'medium', 'high']

/**
 * 그 프로젝트에 정해 둔 시작 값 (명세 171 고급 설정)을 요청의 빈 칸에 채운다: 직접 고른 것 > 프로젝트 > 대화 종류 > 기본.
 * 프로젝트 대화만. 모델 · 노력은 그 에이전트의 것이라 같은 에이전트로 여는 대화에만 넣는다. o.own = 에이전트를 고르지 않은 대화(주 대화)라 프로젝트의 에이전트로 연다
 */
export function withProjectStart(b: NewChatBody, kind: ConvKind, start: ProjectChatStart | undefined, o: { own?: boolean; settings?: AgentSettings | undefined } = {}): NewChatBody {
  if (kind !== 'project') return b
  // Only app-created project main chats inherit the user's new-chat preference.
  const agent = b.agent ?? (o.own ? start?.agent ?? o.settings?.agent : undefined) ?? 'claude-code'
  if (!start) return agent === 'claude-code' || b.agent ? b : { ...b, agent }
  const mine = agent === (start.agent ?? 'claude-code')
  const picked = b.mode !== undefined || b.write !== undefined
  // 계획은 Claude만 된다. Codex · Gemini는 설정의 「격리가 없는 대화의 권한」보다 넓게 시작하지 않는다: 넓으면 그 설정을 따른다
  const asked = start.trust === 'plan' && agent !== 'claude-code' ? 'ask' : start.trust
  const cap = asked && agent !== 'claude-code' && o.settings ? kindStart(o.settings, 'project', agent, b.rid).trust : undefined
  const trust = cap && asked && AGENT_TRUSTS.indexOf(asked) > AGENT_TRUSTS.indexOf(cap) ? undefined : asked
  return {
    ...b, ...(agent !== 'claude-code' && { agent }),
    ...(mine && b.model === undefined && start.model && { model: start.model }),
    ...(mine && b.effort === undefined && start.effort && { effort: start.effort }),
    ...(!picked && trust && (trust === 'read' ? { write: 'read' as const } : { write: 'notes' as const, mode: trust })),
  }
}

/**
 * 종류에서 온 노력이 그 모델이 받는 것인지 (12/1 검토, 화면 AgentPick.tsx effortsOf · fitEffort와 같은 규칙):
 * 목록에 있는 모델은 그 모델의 노력, 없는 모델은 기본 셋. 받지 않으면 보통, 그것도 없으면 첫째. 목록을 모르면(아직 묻지 않음) 그대로
 */
export function fitKindEffort(model: string, effort: ChatEffort, effortsFor?: (model: string) => ChatEffort[] | undefined): ChatEffort {
  if (!effortsFor) return effort
  const list = effortsFor(model) ?? BASIC_EFFORTS
  return !list.length || list.includes(effort) ? effort : list.includes('medium') ? 'medium' : list[0]!
}

/**
 * 만들 때 쓸 write · mode · auto와 model · effort, 그리고 그 출처.
 * - 중앙: 시작 권한은 고정(읽기만 · 고치기 자동 수락, 요청 값은 무시). 모델 · 노력은 직접 고른 것 > 기본
 * - 직접 고름: b.mode가 있거나, 기록이 아닌 대화에서 write를 read로 보냄(입력란의 「읽기만」). 읽기만의 mode는 종류의 값에서
 * - 종류를 따름: kindStart의 한 벌. 만드는 쪽이 write를 read로 정한 기록의 질문은 넓히지 않는다(「질문은 늘 읽기만」)
 * - write read인 대화에는 넓히는 자동 허용을 넣지 않는다(직접 고름이든 아니든, main과 같음). 종류의 자동 허용이 읽기만의 기본값보다 좁으면 그 좁은 값만 둔다
 * isolated = 그 대화가 격리되어 도나: 새 설치에서 시작 권한을 정하지 않은 동안만 본다 (kindStart).
 * effortsFor = 그 모델이 받는 노력 (실행기가 아는 모델 목록). settings가 없으면(시험 등) 예전 기본: 고치기 자동 수락, 모델은 그 에이전트의 처음 모델
 */
export function startOf(b: NewChatBody, kind: ConvKind, settings?: AgentSettings, effortsFor?: (model: string) => ChatEffort[] | undefined, isolated: (kind: ConvKind, rid: string) => boolean = startsIsolated): Start {
  const agent = b.agent ?? 'claude-code'
  const ks = settings && kindStart(settings, kind, agent, b.rid, !!settings.start && agent === 'claude-code' && isolated(kind, b.rid))
  const modelBy: By = b.model !== undefined || b.effort !== undefined ? 'pick' : 'kind'
  const model = startModel(agent, b.model ?? ks?.model)
  const effort = b.effort ?? (ks?.effort ? fitKindEffort(model, ks.effort, effortsFor) : 'medium')
  const m = { model, effort, modelBy }
  // 중앙은 늘 읽기만 · 고치기 자동 수락(중앙 규칙, agentCentral.ts가 정한 값): 요청이 다른 값을 보내도 만들기에서 굳힌다 (12/1 검토)
  if (kind === 'central') return { write: 'read', mode: 'edit', modeBy: 'kind', ...m }
  // 피드백 검수(12/2)도 늘 읽기만: 앱이 혼자 여는 대화라 설정 줄 · 요청 값으로 넓히지 않는다 (12/2 검토)
  if (kind === 'screen') { const mode = readMode(ks?.mode ?? 'edit'); return { write: 'read', mode, ...readAuto(mode, ks?.auto), modeBy: 'kind', ...m } }
  const picked = b.mode !== undefined || (b.write === 'read' && kind !== 'record')
  if (picked) {
    if (b.write === 'read') {
      const mode = b.mode ? readMode(b.mode) : readMode(ks?.mode ?? 'edit')
      return { write: 'read', mode, ...readAuto(mode, b.auto), modeBy: 'pick', ...m }
    }
    return { ...(b.write && { write: b.write }), mode: b.mode ?? 'edit', ...(b.auto && { auto: b.auto }), modeBy: 'pick', ...m }
  }
  if (!ks) return { ...(b.write && { write: b.write }), mode: 'edit', modeBy: 'kind', ...m }
  if (ks.write === 'read' || b.write === 'read') {
    const mode = readMode(ks.mode)
    return { write: 'read', mode, ...readAuto(mode, ks.auto ?? presetAuto(ks.write, ks.mode)), modeBy: 'kind', ...m }
  }
  return { write: b.write ?? 'notes', mode: ks.mode, ...(ks.auto && { auto: { ...ks.auto } }), modeBy: 'kind', ...m }
}
