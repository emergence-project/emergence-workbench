// 앱 비밀번호 (명세 140, 서버 routes/appPassword.ts): 상태 · 정하기 · 바꾸기 · 잊었을 때
import { PASSWORD_FIELD, type AppPasswordView, type SavedLogins } from '@rw/core/contract/appPassword'
import { json, req, send } from './http'

export type { AppPasswordView, SavedLogin } from '@rw/core/contract/appPassword'

const PATH = '/api/app-password'
export const passwordApi = {
  get: () => req(PATH, send('GET', undefined)).then((r) => json<AppPasswordView>(r)),
  set: (password: string) => req(PATH, send('POST', { password })).then((r) => json<AppPasswordView>(r)),
  change: (old: string, password: string) => req(PATH, send('PUT', { old, password })).then((r) => json<AppPasswordView>(r)),
  /** 서버의 라우트가 없는 일(터미널에 로그인 명령 넣기)을 하기 전에 */
  check: (password: string) => req(`${PATH}/check`, sendSecured('POST', {}, password)).then((r) => json<AppPasswordView>(r)),
  saved: () => req(`${PATH}/saved`).then((r) => json<SavedLogins>(r)),
  forget: () => req(`${PATH}/forget`, send('POST', {})).then((r) => json<AppPasswordView>(r)),
}

/** 비밀번호를 묻는 일의 요청: 비밀번호를 그 요청의 몸에만 싣는다 (주소에는 싣지 않는다) */
export const sendSecured = (method: 'POST' | 'PUT' | 'DELETE', body: object, password: string): RequestInit => send(method, { ...body, [PASSWORD_FIELD]: password })
