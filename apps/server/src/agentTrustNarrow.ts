// 설정의 시작 권한을 좁히면 열린 대화도 따라 좁아진다 (12/1 사용자 결정 「설정을 바꾸면 열린 대화는 계정은 따라가고, 시작 권한은 좁아질 때만 따라감」).
// 계정(claudeAccounts.ts syncAccount)과 같은 때: 쉬는 대화는 설정이 바뀐 즉시, 도는 차례는 다음 차례를 열 때 (도는 차례의 권한은 바꾸지 않는다).
// - 대상: 그 대화의 권한을 직접 고르지 않은 대화(modeBy kind)만. 직접 고른 대화(pick) · modeBy가 없는 옛 대화 · 중앙 · 판정 대화(modeBy 없음)는 그대로.
//   계획 승인을 기다리는 대화(답 없는 계획 카드)도 그대로 (승인한 뒤 다음 차례에 맞춘다).
// - 축마다 낮은 쪽(@rw/core narrowest): write read < notes, mode ask < plan < edit < auto, 자동 허용 읽기 · 실행 · 웹은 꺼짐 < 켜짐.
//   새 대화의 시작 값(agentStartTrust.ts startOf)과 지금 값을 견주어 더 좁은 축만 낮춘다. 넓어지는 축은 그대로 (절대 넓히지 않는다).
// - 그 대화에서 사용자가 켠 것은 남긴다: 「늘」 허락(alwaysKeys)은 건드리지 않고, 카드의 「늘」 · 대화의 토글로 켠 자동 허용 칸 · 편집(kept)은 그 축을 낮추지 않는다.
// 판정(agentPolicy.ts)은 바꾸지 않는다: 대화의 write · mode · auto 값만 낮춘다.
import { autoCustom, autoOf, convKindOf, narrowest, trustOfPerm, type AgentSettings, type AgentTrust, type KindChat, type StartPerm } from '@rw/core'
import type { ChatItem, ChatMode } from '@rw/core/contract/agentChats'
import { startOf } from './agentStartTrust.js'
import { t } from './i18n.js'

export const AUTO_CELLS = ['read', 'run', 'web'] as const
export type AutoCell = (typeof AUTO_CELLS)[number]
/** 그 대화에서 사용자가 켠 것: 자동 허용 칸, 또는 편집(「늘 편집」이 맡기는 정도를 편집 자동으로) */
export type KeptCell = AutoCell | 'edit'

export interface TrustChat extends KindChat {
  agent: string
  write: 'read' | 'notes'
  mode: ChatMode
  auto?: { read?: boolean; run?: boolean; web?: boolean }
  modeBy?: 'pick' | 'kind'
  items: ChatItem[]
  kept?: KeptCell[]
}

/** 그 대화에서 사용자가 켠 것을 적어 둔다 (카드의 「늘」 · 대화의 토글) */
export function keepOn(c: { kept?: KeptCell[] }, cells: readonly KeptCell[]): void {
  const add = cells.filter((k) => !c.kept?.includes(k))
  if (add.length) c.kept = [...(c.kept ?? []), ...add]
}

/** 낮춘 결과 (대화 기록의 옅은 줄과 에이전트에게 가는 안내) */
export interface Narrowed { trust: AgentTrust; from: AgentTrust; off?: AutoCell[] }

const ORDER: readonly ChatMode[] = ['ask', 'plan', 'edit', 'auto']
const rank = (m: ChatMode) => ORDER.indexOf(m)

/** 답 없는 계획 카드가 있는가 (계획 승인을 기다림) */
export const planWaiting = (c: Pick<TrustChat, 'items'>): boolean => c.items.some((it) => it.kind === 'ask' && it.plan !== undefined && !it.answer)

/** 지금 값 한 벌 */
export const permNow = (c: Pick<TrustChat, 'write' | 'mode' | 'auto'>): StartPerm => ({ write: c.write, mode: c.mode, auto: autoOf(c) })

/** 이 대화를 지금 설정으로 새로 연다면 시작할 값. 대상이 아니면 undefined */
export function trustTarget(c: TrustChat, s: AgentSettings): StartPerm | undefined {
  if (c.modeBy !== 'kind') return undefined
  const kind = convKindOf(c)
  if (kind === 'central') return undefined
  const st = startOf({ rid: c.rid, text: '', ...(c.agent === 'claude-code' || c.agent === 'codex' || c.agent === 'gemini' ? { agent: c.agent } : {}) }, kind, s)
  const write = st.write ?? 'notes'
  // 계획은 Claude만 (만들 때와 같게, agentChats.ts create)
  const mode = st.mode === 'plan' && c.agent !== 'claude-code' ? 'ask' : st.mode ?? 'edit'
  return { write, mode, auto: autoOf({ write, mode, ...(st.auto && { auto: st.auto }) }) }
}

/** 이 설정으로 낮출 값. 바뀔 것이 없거나 대상이 아니면 undefined. 결과는 축마다 지금 값보다 넓지 않다 */
export function narrowedPerm(c: TrustChat, s: AgentSettings): StartPerm | undefined {
  if (planWaiting(c)) return undefined
  const target = trustTarget(c, s)
  if (!target) return undefined
  const now = permNow(c)
  const next = narrowest(now, target)
  // 읽기만 대화에는 계획이 없다(승인할 것이 없음), Codex · Gemini에도 없다: 더 좁은 묻기로
  if (next.mode === 'plan' && (next.write === 'read' || c.agent !== 'claude-code')) next.mode = 'ask'
  // 그 대화에서 사용자가 켠 것은 낮추지 않는다 (지금 값 그대로: 넓히지는 않는다)
  for (const k of c.kept ?? []) {
    if (k === 'edit') { if (rank(next.mode) < rank('edit') && rank(now.mode) >= rank('edit')) next.mode = 'edit' }
    else next.auto[k] = now.auto[k]
  }
  const same = next.write === now.write && next.mode === now.mode && AUTO_CELLS.every((k) => next.auto[k] === now.auto[k])
  return same ? undefined : next
}

/** a가 b보다 어느 한 축이라도 좁은가 */
export function narrowerSomewhere(a: StartPerm, b: StartPerm): boolean {
  return (a.write === 'read' && b.write === 'notes') || rank(a.mode) < rank(b.mode) || AUTO_CELLS.some((k) => !a.auto[k] && b.auto[k])
}

/** 대화의 값을 낮춘다 (쉬는 대화 · 차례를 여는 때에만 부른다). 바뀌었으면 무엇이 바뀌었는지 */
export function narrowChat(c: TrustChat, s: AgentSettings): Narrowed | undefined {
  const next = narrowedPerm(c, s)
  if (!next) return undefined
  const before = permNow(c)
  c.write = next.write
  c.mode = next.mode
  if (autoCustom({ write: next.write, mode: next.mode, auto: next.auto })) c.auto = { ...next.auto }
  else delete c.auto
  const off = AUTO_CELLS.filter((k) => before.auto[k] && !next.auto[k])
  return { trust: trustOfPerm(next), from: trustOfPerm(before), ...(off.length && { off }) }
}

/**
 * 도는 대화를 이번 설정 변경이 더 좁히는가 (설정 저장의 「열린 대화 n개가 다음 차례부터 좁아집니다」 셈):
 * 바꾸기 전 설정으로도 낮출 값이었으면 그것과 견주어, 이번에 더 좁아진 축이 있을 때만 센다 (같은 대화를 저장할 때마다 다시 세지 않게)
 */
export function narrowsMore(c: TrustChat, s: AgentSettings, prev?: AgentSettings): boolean {
  const next = narrowedPerm(c, s)
  if (!next) return false
  const was = (prev && narrowedPerm(c, prev)) ?? permNow(c)
  return narrowerSomewhere(next, was)
}

const TRUST: Record<AgentTrust, () => string> = {
  read: () => t('읽기 전용', 'Read only'), ask: () => t('묻기', 'Ask'), plan: () => t('계획', 'Plan'), edit: () => t('편집 자동', 'Auto edit'), auto: () => t('자동', 'Auto'),
}
const CELL: Record<AutoCell, () => string> = { read: () => t('읽기', 'read'), run: () => t('실행', 'run'), web: () => t('웹 보기', 'web') }

/** 에이전트에게 가는 다음 말 앞에 붙는 짧은 안내 */
export function narrowNote(n: Narrowed): string {
  const off = n.off?.length ? t(` 묻지 않던 ${n.off.map((k) => CELL[k]()).join(' · ')}도 이제 묻습니다.`, ` ${n.off.map((k) => CELL[k]()).join(', ')} now ask too.`) : ''
  const what = n.trust !== n.from
    ? t(`이 대화의 권한이 「${TRUST[n.from]()}」에서 「${TRUST[n.trust]()}」로 좁아졌습니다.`, `this conversation's permission narrowed from "${TRUST[n.from]()}" to "${TRUST[n.trust]()}".`)
    : t('이 대화의 권한이 좁아졌습니다.', 'this conversation\'s permission narrowed.')
  return t(`[앱] 사용자가 설정을 바꿔 ${what}${off} 전에 묻지 않던 일이 막히거나 물으면 그대로 따르세요.`, `[App] The user changed the settings, so ${what}${off} If something that used to run now asks or is blocked, go along with it.`)
}
