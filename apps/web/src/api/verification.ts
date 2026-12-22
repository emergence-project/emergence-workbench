// ---------- 기계 검증 확장 (서버 plugins/verification) ----------
import type { TaskOne } from '@rw/core/contract/tasks'
import type { HandBlockBody, VerificationList } from '@rw/core/contract/verification'
import { enc, json, req } from './http'

export type { VerificationBlock, VerificationList } from '@rw/core/contract/verification'

export const verificationList = (rid: string) => req(`/api/researches/${enc(rid)}/verification`).then((r) => json<VerificationList>(r))
/** 블록 하나를 새 작업의 주장으로 만들어 새 대화에 맡긴다 */
export const handBlock = (rid: string, body: HandBlockBody) => req(`/api/researches/${enc(rid)}/verification/hand-over`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<TaskOne>(r))
