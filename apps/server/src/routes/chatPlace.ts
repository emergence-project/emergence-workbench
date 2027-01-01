// 대화를 서버에서 (11/20 사용자 "맥북/맥미니 어디서든 대화가 메인 서버에서 동기화" → 「A 서버에서 돌리기」):
// 서버로 정한 컴퓨터가 있고 이 컴퓨터가 서버가 아니면, 이 컴퓨터의 대화 · 중앙 · 방 요청을 서버로 넘기고 서버의 대화 알림을 받아 화면에 다시 알린다.
// 그래서 어느 맥에서 열든 서버에서 도는 같은 대화를 보고 이어 쓴다.
// 이 컴퓨터에서 돈 대화(예전 대화 · 새 대화에서 「이 맥」을 고른 것)는 이 컴퓨터에서 그대로 돌고, 목록에 「이 맥」(local)으로 함께 보인다 (11/20 「그렇게하자」)
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import WebSocket from 'ws'
import { SETTING_SAVES } from '@rw/core'
import { CentralState as CentralStateShape, ChatFindQuery, ChatFound as ChatFoundShape, ChatList as ChatListShape, type CentralKid, type CentralState, type ChatFound, type ChatHit, type ChatList, type ChatRow } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/devices'
import { SHARED_CONTRACT, contractGap } from '@rw/core/contract/sharedVersion'
import { TerminalAsk } from '@rw/core/contract/terminal'
import { centralOnly, centralRelayed } from '../agentSettingCard.js'
import { TICKET_PATH } from '../appKey.js'
import { parseBody, replies } from '../contract.js'
import { archiveStamp, inList, listAsk, type ListAsk } from '../agentChatsList.js'
import { machineName } from '../backup.js'
import { DEVICE_KEY_HEADER, readServerConfig, type ServerConfig } from '../deviceServer.js'
import { freshFetch } from '../freshFetch.js'
import { askServer, remoteServer } from '../serverRelay.js'
import { contractHeader, readOnlyNote } from '../sharedContract.js'
import { t } from '../i18n.js'
import { repeat } from '../scheduler.js'
import type { WorkbenchEvent } from '../watcher.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

/** 서버로 넘기는 경로: 에이전트 대화 · 중앙 · 방 · 토론 · 지금 도는 일 · 대화가 만든 시안 (토론이 빠져 있어 서버의 토론을 끝내거나 설정하면 이 컴퓨터가 받아 「대화가 없음」이 됐다, 11/21) */
export const CHAT_PREFIXES = ['/api/agent-chats', '/api/agent-central', '/api/agent-room', '/api/agent-debate', '/api/agent-work', '/api/agent-mockups']
/** 서버로 넘기는 낱 경로: 피드백을 에이전트에게 맡기기 (맡기는 것은 서버 한 곳에서, 11/20), 앱 밖 에이전트의 피드백 맡기 · 처리 기록 (맡은 대화를 아는 서버에서, 12/1) · 맡음 풀기 (12/8), 피드백이 기다리는 PR과 그 대화에 합치기 요청 (명세 145), 피드백과 대화의 연결 (명세 155) */
export const CHAT_PATHS = ['/api/feedback/hand-off', '/api/feedback/wait', '/api/feedback/wait/request', '/api/feedback/links', '/api/agent-feedback/take', '/api/agent-feedback/answer', '/api/agent-feedback/release']
/** 서버 알림 가운데 대화 알림만 모양을 확인해 꺼낸다 */
export function relayed(v: unknown): WorkbenchEvent | null {
  if (!v || typeof v !== 'object') return null
  const o = Object.fromEntries(Object.entries(v))
  const research = typeof o.research === 'string' ? o.research : null
  const id = typeof o.id === 'string' ? o.id : null
  if (research === null || id === null) return null
  if (o.type === 'agent-chat') return { type: 'agent-chat', research, id }
  if (o.type === 'agent-draft' && typeof o.text === 'string') return { type: 'agent-draft', research, id, text: o.text }
  return null
}
/** 넘길 때 함께 보내는 머리 */
const PASS_HEADERS = ['content-type', 'x-rw-lang', 'accept']
/**
 * 사용자가 화면에서 눌러야만 하는 길 (카드의 답 · 차례 카드, routes/agentCentral.ts · 작업의 차례, routes/agentBoard.ts · 주 대화 만들기 · 열기 · 새로 시작, routes/agentChats.ts · 명세 맡기기, routes/appSpecs.ts): 그 라우트는 MCP 입구의 표시(x-rw-agent)가 붙은 요청을 거절한다.
 * 넘길 때는 그 표시가 떨어지므로(PASS_HEADERS) 서버는 화면의 요청으로 본다: 표시가 붙어 온 요청은 넘기지 않고 여기서 거절한다.
 * 카드의 길(…-card)은 이름으로 모두 막는다. 그런 라우트를 더하고 여기에 빠뜨리면 chatPlace.test.ts가 알린다 (12/26 피드백 14:05: 폴더 요청 카드 등 여덟 길이 빠져 있었다)
 */
const SCREEN_ONLY = /^\/api\/(?:agent-central\/(?:messages|project-draft)|agent-chats\/(?:main|models\/update|[^/]+\/(?:[a-z]+-card|answer|moved-undo|turns|work-order|open-main|main-fresh))|agent-work\/specs\/take|feedback\/wait\/request)$/
/** 읽기지만 사용자의 화면에만 주는 길 (지난 대화의 글, routes/agentChatPast.ts). 맞은 라우트의 이름으로 본다 */
const SCREEN_READ = ['/api/agent-chats/find', '/api/agent-chats/:id/older']

/**
 * 대화의 계정을 지정할 수 있는 길. 돈이 들 수 있는 계정은 사용자만 고르는데(12/25), 서버의 계정이 그런지는 여기서 모르고 서버는 넘긴 요청의 표시를 보지 못한다:
 * 화면의 요청이 아니면 계정을 지정한 채로 넘기지 않는다. 클라우드를 고른 요청도 같다 (명세 154)
 */
const PICKS = /^\/api\/(?:agent-chats(?:\/[^/]+\/settings)?|agent-central\/messages|agent-work\/specs\/take)$/
/** 돈이 드는 계정 카드의 답 (명세 140)과 클라우드 카드의 답 (명세 154): 위와 같이 화면의 요청만 넘긴다. 표시 없는 요청도 여기서 거절한다 */
const PICK_CARD = /^\/api\/agent-chats\/[^/]+\/(?:account|cloud)-card$/
/** 설정 제안 카드의 답 (명세 139)도 같다: 받는 서버는 기기 열쇠만 보고 사용자의 답으로 믿는다 */
const SETTING_CARD = /^\/api\/agent-chats\/[^/]+\/setting-card$/
/** 지침 제안 카드의 답 (명세 126)도 같다 */
const GUIDE_CARD = /^\/api\/agent-chats\/[^/]+\/guide-card$/
/** 중앙의 설정 제안과 그 목록 (명세 139): 중앙 대화의 도구인지는 그 대화가 도는 이 컴퓨터만 안다. 여기서 확인하고, 확인했다는 표시를 붙여 넘긴다 */
const SETTING_ASK = /^\/api\/agent-central\/settings?$/
const picks = (b: unknown): boolean => !!b && typeof b === 'object' && (('account' in b && b.account !== undefined) || ('cloud' in b && b.cloud !== undefined) || ('start' in b && picks(b.start)))

export const isChatPath = (url: string): boolean => {
  const p = url.split('?')[0] ?? ''
  return CHAT_PATHS.includes(p) || CHAT_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`))
}

/** 이 컴퓨터의 대화 (routes/agentChats.ts가 알린다): 그 대화의 요청은 넘기지 않는다 */
export interface LocalChats { has(id: string): boolean; list(rid?: string, also?: boolean): ChatRow[]; find?(q: string, stopped: () => boolean): Promise<ChatHit[]>; /** 이 컴퓨터에 남은 중앙의 하위 대화 */ kids?(): CentralKid[]; /** 이 컴퓨터의 이름으로 백업했는데 이 컴퓨터에 없는 대화의 id (agentShare.ts) */ lost?(): ReadonlySet<string> }
const locals = new WeakMap<FastifyInstance, LocalChats>()
export function setLocalChats(app: FastifyInstance, l: LocalChats): void { locals.set(app, l) }

/** 대화가 돌 컴퓨터가 답하는 목록. ?here=1이면 서버로 넘기지 않는다 */
const HERE_LISTS = ['/api/agent-chats/cloud', '/api/agent-chats/agents', '/api/agent-chats/models', '/api/agent-chats/models/update', '/api/agent-chats/extras']
/**
 * 에이전트의 더하기 · 삭제 · 연결 확인 (routes/acpAgents.ts): 늘 이 컴퓨터의 것이고, ?at=server를 붙인 것만 서버로 넘긴다 (12/30, 설정에서 서버를 고른 때).
 * 확장의 켜기 · 끄기(routes/plugins.ts)와 설정 제안 카드가 읽고 저장하는 설정도 같다: 서버에서 도는 중앙의 카드를 이 컴퓨터에서 승인할 때 (명세 139)
 */
const askedAtServer = (req: FastifyRequest, route: string): boolean => {
  if (new URL(req.url, 'http://x').searchParams.get('at') !== 'server') return false
  return /^\/api\/(?:acp-agents|plugins)(?:\/|\?|$)/.test(req.url) || (req.method === 'GET' ? CARD_READS.includes(route) : CARD_SAVES.includes(`${req.method} ${route}`))
}
/** 계정을 고르는 길은 넘기지 않는다: 그 라우트가 돈이 드는 계정인지 보고 앱 비밀번호를 확인한 뒤 스스로 서버로 넘긴다 (routes/claudeAccounts.ts) */
const CARD_SAVES = SETTING_SAVES.filter((x) => !x.endsWith('/roles'))
/** 설정 제안 카드가 읽는 응답. 화면만 읽는다: 중앙은 settings_read로 걸러진 값을 본다 */
const CARD_READS = ['/api/settings', '/api/settings/agents', '/api/settings/sync', '/api/settings/ai-key', '/api/settings/codex', '/api/multi-device']
/** 카드를 여는 길 가운데 대화 id를 주소가 아니라 몸(chat)에 싣는 것 (feedback_add · guide_propose): 이 컴퓨터의 대화면 넘기지 않는다 */
const CARD_ADDS = ['/api/agent-central/feedback/add', '/api/agent-central/guide/add']
/**
 * 중앙이 대화 하나를 다루는 길 (chat_send · chat_answer · chat_close · chat_move · chat_archive · chat_unarchive · chat_review · pr_hold): 대화 id를 몸(id)에 싣는다. 이 컴퓨터의 대화면 넘기지 않는다.
 * 중앙이 이 컴퓨터에서 돌던 중에 서버를 다른 컴퓨터로 정하면, 하위 대화는 여기 있는데 말은 서버로 가 「대화가 없음」(404)이 됐다 (12/30 피드백)
 */
const KID_ACTS = ['send', 'answer', 'close', 'move', 'archive', 'unarchive', 'review', 'hold'].map((x) => `/api/agent-central/${x}`)
/** 요청 몸의 chat(central_help · CARD_ADDS) · id(KID_ACTS)가 이 컴퓨터의 대화인가 */
const localChatIn = (body: unknown, local: LocalChats | undefined, key: 'chat' | 'id' = 'chat'): boolean => {
  const id: unknown = body && typeof body === 'object' ? Object.entries(body).find(([k]) => k === key)?.[1] : undefined
  return typeof id === 'string' && !!local?.has(id)
}

/** 경로의 대화 id (/api/agent-chats/<id>/… · /api/agent-mockups/<id>/… · /api/agent-debate/<id>/…) */
function chatIdOf(url: string): string | null {
  const m = /^\/api\/agent-(?:chats|mockups|debate)\/([^/?]+)/.exec(url)
  if (!m?.[1]) return null
  let id = m[1]
  try { id = decodeURIComponent(id) } catch { /* 풀 수 없는 글자(%)가 든 주소: 이 컴퓨터의 대화일 수 없으니 적힌 그대로 본다 */ }
  return !['agents', 'models', 'extras', 'host', 'find', 'files'].includes(id) ? id : null
}

/** 서버 목록에 이 컴퓨터의 대화를 「이 맥」으로 더한다. 서버가 개인 저장소로 받은 이 컴퓨터의 대화(읽기만)는 빼서 두 번 보이지 않게. 이 컴퓨터에 없는 것(lost: 이름이 같은 옛 컴퓨터의 대화)은 둔다 */
export function mergeLists(server: ChatList, local: ChatRow[], me: string, lost?: ReadonlySet<string>): ChatList {
  const mine = new Set(local.map((c) => c.id))
  const rows = [...server.chats.filter((c) => !mine.has(c.id) && (c.machine !== me || lost?.has(c.id))), ...local.filter((c) => !c.machine).map((c) => ({ ...c, local: true }))]
  return { ...server, chats: rows.sort((a, b) => b.updated.localeCompare(a.updated)) }
}

/** 나눠 물은 목록(part)에 이 컴퓨터의 대화를 더한다. local = 이 컴퓨터의 모든 대화. 앞 버전의 서버는 나누지 않고 모두 보내니(지문이 없다) 그때는 우리도 나누지 않는다 */
export function mergePart(server: ChatList, local: ChatRow[], me: string, { rid, also, part }: ListAsk, lost?: ReadonlySet<string>): ChatList {
  const whole = part === 'live' && server.archive === undefined, merged = mergeLists(server, local, me, lost)
  if (part === 'archive') return { ...merged, chats: merged.chats.filter((c) => c.archived) }
  const chats = merged.chats.filter((c) => (!c.local || inList(c, rid, also)) && (whole || !c.archived))
  return whole ? { ...merged, chats } : { ...merged, chats, archive: archiveStamp(local, server.archive) }
}

export interface ChatPlaceDeps {
  /** 다른 컴퓨터에 닿는 방법 (시험에서 바꾼다) */
  fetch?: typeof fetch
  socket?: (url: string, headers: Record<string, string>) => { on(ev: string, fn: (...a: unknown[]) => void): void; close(): void }
  /** 앱 서버가 켜진 뒤 첫 연결까지, 끊긴 뒤 다시 잇기까지, 「다시 잇는 중」으로 보는 동안 (시험에서 줄인다) */
  firstConnect?: number
  retryMs?: number
  graceMs?: number
}

/** 이어졌던 서버 알림이 끊긴 뒤 다시 잇기까지 */
export const RETRY_MS = 5_000
/** 끊긴 뒤 이만큼은 「다시 잇는 중」으로 보고 「오프라인 사본」을 보이지 않는다 (9d 추천안, 사용자 결정 대기) */
export const RECONNECT_GRACE_MS = 60_000

/**
 * 서버 화면이 다른 컴퓨터의 창에서 열리는가 (9c 추천안, 사용자 결정 대기): 서버의 첫 화면(`/`)을 열쇠 없이 한 번 물어 200이면 예.
 * 401이면(열쇠를 요구하는 서버, appKey.ts) 기기 열쇠로 한 번만 쓰는 번호를 받을 수 있는지 본다. 둘 다 아니면 상단바에 서버 화면 열기를 보이지 않는다
 */
export async function serverPageOpens(url: string, doFetch: typeof fetch = freshFetch, secret?: string): Promise<boolean> {
  try {
    const r = await doFetch(`${url}/`, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10_000) })
    await r.arrayBuffer().catch(() => undefined)
    return r.status === 200 || (r.status === 401 && !!secret && (await serverOpenPath(url, secret, doFetch)) !== null)
  } catch { return false }
}

/** 서버 화면을 여는 한 번만 쓰는 경로 (`/__open?t=…`). 서버가 열쇠를 쓰지 않거나(옛 판 · 예제) 닿지 않으면 null */
export async function serverOpenPath(url: string, secret: string, doFetch: typeof fetch = freshFetch): Promise<string | null> {
  try {
    const r = await doFetch(`${url}${TICKET_PATH}`, { method: 'POST', headers: { [DEVICE_KEY_HEADER]: secret }, redirect: 'manual', signal: AbortSignal.timeout(10_000) })
    if (r.status !== 200) { await r.arrayBuffer().catch(() => undefined); return null }
    const v: unknown = await r.json()
    // 서버가 준 글을 주소로 쓴다: 정한 꼴만 받는다
    return v && typeof v === 'object' && 'open' in v && typeof v.open === 'string' && /^\/__open\?t=[\w-]+$/.test(v.open) ? v.open : null
  } catch { return null }
}

/**
 * app.ts에서 라우트보다 먼저 건다 (preHandler가 모든 라우트에 걸리게).
 * 서버 쪽에서는 따로 할 일이 없다: 넘어온 요청은 기기 열쇠로 들어와(appKey.ts) 평소 라우트가 받는다
 */
export function registerChatPlace(app: FastifyInstance, ctx: Pick<RouteContext, 'opts' | 'broadcast' | 'serverContract' | 'registry' | 'terminalShare' | 'toServer'>, deps: ChatPlaceDeps = {}): void {
  const { opts, broadcast } = ctx
  const doFetch = deps.fetch ?? freshFetch
  // 잇기 한도 10초 (11/30 재검토): 서버 맥이 잠들어 패킷이 버려지면 OS 한도(~75초)까지 「모름」으로 남았다
  const openSocket = deps.socket ?? ((url: string, headers: Record<string, string>) => new WebSocket(url, { headers, handshakeTimeout: 10_000 }))
  const retryMs = deps.retryMs ?? RETRY_MS
  const graceMs = deps.graceMs ?? RECONNECT_GRACE_MS
  const dirs = () => [opts.backup?.dir, opts.personalDir]
  let live = false
  let error: string | undefined

  /** 지금 넘길 서버 (없으면 이 컴퓨터에서) */
  const remote = (): ServerConfig | null => remoteServer(opts)
  ctx.toServer = (path, body) => { const cfg = remote(); return cfg && askServer(cfg, path, { method: 'POST', body }, doFetch) }
  /** 서버와 계약 번호가 다른가 (11/29 결정 14): 서버의 번호는 기기 알림의 답에서 안다. 아직 모르면(알리기 전) 같다고 본다: 서버 쪽 문지기가 한 번 더 본다 */
  const gap = () => (ctx.serverContract === undefined ? null : contractGap(SHARED_CONTRACT, ctx.serverContract))

  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    // 라우터가 맞춘 라우트의 무늬로도 견준다 (라우터가 다르게 읽을 주소는 앞에서 oddPath가 거절한다, hostGuard.ts)
    const pathOnly = req.url.split('?')[0] ?? '', route = req.routeOptions.url ?? pathOnly
    const read = req.method === 'GET' || req.method === 'HEAD'
    const hits = (re: RegExp) => re.test(route) || re.test(pathOnly)
    const atServer = askedAtServer(req, route)
    if (!atServer && !isChatPath(route) && !isChatPath(pathOnly)) return
    if (req.headers['x-rw-agent'] !== undefined && (read ? SCREEN_READ.includes(route) || (atServer && CARD_READS.includes(route)) : atServer || hits(SCREEN_ONLY))) return reply.status(403).send({ error: t('사용자가 화면에서 직접 누르는 일입니다. 에이전트 도구로는 하지 못합니다', 'Only the user does this, on the screen. An agent tool cannot') })
    // 서버에 온 요청(다른 컴퓨터가 넘긴 것)은 다시 넘기지 않는다
    if (req.headers[DEVICE_KEY_HEADER] !== undefined) return
    const cfg = remote()
    // 서버의 목록을 고치라는 요청을 이 컴퓨터에 하지 않는다 (화면을 연 뒤 서버를 뺀 때)
    if (!cfg) return atServer ? reply.status(409).send({ error: t('서버로 정한 컴퓨터가 없습니다. 이 화면을 다시 여세요', 'No computer is set as the server. Open this screen again') }) : undefined
    const local = locals.get(app)
    // 이 컴퓨터의 대화는 이 컴퓨터에서
    const id = chatIdOf(pathOnly)
    if (id && local?.has(id)) return
    // 이 컴퓨터에서 도는 대화가 중앙에게 청하는 중재(central_help, 11/26): 중앙은 서버에서 돌고 서버는 이 대화를 모른다.
    // 전에는 넘겨서 「대화를 찾을 수 없음」(404)이 돌아왔다. 넘기지 않고, 에이전트가 사용자에게 직접 말하게 까닭을 돌려준다
    if (req.method === 'POST' && pathOnly === '/api/agent-central/help' && localChatIn(req.body, local)) {
      const name = cfg.label ?? cfg.machine
      return reply.status(409).send({ error: t(`이 대화는 이 컴퓨터에서 돌고 중앙은 서버(${name})에서 돌아, 중앙에 청할 수 없습니다. 사용자에게 직접 말하세요`, `This conversation runs on this computer and Central runs on the server (${name}), so Central cannot be asked. Tell the user instead`) })
    }
    // 이 컴퓨터에서 도는 대화의 피드백 카드(feedback_add, 12/2): 카드는 그 대화에 열리니 이 컴퓨터에서 연다.
    // 전에는 서버로 넘겨 서버가 이 대화를 몰라 「No such conversation」(404)이 돌아왔다 (12/2 피드백 「검수 대화 #2」: 「지금 검수」로 이 컴퓨터에 열린 검수 대화). 지침 제안 카드(guide_propose)도 같다 (12/27)
    if (req.method === 'POST' && CARD_ADDS.includes(pathOnly) && localChatIn(req.body, local)) return
    if (req.method === 'POST' && KID_ACTS.includes(pathOnly) && localChatIn(req.body, local, 'id')) return
    // 새 대화에서 「이 맥」을 고른 것
    if (req.method === 'POST' && pathOnly === '/api/agent-chats' && req.body && typeof req.body === 'object' && 'here' in req.body && req.body.here === true) return
    // 「이 맥」에서 돌 대화의 클라우드 (명세 154) · 에이전트 · 모델 · 스킬 목록: 설치와 로그인은 컴퓨터마다다 (12/30: 이 맥에 더한 에이전트가 서버의 목록에 없어 보이지 않았다)
    if (HERE_LISTS.includes(pathOnly) && new URL(req.url, 'http://x').searchParams.get('here') === '1') return
    // 올리는 파일(12/26)은 그 대화가 도는 컴퓨터로: 이 컴퓨터의 대화이거나 「이 맥」을 고른 새 대화면 여기서 받는다
    if (pathOnly === '/api/agent-chats/files' || pathOnly === '/api/agent-chats/files/crop') { const q = new URL(req.url, 'http://x').searchParams; if (q.get('here') === '1' || local?.has(q.get('chat') ?? '')) return }
    const asksSetting = hits(SETTING_ASK)
    if (asksSetting) centralOnly(req.headers)
    if (hits(SETTING_CARD) && !fromScreen(req)) return reply.status(403).send({ error: t('설정 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a settings card, on the card in that conversation') })
    if (hits(GUIDE_CARD) && !fromScreen(req)) return reply.status(403).send({ error: t('지침 제안 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a guidance card, on the card in that conversation') })
    // 서버는 기기 열쇠만 보고 사용자의 것으로 믿으므로 설정을 저장하는 길은 화면의 요청만 넘긴다
    if (SETTING_SAVES.includes(`${req.method} ${route}`) && !fromScreen(req)) return reply.status(403).send({ error: t('설정은 사용자가 화면에서만 바꿉니다', 'Only the user changes settings, on the screen') })
    if ((hits(PICK_CARD) || (hits(PICKS) && picks(req.body))) && !fromScreen(req)) return reply.status(403).send({ error: t('대화의 계정과 클라우드는 사용자가 화면에서만 고릅니다', 'Only you can pick the account or the cloud of a conversation, on the screen') })
    // 버전이 달라 읽기만: 고치는 요청은 서버에 보내지 않고 어느 쪽을 업데이트할지 알린다
    const g = req.method === 'GET' || req.method === 'HEAD' ? null : gap()
    if (g) return reply.status(409).send({ error: readOnlyNote(g, 'here', cfg.label ?? cfg.machine) })
    const headers: Record<string, string> = { [DEVICE_KEY_HEADER]: cfg.secret, ...contractHeader(), ...(asksSetting && centralRelayed()) }
    for (const h of PASS_HEADERS) { const v = req.headers[h]; if (typeof v === 'string') headers[h] = v }
    const body = req.method === 'GET' || req.method === 'HEAD' || req.body === undefined ? undefined
      : Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
    try {
      const started = performance.now()
      const r = await doFetch(`${cfg.url}${req.url}`, { method: req.method, headers, body, signal: AbortSignal.timeout(60_000) })
      let buf = Buffer.from(await r.arrayBuffer())
      error = undefined
      // 목록이면 이 컴퓨터의 대화를 함께
      if (req.method === 'GET' && pathOnly === '/api/agent-chats' && r.ok && local) {
        const ask = listAsk(Object.fromEntries(new URL(req.url, 'http://x').searchParams))
        // 서버 앞의 프록시가 JSON이 아닌 글(로그인 쪽 등)을 돌려주면 받은 그대로 넘긴다: 서버에 닿지 않은 것이 아니다
        let got: unknown
        try { got = JSON.parse(buf.toString('utf8')) } catch { got = undefined }
        const parsed = ChatListShape.safeParse(got)
        if (parsed.success) buf = Buffer.from(JSON.stringify(ask.part ? mergePart(parsed.data, local.list(), machineName(), ask, local.lost?.()) : mergeLists(parsed.data, local.list(ask.rid, ask.also), machineName(), local.lost?.())))
      }
      // 이 컴퓨터에서 도는 중앙의 chat_list: 이 컴퓨터에 있는 하위 대화를 더한다 (12/30 피드백). 화면은 서버의 중앙을 보이므로 에이전트의 요청에만
      const kids = req.method === 'GET' && pathOnly === '/api/agent-central' && req.headers['x-rw-agent'] !== undefined && r.ok ? local?.kids?.() ?? [] : []
      if (kids.length) {
        let got: unknown
        try { got = JSON.parse(buf.toString('utf8')) } catch { got = undefined }
        const parsed = CentralStateShape.safeParse(got), mine = new Set(kids.map((k) => k.id))
        if (parsed.success) buf = Buffer.from(JSON.stringify({ ...parsed.data, kids: [...parsed.data.kids.filter((k) => !mine.has(k.id)), ...kids].sort((a, b) => b.updated.localeCompare(a.updated)) } satisfies CentralState))
      }
      // 글에서 찾기: 이 컴퓨터의 대화에서 찾은 것을 더한다 (서버가 받아 둔 이 컴퓨터의 사본은 뺀다)
      const asked = req.method === 'GET' && pathOnly === '/api/agent-chats/find' && r.ok && local?.find ? ChatFindQuery.safeParse(req.query) : null
      if (asked?.success && local?.find) {
        let got: unknown
        try { got = JSON.parse(buf.toString('utf8')) } catch { got = undefined }
        const parsed = ChatFoundShape.safeParse(got)
        if (parsed.success) buf = Buffer.from(JSON.stringify({ hits: [...parsed.data.hits.filter((h) => !local.has(h.id)), ...await local.find(asked.data.q, () => reply.raw.destroyed)] } satisfies ChatFound))
      }
      const type = r.headers.get('content-type')
      if (type) void reply.header('content-type', type)
      // 넘기는 데 든 시간(서버까지 오가기 + 서버 처리). 브라우저 개발 도구 › Network › Timing에 relay로 보인다
      void reply.header('server-timing', `relay;dur=${(performance.now() - started).toFixed(1)}`)
      return reply.status(r.status).send(buf)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      const name = cfg.label ?? cfg.machine
      return reply.status(503).send({ error: t(`서버(${name})에 닿지 않습니다. 서버가 켜져 있고 Tailscale이 이어졌는지 보세요. 설정 › 여러 기기로 쓰기에서 대화를 이 컴퓨터에서 돌리게 바꿀 수도 있습니다`, `Cannot reach the server (${name}). Check that it is on and Tailscale is connected, or run conversations on this computer in Settings › Use on several devices`) })
    }
  })

  // 낱 대화의 답에도 목록(mergeLists)처럼 「이 맥」(local)을 적는다: 화면이 그 대화의 에이전트 · 모델 · 클라우드를 이 컴퓨터에 묻는다.
  // 전에는 목록에만 적어, 연 대화가 서버에서 도는 것으로 보였다 (12/30)
  app.addHook('preSerialization', async (req: FastifyRequest, _reply: FastifyReply, payload: unknown) => {
    if (!payload || typeof payload !== 'object' || !('chat' in payload) || !isChatPath(req.url) || req.headers[DEVICE_KEY_HEADER] !== undefined || !remote()) return payload
    const c = payload.chat
    if (!c || typeof c !== 'object' || !('id' in c) || typeof c.id !== 'string' || ('machine' in c && c.machine) || !locals.get(app)?.has(c.id)) return payload
    return { ...payload, chat: { ...c, local: true } }
  })

  // 서버의 대화 알림을 받아 이 컴퓨터 화면에 다시 알린다 (끊기면 1분 안에 다시 잇는다)
  let sock: ReturnType<typeof openSocket> | null = null
  let sockFor: string | null = null
  // 연결 표시 (1단계, 11/30 검토): 지금 서버로 첫 연결 시도가 끝났는가(checkedFor), 한 번이라도 이어졌는가(everLive),
  // 이어졌다가 끊긴 때(downAt). 앱 서버가 막 켜져 아직 모를 때 「오프라인 사본」을 보이거나 「닿으면 서버 화면」을 놓치지 않게
  let checkedFor: string | null = null
  let everLive = false
  let downAt: number | null = null
  let stopped = false
  /** 서버 화면이 열쇠 없이 열리는가 (주소마다, 서버에 닿을 때 다시 본다) */
  const pageOk = new Map<string, boolean>()
  const checkPage = (cfg: ServerConfig) => { void serverPageOpens(cfg.url, doFetch, cfg.secret).then((ok) => { pageOk.set(cfg.url, ok) }) }
  const close = () => { live = false; sockFor = null; const s = sock; sock = null; try { s?.close() } catch { /* 이미 닫힘 */ } }
  const connect = () => {
    if (stopped) return
    const cfg = remote()
    const key = cfg ? `${cfg.url} ${cfg.secret}` : null
    if (key === sockFor && sock) return
    // 다른 서버로 바뀌면 처음부터 다시 따진다
    if (key !== checkedFor) { checkedFor = null; everLive = false; downAt = null }
    close()
    if (!cfg || !key) return
    sockFor = key
    let s: ReturnType<typeof openSocket>
    try { s = openSocket(`${cfg.url.replace(/^http/, 'ws')}/api/events`, { [DEVICE_KEY_HEADER]: cfg.secret }) } catch (e) {
      // 잇기를 시작하지도 못함(주소가 잘못됨 등): 닿지 않는 것으로 알고 다음 차례에 다시 (11/30 재검토: 그러지 않으면 영원히 「모름」)
      sockFor = null; live = false; checkedFor = key
      error = e instanceof Error ? e.message : String(e)
      return
    }
    sock = s
    s.on('open', () => {
      if (sock !== s) return
      live = true; error = undefined; checkedFor = key; everLive = true; downAt = null
      checkPage(cfg)
    })
    s.on('message', (data: unknown) => {
      try {
        const said: unknown = JSON.parse(String(data))
        // 서버의 에이전트가 이 컴퓨터에서 연 터미널을 읽는다 (12/31 피드백 22:11, terminalFar.ts). 답하지 못하면 서버가 기다리다 그만둔다 (까닭은 askServer가 남긴다)
        const ask = TerminalAsk.safeParse(said)
        if (ask.success) {
          const share = ctx.terminalShare?.(ask.data)
          if (share) void askServer(cfg, '/api/devices/terminal', { method: 'POST', body: share }, doFetch).catch(() => undefined)
          return
        }
        const e = relayed(said)
        if (e) broadcast(e)
      } catch { /* 모르는 글은 버린다 */ }
    })
    s.on('error', (err: unknown) => { if (sock === s) error = err instanceof Error ? err.message : String(err) })
    s.on('close', () => {
      if (sock !== s) return
      sock = null; live = false; sockFor = null; checkedFor = key
      if (everLive && downAt === null) downAt = Date.now()
      // 이어져 있다가 끊겼으면 1분을 기다리지 않고 곧 다시 잇는다 (서버가 다시 시작할 때). 끊긴 지 graceMs가 지나면 60초 주기(repeat)에만 맡긴다
      if (downAt !== null && Date.now() - downAt < graceMs) setTimeout(connect, retryMs).unref()
    })
  }
  if (!opts.sandbox) repeat(app, { first: deps.firstConnect ?? 3_000, every: 60_000, run: async () => { connect(); const r = remote(); if (r && live) checkPage(r) } })
  app.addHook('onClose', async () => { stopped = true; close() })

  const view = (): C.ChatPlace => {
    // 예제 모드: 이 컴퓨터가 서버라 상단바에 연결 표시가 없다
    if (opts.sandbox) return { server: { machine: 'studio', label: 'Mac Studio', this: true }, remote: false, live: false, checked: true, open: ctx.registry.openServer }
    const cfg = readServerConfig(dirs())
    const r = remote()
    const g = r ? gap() : null
    const isLive = !!r && live
    const ok = r ? pageOk.get(r.url) : undefined
    const key = r ? `${r.url} ${r.secret}` : null
    return {
      server: cfg ? { machine: cfg.machine, ...(cfg.label && { label: cfg.label }), this: cfg.machine === machineName() } : null,
      remote: !!r, live: isLive,
      ...(r && error && { error }),
      ...(g && { readOnly: g }),
      // 첫 연결 시도가 끝났고, 닿았으면 서버 화면이 열리는지도 알 때
      checked: !r || (checkedFor === key && (!isLive || ok !== undefined)),
      ...(r && !isLive && downAt !== null && Date.now() - downAt < graceMs && { reconnecting: true }),
      // 1단계 「서버에서 열기」 (11/30): 상단바 버튼과 데스크톱 창(main.rs home_server_url)이 이 주소를 연다. 열쇠 없이 열리는 서버일 때만
      ...(r && ok === true && { url: r.url }),
      open: ctx.registry.openServer,
    }
  }
  app.get('/api/chat-place', replies(C.ChatPlace), async (): Promise<C.ChatPlace> => view())
  /** 서버 화면을 열 주소: 서버가 열쇠를 쓰면 한 번만 쓰는 번호가 든다 (appKey.ts). 번호를 주므로 화면의 열쇠가 있어야 한다(GET으로 열지 않는다) */
  app.post('/api/chat-place/go', replies(C.ChatPlaceGo), async (_req, reply): Promise<C.ChatPlaceGo> => {
    const r = remote()
    reply.header('cache-control', 'no-store')
    return { url: r ? `${r.url}${(await serverOpenPath(r.url, r.secret, doFetch)) ?? '/'}` : '/' }
  })
  /** 설정 › 기기 관리 「닿으면 서버 화면으로 열기」: 이 컴퓨터의 config.yaml에만 */
  app.put('/api/chat-place/open', replies(C.ChatPlace), async (req): Promise<C.ChatPlace> => {
    ctx.registry.setOpenServer(parseBody(C.ChatPlaceOpenBody, req.body).on)
    return view()
  })
}
