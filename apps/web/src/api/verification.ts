// ---------- 기계 검증 확장 (서버 plugins/verification) ----------
import type { TaskOne } from '@rw/core/contract/tasks'
import type { ApprovedTexts, ArchiveBody, CheckStatus, HandBlockBody, MeaningStart, MeaningStarted, Pair, PromoteBody, PromotePlan, VerificationAll, VerificationList } from '@rw/core/contract/verification'
import { enc, json, req } from './http'

export type { CheckStatus, VerificationBlock, VerificationList } from '@rw/core/contract/verification'

export const verificationList = (rid: string) => req(`/api/researches/${enc(rid)}/verification`).then((r) => json<VerificationList>(r))
/** 모든 프로젝트의 블록 */
export const verificationAll = () => req('/api/verification/all').then((r) => json<VerificationAll>(r))
/** 라이브러리의 검증 코드를 둘 프로젝트 */
export const pairedCode = () => req('/api/verification/pair').then((r) => json<Pair>(r))
export const setPairedCode = (rid: string | null) => req('/api/verification/pair', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rid }) }).then((r) => json<Pair>(r))
/** 승인한 뒤 바뀐 블록마다 승인한 때의 글 */
export const approvedTexts = (rid: string, task: string, claim: string) => req(`/api/researches/${enc(rid)}/verification/approved?task=${enc(task)}&claim=${enc(claim)}`).then((r) => json<ApprovedTexts>(r))
/** 블록 하나를 새 작업의 주장으로 만들어 새 대화에 맡긴다 */
export const handBlock = (rid: string, body: HandBlockBody) => req(`/api/researches/${enc(rid)}/verification/hand-over`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<TaskOne>(r))
/** 검증하지 않은 새 대화에 뜻 점검을 맡긴다 */
export const startMeaning = (rid: string, body: MeaningStart) => req(`/api/researches/${enc(rid)}/verification/meaning/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<MeaningStarted>(r))
/** 블록을 보관하거나 되돌린다 */
export const archiveBlock = (rid: string, body: ArchiveBody) => req(`/api/researches/${enc(rid)}/verification/archive`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<VerificationList>(r))
/** 라이브러리에 올릴 때 함께 옮길 블록과, 올리기 */
export const promotePlan = (rid: string, label: string) => req(`/api/researches/${enc(rid)}/verification/promote?label=${enc(label)}`).then((r) => json<PromotePlan>(r))
export const promoteBlock = (rid: string, body: PromoteBody) => req(`/api/researches/${enc(rid)}/verification/promote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<TaskOne>(r))
/** 검사 명령의 허락과 지금 상태 */
const checkUrl = (rid: string) => `/api/researches/${enc(rid)}/verification/check`
export const checkStatus = (rid: string) => req(checkUrl(rid)).then((r) => json<CheckStatus>(r))
/** folder = 검증 코드 폴더 만들기, approve = 화면이 본 것(print)을 허락, library = Lean 라이브러리 받기, lend · unlend = 수정 권한 켜기 · 끄기 */
export const checkDo = (rid: string, what: 'folder' | 'approve' | 'revoke' | 'run' | 'stop' | 'library' | 'library-remove' | 'lend' | 'unlend', print?: string) =>
  req(`${checkUrl(rid)}/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(print ? { print } : {}) }).then((r) => json<CheckStatus>(r))
