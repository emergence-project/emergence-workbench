// 서버 › 기기 (11/20 사용자 "클로드 기기관리처럼", 시안 1단계): 컴퓨터마다 개인 저장소에 올리는 기기 정보 (_settings/<컴퓨터>/device.yaml)
// 맞추기(backup.ts)가 올리고, 다른 컴퓨터의 맞추기가 받아 온 것을 서버 › 기기 화면이 읽는다. 이름 · 시각 · 앱 버전 · 로그인한 서비스와 그 컴퓨터의 계정 이름만 (열쇠 · 이메일은 올리지 않는다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import type { Device, DeviceAccount, DeviceAccountJob, DeviceAccountRef } from '@rw/core/contract/devices'

export type { DeviceRecord } from '@rw/core/contract/devices'
import type { DeviceRecord } from '@rw/core/contract/devices'
import { writeAtomic } from './fsutil.js'
import { goneList } from './removedDevices.js'

/** 로그인한 계정을 알려 주는 곳 (계정 · Claude 계정 · 구글 라우트가 자기 것을 등록한다) */
const sources = new Map<string, () => DeviceAccount[]>()
export function setDeviceAccounts(key: string, fn: () => DeviceAccount[]): void { sources.set(key, fn) }
/** 기기 로그아웃 (서버 › 기기 2단계): 계정마다 이 컴퓨터에서 로그아웃하는 일. 서버가 걸어 둔 로그아웃을 받으면 모두 부른다 */
const logouts = new Map<string, () => Promise<unknown> | unknown>()
export function setDeviceLogout(key: string, fn: () => Promise<unknown> | unknown): void { logouts.set(key, fn) }
export async function logoutDevice(): Promise<string[]> {
  const done: string[] = []
  for (const [k, fn] of logouts) { try { await fn(); done.push(k) } catch { /* 하나가 실패해도 나머지는 */ } }
  return done
}
/** 계정 하나 빼기 (12/2 「다른 기기 계정 빼기」): 다른 기기에서 건 것을 서버 알림의 답으로 받으면 부른다. 이 컴퓨터에 그 계정이 없으면 아무 일도 없다 */
interface Remover { ids(): string[]; remove(id: string): void }
const removers = new Map<DeviceAccountRef['kind'], Remover>()
export function setDeviceRemove(kind: DeviceAccountRef['kind'], r: Remover): void { removers.set(kind, r) }
/** 서버 알림의 답으로 받은 것: 하나가 실패해도 나머지는. 남은 계정은 서버가 다음 답에 다시 보낸다. 없는 계정은 건너뛴다 */
export function removeDeviceAccounts(refs: DeviceAccountRef[]): void {
  for (const r of refs) { try { const m = removers.get(r.kind); if (m?.ids().includes(r.id)) m.remove(r.id) } catch { /* 위 */ } }
}
/** 이 컴퓨터에서 바로 뺀다 (화면 · 서버 자신이 대상): 실패는 그대로 던지고, 없는 계정이면 false */
export function removeDeviceAccountNow(r: DeviceAccountRef): boolean {
  const m = removers.get(r.kind)
  if (!m?.ids().includes(r.id)) return false
  m.remove(r.id)
  return true
}
/** 앱으로 더한 계정 전부 (로그인이 풀린 것도). 하나라도 읽지 못하면 undefined: 서버가 빼기가 끝났다고 잘못 보지 않게 */
export function deviceAdded(): DeviceAccountRef[] | undefined {
  const out: DeviceAccountRef[] = []
  for (const [kind, m] of removers) { try { out.push(...m.ids().map((id) => ({ kind, id }))) } catch { return undefined } }
  return out
}
/** 계정 일 (12/2 「다른 기기에 로그인하기」): 다른 기기 화면에서 건 더하기 · 로그인 · 코드를 이 컴퓨터에서 한다. busy = 로그인 중 */
interface JobRunner { run(job: DeviceAccountJob): void; busy(): boolean }
const jobRunners = new Map<DeviceAccountJob['kind'], JobRunner>()
export function setDeviceJobs(kind: DeviceAccountJob['kind'], r: JobRunner): void { jobRunners.set(kind, r) }
/** 계정 일 하나를 한다. 할 곳이 없거나 실패하면 던진다 */
export function runDeviceJob(job: DeviceAccountJob): void {
  const r = jobRunners.get(job.kind)
  if (!r) throw new Error(job.kind === 'codex' ? 'Codex 계정을 다루지 못하는 컴퓨터입니다' : 'Claude 계정을 다루지 못하는 컴퓨터입니다')
  r.run(job)
}
/** 이 컴퓨터에서 로그인 중인 계정이 있나 (서버에 더 자주 알린다) */
export const deviceSigning = (): boolean => [...jobRunners.values()].some((r) => { try { return r.busy() } catch { return false } })
const ORDER: DeviceAccount['kind'][] = ['github', 'claude', 'codex', 'google']
export function deviceAccounts(): DeviceAccount[] {
  const out: DeviceAccount[] = []
  for (const fn of sources.values()) { try { out.push(...fn()) } catch { /* 읽지 못한 계정은 빼고 */ } }
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

let osName: string | undefined
let label: string | null | undefined
/** macOS 26.1 처럼. 맥이 아니면 플랫폼과 커널 판 */
function osOf(): string {
  if (osName) return osName
  if (process.platform === 'darwin') {
    try { osName = `macOS ${execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8', timeout: 3000 }).trim()}` } catch { /* 아래로 */ }
  }
  return (osName ??= process.platform === 'win32' ? `Windows ${os.release()}` : `${os.type()} ${os.release()}`)
}
/** 맥의 컴퓨터 이름 (시스템 설정 › 일반 › 정보의 이름). 없으면 undefined */
function labelOf(): string | undefined {
  if (label === undefined) {
    label = null
    if (process.platform === 'darwin') { try { label = execFileSync('scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 3000 }).trim() || null } catch { /* 없으면 이름 */ } }
  }
  return label ?? undefined
}

/** 이 컴퓨터의 사용자 계정 이름. 읽지 못하거나 계약보다 길면 undefined */
function loginOf(): string | undefined {
  try { const u = os.userInfo().username; return u && u.length <= 100 ? u : undefined } catch { return undefined }
}

/** 지금 이 컴퓨터의 기기 정보 */
export function thisDevice(name: string, version: string | undefined, now = new Date()): DeviceRecord {
  const l = labelOf(), login = loginOf()
  return { name, ...(l && { label: l }), seen: now.toISOString(), ...(version && { version }), os: osOf(), ...(login && { login }), accounts: deviceAccounts() }
}

export const devicePath = (machine: string) => `_settings/${machine}/device.yaml`
/** 시각만 바뀌었으면 이만큼 지나야 다시 쓴다 (맞추기마다 커밋이 생기지 않게. 맞추기는 1시간마다) */
const REFRESH_MS = 50 * 60_000
/** 백업 사본에 기기 정보를 쓴다. 바뀐 것이 있거나 마지막 시각이 오래됐을 때만 쓰고 true */
export function writeDevice(dir: string, full: DeviceRecord, now = new Date()): boolean {
  // 한도는 서버에 보내는 알림에만 (12/1): 개인 저장소에 적으면 한도가 바뀔 때마다 커밋이 생긴다
  // 로그인 중 상태(주소 · 코드)도 알림에만 (12/2): 개인 저장소에 남기지 않는다
  const rec: DeviceRecord = { ...full, accounts: full.accounts.map(({ limits: _l, signing: _s, ...a }) => a) }
  const file = path.join(dir, devicePath(rec.name))
  const old = parseDevice(file)
  if (old) {
    const { seen: a, ...restOld } = old
    const { seen: _b, ...restNew } = rec
    if (JSON.stringify(restOld) === JSON.stringify(restNew) && now.getTime() - Date.parse(a) < REFRESH_MS) return false
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomic(file, YAML.stringify(rec))
  return true
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
function parseDevice(file: string, name?: string): DeviceRecord | null {
  let v: unknown
  try { v = YAML.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
  if (!v || typeof v !== 'object') return null
  const o = Object.fromEntries(Object.entries(v))
  const seen = str(o.seen)
  const nm = name ?? str(o.name)
  if (!seen || !nm || Number.isNaN(Date.parse(seen))) return null
  const accounts = (Array.isArray(o.accounts) ? o.accounts : []).flatMap((a: unknown): DeviceAccount[] => {
    const x = a && typeof a === 'object' ? Object.fromEntries(Object.entries(a)) : {}
    const kind = ORDER.find((k) => k === x.kind)
    if (!kind) return []
    const n = str(x.name), p = str(x.plan), id = str(x.id)
    return [{ kind, ...(n && { name: n }), ...(id && id.length <= 100 && { id }), ...(p && { plan: p }), ...(x.off === true && { off: true as const }) }]
  })
  const l = str(o.label), ver = str(o.version), s = str(o.os), login = str(o.login)
  const removed = goneList(o.removed)
  return { name: nm, ...(l && { label: l }), seen, ...(ver && { version: ver }), ...(s && { os: s }), ...(login && login.length <= 100 && { login }), accounts, ...(removed.length && { removed }) }
}

/** 최근에 맞춘 것으로 보는 시간: 맞추기 간격(1시간)에 여유를 둔다 */
export const ONLINE_MS = 2 * 60 * 60_000
/** 백업 사본에서 다른 컴퓨터들의 기기 정보 */
export function otherDevices(dir: string, me: string, now = new Date()): Device[] {
  const root = path.join(dir, '_settings')
  let names: string[] = []
  try { names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== me).map((d) => d.name) } catch { return [] }
  return names.flatMap((m) => {
    const r = parseDevice(path.join(root, m, 'device.yaml'), m)
    return r ? [{ ...r, this: false, online: now.getTime() - Date.parse(r.seen) < ONLINE_MS }] : []
  }).sort((a, b) => Date.parse(b.seen) - Date.parse(a.seen))
}
