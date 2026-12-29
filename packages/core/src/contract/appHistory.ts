/**
 * 앱 이력 (12/27 사용자 결정, 서버 appHistory.ts): 앱이 적는 오류. 에이전트는 도구 history_read로, 사용자는 앱 문서 › 앱 이력의 표로 읽는다.
 */
import { z } from 'zod'

/** 오류가 난 곳: 에이전트 대화의 비정상 종료와 실패한 차례 · 서버 요청 · 저절로 도는 일 · 서버 프로세스 · 그리다 멈춘 화면 */
export const ERROR_KINDS = ['chat', 'server', 'job', 'process', 'screen'] as const
export const ErrorKind = z.enum(ERROR_KINDS)

/**
 * again = 고친 PR이 든 버전에서 다시 남, fixed = 고친 PR이 합쳐졌고 그 뒤 버전에서 나지 않음,
 * reported = 에이전트가 제안으로 보고함, candidate = 세 번 넘게 났는데 보고도 고친 PR도 없음, open = 그 밖
 */
export const ErrorState = z.enum(['again', 'fixed', 'reported', 'candidate', 'open'])

export const ErrorRow = z.object({
  /** e-3fa9c1: 종류와 제목에서 만들어, 같은 오류는 어느 컴퓨터에서나 같다 */
  id: z.string(), kind: ErrorKind, title: z.string(),
  count: z.number().int(), first: z.string(), last: z.string(),
  state: ErrorState,
  /** 고친 PR (가장 최근 것) */
  pr: z.number().int().optional(),
}).strict()

export const ErrorsQuery = z.object({ q: z.string().max(200).optional(), id: z.string().max(20).optional() })
/** device = 적은 컴퓨터, text = 에이전트가 받는 글 */
export const ErrorsReply = z.object({ device: z.string(), rows: z.array(ErrorRow), text: z.string() }).strict()

/** 화면이 그리다 낸 오류. at = 확장의 자리 이름 (본체의 화면이면 없다). 주소는 받지 않는다: 프로젝트 이름이 든다 */
export const ScreenErrorBody = z.object({ message: z.string().max(2000), stack: z.string().max(8000).optional(), at: z.string().max(100).optional() }).strict()
export const ScreenErrorReply = z.object({ ok: z.literal(true) }).strict()

/** 활동: 깃(앱 저장소의 main에 합쳐진 PR) · 실행(앱이 일을 맡겨 연 대화) · 설정(바뀐 칸) · 앱(앱이 스스로 한 일) */
export const ACTIVITY_KINDS = ['git', 'run', 'setting', 'app'] as const
export const ActivityKind = z.enum(ACTIVITY_KINDS)
export const ActivityRow = z.object({ at: z.string(), kind: ActivityKind, text: z.string(), pr: z.number().int().optional(), url: z.string().optional(), chat: z.string().optional() }).strict()
export const ActivityQuery = z.object({ kind: ActivityKind.optional(), q: z.string().max(200).optional() })
/** rows는 새것부터 정한 수까지, total은 모두의 수 */
export const ActivityReply = z.object({ device: z.string(), rows: z.array(ActivityRow), total: z.number().int(), text: z.string() }).strict()

export type ActivityKind = z.infer<typeof ActivityKind>
export type ActivityRow = z.infer<typeof ActivityRow>
export type ActivityQuery = z.infer<typeof ActivityQuery>
export type ActivityReply = z.infer<typeof ActivityReply>
export type ErrorKind =z.infer<typeof ErrorKind>
export type ErrorState = z.infer<typeof ErrorState>
export type ErrorRow = z.infer<typeof ErrorRow>
export type ErrorsQuery = z.infer<typeof ErrorsQuery>
export type ScreenErrorBody = z.infer<typeof ScreenErrorBody>
export type ScreenErrorReply = z.infer<typeof ScreenErrorReply>
export type ErrorsReply = z.infer<typeof ErrorsReply>
