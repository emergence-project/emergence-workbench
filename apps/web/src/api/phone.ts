// ---------- 폰에서 보기 (Tailscale로 이 맥의 앱을 내 기기에서 열기, 서버 phone.ts) ----------
import type { AppTicket, PhoneAlertKey, PhoneAlertState, PhoneAlertSub, PhoneLinks, PhoneStatus, ServerPhones } from '@rw/core/contract/phone'
import { sendSecured } from './appPassword'
import { json, req, send } from './http'

export type { PhoneAlertState, PhoneLink, PhoneLinks, PhonePasskey, PhoneStatus, ServerPhones } from '@rw/core/contract/phone'
export const phoneApi = {
  status: () => req('/api/phone').then((r) => json<PhoneStatus>(r)),
  on: () => req('/api/phone/on', { method: 'POST' }).then((r) => json<PhoneStatus>(r)),
  /** 폰이 처음 한 번 열 경로. 서버가 열쇠를 쓰지 않으면(예제 모드) 비어 있다 */
  ticket: () => req('/api/app-key/ticket', { method: 'POST' }).then((r) => json<AppTicket>(r)),
  /** 연결된 폰과 등록한 지문 (서버 phoneUnlock.ts) */
  links: () => req('/api/phone/links').then((r) => json<PhoneLinks>(r)),
  /** finger: 그 기기의 지문도 함께 제거한다 */
  cut: (id: string, finger: boolean) => req(`/api/phone/links/${encodeURIComponent(id)}`, send('DELETE', { finger })).then((r) => json<PhoneLinks>(r)),
  removePasskey: (id: string) => req(`/api/phone/passkeys/${encodeURIComponent(id)}`, send('DELETE', {})).then((r) => json<PhoneLinks>(r)),
  /** 서버로 정한 다른 컴퓨터에 이어진 폰 (서버 routes/phoneServer.ts) */
  server: () => req('/api/phone/server').then((r) => json<ServerPhones>(r)),
  serverCut: (id: string, finger: boolean) => req(`/api/phone/server/links/${encodeURIComponent(id)}`, send('DELETE', { finger })).then((r) => json<ServerPhones>(r)),
  serverRemovePasskey: (id: string) => req(`/api/phone/server/passkeys/${encodeURIComponent(id)}`, send('DELETE', {})).then((r) => json<ServerPhones>(r)),
  /** 내용은 지문 등록의 표준 형식이다. 브라우저의 parseCreationOptionsFromJSON이 읽으며 확인한다 */
  passkeyOptions: (password: string) => req('/api/phone/passkeys/options', sendSecured('POST', {}, password)).then((r) => json<{ options: PublicKeyCredentialCreationOptionsJSON }>(r)),
  addPasskey: (answer: object) => req('/api/phone/passkeys', send('POST', { answer })).then((r) => json<PhoneLinks>(r)),
  off: () => req('/api/phone/off', { method: 'POST' }).then((r) => json<PhoneStatus>(r)),
  /** 앱을 닫아도 이 폰에 오는 알림 (명세 194, 서버 routes/phoneAlerts.ts) */
  alerts: () => req('/api/phone/alerts').then((r) => json<PhoneAlertState>(r)),
  alertKey: () => req('/api/phone/alerts/key', send('POST', {})).then((r) => json<PhoneAlertKey>(r)),
  alertsOn: (sub: PhoneAlertSub) => req('/api/phone/alerts', send('PUT', sub)).then((r) => json<PhoneAlertState>(r)),
  alertsOff: () => req('/api/phone/alerts', send('DELETE', {})).then((r) => json<PhoneAlertState>(r)),
  alertTest: () => req('/api/phone/alerts/test', send('POST', {})).then((r) => json<PhoneAlertState>(r)),
}
