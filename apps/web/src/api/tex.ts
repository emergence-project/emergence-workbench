// ---------- TeX 찾기 · 설치된 꾸러미 · 누락 설치 (설정 › LaTeX 「TeX」 절과 서식을 쓸 때 묻는 줄, 서버 routes/tex.ts, 명세 84) ----------
import type { TexInstallRequest, TexPackages, TexStatus } from '@rw/core/contract/tex'
import { json, req, send } from './http'

export type { TexInstallRequest, TexJob, TexPackage, TexPackages, TexStatus, TexUse } from '@rw/core/contract/tex'
export const texApi = {
  get: () => req('/api/tex').then((r) => json<TexStatus>(r)),
  /** 설치된 꾸러미와 쓰는 곳 (tlmgr info 한 번이라 설정 화면에서만 읽는다) */
  packages: () => req('/api/tex/packages').then((r) => json<TexPackages>(r)),
  /** 쓰는 곳 하나(use) · 오류 줄의 파일(files)의 누락, 아무것도 없으면 TinyTeX. 꾸러미 이름은 서버가 고른다. 끝은 get으로 읽는다 */
  install: (body: TexInstallRequest) => req('/api/tex/install', send('POST', body)).then((r) => json<TexStatus>(r)),
}
