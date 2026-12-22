// ---------- 기계 검증 확장 (서버 plugins/verification) ----------
import type { VerificationList } from '@rw/core/contract/verification'
import { enc, json, req } from './http'

export type { VerificationBlock, VerificationList } from '@rw/core/contract/verification'

export const verificationList = (rid: string) => req(`/api/researches/${enc(rid)}/verification`).then((r) => json<VerificationList>(r))
