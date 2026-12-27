// 서버로 정한 컴퓨터 (설정 › 기기 관리): 이 컴퓨터가 서버가 아니면 그 서버를 돌려준다.
// 대화를 서버에서 돌리기(routes/chatPlace.ts)와 피드백 자동 처리를 서버 한 곳에서 (11/20 「피드백 자동 처리 설정은 동기화」)가 함께 쓴다
import { machineName } from './backup.js'
import { AGENT_PREF_KINDS, CHAT_ENVS, KIND_ROWS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import { DEVICE_KEY_HEADER, deviceKeyOk, readServerConfig, type ServerConfig } from './deviceServer.js'
import { t } from './i18n.js'
import { contractHeader } from './sharedContract.js'

export interface RelayOptions { sandbox?: boolean; personalDir?: string; backup?: { dir: string } }

/** 지금 넘길 서버 (없거나 이 컴퓨터가 서버면 null) */
export function remoteServer(opts: RelayOptions): ServerConfig | null {
  if (opts.sandbox) return null
  const cfg = readServerConfig([opts.backup?.dir, opts.personalDir])
  return cfg && cfg.machine !== machineName() ? cfg : null
}

/** 다른 컴퓨터의 앱이 맞는 기기 열쇠를 붙여 이 서버로 넘긴 요청인가 */
export const fromDevice = (opts: RelayOptions) => (headers: Record<string, string | string[] | undefined>): boolean => deviceKeyOk(headers, [opts.backup?.dir, opts.personalDir], machineName())

/** 화면에 보이는 서버 이름 */
export const serverName = (cfg: ServerConfig): string => cfg.label ?? cfg.machine

/**
 * 서버가 받았지만 거절한 답 (닿지 못한 것과 가른다). 계약 번호가 달라 읽기만일 때의 409가 이것이다 (sharedContract.ts):
 * 「서버에 닿지 않아 …」로 감싸지 않고 서버의 말(어느 쪽을 업데이트할지)을 그대로 보인다
 */
export class ServerRefused extends Error {}

/** 서버에 JSON으로 묻는다 (기기 열쇠를 붙여서). 닿지 않거나 서버가 오류로 답하면 던진다 (409는 ServerRefused) */
export async function askServer(cfg: ServerConfig, path: string, init: { method?: string; body?: unknown; lang?: string } = {}, doFetch: typeof fetch = fetch): Promise<unknown> {
  // 계약 번호를 함께 보낸다: 서버와 다르면 서버가 고치는 요청을 받지 않는다 (sharedContract.ts)
  const headers: Record<string, string> = { [DEVICE_KEY_HEADER]: cfg.secret, ...contractHeader() }
  if (init.body !== undefined) headers['content-type'] = 'application/json'
  if (init.lang) headers['x-rw-lang'] = init.lang
  const r = await doFetch(`${cfg.url}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(8_000) })
  const text = await r.text()
  const json: unknown = text ? JSON.parse(text) : null
  if (!r.ok) {
    const msg = json && typeof json === 'object' && 'error' in json && typeof json.error === 'string' ? json.error : `HTTP ${r.status}`
    throw r.status === 409 ? new ServerRefused(msg) : new Error(msg)
  }
  return json
}

/** 서버의 에이전트 설정을 읽기만 한다 (설정 화면 routes/settings.ts와 routes/settingsNow.ts가 함께 쓴다). got = 서버가 보내지 않은 칸은 이 맥 값(local)으로 채운 것 */
export async function readServerSettings(cfg: ServerConfig, local: AgentSettings, init: { lang?: string | undefined } = {}, doFetch: typeof fetch = fetch): Promise<{ raw: unknown; got: AgentSettings }> {
  const raw = await askServer(cfg, '/api/settings/agents', init.lang ? { lang: init.lang } : {}, doFetch)
  return { raw, got: normalizeAgentSettings(raw, local) }
}

/** 서버의 값 하나를 쓰는 설정 › 에이전트의 칸: 피드백을 언제 맡기나 · 언제 합치나 · 한 차례 한도 · 제안 검수를 저절로 여는 횟수(서버만 연다, 12/27) */
export const FEEDBACK_KEYS = ['feedback', 'merge', 'minutes', 'screens'] as const
/** 서버와 맞추면(sync: on, 12/1) 함께 서버의 값을 쓰는 칸: 에이전트 상한 · 자동 허용 · 하는 일(per) · 자동 검토 · 새 대화의 시작 권한 · 모델 · 노력(kinds) · 「묻지 않게 바꾸기」를 누른 환경(free, 명세 138) · 새 설치의 시작 권한 표식(start, 12/26) · 앱이 정하는 값(limits, 12/2) */
export const SYNCED_KEYS = ['per', 'review', 'kinds', 'free', 'start', 'limits'] as const
type Shared = Pick<AgentSettings, 'per' | 'review' | 'kinds' | 'free' | 'start' | 'limits'>
type FeedbackPart = Pick<AgentSettings, (typeof FEEDBACK_KEYS)[number]>
export const pickFeedback = (s: AgentSettings): FeedbackPart => ({ feedback: s.feedback, merge: s.merge, minutes: s.minutes, screens: s.screens })
/** 바꿀 값을 서버로 보낼 것(shared)과 이 맥에 둘 것(rest)으로 나눈다. synced = 서버와 맞춘 맥이면 per · review도 서버로 */
export function splitFeedback<T extends object>(body: T, synced = false): { shared: Record<string, unknown>; rest: Record<string, unknown> } {
  const keys: readonly string[] = synced ? [...FEEDBACK_KEYS, ...SYNCED_KEYS] : FEEDBACK_KEYS
  const shared: Record<string, unknown> = {}
  const rest: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(body)) (keys.includes(k) ? shared : rest)[k] = v
  return { shared, rest }
}

export const unreachable = (server: string, e: unknown): string => e instanceof ServerRefused ? e.message :
  t(`서버(${server})에 닿지 않아 피드백 자동 처리 설정을 읽거나 바꾸지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `Could not reach the server (${server}) to read or change feedback handling: ${e instanceof Error ? e.message : String(e)}`)

/** 맞춘 맥이 서버와 함께 쓰는 칸(per · review · kinds · limits)이 서버 값과 같은가 */
export const sameShared = (a: Shared, b: Shared): boolean =>
  JSON.stringify([a.per, a.review, a.kinds, a.free ?? [], a.start, a.limits?.chats, a.limits?.compactCentralPct, a.limits?.compactOtherPct]) === JSON.stringify([b.per, b.review, b.kinds, b.free ?? [], b.start, b.limits?.chats, b.limits?.compactCentralPct, b.limits?.compactOtherPct])
/** 서버 값을 이 맥 설정에 그대로 적는 바꾸기 몸 (없는 칸은 null로 지워 이 맥에만 남은 값이 없게) */
export function mirrorBody(v: Shared): Record<string, unknown> {
  return {
    review: v.review,
    limits: { chats: v.limits?.chats ?? null, compactCentralPct: v.limits?.compactCentralPct ?? null, compactOtherPct: v.limits?.compactOtherPct ?? null },
    per: Object.fromEntries(AGENT_PREF_KINDS.map((k) => [k, { trust: v.per[k].trust, role: v.per[k].role, auto: v.per[k].auto ?? null }])),
    free: Object.fromEntries(CHAT_ENVS.map((e) => [e, !!v.free?.includes(e)])),
    start: v.start ?? null,
    kinds: Object.fromEntries(KIND_ROWS.map((r) => [r, { trust: v.kinds[r].trust ?? null, model: v.kinds[r].model ?? null, effort: v.kinds[r].effort ?? null }])),
  }
}
