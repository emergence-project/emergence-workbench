/**
 * 폰에서 보기 (설정 › 폰에서 보기, 10/30): 이 맥의 앱을 Tailscale로 이어진 내 기기(폰 · 아이패드)에서 연다.
 *
 * 서버는 그대로 맥 안 주소(127.0.0.1)에서만 받는다. `tailscale serve`가 이 맥의 Tailscale 주소(https://<맥>.<tailnet>.ts.net)로
 * 들어온 요청을 127.0.0.1로 전해 준다. Tailscale은 내 계정의 기기끼리만 이어지므로 바깥 인터넷에는 열리지 않는다.
 * 전해 줄 때 Host는 그 ts.net 이름 그대로이고, 보낸 사람의 Tailscale 계정을 `Tailscale-User-Login` 머리에 붙인다.
 * 그래서 hostGuard는 그 이름을 이 맥의 이름일 때만, 그리고 그 머리가 이 맥의 계정일 때만 받는다(phoneRequestOk).
 * Tailscale의 serve 설정은 tailscaled가 기억하므로 맥을 다시 켜도 그대로다. 서버는 시작할 때 상태를 읽어 이름을 알고,
 * Tailscale이 아직 준비되지 않았으면 준비될 때까지 다시 읽는다(readPhoneUntilReady, 12/26).
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { promisify } from 'node:util'
import type { PhoneStatus } from '@rw/core/contract/phone'

const exec = promisify(execFile)

export interface Phone {
  status(port: number): Promise<PhoneStatus>
  on(port: number): Promise<PhoneStatus>
  off(port: number): Promise<PhoneStatus>
}

/** 맥에서 Tailscale CLI가 있는 곳: App Store · 내려받은 앱 안의 실행 파일, 그 앱이 깔아 주는 명령, Homebrew */
const CANDIDATES = [
  '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
  '/usr/local/bin/tailscale',
  '/opt/homebrew/bin/tailscale',
]

/** Tailscale이 HTTPS(serve)를 처음 켤 때 tailnet 관리 화면에서 허락받으라고 내놓는 주소 */
export const enableUrlOf = (out: string): string | null => out.match(/https:\/\/login\.tailscale\.com\/\S+/)?.[0] ?? null

interface TsStatus { BackendState?: string; Self?: { DNSName?: string; UserID?: number }; User?: Record<string, { LoginName?: string }> }
interface ServeStatus { Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }> }

/** `tailscale serve status --json`에서 이 이름의 https 443 "/"가 이 앱 서버로 가는지 */
export const servesApp = (serve: ServeStatus, host: string, port: number): boolean => {
  const proxy = serve.Web?.[`${host}:443`]?.Handlers?.['/']?.Proxy ?? ''
  return proxy.replace(/\/$/, '') === `http://127.0.0.1:${port}`
}

/** JSON.parse는 any를 돌려주므로 받는 쪽 타입으로 둔다 (tailscale이 내놓는 모양) */
const parseJson = <T>(text: string): T => JSON.parse(text)
/** execFile 오류의 stdout · stderr · message */
const textOf = (e: unknown, key: string): string => (e && typeof e === 'object' ? String(Reflect.get(e, key) ?? '') : '')

export interface TsPeers { Self?: { UserID?: number }; Peer?: Record<string, { HostName?: string; DNSName?: string; UserID?: number }> | null }
/** 이름을 견줄 꼴: 소문자, 글자 · 숫자가 아닌 것은 -로 (Tailscale이 주소를 짓는 법과 같게, 작은따옴표는 뺀다) */
const plainName = (s: string) => s.toLowerCase().replace(/\.local$/, '').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
/**
 * 기기의 Tailscale 주소 (터미널에서 다른 기기에 ssh로 들어갈 때). names는 앱이 아는 그 기기의 이름들(호스트 이름 · 컴퓨터 이름).
 * 같은 계정의 기기 가운데 하나만 맞을 때만 준다: 다른 사람이 나눠 준 비슷한 이름의 기기나 어느 것인지 모르는 곳에 들어가지 않게
 */
export function peerHost(st: TsPeers, names: string[]): string | null {
  const wanted = new Set(names.map(plainName).filter(Boolean))
  const hits = Object.values(st.Peer ?? {}).flatMap((p) => {
    const host = p.DNSName?.replace(/\.$/, '').toLowerCase()
    if (!host || p.UserID === undefined || p.UserID !== st.Self?.UserID) return []
    return wanted.has(plainName(p.HostName ?? '')) || wanted.has(host.split('.')[0] ?? '') ? [host] : []
  })
  return hits.length === 1 ? hits[0] ?? null : null
}
const tailscaleBin = () => process.env.RW_TAILSCALE_BIN ?? CANDIDATES.find((p) => existsSync(p))
/** Tailscale에 물어 찾은 기기의 주소. Tailscale이 없거나 꺼졌거나 하나로 정하지 못하면 null */
export async function tailnetHost(names: string[], bin = tailscaleBin()): Promise<string | null> {
  if (!bin) return null
  try { return peerHost(parseJson<TsPeers>((await exec(bin, ['status', '--json'], { timeout: 5_000, maxBuffer: 4 * 1024 * 1024 })).stdout), names) } catch { return null }
}

export function tailscalePhone(bin = tailscaleBin()): Phone {
  const run = async (args: string[], timeout = 10_000) => (await exec(bin!, args, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout

  const status = async (port: number): Promise<PhoneStatus> => {
    if (!bin) return { installed: false, running: false, on: false, host: null, login: null, url: null }
    let st: TsStatus
    try { st = parseJson<TsStatus>(await run(['status', '--json'])) } catch {
      return { installed: true, running: false, on: false, host: null, login: null, url: null }
    }
    const host = st.Self?.DNSName?.replace(/\.$/, '').toLowerCase() || null
    const login = st.Self?.UserID !== undefined ? st.User?.[String(st.Self.UserID)]?.LoginName ?? null : null
    if (st.BackendState !== 'Running' || !host) return { installed: true, running: false, on: false, host, login, url: null }
    let serve: ServeStatus = {}
    try { serve = parseJson<ServeStatus>((await run(['serve', 'status', '--json'])) || '{}') } catch { /* 아직 serve를 쓴 적 없음 */ }
    const on = servesApp(serve, host, port)
    return { installed: true, running: true, on, host, login, url: on ? `https://${host}` : null }
  }

  return {
    status,
    async on(port) {
      const before = await status(port)
      if (!before.running) return before
      try {
        // 처음이면 tailnet에서 HTTPS를 허락하라는 주소를 내놓고 기다린다. 기다리지 않고 그 주소를 화면에 넘긴다
        await run(['serve', '--bg', `http://127.0.0.1:${port}`], 20_000)
      } catch (e) {
        const out = `${textOf(e, 'stdout')}\n${textOf(e, 'stderr')}`
        const after = await status(port)
        if (after.on) return after
        return { ...after, enableUrl: enableUrlOf(out), error: out.trim().split('\n').filter(Boolean).slice(-2).join(' ') || textOf(e, 'message') }
      }
      return status(port)
    },
    async off(port) {
      try { await run(['serve', '--https=443', 'off']) } catch { /* 이미 꺼져 있음 */ }
      return status(port)
    },
  }
}

/** 예제 모드 · 화면 그림: Tailscale이 켜진 맥처럼 답한다(진짜 tailscale은 부르지 않는다) */
export function samplePhone(): Phone {
  let on = false
  const host = 'example-mac.tail0000.ts.net'
  const st = (): PhoneStatus => ({ installed: true, running: true, on, host, login: 'me@example.com', url: on ? `https://${host}` : null })
  return { status: async () => st(), on: async () => { on = true; return st() }, off: async () => { on = false; return st() } }
}

/** 다시 읽는 간격: 처음 5초, 그 뒤 두 배씩 늘려 1분까지 */
const FIRST_GAP_MS = 5_000
const MAX_GAP_MS = 60_000
/** 이어졌는데 폰에서 보기가 꺼진 것으로 읽힐 때 더 읽는 횟수 */
const OFF_REREADS = 3

/**
 * 서버가 켜질 때 폰에서 보기 상태를 읽는다. Tailscale이 앱보다 늦게 켜지면 준비될 때까지 간격을 두고 다시 읽는다 (12/26).
 * - 끝: 폰에서 보기가 켜져 있고 이 맥의 계정까지 알았을 때, 또는 Tailscale이 없을 때.
 * - 이어졌는데 꺼진 것으로 읽히면 몇 번 더 읽고 끝낸다: serve 설정을 읽지 못한 때도 꺼진 것으로 보인다. 정말 꺼져 있었으면 켤 때 그 자리에서 기억한다.
 * - 계정을 모르면 phoneRequestOk가 보낸 사람을 견줄 수 없으므로, 그때는 켜진 것으로 기억하지 않고 다시 읽는다.
 * - 읽는 사이에 설정 화면이 새 상태를 적었으면(seen이 바뀜) 그보다 옛것일 수 있는 이 결과는 버린다.
 * 돌려주는 함수를 부르면 멈춘다.
 */
export function readPhoneUntilReady(read: () => Promise<PhoneStatus>, remember: (s: PhoneStatus) => void, seen: () => unknown): () => void {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let offReads = 0
  const attempt = async (gap: number): Promise<void> => {
    const before = seen()
    const st = await read().catch(() => null)
    if (stopped) return
    if (st && seen() === before) {
      const known = st.running && !!st.login
      remember(known ? st : { ...st, on: false, url: null })
      if (!st.installed || (known && (st.on || ++offReads > OFF_REREADS))) return
    }
    timer = setTimeout(() => void attempt(Math.min(gap * 2, MAX_GAP_MS)), gap)
    timer.unref()
  }
  void attempt(FIRST_GAP_MS)
  return () => { stopped = true; clearTimeout(timer) }
}

/**
 * 폰에서 온 요청인지 보고 받을지 정한다. host가 이 맥의 ts.net 이름이 아니면 이 판정과 상관없다(null).
 * 그 이름이면 Tailscale이 붙인 보낸 사람 계정이 있어야 하고, 이 맥의 계정을 알면 같아야 한다.
 */
export function phoneRequestOk(hostHeader: string | undefined, userLogin: string | undefined, phone: { host: string | null; login: string | null }): boolean | null {
  if (!phone.host || !hostHeader) return null
  if (hostHeader.trim().toLowerCase().split(':')[0] !== phone.host) return null
  if (!userLogin) return false
  return !phone.login || userLogin.toLowerCase() === phone.login.toLowerCase()
}
