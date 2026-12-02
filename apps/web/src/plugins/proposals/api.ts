// 에이전트 제안의 서버 호출 (서버 plugins/proposals/routes.ts, 계약 @rw/core/contract/proposals). 타입만 가져와 화면 번들에 zod가 들지 않는다
import type { ReportAnswerBody, ReportAnswered, Reports, ScreenStarted } from '@rw/core/contract/proposals'
import { enc, json, req, send } from '../../api/http'
import { qk } from '../../queries'

export type { Report, ReportAnswer, Reports } from '@rw/core/contract/proposals'

/** 피드백 알림(['feedback', …])에 같이 다시 받는다 */
export const PROPOSALS_KEY = [...qk.feedback, 'proposals'] as const

export const proposalsApi = {
  reports: () => req('/api/proposals/reports').then((r) => json<Reports>(r)),
  answer: (id: string, b: ReportAnswerBody) => req(`/api/proposals/reports/${enc(id)}/answer`, send('POST', b)).then((r) => json<ReportAnswered>(r)),
  screenNow: () => req('/api/proposals/screen-now', send('POST', {})).then((r) => json<ScreenStarted>(r)),
}
