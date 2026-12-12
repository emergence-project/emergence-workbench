// ---------- TeX 찾기 · 빠진 것 설치 (설정 › LaTeX 「TeX」 절, 서버 routes/tex.ts, 명세 84) ----------
import type { TexStatus } from '@rw/core/contract/tex'
import { json, req, send } from './http'

export type { TexJob, TexStatus, TexUse } from '@rw/core/contract/tex'
export const texApi = {
  get: () => req('/api/tex').then((r) => json<TexStatus>(r)),
  /** 지금 빠진 것 전부를 설치한다 (꾸러미 이름은 서버가 고른다). 끝은 get으로 읽는다 */
  install: () => req('/api/tex/install', send('POST', {})).then((r) => json<TexStatus>(r)),
}
