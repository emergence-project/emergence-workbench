// 서버로 정한 컴퓨터 (설정 › 기기 관리): 이 컴퓨터가 서버가 아니면 그 서버를 돌려준다.
// 대화를 서버에서 돌리기(routes/chatPlace.ts)와 피드백 자동 처리를 서버 한 곳에서 (11/20 「피드백 자동 처리 설정은 동기화」)가 함께 쓴다
import { machineName } from './backup.js'
import { AGENT_PREF_KINDS, CHAT_ENVS, KIND_ROWS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import { DEVICE_KEY_HEADER, deviceKeyOk, readServerConfig, type ServerConfig } from './deviceServer.js'
import { freshFetch } from './freshFetch.js'
import { t } from './i18n.js'
import { errorLog } from './scheduler.js'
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

/** 서버의 앱에 닿지 못했다. why = 기록에 적을 까닭 (주소가 없는 짧은 말), waited = 시간 제한까지 기다렸다 */
export class ServerUnreachable extends Error {
  constructor(message: string, readonly why: string, readonly waited = false) { super(message) }
}

/** 서버에 묻지 못한 까닭: 닿지 못함(unreachable)과, 닿았지만 서버가 오류로 답함(answered) */
export const failedHow = (e: unknown): 'unreachable' | 'answered' => e instanceof ServerUnreachable ? 'unreachable' : 'answered'

const TIMEOUT_MS = 8_000
/** 닿지 못한 읽기를 다시 해 보기 전에 쉬는 시간: 서버의 앱이 다시 켜지는 틈 · 막 깨어난 네트워크를 넘긴다 */
const RETRY_MS = 1_500

const codeOf = (e: unknown): string | undefined => e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : undefined

function notReached(e: unknown): ServerUnreachable {
  if (e instanceof Error && e.name === 'TimeoutError') return new ServerUnreachable(t(`${TIMEOUT_MS / 1000}초 안에 답이 없음`, `No answer within ${TIMEOUT_MS / 1000} seconds`), 'no answer before the time limit', true)
  const code = codeOf(e) ?? (e instanceof Error ? codeOf(e.cause) : undefined)
  // 오류의 글에는 주소가 섞일 수 있어 기록에는 코드만 남긴다
  return new ServerUnreachable(code ?? (e instanceof Error ? e.message : String(e)), code ?? 'connection failed')
}

/** 한 번 묻는다. 앱이 답한 오류는 { error } JSON이다: 그것이 없는 502 · 503 · 504는 앞의 Tailscale이 앱에 닿지 못해 대신 답한 것 */
async function askOnce(url: string, init: RequestInit, doFetch: typeof fetch): Promise<unknown> {
  let r: Response, text: string
  try {
    r = await doFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    text = await r.text()
  } catch (e) { throw notReached(e) }
  let json: unknown = null
  let readable = true
  try { json = text ? JSON.parse(text) : null } catch { readable = false }
  if (r.ok && readable) return json
  const said = json && typeof json === 'object' && 'error' in json && typeof json.error === 'string' ? json.error : undefined
  if (said === undefined && [502, 503, 504].includes(r.status)) throw new ServerUnreachable(`HTTP ${r.status}`, `HTTP ${r.status} from the proxy, not the app`)
  const msg = said ?? (r.ok ? t('서버의 답을 읽을 수 없음', 'The answer of the server is not readable') : `HTTP ${r.status}`)
  throw r.status === 409 ? new ServerRefused(msg) : new ServerAnswered(msg, r.status)
}

/** 서버가 받아서 오류로 답했다 (409는 ServerRefused) */
class ServerAnswered extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

/** 실패의 까닭을 앱 이력의 오류(appHistory.ts)에 남긴다. 주소 · 이름 · 서버가 답한 글은 적지 않는다 */
const reachLog = errorLog('서버에 묻기')
const logLine = (method: string, e: unknown): Error => {
  const line = new Error(`${method} ${e instanceof ServerUnreachable ? `닿지 못함 (${e.why})` : `서버가 오류로 답함 (HTTP ${e instanceof ServerAnswered ? e.status : '?'})`}`)
  delete line.stack
  return line
}

/**
 * 서버에 JSON으로 묻는다 (기기 열쇠를 붙여서). 닿지 못하면 ServerUnreachable, 서버가 오류로 답하면 그 오류를 던진다 (409는 ServerRefused).
 * 읽기(GET)만 닿지 못했을 때 한 번 더 묻는다. 바꾸는 요청은 서버가 이미 했을 수 있어 되풀이하지 않는다.
 * 시간 제한까지 기다린 읽기도 되풀이하지 않는다: 새 연결로 물은 것이라(freshFetch.ts) 다시 해도 같고, 화면만 두 배로 기다린다
 */
export async function askServer(cfg: ServerConfig, path: string, init: { method?: string; body?: unknown; lang?: string } = {}, doFetch: typeof fetch = freshFetch): Promise<unknown> {
  // 계약 번호를 함께 보낸다: 서버와 다르면 서버가 고치는 요청을 받지 않는다 (sharedContract.ts)
  const headers: Record<string, string> = { [DEVICE_KEY_HEADER]: cfg.secret, ...contractHeader() }
  if (init.body !== undefined) headers['content-type'] = 'application/json'
  if (init.lang) headers['x-rw-lang'] = init.lang
  const method = init.method ?? 'GET'
  const ask = () => askOnce(`${cfg.url}${path}`, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) }, doFetch)
  try {
    const got = await ask().catch(async (e: unknown) => {
      if (method !== 'GET' || !(e instanceof ServerUnreachable) || e.waited) throw e
      await new Promise((r) => setTimeout(r, RETRY_MS))
      return ask()
    })
    reachLog.ok()
    return got
  } catch (e) {
    // 409는 버전이 달라 읽기만이라는 안내다: 오류로 적지 않는다
    if (!(e instanceof ServerRefused)) reachLog.fail(logLine(method, e))
    throw e
  }
}

/** 서버의 에이전트 설정을 읽기만 한다 (설정 화면 routes/settings.ts와 routes/settingsNow.ts가 함께 쓴다). got = 서버가 보내지 않은 칸은 이 맥 값(local)으로 채운 것 */
export async function readServerSettings(cfg: ServerConfig, local: AgentSettings, init: { lang?: string | undefined } = {}, doFetch: typeof fetch = freshFetch): Promise<{ raw: unknown; got: AgentSettings }> {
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

export const unreachable = (server: string, e: unknown): string => {
  if (e instanceof ServerRefused) return e.message
  const why = e instanceof Error ? e.message : String(e)
  return failedHow(e) === 'unreachable'
    ? t(`서버(${server})에 닿지 않아 피드백 자동 처리 설정을 읽거나 바꾸지 못했습니다: ${why}`, `Could not reach the server (${server}) to read or change feedback handling: ${why}`)
    : t(`서버(${server})가 오류로 답해 피드백 자동 처리 설정을 읽거나 바꾸지 못했습니다: ${why}`, `The server (${server}) answered with an error, so feedback handling could not be read or changed: ${why}`)
}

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
