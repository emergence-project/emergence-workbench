// ---------- 서버 › 기기 (11/20 시안 1단계): 이 앱을 쓰는 컴퓨터 목록 (서버 routes/devices.ts · devices.ts) ----------
import type { ChatPlace, ChatPlaceGo, DeviceAccountJob, Devices, MultiDevice } from '@rw/core/contract/devices'
import { sendSecured } from './appPassword'
import { enc, json, req, send } from './http'

export type { ChatPlace, MultiDevice, Device, DeviceAccount, DeviceAccountJob, Devices, DeviceServer } from '@rw/core/contract/devices'
export const devicesApi = {
  get: () => req('/api/devices').then((r) => json<Devices>(r)),
  /** 이 컴퓨터를 서버로 (2단계) */
  makeServer: (password: string) => req('/api/devices/server', sendSecured('POST', {}, password)).then((r) => json<Devices>(r)),
  /** 서버 화면을 열 주소 (서버가 열쇠를 쓰면 한 번만 쓰는 번호가 든다) */
  serverGo: () => req('/api/chat-place/go', { method: 'POST' }).then((r) => json<ChatPlaceGo>(r)),
  /** 서버가 다른 컴퓨터인지 · 닿는지 (새 대화의 서버 | 이 맥 고르기, 에이전트 패널 한 줄) */
  chatPlace: () => req('/api/chat-place').then((r) => json<ChatPlace>(r)),
  /** 「닿으면 서버 화면으로 열기」 (1단계, 11/30): 이 컴퓨터 설정 */
  setOpenServer: (on: boolean) => req('/api/chat-place/open', send('PUT', { on })).then((r) => json<ChatPlace>(r)),
  /** 설정 › 고급 › 「여러 기기로 쓰기」 (12/2): 꺼져 있으면 여러 기기 칸을 감춘다 (multiDevice.ts) */
  multiDevice: () => req('/api/multi-device').then((r) => json<MultiDevice>(r)),
  setMultiDevice: (v: { on?: boolean; awake?: boolean }) => req('/api/multi-device', send('PUT', v)).then((r) => json<MultiDevice>(r)),
  logout: (name: string, password: string) => req(`/api/devices/${enc(name)}/logout`, sendSecured('POST', {}, password)).then((r) => json<Devices>(r)),
  /** 다른 기기에 「지금 업데이트」 (11/29): 그 컴퓨터가 다음에 서버에 알릴 때 받아, 대화를 기다리지 않고 새 버전으로 다시 시작한다 */
  update: (name: string) => req(`/api/devices/${enc(name)}/update`, send('POST', {})).then((r) => json<Devices>(r)),
  /** 걸어 둔 로그아웃 취소 */
  cancelLogout: (name: string) => req(`/api/devices/${enc(name)}/logout`, { method: 'DELETE' }).then((r) => json<Devices>(r)),
  /** 꺼진 기기를 목록에서 제거 · 되돌리기 (2027-01-01): 줄만 숨기고 그 기기의 로그인은 그대로다 */
  remove: (name: string) => req(`/api/devices/${enc(name)}`, { method: 'DELETE' }).then((r) => json<Devices>(r)),
  restore: (name: string) => req(`/api/devices/${enc(name)}/restore`, send('POST', {})).then((r) => json<Devices>(r)),
  /** 다른 기기의 계정 하나 빼기 (12/2): 그 컴퓨터가 다음에 서버에 알릴 때 받아 뺀다. 서버 컴퓨터면 바로 */
  /** 다른 기기에 계정 일 (12/2): 더하고 로그인 시작 · 다시 로그인 · 브라우저가 준 코드. 그 컴퓨터가 다음에 서버에 알릴 때 받는다 */
  accountJob: (name: string, job: DeviceAccountJob, password?: string) => req(`/api/devices/${enc(name)}/account-jobs`, password === undefined ? send('POST', job) : sendSecured('POST', job, password)).then((r) => json<Devices>(r)),
  removeAccount: (name: string, kind: 'claude' | 'codex', id: string, password: string) => req(`/api/devices/${enc(name)}/accounts/${kind}/${enc(id)}`, sendSecured('DELETE', {}, password)).then((r) => json<Devices>(r)),
}
