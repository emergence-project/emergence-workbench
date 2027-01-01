import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { AppPageKey, AppTicket, UNLINKED_HEADER, type PhoneHow } from '@rw/core/contract/phone'
import { browserLang, PAGE_CSP, unlinkedPage, type PageWhy } from './appKeyPage.js'
import { replies } from './contract.js'
import { asLang, currentLang } from './i18n.js'
import { LOCK_CSP, lockPage, type LockWays } from './phoneLockPage.js'
import { WorkbenchError } from './workbench.js'

/**
 * 설치 파일로 깐 앱의 서버 열쇠 (11/8 점검 "공용 PC에서 남의 앱이 열린다").
 * 창(desktop/src-tauri)이 켤 때마다 빈 포트와 열쇠를 새로 만들어 서버에 넘긴다(RW_PORT · RW_KEY).
 * 열쇠가 있으면 서버는 열쇠를 가진 요청만 받는다.
 * - 창: 처음 한 번 `/__open?k=<열쇠>&to=<화면>`으로 들어와 쿠키를 받고, 그 뒤로는 쿠키가 따라간다.
 * - MCP 입구 · 앱이 띄운 에이전트: 머리 `x-rw-key`. 앱 밖에서 등록한 에이전트는 설정 폴더의 server.json에서 주소와 열쇠를 읽는다.
 * 같은 컴퓨터의 다른 사용자 계정이나 다른 프로그램은 열쇠를 모르므로 이 서버를 쓰지 못한다.
 *
 * 저장소에서 돌리는 맥 서비스(5174, 명세 58 PR 2): 열쇠를 설정 폴더의 app-key에 한 번 만들어 다시 켜도 그대로 쓴다. 격리 안의 명령은 그 폴더를 읽지 못한다.
 * - 나눠 주는 동안(required 아님): 열쇠 없는 요청도 받고, 화면을 연 브라우저에 쿠키를 준다. 쓰던 브라우저 · 창 · 폰이 저절로 열쇠를 갖는다.
 * - 요구할 때(required): 열쇠를 가진 요청만 받는다. 화면은 열쇠를 내주지 않는다. 새 브라우저는 앱 아이콘 · `pnpm app:open`으로, 폰은 설정의 QR로 받는다.
 * - 이 컴퓨터의 브라우저: 쿠키에는 열쇠가 아니라 보기 값(viewValue)만 준다. 쿠키는 포트를 가리지 않아, 격리 안의 명령이 다른 포트에 띄운 서버를
 *   브라우저가 부르면(그림 주소 하나로도) 그쪽에도 실린다. 보기 값으로는 화면 파일과 VIEW_PATHS(그림 · PDF · 받기)만 읽는다.
 *   열쇠는 포트마다 따로인 브라우저 저장소(localStorage)에 두고, 화면이 머리 x-rw-key로 보낸다(apps/web/src/api/http.ts).
 * - 폰 · 다른 기기(ts.net): 쿠키에 열쇠 대신 그 기기만의 값을 주고(phoneKeys.ts, 명세 187) Secure로 묶는다. 이 이름의 인증서가 없는 서버에는 브라우저가 보내지 않는다.
 *   값이 없는 폰에는 지문이나 앱 비밀번호로 여는 잠김 화면을 준다(phoneLockPage.ts · phoneUnlock.ts).
 * - QR과 여는 명령의 주소에는 열쇠 대신 한 번만 쓰는 번호(ticket)를 넣는다: 방문 기록에 열쇠가 남지 않게.
 * 예제 모드는 열쇠가 없다.
 */
export const KEY_HEADER = 'x-rw-key'
export const OPEN_PATH = '/__open'
/** 다른 컴퓨터가 서버로 정한 이 컴퓨터에 알리는 경로 (routes/devices.ts의 DEVICE_REMOTE_PATHS와 같게) */
export const DEVICE_PATHS = ['/api/devices/beat', '/api/devices/remote-logout']
/** 한 번만 쓰는 번호를 만드는 경로. 나눠 주는 동안에도 열쇠가 있어야 한다 */
export const TICKET_PATH = '/api/app-key/ticket'
/** 화면이 열쇠를 받는 경로: 나눠 주는 동안, 또는 이미 가진 화면에만 준다 */
export const PAGE_PATH = '/api/app-key/page'
/** 화면이 웹소켓에 열쇠를 싣는 꼴 (브라우저의 웹소켓은 머리를 붙이지 못한다) */
export const WS_PREFIX = 'rw-key.'
/** 폰의 잠김 화면이 부르는 경로 (phoneUnlock.ts). 열쇠 없이 부르므로 여기 말고 더하지 않는다 */
export const UNLOCK_PATHS = ['/__unlock/options', '/__unlock/passkey', '/__unlock/password']
/** 번호를 쓸 수 있는 동안 */
export const TICKET_MS = 10 * 60_000
/** 브라우저가 쿠키를 가장 오래 두는 동안(400일). 화면을 열 때마다 다시 센다 */
export const KEEP_SECONDS = 400 * 86_400
export const keyCookie = (port: number): string => `rw_k_${port}`

/** 쿠키에 넣는 보기 값. 열쇠에서 뽑지만 거꾸로 열쇠를 알 수는 없다 */
export const viewValue = (key: string): string => crypto.createHmac('sha256', key).update('view').digest('hex').slice(0, 48)

/** 화면이 머리를 붙이지 못하고 브라우저가 바로 여는 주소: 그림 · PDF · 받기(연구 저장소의 파일 · 원고 묶음도) · 구글이 돌려보내는 쪽(열쇠로 연 로그인의 state가 있어야 한다). 보기 값만으로 GET한다. 새로 더할 때는 고치거나 비밀을 주는 주소가 아닌지 본다 */
const VIEW_PATHS = [
  /^\/api\/(feedback\/picture|study\/asset|concepts\/asset|figures\/file|deadlines\.ics|google\/callback|papers\/peek\/pdf)$/,
  /^\/api\/(agent-mockups\/[^/]+\/[^/]+|latex-templates\/[^/]+\/preview\.pdf|latex-setup\/download\/[^/]+|library\/notes\/[^/]+\/[^/]+\/pdf|network\/people\/[^/]+\/photo|papers\/[^/]+\/pdf)$/,
  /^\/api\/researches\/[^/]+\/(image|export|file\/raw|manuscript\/asset|manuscript\/pdf|materials\/[^/]+|outputs\/[^/]+\/file|topics\/[^/]+\/image)$/,
]
/** 보기 값으로 열리는 주소인가: 화면 파일과 VIEW_PATHS */
export const viewable = (pathOnly: string): boolean => (/^\/api(\/|$)/i.test(pathOnly) ? VIEW_PATHS.some((p) => p.test(pathOnly)) : true)

function same(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return undefined
}

/** 이 요청이 열쇠를 가졌는지 (머리 · 웹소켓의 프로토콜 · 쿠키). 보기 값은 열쇠가 아니다 */
export function hasKey(headers: Record<string, string | string[] | undefined>, key: string, port: number): boolean {
  const h = headers[KEY_HEADER]
  if (typeof h === 'string' && same(h, key)) return true
  const ws = headers['sec-websocket-protocol']
  if (typeof ws === 'string' && ws.split(',').some((p) => p.trim().startsWith(WS_PREFIX) && same(p.trim().slice(WS_PREFIX.length), key))) return true
  const cookie = headers.cookie
  const c = cookieValue(typeof cookie === 'string' ? cookie : undefined, keyCookie(port))
  return c !== undefined && same(c, key)
}

/** 저장소에서 돌리는 서버의 열쇠: 없으면 만든다 (이 사용자만 읽는다). 비었거나 깨졌으면 새로 만든다 */
export function ensureServerKey(configDir: string): string {
  const file = path.join(configDir, 'app-key')
  const read = () => { try { const k = fs.readFileSync(file, 'utf8').trim(); return /^[0-9a-f]{48}$/.test(k) ? k : null } catch { return null } }
  const kept = read()
  if (kept) return kept
  fs.mkdirSync(configDir, { recursive: true })
  const key = crypto.randomBytes(24).toString('hex')
  fs.writeFileSync(file, `${key}\n`, { mode: 0o600 })
  try { fs.chmodSync(file, 0o600) } catch { /* 윈도우: 사용자 폴더의 권한을 따른다 */ }
  return key
}

/** 번호를 만든 쪽: 이 컴퓨터의 화면(QR · 여는 명령), 다른 컴퓨터의 앱, 폰마다의 값을 가진 기기(그 번호) */
export type TicketFrom = 'key' | 'computer' | { phone: string }
/** 한 번만 쓰는 번호들. 메모리에만 있다: 서버가 다시 켜지면 모두 못 쓴다 */
export function makeTickets(now: () => number = Date.now, ms = TICKET_MS): { issue(from?: TicketFrom): string; use(code: string): TicketFrom | null } {
  const live = new Map<string, { until: number; from: TicketFrom }>()
  const sweep = () => { for (const [c, t] of live) if (t.until <= now()) live.delete(c) }
  return {
    issue(from = 'key') {
      sweep()
      // 화면을 오래 열어 두어도 쌓이지 않게 오래된 것부터 버린다
      while (live.size >= 100) { const oldest = live.keys().next().value; if (oldest === undefined) break; live.delete(oldest) }
      const code = crypto.randomBytes(24).toString('base64url')
      live.set(code, { until: now() + ms, from })
      return code
    },
    use(code) { sweep(); const t = live.get(code); live.delete(code); return t?.from ?? null },
  }
}

/** `/__open`이 넘겨 보낼 곳: 이 서버 안의 경로만 (`//다른곳`이나 주소는 첫 화면으로). 탭 · 줄바꿈은 브라우저가 지우고 읽어 `/<탭>/다른곳`이 `//다른곳`이 되므로, 제어 문자가 있으면 첫 화면으로 */
export function openTarget(to: unknown): string {
  return typeof to === 'string' && !/[\u0000-\u001f\u007f]/.test(to) && to.startsWith('/') && !to.startsWith('//') && !to.startsWith('/\\') ? to : '/'
}

/** 폰 · 다른 기기가 Tailscale로 연 주소인가. 쿠키를 고르고 격리 켜기를 거절하는 데만 쓴다(routes/appBox.ts): 머리는 꾸밀 수 있어 믿을 근거가 아니다 */
export const viaTailnet = (host: string | undefined): boolean => /\.ts\.net(:\d+)?$/i.test(host ?? '')

/**
 * 열쇠를 이 포트의 브라우저 저장소에 넣고(꼴은 화면의 store.ts와 같게 JSON) 화면으로 넘기는 쪽. 한 번 쓰는 번호나 열쇠를 가진 요청에만 준다.
 * byWindow: 데스크톱 창이 열쇠를 건네며 열었다(k). 다시 열면 이어지는 창이라는 표시를 남긴다 (화면의 api/http.ts windowMayStayOut). 비밀이 아니다
 */
const linkPage = (key: string, to: string, byWindow: boolean): string => `<!doctype html><meta charset="utf-8"><title>Emergence Workbench</title><script>try{localStorage.setItem('rw-key',JSON.stringify(${JSON.stringify(key)}))${byWindow ? ";localStorage.setItem('rw-window-key','true')" : ''}}catch{}location.replace(${JSON.stringify(to).replace(/</g, '\\u003c')})</script>`

/** required: 열쇠 없는 요청을 막는가. keep: 다시 켜도 같은 열쇠라 쿠키를 오래 두는가 (저장소에서 돌리는 서버) */
export interface KeyMode { required: boolean; keep: boolean }

/** 폰마다의 열쇠 (phoneUnlock.ts). 저장소에서 돌리는 서버에만 있다 */
export interface PhoneDoor {
  /** 이 요청을 보낸 이어진 기기의 번호와 그 값. ts.net으로 온 요청의 쿠키만 본다 */
  of(headers: FastifyRequest['headers']): { id: string; token: string } | undefined
  /** 아직 이어진 기기인가 */
  has(id: string): boolean
  /** 새 기기의 값을 만든다 */
  link(how: PhoneHow, agent: string | undefined): string
  saw(id: string): void
  cookie(token: string): string
  /** 잠김 화면에서 쓸 수 있는 길 */
  ways(host: string | undefined): LockWays
}

/**
 * 열쇠 검사와 `/__open`. 다른 훅보다 먼저 건다. 열쇠 없는 요청에는 다시 잇는 법만 답한다: 화면은 화면의 말(x-rw-lang)로, 새로 연 쪽은 브라우저의 말로 한 가지만 적는다
 * 쿠키는 SameSite=Lax: 창의 여는 중 쪽(tauri://)에서 넘어오는 첫 이동에도 실려야 한다. 다른 사이트의 요청은 hostGuard가 막는다
 */
export function registerKeyGate(app: FastifyInstance, key: string, port: number, deviceOk: (headers: Record<string, string | string[] | undefined>) => boolean = () => false, mode: KeyMode = { required: true, keep: false }, phones?: PhoneDoor): void {
  const tickets = makeTickets()
  const base = 'Path=/; HttpOnly; SameSite=Lax'
  const view = viewValue(key)
  /** 줄 쿠키. 설치판(keep 아님)은 켤 때마다 바뀌는 열쇠 그대로다 */
  const ownCookie = () => (!mode.keep ? `${keyCookie(port)}=${key}; ${base}` : `${keyCookie(port)}=${view}; ${base}; Max-Age=${KEEP_SECONDS}`)
  /** 폰 · 다른 기기에 줄 쿠키. 이미 이은 기기에는 그 값의 기한만 늘려 준다 */
  const phoneCookie = (req: FastifyRequest, door: PhoneDoor, how: PhoneHow) => {
    const known = door.of(req.headers)
    return door.cookie(known?.token ?? door.link(how, req.headers['user-agent']))
  }
  /** 이 이름으로 온 요청이면 폰마다의 열쇠를 다루는 곳 */
  const doorOf = (req: FastifyRequest) => (mode.keep && viaTailnet(req.headers.host) ? phones : undefined)
  const langOf = (req: FastifyRequest) => asLang(req.headers['x-rw-lang']) ?? browserLang(req.headers['accept-language']) ?? currentLang()
  /** 다시 잇는 법만 적은 쪽 (appKeyPage.ts). 이어진 뒤에 옛 쪽이 다시 보이지 않게 담아 두지 않는다 */
  const page = (req: FastifyRequest, reply: FastifyReply, why: PageWhy) => {
    const door = doorOf(req)
    return reply.status(401).header('cache-control', 'no-store').header('content-security-policy', door ? LOCK_CSP : PAGE_CSP)
      .type('text/html; charset=utf-8').send(door ? lockPage(langOf(req), door.ways(req.headers.host), why) : unlinkedPage(langOf(req), mode.keep, why))
  }
  const hasView = (headers: Record<string, string | string[] | undefined>) => mode.keep && hasKey({ cookie: headers.cookie }, view, port)
  app.addHook('onRequest', async (req, reply) => {
    const pathOnly = req.url.split('?')[0] ?? ''
    // Codex · Gemini 대화의 MCP 입구는 주소에 대화마다 만든 긴 열쇠가 들어 있다 (agentMcpHttp.ts)
    // 설정 › 서버: 다른 컴퓨터가 알리는 곳은 개인 저장소의 기기 열쇠를 라우트가 본다 (routes/devices.ts)
    // 폰의 잠김 화면이 부르는 곳(phoneUnlock.ts): 지문이나 비밀번호는 그 라우트가 본다
    if (doorOf(req) && UNLOCK_PATHS.includes(pathOnly)) return
    const phone = doorOf(req)?.of(req.headers)
    if (phone) { phones?.saw(phone.id); return }
    if (pathOnly === OPEN_PATH || pathOnly.startsWith('/api/agent-mcp/') || DEVICE_PATHS.includes(pathOnly) || hasKey(req.headers, key, port)) return
    // 대화를 서버에서 (3단계): 다른 컴퓨터가 넘긴 대화 요청 · 실시간 알림은 기기 열쇠로 받는다 (routes/chatPlace.ts)
    if (pathOnly.startsWith('/api/') && deviceOk(req.headers)) return
    if ((req.method === 'GET' || req.method === 'HEAD') && viewable(pathOnly) && hasView(req.headers)) return
    if (!mode.required) return
    if (pathOnly !== '/api' && !pathOnly.startsWith('/api/') && !UNLOCK_PATHS.includes(pathOnly)) return page(req, reply, 'none')
    const en = langOf(req) === 'en'
    const error = mode.keep
      ? (en ? 'This window is not connected to the app. On this computer, reconnect with the app icon or pnpm app:open. On a phone, reload this screen and open it with your fingerprint or the app password, or scan the QR code in Settings › Use on several devices › On your phone on the computer the app runs on.'
        : '이 창은 앱과 연결되지 않았습니다. 이 컴퓨터에서는 앱 아이콘이나 pnpm app:open으로, 폰에서는 이 화면을 새로 고쳐 지문이나 앱 비밀번호로, 또는 앱이 도는 컴퓨터의 설정 › 여러 기기로 쓰기의 「폰에서 보기」에 있는 QR로 다시 연결하세요.')
      : (en ? 'This window is not connected to the app. Quit the app and open it again.' : '이 창은 앱과 연결되지 않았습니다. 앱을 종료했다가 다시 여세요.')
    // 화면은 이 머리로 다른 401(바깥 서비스의 로그인 등)과 가른다 (화면의 api/http.ts)
    return reply.status(401).header(UNLINKED_HEADER, '1').send({ error })
  })
  // 화면을 연 브라우저에 쿠키를 준다: 요구하지 않는 동안은 누구에게나, 요구할 때는 이미 가진 브라우저의 기한만 늘린다.
  // 다 보낸 화면(200 html)에만 붙인다: hostGuard가 막은 이름(DNS를 이 맥으로 돌린 사이트)에는 쿠키가 가지 않아야 한다
  if (mode.keep) app.addHook('onSend', async (req, reply, payload) => {
    const html = String(reply.getHeader('content-type') ?? '').includes('text/html')
    if (req.method !== 'GET' || reply.statusCode !== 200 || !html || req.url.startsWith('/api/') || req.url.split('?')[0] === OPEN_PATH) return payload
    // 보기 값만 가진 요청에는 보기 값만 다시 준다: 이름을 ts.net으로 꾸며도 열쇠가 나가지 않는다
    const door = doorOf(req), full = !mode.required || hasKey(req.headers, key, port)
    // 기기마다 열쇠를 주기 전에 이은 폰은 앱의 열쇠를 갖고 있다: 여기서 그 기기의 값으로 바꾼다
    if (door && (full || door.of(req.headers))) reply.header('set-cookie', phoneCookie(req, door, 'before'))
    else if (full || hasView(req.headers)) reply.header('set-cookie', ownCookie())
    return payload
  })
  app.post(TICKET_PATH, replies(AppTicket), async (req, reply): Promise<AppTicket> => {
    const phone = doorOf(req)?.of(req.headers)
    const from: TicketFrom | null = hasKey(req.headers, key, port) ? 'key' : phone ? { phone: phone.id } : deviceOk(req.headers) ? 'computer' : null
    if (!from) throw new WorkbenchError(401, '앱의 열쇠가 필요합니다 · The app key is needed')
    reply.header('cache-control', 'no-store')
    return { open: `${OPEN_PATH}?t=${tickets.issue(from)}` }
  })
  app.post(PAGE_PATH, replies(AppPageKey), async (req, reply): Promise<AppPageKey> => {
    reply.header('cache-control', 'no-store')
    if (!mode.keep || viaTailnet(req.headers.host)) return {}
    if (mode.required && !hasKey(req.headers, key, port)) throw new WorkbenchError(401, '앱의 열쇠가 필요합니다 · The app key is needed')
    return { key }
  })
  app.get<{ Querystring: { k?: string; t?: string; to?: string } }>(OPEN_PATH, async (req, reply) => {
    const q = req.query
    const door = doorOf(req)
    const from = typeof q.k === 'string' ? (hasKey({ [KEY_HEADER]: q.k }, key, port) ? 'key' : null) : typeof q.t === 'string' ? tickets.use(q.t) : null
    // 폰마다의 값으로 만든 번호는 이 컴퓨터의 브라우저를 열지 못한다: 거기서는 앱의 열쇠를 내주기 때문이다.
    // 만든 기기의 연결을 끊었으면 그 번호도 못 쓴다: 끊기 전에 만들어 둔 번호로 다시 들어오지 못하게
    const ok = from !== null && (typeof from !== 'object' || !!door?.has(from.phone))
    // 이미 이어진 브라우저가 쓴 번호를 다시 열면(뒤로 가기 · 새로 고침) 그대로 화면으로 보낸다
    const linked = typeof q.t === 'string' && (hasKey(req.headers, key, port) || hasView(req.headers) || !!door?.of(req.headers))
    if (!ok && !linked) return page(req, reply, typeof q.t === 'string' ? 'used' : 'wrong')
    reply.header('cache-control', 'no-store')
    if (!ok) return reply.redirect(openTarget(q.to), 303)
    reply.header('set-cookie', door ? phoneCookie(req, door, from === 'computer' ? 'computer' : 'link') : ownCookie())
    if (!mode.keep || viaTailnet(req.headers.host)) return reply.redirect(openTarget(q.to), 303)
    return reply.header('content-security-policy', "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'").type('text/html; charset=utf-8').send(linkPage(key, openTarget(q.to), typeof q.k === 'string'))
  })
}

export interface ServerInfo { url: string; key: string; pid: number }
const infoFile = (configDir: string) => path.join(configDir, 'server.json')

/** 앱 밖의 MCP 입구가 지금 서버를 찾게 주소와 열쇠를 적어 둔다 (이 사용자만 읽게) */
export function writeServerInfo(configDir: string, info: ServerInfo): void {
  fs.mkdirSync(configDir, { recursive: true })
  const file = infoFile(configDir)
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 })
  try { fs.chmodSync(file, 0o600) } catch { /* 윈도우: 사용자 폴더의 권한을 따른다 */ }
}

export function readServerInfo(configDir: string): ServerInfo | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(infoFile(configDir), 'utf8'))
    if (!v || typeof v !== 'object' || !('url' in v) || !('key' in v) || typeof v.url !== 'string' || typeof v.key !== 'string') return null
    return { url: v.url, key: v.key, pid: 'pid' in v ? Number(v.pid) || 0 : 0 }
  } catch { return null }
}

/** 서버(server.ts)와 같은 설정 폴더 */
export const defaultConfigDir = (): string => process.env.RW_CONFIG_DIR ?? path.join(os.homedir(), '.config/research-workspace')

/**
 * 부를 서버와 그 열쇠 (MCP 입구 mcp.ts가 쓴다). 차례대로: RW_URL(예제 모드 pnpm dev는 8130) → 앱이 띄운 에이전트가 물려받은 RW_PORT · RW_KEY →
 * 서버가 켤 때마다 적어 두는 server.json(설치판은 포트와 열쇠가 매번 바뀐다) → 맥의 실사용 서버(scripts/serve.sh, 5174)
 */
export function serverTarget(env: NodeJS.ProcessEnv = process.env, configDir = defaultConfigDir()): { url: string; key?: string } {
  const key = env.RW_KEY ? { key: env.RW_KEY } : {}
  if (env.RW_URL) return { url: env.RW_URL, ...key }
  if (env.RW_PORT) return { url: `http://127.0.0.1:${env.RW_PORT}`, ...key }
  const info = readServerInfo(configDir)
  return info ? { url: info.url, key: info.key } : { url: 'http://127.0.0.1:5174' }
}
