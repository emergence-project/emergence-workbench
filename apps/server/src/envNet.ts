/**
 * 환경의 네트워크 (명세 138 PR 2): 환경마다 「모든 사이트」(처음 값)나 「적은 사이트만」. 판정(agentPolicy.ts)과 설정이 함께 쓰는 잎 파일이다.
 * - 「모든 사이트」면 판정이 전과 같다. 「적은 사이트만」은 전에 허락하던 것 가운데 목록에 든 사이트만 남긴다: 넓어지는 곳은 없다.
 * - 이 컴퓨터와 내부 네트워크는 목록에 적지 못한다. 어느 쪽이든 판정이 이 목록보다 먼저 따로 본다.
 */
import { CHAT_ENVS, type ChatEnv } from '@rw/core'
import type { EnvNet } from '@rw/core/contract/envFolders'
import { t } from './i18n.js'

export type EnvNets = Partial<Record<ChatEnv, EnvNet>>
export const ALL_SITES: EnvNet = { all: true, packages: true, sites: [] }

/** 패키지 관리자가 꾸러미를 받는 곳: 언어(JS · 파이썬 · 러스트 · Go · 루비 · conda · 줄리아 · Lean)와 TeX. 아무 글이나 올릴 수 있는 곳(github.com 등)은 넣지 않는다 */
const PACKAGE_SITES = ['registry.npmjs.org', 'registry.yarnpkg.com', 'pypi.org', 'files.pythonhosted.org', 'crates.io', 'index.crates.io', 'static.crates.io', 'static.rust-lang.org',
  'proxy.golang.org', 'sum.golang.org', 'rubygems.org', 'index.rubygems.org', 'conda.anaconda.org', 'repo.anaconda.com', 'pkg.julialang.org', 'release.lean-lang.org', 'cache.mathlib.org', 'reservoir.lean-lang.org', 'mirror.ctan.org', 'mirrors.ctan.org']

/** 적은 글을 호스트 이름으로: 주소를 붙여 넣어도 호스트만 남긴다. 숫자 주소 · 점 없는 이름 · 이 컴퓨터와 내부 네트워크의 이름은 undefined. wild = `*.example.org`도 받는다 */
export function siteOf(raw: string, wild = false): string | undefined {
  const s = raw.trim().toLowerCase(), star = wild && s.startsWith('*.')
  let host: string
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(s) ? s : `https://${star ? s.slice(2) : s}`); if (u.username || u.password) return undefined; host = u.hostname.replace(/\.$/, '') } catch { return undefined }
  if (!/^([a-z0-9_-]+\.)+[a-z][a-z0-9-]*$/.test(host) || /\.(local|localhost|internal|lan|home|arpa)$/.test(host)) return undefined
  return star ? `*.${host}` : host
}

/** 설정 파일에서 읽은 값. 모르는 모양이면 넓은 쪽으로 읽지 않는다: 칸이 있는데 all이 true가 아니면 「적은 사이트만」이다 */
export function normalizeEnvNets(raw: unknown): EnvNets {
  const at = (x: unknown, key: string): unknown => (x && typeof x === 'object' ? Reflect.get(x, key) : undefined), out: EnvNets = {}
  for (const env of CHAT_ENVS) {
    const v = at(raw, env)
    if (v === undefined) continue
    const sites = at(v, 'sites')
    out[env] = { all: at(v, 'all') === true, packages: at(v, 'packages') === true, sites: [...new Set((Array.isArray(sites) ? sites : []).flatMap((s: unknown) => (typeof s === 'string' ? siteOf(s, true) : undefined) ?? []))] }
  }
  return out
}

/** 이 환경에서 묻지 않고 접속하는 사이트인가 (「웹 보기」가 켜졌을 때) */
export function siteListed(net: EnvNet | undefined, host: string): boolean {
  if (!net || net.all) return true
  const h = host.toLowerCase().replace(/\.$/, '')
  return net.sites.some((s) => s.startsWith('*.') ? h.endsWith(s.slice(1)) : h === s) || (net.packages && PACKAGE_SITES.includes(h))
}

/** 전에 접속하던 사이트를 이제 못 할 수 있는가: 격리는 한 번 연 사이트를 에이전트가 닫힐 때까지 열어 두므로 그 대화를 닫는다 */
export const netNarrowed = (was: EnvNet, now: EnvNet): boolean => !now.all && (was.all || (was.packages && !now.packages) || was.sites.some((s) => !now.sites.includes(s)))

/** 판정이 보는 것 (agentPolicy.ts PolicyCtx) */
export interface NetCtx {
  /** 환경의 네트워크 (지금 값). 없거나 「모든 사이트」면 판정이 전과 같다 */
  net?: () => EnvNet | undefined
  /** 허락 카드의 「늘」로 허락한 열쇠: 실행 프로그램 run:<프로그램>, 접속 net:<호스트>. 사이트 목록은 넓히지 않는다 */
  always?: (key: string) => boolean
  /** 사이트 카드에서 「이 대화만」 허락한 사이트인가 (agentEnvAsk.ts) */
  ownSite?: (host: string) => boolean
}
/** 목록에 없는 사이트(주소나 호스트)의 거절. 목록에 있거나 이 대화에서 허락했으면 없음. 접속 카드를 띄우지 않고 청하는 길(env_request) 하나로 모은다: 거절한 사이트를 다시 묻지 않게 된다 */
export function siteClosed(ctx: NetCtx, raw: string): { kind: 'deny'; reason: string; message: string } | undefined {
  let host = raw.toLowerCase()
  if (raw.includes('://')) try { host = new URL(raw).hostname.toLowerCase().replace(/\.$/, '') } catch { /* 읽지 못한 주소는 목록에 없다 */ }
  if (siteListed(ctx.net?.(), host) || ctx.ownSite?.(host)) return undefined
  return {
    kind: 'deny', reason: t(`이 환경의 사이트 목록에 없어 접속하지 않습니다 · ${host}`, `Not on this environment's site list, so not connected · ${host}`),
    message: `${host} is not on the site list of this conversation's environment. If you need it, call env_request with want "site", this host and the reason, and go on with other work; the user answers on a card. Do not retry or use another address before the answer.`,
  }
}

/** 격리된 Codex 대화가 열 접속. sites = 명령이 묻지 않고 접속하는 사이트(`*` = 공개 사이트 모두), search = Codex의 웹 검색을 켜 두는가 */
export interface OpenNet { sites: '*' | string[]; search: boolean }
/**
 * Codex는 사이트마다 묻지 못한다. 그래서 같은 환경의 Claude 대화가 묻지 않고 접속하는 곳만 연다 (codexProfile.ts):
 * - 「웹 보기」가 꺼졌으면 Claude는 사이트마다 묻는다: 모두 닫는다.
 * - 앱 개발은 이 컴퓨터의 포트를 연다. Codex에서 「모든 사이트」를 함께 열면 내부 네트워크까지 열려, 적은 사이트 · 패키지 관리자 · 이 대화만 허락한 사이트만 연다 (listedFor).
 * - 웹 검색은 찾은 페이지도 읽는데 목록이 듣지 않는다: 「모든 사이트」일 때만 켠다.
 */
export function openNet(o: { app: boolean; web: boolean; net: EnvNet | undefined; own: string[] }): OpenNet {
  if (!o.web) return { sites: [], search: false }
  const net = listedFor(o.app, o.net), search = !o.net || o.net.all
  return net.all ? { sites: '*', search } : { sites: [...new Set([...net.sites, ...o.own, ...(net.packages ? PACKAGE_SITES : [])])].sort(), search }
}
/** 격리된 Codex 대화에서 듣는 네트워크 값: 앱 개발의 「모든 사이트」는 목록으로 본다 */
export const listedFor = (app: boolean, net: EnvNet = ALL_SITES): EnvNet => app && net.all ? { ...net, all: false, packages: true } : net
