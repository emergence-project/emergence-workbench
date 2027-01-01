// ---------- 폰에서 보기 (Tailscale로 이 맥의 앱을 내 기기에서 열기, 서버 phone.ts) ----------
import type { AppTicket, PhoneLinks, PhoneStatus } from '@rw/core/contract/phone'
import { sendSecured } from './appPassword'
import { json, req, send } from './http'

export type { PhoneLink, PhoneLinks, PhonePasskey, PhoneStatus } from '@rw/core/contract/phone'
export const phoneApi = {
  status: () => req('/api/phone').then((r) => json<PhoneStatus>(r)),
  on: () => req('/api/phone/on', { method: 'POST' }).then((r) => json<PhoneStatus>(r)),
  /** 폰이 처음 한 번 열 경로. 서버가 열쇠를 쓰지 않으면(예제 모드) 비어 있다 */
  ticket: () => req('/api/app-key/ticket', { method: 'POST' }).then((r) => json<AppTicket>(r)),
  /** 연결된 폰과 등록한 지문 (서버 phoneUnlock.ts) */
  links: () => req('/api/phone/links').then((r) => json<PhoneLinks>(r)),
  cut: (id: string) => req(`/api/phone/links/${encodeURIComponent(id)}`, send('DELETE', {})).then((r) => json<PhoneLinks>(r)),
  removePasskey: (id: string) => req(`/api/phone/passkeys/${encodeURIComponent(id)}`, send('DELETE', {})).then((r) => json<PhoneLinks>(r)),
  /** 내용은 지문 등록의 표준 형식이다. 브라우저의 parseCreationOptionsFromJSON이 읽으며 확인한다 */
  passkeyOptions: (password: string) => req('/api/phone/passkeys/options', sendSecured('POST', {}, password)).then((r) => json<{ options: PublicKeyCredentialCreationOptionsJSON }>(r)),
  addPasskey: (answer: object) => req('/api/phone/passkeys', send('POST', { answer })).then((r) => json<PhoneLinks>(r)),
  off: () => req('/api/phone/off', { method: 'POST' }).then((r) => json<PhoneStatus>(r)),
}
