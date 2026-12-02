import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'

/**
 * 설치 파일로 깐 앱의 서버 열쇠 (11/8 점검 "공용 PC에서 남의 앱이 열린다").
 * 창(desktop/src-tauri)이 켤 때마다 빈 포트와 열쇠를 새로 만들어 서버에 넘긴다(RW_PORT · RW_KEY).
 * 열쇠가 있으면 서버는 열쇠를 가진 요청만 받는다.
 * - 창: 처음 한 번 `/__open?k=<열쇠>&to=<화면>`으로 들어와 쿠키를 받고, 그 뒤로는 쿠키가 따라간다.
 * - MCP 입구 · 앱이 띄운 에이전트: 머리 `x-rw-key`. 앱 밖에서 등록한 에이전트는 설정 폴더의 server.json에서 주소와 열쇠를 읽는다.
 * 같은 컴퓨터의 다른 사용자 계정이나 다른 프로그램은 열쇠를 모르므로 이 서버를 쓰지 못한다.
 * 저장소에서 돌리는 앱(`pnpm start` · 맥 서비스 5174)도 열쇠를 쓴다 (12/2 공개 배포 전 보안 검토: 같은 맥의 다른 사용자 계정이
 * 127.0.0.1:5174로 들어와 터미널의 셸까지 열 수 있었다). 열쇠는 설치마다 한 번 만들어 설정 폴더의 app-key(이 사용자만 읽음)에 두고 계속 쓰며,
 * 쿠키도 오래 둔다(Max-Age): 서비스가 업데이트로 다시 켜져도 브라우저가 그대로 열린다. 브라우저는 한 번만 쓰는 표(`/__open?t=`)로 쿠키를 받는다:
 * 앱 아이콘(scripts/open-app.sh)은 설정 폴더에 표 파일을 만들고, 서버는 처음 켤 때 · 터미널에서 켤 때 표를 만들어 브라우저로 연다.
 * 예제 모드(pnpm dev · pnpm shots)는 열쇠 없이 그대로다.
 */
export const KEY_HEADER = 'x-rw-key'
export const OPEN_PATH = '/__open'
/** 다른 컴퓨터가 서버로 정한 이 컴퓨터에 알리는 경로 (routes/devices.ts의 DEVICE_REMOTE_PATHS와 같게) */
export const DEVICE_PATHS = ['/api/devices/beat', '/api/devices/remote-logout']
export const keyCookie = (port: number): string => `rw_k_${port}`

function same(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return undefined
}

/** 이 요청이 열쇠를 가졌는지 (머리나 쿠키) */
export function hasKey(headers: Record<string, string | string[] | undefined>, key: string, port: number): boolean {
  const h = headers[KEY_HEADER]
  if (typeof h === 'string' && same(h, key)) return true
  const cookie = headers.cookie
  const c = cookieValue(typeof cookie === 'string' ? cookie : undefined, keyCookie(port))
  return c !== undefined && same(c, key)
}

/** `/__open`이 넘겨 보낼 곳: 이 서버 안의 경로만 (`//다른곳`이나 주소는 첫 화면으로) */
export function openTarget(to: unknown): string {
  return typeof to === 'string' && to.startsWith('/') && !to.startsWith('//') && !to.startsWith('/\\') ? to : '/'
}

/** 저장소에서 돌리는 앱(pnpm start · 맥 서비스)이 브라우저에 쿠키를 오래 두는 시간: 브라우저가 받는 가장 긴 400일 */
export const LASTING_COOKIE_S = 400 * 24 * 60 * 60
/** 한 번 쓰는 표의 꼴과 수명 (앱 아이콘이 만든 표 파일 · 서버가 만든 표) */
const ONCE_RE = /^[0-9a-f]{32}$/
export const ONCE_FILE_MS = 2 * 60_000
export const ONCE_MEMORY_MS = 10 * 60_000
/** 앱 아이콘(scripts/open-app.sh)이 한 번 쓰는 표를 두는 설정 폴더 안 자리. 이 사용자만 만들 수 있다 */
export const onceDirOf = (configDir: string): string => path.join(configDir, 'open-once')

export interface KeyGateOptions {
  /** 저장소에서 돌리는 앱: 쿠키를 오래 두고, 열쇠 없는 화면에 여는 방법을 적는다 */
  lasting?: boolean
  /** 앱 아이콘이 표 파일을 두는 곳 (lasting일 때) */
  onceDir?: string
}

/** 열쇠 없이 화면을 열면 보이는 글. 화면 글은 고르지 않고 두 말로 적는다(열쇠 없는 요청은 언어 설정도 모른다) */
const LOCKED_WINDOW = '앱 창에서만 열 수 있습니다 · Open this from the app window'
const LOCKED_LASTING = [
  '이 앱은 앱을 켠 맥 사용자만 엽니다. 앱 아이콘으로 열거나, 앱 폴더에서 `pnpm open`을 실행하세요.',
  'This app opens only for the Mac user who started it. Open it with the app icon, or run `pnpm open` in the app folder.',
].join('\n')

/** 한 번 쓰는 표 파일을 쓰고 지운다 (수명이 지난 것은 함께 치운다) */
function takeOnceFile(dir: string | undefined, token: string, now = Date.now()): boolean {
  if (!dir || !ONCE_RE.test(token)) return false
  let found = false
  try {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name)
      try {
        const st = fs.lstatSync(file)
        const fresh = st.isFile() && now - st.mtimeMs < ONCE_FILE_MS
        if (name === token && fresh) found = true
        if (name === token || !fresh) fs.rmSync(file, { force: true })
      } catch { /* 다른 요청이 먼저 지움 */ }
    }
  } catch { return false }
  return found
}

/**
 * 열쇠 검사와 `/__open`. 다른 훅보다 먼저 건다.
 * 쿠키는 SameSite=Lax: 창의 여는 중 쪽(tauri://)에서 넘어오는 첫 이동에도 실려야 한다. 다른 사이트의 요청은 hostGuard가 막는다.
 * 돌려주는 함수는 한 번 쓰는 표를 만든다(10분): 서버가 브라우저를 열 때 · 폰에서 보기의 QR
 */
export function registerKeyGate(app: FastifyInstance, key: string, port: number, deviceOk: (headers: Record<string, string | string[] | undefined>) => boolean = () => false, opts: KeyGateOptions = {}): () => string {
  const once = new Map<string, number>()
  const prune = (now: number) => { for (const [t, until] of once) if (until < now) once.delete(t) }
  const takeOnce = (token: string): boolean => {
    const now = Date.now()
    prune(now)
    if (once.delete(token)) return true
    return takeOnceFile(opts.onceDir, token, now)
  }
  app.addHook('onRequest', async (req, reply) => {
    const pathOnly = req.url.split('?')[0] ?? ''
    // Codex · Gemini 대화의 MCP 입구는 주소에 대화마다 만든 긴 열쇠가 들어 있다 (agentMcpHttp.ts)
    // 설정 › 서버: 다른 컴퓨터가 알리는 곳은 개인 저장소의 기기 열쇠를 라우트가 본다 (routes/devices.ts)
    if (pathOnly === OPEN_PATH || pathOnly.startsWith('/api/agent-mcp/') || DEVICE_PATHS.includes(pathOnly) || hasKey(req.headers, key, port)) return
    // 대화를 서버에서 (3단계): 다른 컴퓨터가 넘긴 대화 요청 · 실시간 알림은 기기 열쇠로 받는다 (routes/chatPlace.ts)
    if (pathOnly.startsWith('/api/') && deviceOk(req.headers)) return
    const msg = opts.lasting ? LOCKED_LASTING : LOCKED_WINDOW
    return pathOnly === '/api' || pathOnly.startsWith('/api/') ? reply.status(401).send({ error: msg }) : reply.status(401).type('text/plain; charset=utf-8').send(msg)
  })
  app.get<{ Querystring: { k?: string; t?: string; to?: string } }>(OPEN_PATH, async (req, reply) => {
    const q = req.query
    const ok = (typeof q.k === 'string' && hasKey({ [KEY_HEADER]: q.k }, key, port)) || (typeof q.t === 'string' && takeOnce(q.t))
    if (!ok) return reply.status(401).type('text/plain; charset=utf-8').send(opts.lasting ? `열쇠가 맞지 않거나 지난 표입니다 · Wrong key or used link\n${LOCKED_LASTING}` : '열쇠가 맞지 않습니다 · Wrong key')
    reply.header('set-cookie', `${keyCookie(port)}=${key}; Path=/; HttpOnly; SameSite=Lax${opts.lasting ? `; Max-Age=${LASTING_COOKIE_S}` : ''}`)
    reply.header('cache-control', 'no-store')
    return reply.redirect(openTarget(q.to), 303)
  })
  return () => {
    const now = Date.now()
    prune(now)
    const token = crypto.randomBytes(16).toString('hex')
    once.set(token, now + ONCE_MEMORY_MS)
    return token
  }
}

/**
 * 저장소에서 돌리는 앱(pnpm start · 맥 서비스)의 열쇠: 설정 폴더의 app-key에 한 번 만들어 두고 계속 쓴다(이 사용자만 읽게).
 * created는 이번에 처음 만들었는지 (서버가 그때 한 번 브라우저를 연다)
 */
export function localAppKey(configDir: string): { key: string; created: boolean } {
  const file = path.join(configDir, 'app-key')
  try {
    const old = fs.readFileSync(file, 'utf8').trim()
    if (/^[0-9a-f]{48,}$/.test(old)) {
      try { fs.chmodSync(file, 0o600) } catch { /* 윈도우 */ }
      return { key: old, created: false }
    }
  } catch { /* 처음 */ }
  fs.mkdirSync(configDir, { recursive: true })
  const key = crypto.randomBytes(24).toString('hex')
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${key}\n`, { mode: 0o600 })
  fs.renameSync(tmp, file)
  try { fs.chmodSync(file, 0o600) } catch { /* 윈도우: 사용자 폴더의 권한을 따른다 */ }
  return { key, created: true }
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

/** 같은 서버 주소인지 (끝의 / · localhost와 127.0.0.1은 같게) */
function sameServer(a: string, b: string): boolean {
  const norm = (u: string) => { try { const x = new URL(u); return `${x.protocol}//${x.hostname === 'localhost' ? '127.0.0.1' : x.hostname}:${x.port}` } catch { return u } }
  return norm(a) === norm(b)
}

/**
 * 부를 서버와 그 열쇠 (MCP 입구 mcp.ts가 쓴다). 차례대로: RW_URL(예제 모드 pnpm dev는 8130) → 앱이 띄운 에이전트가 물려받은 RW_PORT · RW_KEY →
 * 서버가 켤 때마다 적어 두는 server.json(설치판은 포트와 열쇠가 매번 바뀐다. 저장소에서 돌리는 앱도 적는다) → 맥의 실사용 서버(scripts/serve.sh, 5174).
 * RW_URL · RW_PORT에 열쇠가 없으면 server.json이 같은 서버일 때만 그 열쇠를 붙인다(다른 서버에 열쇠를 보내지 않게)
 */
export function serverTarget(env: NodeJS.ProcessEnv = process.env, configDir = defaultConfigDir()): { url: string; key?: string } {
  const info = readServerInfo(configDir)
  const withKey = (url: string) => {
    const key = env.RW_KEY ?? (info && sameServer(info.url, url) ? info.key : undefined)
    return key ? { url, key } : { url }
  }
  if (env.RW_URL) return withKey(env.RW_URL)
  if (env.RW_PORT) return withKey(`http://127.0.0.1:${env.RW_PORT}`)
  return info ? { url: info.url, key: info.key } : { url: 'http://127.0.0.1:5174' }
}
