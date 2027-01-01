// 기기 목록에서 제거 (2027-01-01 피드백 「안 쓰는 계정을 지울 수 있게」, 안 A): 꺼진 기기의 줄을 목록에서 숨긴다.
// 그 기기의 파일(개인 저장소의 _settings/<컴퓨터>/)은 지우지 않고 「언제 제거했다」만 적는다. 그 뒤에 그 기기가 다시 알리면 줄이 저절로 돌아온다.
// 표시는 제거한 컴퓨터의 설정 폴더에 두고 기기 정보(DeviceRecord.removed)에 실어 보낸다: 컴퓨터마다 제 것만 써서 부딪히지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { DeviceGone, type Device } from '@rw/core/contract/devices'
import { writeAtomic } from './fsutil.js'

export const REMOVED_FILE = 'removed-devices.json'
/** 기기 정보에 싣는 수의 상한 (계약과 같다). 넘으면 오래된 것부터 버린다 */
export const REMOVED_MAX = 50

/** 읽지 못하는 줄은 그 줄만 뺀다 */
export const goneList = (v: unknown): DeviceGone[] => (Array.isArray(v) ? v : []).flatMap((x: unknown) => { const r = DeviceGone.safeParse(x); return r.success ? [r.data] : [] }).slice(0, REMOVED_MAX)

export function readRemoved(configDir: string): DeviceGone[] {
  try { return goneList(JSON.parse(fs.readFileSync(path.join(configDir, REMOVED_FILE), 'utf8'))) } catch { return [] }
}
/** at = 제거한 때, null = 되돌리기 */
export function setRemoved(configDir: string, name: string, at: string | null): void {
  const rest = readRemoved(configDir).filter((g) => g.name !== name)
  writeAtomic(path.join(configDir, REMOVED_FILE), `${JSON.stringify((at ? [{ name, at }, ...rest] : rest).slice(0, REMOVED_MAX), null, 2)}\n`)
}

/** 제거할 수 있는 줄: 꺼진 다른 기기 (서버 빼고) */
export const removable = (d: Pick<Device, 'this' | 'server' | 'online'>): boolean => !d.this && !d.server && !d.online

/** 어느 컴퓨터에서든 제거했고 그 뒤로 알리지 않은 기기를 뺀다. 표시(removed)는 화면으로 보내지 않는다 */
export function withoutRemoved(devices: Device[]): Device[] {
  const gone = new Map<string, number>()
  for (const g of devices.flatMap((d) => d.removed ?? [])) gone.set(g.name, Math.max(gone.get(g.name) ?? 0, Date.parse(g.at) || 0))
  // 시각은 표시가 있는 기기만 견준다: 마지막으로 본 때를 읽지 못하는 기기가 표시 없이 사라지지 않게
  const hidden = (d: Device) => { const at = gone.get(d.name); return at !== undefined && removable(d) && !(Date.parse(d.seen) > at) }
  return devices.filter((d) => !hidden(d)).map(({ removed: _r, ...d }) => d)
}
