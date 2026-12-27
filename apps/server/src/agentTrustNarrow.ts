// 설정의 시작 권한을 좁히면 열린 대화도 따라 좁아진다 (12/1 사용자 결정 「설정을 바꾸면 열린 대화는 계정은 따라가고, 시작 권한은 좁아질 때만 따라감」).
// 낮추기는 「설정이 좁아졌을 때」에만 건다 (12/1 독립 검토): 설정을 저장할 때 이전 설정 → 새 설정에서 축마다 좁아진 칸만
// 그 대화에 대기 중인 좁힘(narrowTo)으로 적어 두고, 쉬는 대화는 바로, 도는 대화는 다음 차례를 열 때 그 칸만 적용한다.
// 설정이 바뀌지 않았으면 아무것도 하지 않는다 (대화 안에서 넓힌 것 · 계획 승인 때 고른 것을 「지금 값 > 설정」으로 되돌리지 않는다).
// - 대상: 그 대화의 권한을 직접 고르지 않은 대화(modeBy kind)만. 직접 고른 대화(pick, 계획 승인 때 고른 mode 포함) · modeBy가 없는 옛 대화 · 중앙 · 판정 대화는 그대로.
//   계획 승인을 기다리는 대화(답 없는 계획 카드)는 좁힘을 대기로 두고, 카드가 닫힌 뒤 차례를 열 때 적용한다.
// - 축: write read < notes, mode ask < plan < edit < auto, 자동 허용 읽기 · 실행 · 웹은 꺼짐 < 켜짐. 적용은 늘 지금 값 이하로만 (절대 넓히지 않는다).
// - 그 대화에서 사용자가 켠 것은 남긴다: 「늘」 허락(alwaysKeys)은 건드리지 않고, 카드의 「늘」 · 대화의 토글로 켠 자동 허용 칸 · 편집(kept)은 그 축을 낮추지 않는다.
// 판정(agentPolicy.ts)은 바꾸지 않는다: 대화의 write · mode · auto 값만 낮춘다. 낮춘 대화의 열린 세션은 닫는다(옛 write · mode로 도는 차례가 없게, agentChatsRun.ts fitTrust).
import { autoCustom, autoOf, convKindOf, trustOfPerm, type AgentSettings, type AgentTrust, type KindChat, type StartPerm } from '@rw/core'
import { AgentId, type ChatItem, type ChatMode } from '@rw/core/contract/agentChats'
import { startOf } from './agentStartTrust.js'
import { t } from './i18n.js'

export const AUTO_CELLS = ['read', 'run', 'web'] as const
export type AutoCell = (typeof AUTO_CELLS)[number]
/** 그 대화에서 사용자가 켠 것: 자동 허용 칸, 또는 편집(「늘 편집」이 맡기는 정도를 편집 자동으로) */
export type KeptCell = AutoCell | 'edit'
/** 대기 중인 좁힘: 축마다 상한 (write는 읽기만으로, mode는 이 값 이하로, off의 자동 허용 칸은 끔) */
export interface NarrowTo { write?: 'read'; mode?: ChatMode; off?: AutoCell[] }
/** 대화가 갖는 칸 (agentChatsBase.ts Stored에 더함) */
export interface TrustFields {
  /** 그 대화에서 사용자가 켠 칸 (설정을 좁혀도 낮추지 않는다) */
  kept?: KeptCell[]
  /** 대기 중인 좁힘 (설정 저장 때 적고, 쉬는 때 · 차례를 열 때 적용하고 지운다) */
  narrowTo?: NarrowTo
  /** 낮췄다는 안내: 에이전트에게 가는 다음 말 앞에 한 번 */
  trustNote?: string
}

export interface TrustChat extends KindChat, TrustFields {
  agent: string
  write: 'read' | 'notes'
  mode: ChatMode
  auto?: { read?: boolean; run?: boolean; web?: boolean }
  modeBy?: 'pick' | 'kind'
  items: ChatItem[]
}

/** 그 대화에서 사용자가 켠 것을 적어 둔다 (카드의 「늘」 · 대화의 토글) */
export function keepOn(c: { kept?: KeptCell[] }, cells: readonly KeptCell[]): void {
  const add = cells.filter((k) => !c.kept?.includes(k))
  if (add.length) c.kept = [...(c.kept ?? []), ...add]
}

/**
 * 사용자가 그 대화의 권한을 고른다 (메뉴 · 토글 · 계획 승인이 모두 이것을 쓴다, 12/27): 이름을 고르면 직접 고른 것(modeBy pick)이 되고,
 * 토글은 같이 보낸 값, 없으면 그 이름의 기본값으로 맞춘다. 기본값과 같으면 두지 않는다
 */
export function pickPerm(c: Pick<TrustChat, 'write' | 'mode' | 'auto' | 'modeBy'>, s: Pick<Partial<TrustChat>, 'write' | 'mode' | 'auto'>): void {
  if (s.write) c.write = s.write
  if (s.mode) c.mode = s.mode
  if (s.write || s.mode) { c.modeBy = 'pick'; delete c.auto }
  if (s.auto) c.auto = s.auto
  if (c.auto && !autoCustom(c)) delete c.auto
}

/** 낮춘 결과 (대화 기록의 옅은 줄과 에이전트에게 가는 안내) */
export interface Narrowed { trust: AgentTrust; from: AgentTrust; off?: AutoCell[] }

const ORDER: readonly ChatMode[] = ['ask', 'plan', 'edit', 'auto']
const rank = (m: ChatMode) => ORDER.indexOf(m)
/** 맡기는 정도 둘 가운데 좁은 쪽 (ask < plan < edit < auto) */
export const lowerMode = (a: ChatMode, b: ChatMode): ChatMode => (rank(a) <= rank(b) ? a : b)
const lower = lowerMode

/** 답 없는 계획 카드가 있는가 (계획 승인을 기다림) */
export const planWaiting = (c: Pick<TrustChat, 'items'>): boolean => c.items.some((it) => it.kind === 'ask' && it.plan !== undefined && !it.answer)

/** 지금 값 한 벌 */
export const permNow = (c: Pick<TrustChat, 'write' | 'mode' | 'auto'>): StartPerm => ({ write: c.write, mode: c.mode, auto: autoOf(c) })

/** 좁힘을 따르는 대화인가 */
const follows = (c: TrustChat): boolean => c.modeBy === 'kind' && convKindOf(c) !== 'central'

/** 이 대화를 그 설정으로 새로 연다면 시작할 값. 대상이 아니면 undefined */
export function trustTarget(c: TrustChat, s: AgentSettings): StartPerm | undefined {
  if (!follows(c)) return undefined
  const kind = convKindOf(c)
  const agent = AgentId.safeParse(c.agent)
  const st = startOf({ rid: c.rid, text: '', ...(agent.success ? { agent: agent.data } : {}) }, kind, s)
  const write = st.write ?? 'notes'
  // 계획은 Claude만 (만들 때와 같게, agentChats.ts create)
  const mode = st.mode === 'plan' && c.agent !== 'claude-code' ? 'ask' : st.mode ?? 'edit'
  return { write, mode, auto: autoOf({ write, mode, ...(st.auto && { auto: st.auto }) }) }
}

/**
 * 이번 설정 변경(prev → next) 뒤의 대기 중인 좁힘. 축마다: 이번에 좁아졌으면 새 목표 값을 상한으로 (이미 있던 상한과 낮은 쪽),
 * 넓어졌으면 이미 있던 상한을 새 목표까지 푼다(대화의 값을 넓히지는 않는다: 상한일 뿐). 따르지 않는 대화면 지운다(undefined)
 */
export function pendingAfter(c: TrustChat, prev: AgentSettings, next: AgentSettings): NarrowTo | undefined {
  const a = trustTarget(c, prev), b = trustTarget(c, next)
  if (!a || !b) return undefined
  const was = c.narrowTo ?? {}
  const out: NarrowTo = {}
  if (b.write === 'read' && (a.write === 'notes' || was.write === 'read')) out.write = 'read'
  if (rank(b.mode) < rank(a.mode)) out.mode = was.mode ? lower(was.mode, b.mode) : b.mode
  else if (was.mode && rank(b.mode) <= rank(was.mode)) out.mode = was.mode
  else if (was.mode && b.mode !== 'auto') out.mode = b.mode // 넓어진 만큼 상한을 푼다 (자동이면 상한 없음)
  const off = AUTO_CELLS.filter((k) => !b.auto[k] && (a.auto[k] || was.off?.includes(k)))
  if (off.length) out.off = off
  return out.write || out.mode || out.off ? out : undefined
}

/** 대기 중인 좁힘을 적용하면 될 값. 바뀔 것이 없으면 undefined. 결과는 축마다 지금 값보다 넓지 않다 */
export function preview(c: TrustChat, to: NarrowTo | undefined = c.narrowTo): StartPerm | undefined {
  if (!to || !follows(c)) return undefined
  const now = permNow(c)
  const next: StartPerm = { write: to.write ?? now.write, mode: to.mode ? lower(to.mode, now.mode) : now.mode, auto: { ...now.auto } }
  for (const k of to.off ?? []) next.auto[k] = false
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

/**
 * 대기 중인 좁힘을 적용한다 (쉬는 대화 · 차례를 여는 때에만 부른다). 계획 승인을 기다리면 대기로 둔다.
 * 적용하든 대상이 아니든 대기는 지운다. 바뀌었으면 무엇이 바뀌었는지. auto는 새 write · mode와 한 벌로 적는다(기본값과 같으면 지움)
 */
export function applyNarrow(c: TrustChat): Narrowed | undefined {
  if (!c.narrowTo || planWaiting(c)) return undefined
  const next = preview(c)
  delete c.narrowTo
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
 * 설정 저장 때 대화 하나: 대기 중인 좁힘을 고치고, 이번 변경으로 그 대화가 더 좁아지는지 (화면의 「열린 대화 n개가 다음 차례부터 좁아집니다」 셈).
 * 이미 대기 중이던 좁힘보다 더 좁아질 때만 센다 (같은 값을 다시 저장해도 다시 세지 않게)
 */
export function noteChange(c: TrustChat, prev: AgentSettings, next: AgentSettings): boolean {
  const before = preview(c) ?? permNow(c)
  const to = pendingAfter(c, prev, next)
  if (to) c.narrowTo = to
  else delete c.narrowTo
  const after = preview(c)
  return !!after && narrowerSomewhere(after, before)
}

const TRUST: Record<AgentTrust, () => string> = {
  // 화면의 이름과 같다 (apps/web/src/ChatComposer.tsx TRUST_NAME, 명세 138 PR 3)
  read: () => t('읽기만', 'Read only'), ask: () => t('묻기', 'Ask'), plan: () => t('계획 먼저', 'Plan first'), edit: () => t('편집 자동', 'Auto edit'), auto: () => t('자동', 'Auto'),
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
