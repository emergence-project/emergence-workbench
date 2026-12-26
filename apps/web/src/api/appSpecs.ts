// ---------- 명세를 맡은 에이전트 (명세 133 PR 4, 서버 routes/appSpecs.ts) ----------
import type { SpecClaims, SpecTakeBody, SpecTaken } from '@rw/core/contract/appSpecs'
import { json, req, send } from './http'

export type { SpecClaim, SpecClaims, SpecHolder } from '@rw/core/contract/appSpecs'

export const appSpecsApi = {
  claims: () => req('/api/agent-work/specs').then((r) => json<SpecClaims>(r)),
  take: (body: SpecTakeBody) => req('/api/agent-work/specs/take', send('POST', body)).then((r) => json<SpecTaken>(r)),
}
