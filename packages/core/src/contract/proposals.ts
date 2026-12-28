/**
 * 에이전트 제안과 검수의 API 계약 (12/2 사용자 결정 「피드백에 저자 항목을 추가하자 … 검수자도 두자」, docs/feedback/README.md 9절).
 * 서버 apps/server/src/plugins/proposals/ · 화면은 import type으로 타입만. 규칙(차례 · 상태)은 core plugins/proposals/reports.ts
 */
import { z } from 'zod'

/**
 * 보고의 분야. 화면 이름 「분야」(12/2: 「유형」과 헷갈리지 않게).
 * 「도구 · 기능 필요」(12/2 사용자 「에이전트를 통한 앱의 자기 개선」): 일하다 실제로 겪은 불편을 근거로 붙인 도구 · 기능 제안. 거르는 일은 제안 기준 ②로 검수가 한다
 */
export const REPORT_KINDS = ['버그', '토큰 낭비', '작업 환경', '디자인', '도구 · 기능 필요'] as const
/** 보고의 유형: 사용자 피드백의 유형과 같은 셋. 받으면 그 유형의 피드백이 된다 (수정 = 고치라는 권고, 제안 = 개선 · 개발 제안, 질문 = 사용자 의도를 묻는 것) */
export const REPORT_TYPES = ['수정', '제안', '질문'] as const
export const REPORT_LEVELS = ['높음', '중간', '낮음'] as const
export const REPORT_URGENCIES = ['지금', '이번 주', '언젠가'] as const
/** 근거의 종류: 재현 차례 · 측정값 · 그림 · 도구 기록 */
export const EVIDENCE_KINDS = ['재현', '측정', '그림', '도구 기록'] as const
/** 검수 판정: 올림(사용자에게) · 합침(같은 지적이 이미 있음) · 거름(기준에 걸림) · 보류(근거를 확인하지 못함, 다음 검수가 다시 본다) */
export const SCREEN_VERDICTS = ['올림', '합침', '거름', '보류'] as const
/** 사용자의 답: 받음(피드백 항목으로) · 거절 · 되살림(거른 것을 올림으로) · 의견(검수 대화에 남기는 말) */
export const REPORT_ANSWERS = ['받음', '거절', '되살림', '의견'] as const
/** 화면의 검수 칸 */
export const REPORT_STATES = ['대기', '올림', '받음', '거름'] as const

export type ReportKind = (typeof REPORT_KINDS)[number]
export type ReportType = (typeof REPORT_TYPES)[number]
export type ReportLevel = (typeof REPORT_LEVELS)[number]
export type ReportUrgency = (typeof REPORT_URGENCIES)[number]
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]
export type ScreenVerdict = (typeof SCREEN_VERDICTS)[number]
export type ReportAnswer = (typeof REPORT_ANSWERS)[number]
export type ReportState = (typeof REPORT_STATES)[number]

const line = (max: number) => z.string().trim().min(1).max(max)
export const Evidence = z.object({ kind: z.enum(EVIDENCE_KINDS), text: line(600) }).strict()
export type Evidence = z.infer<typeof Evidence>

/** POST /api/proposals/reports: 에이전트의 보고 (MCP feedback_report). 빠진 필수 칸은 계약이 거절한다 */
export const ReportBody = z.object({
  kind: z.enum(REPORT_KINDS),
  type: z.enum(REPORT_TYPES),
  what: line(300),
  evidence: z.array(Evidence).min(1).max(8),
  importance: z.enum(REPORT_LEVELS),
  urgency: z.enum(REPORT_URGENCIES),
  impact: line(600).optional(),
  proposal: line(600).optional(),
  files: z.array(line(300)).max(12).optional(),
  target: line(200).optional(),
  /** 그림 · 시안: 보고한 대화의 작업 폴더 mockups/의 이름 (그림과 같은 이름의 .html은 한 시안). 앱이 피드백 그림 폴더로 옮겨 적는다 (12/2) */
  pictures: z.array(line(200)).max(6).optional(),
  /** 보고한 대화 (앱이 채운다: 앱 안 대화 id, 앱 밖이면 MCP 연결마다 만든 이름) */
  chat: z.string().trim().min(1).max(80),
  /** 보고한 에이전트 (claude-code · codex …, MCP가 채운다) */
  by: z.string().trim().min(1).max(40).optional(),
}).strict()
export type ReportBody = z.infer<typeof ReportBody>
/** 중앙 대화가 보낸 보고의 대화 칸 (중앙은 대화 id 대신 이 이름으로 적힌다, 12/2 피드백 「중앙 대화」) */
export const CENTRAL_REPORTER = 'central'

/** 검수 판정 하나 (MCP feedback_screen) */
export const ScreenItem = z.object({
  id: z.string().min(1).max(60),
  verdict: z.enum(SCREEN_VERDICTS),
  /** 판정 근거, 한 줄에 한 사실 (보고서의 「검수」 칸, 번호 목록) */
  reasons: z.array(line(300)).min(1).max(5),
  /** 거름이면 걸린 제안 기준 번호(1–5, PROPOSAL_CRITERIA) */
  criterion: z.number().int().min(1).max(5).optional(),
  /** 합침이면 같은 지적: 보고 id 또는 피드백 키 */
  into: line(200).optional(),
  /** 다시 매긴 유형 · 중요도 · 긴급 */
  type: z.enum(REPORT_TYPES).optional(),
  importance: z.enum(REPORT_LEVELS).optional(),
  urgency: z.enum(REPORT_URGENCIES).optional(),
}).strict()
export type ScreenItem = z.infer<typeof ScreenItem>
/** 검수가 한 번에 읽고(feedback_reports) 한 번에 판정하는(feedback_screen) 보고 수. 보내는 수의 한도가 아니다 */
export const SCREEN_BATCH = 30
export const ScreenBody = z.object({ chat: z.string().min(1).max(80), items: z.array(ScreenItem).min(1).max(SCREEN_BATCH) }).strict()
export type ScreenBody = z.infer<typeof ScreenBody>

/** POST /api/proposals/reports/:id/answer: 사용자의 답 (화면만) */
export const ReportAnswerBody = z.object({ answer: z.enum(REPORT_ANSWERS), note: z.string().trim().max(2000).optional() }).strict()
export type ReportAnswerBody = z.infer<typeof ReportAnswerBody>

const Screened = z.object({
  at: z.string(), verdict: z.enum(SCREEN_VERDICTS), reasons: z.array(z.string()), chat: z.string(),
  criterion: z.number().optional(), into: z.string().optional(), type: z.enum(REPORT_TYPES).optional(),
  importance: z.enum(REPORT_LEVELS).optional(), urgency: z.enum(REPORT_URGENCIES).optional(),
  /** 다시 판정한 것이면 그 전 판정 (사용자가 검수 대화에서 틀렸다고 해 검수자가 다시 판정함, 12/2 피드백 「검수 대화」) */
  before: z.enum(SCREEN_VERDICTS).optional(),
}).strict()
export type Screened = z.infer<typeof Screened>
const Answered = z.object({ at: z.string(), answer: z.enum(REPORT_ANSWERS), note: z.string().optional(), key: z.string().optional() }).strict()
export type Answered = z.infer<typeof Answered>

/** 보고 하나와 지금 상태 */
export const Report = z.object({
  id: z.string(), at: z.string(), chat: z.string(), by: z.string().optional(),
  /** 보고한 대화의 모델 (앱이 대화 설정에서 붙인다. 앱 밖 입구는 없음, 12/2) */
  model: z.string().optional(),
  kind: z.enum(REPORT_KINDS), type: z.enum(REPORT_TYPES), what: z.string(), evidence: z.array(Evidence),
  /** 보고한 값 */
  importance: z.enum(REPORT_LEVELS), urgency: z.enum(REPORT_URGENCIES),
  impact: z.string().optional(), proposal: z.string().optional(), files: z.array(z.string()).optional(), target: z.string().optional(),
  /** 옮겨 적은 그림 · 시안 경로 (feedback/ 기준, pictures/…) */
  pictures: z.array(z.string()).optional(),
  state: z.enum(REPORT_STATES),
  /** 보류: 검수가 근거를 확인하지 못해 다음 검수로 미룸 (검수 칸은 대기) */
  held: z.boolean().optional(),
  /** 보류된 횟수 */
  holds: z.number().optional(),
  /** 사용자가 거절함 (거름 칸이지만 되살리지 않는다) */
  rejected: z.boolean().optional(),
  /** 마지막 검수 (되살림 전의 것도) */
  screen: Screened.optional(),
  /** 사용자의 답들 (오래된 것부터) */
  answers: z.array(Answered).optional(),
  /** 받은 피드백 항목의 키 */
  key: z.string().optional(),
  /** 사용자가 되살렸다 (검수가 다음부터 참고) */
  restored: z.boolean().optional(),
}).strict()
export type Report = z.infer<typeof Report>

/** GET /api/proposals/reports: 보고 목록(새것부터)과 도는 검수. 다음 검수 시각은 화면이 설정에서 계산한다 (서버를 정했으면 서버의 값이라, plugins/proposals/schedule.ts) */
export const Reports = z.object({
  on: z.boolean(),
  reports: z.array(Report),
  /** 검수를 한 번도 받지 않은 보고 수 */
  waiting: z.number(),
  /** 지금 도는 검수 대화 id */
  running: z.string().optional(),
}).strict()
export type Reports = z.infer<typeof Reports>
/** ReportSaved.left의 값: 한도로 읽히지 않는 큰 수 (JSON에는 Infinity가 없다) */
export const NO_LIMIT = Number.MAX_SAFE_INTEGER
export const ReportSaved = z.object({
  id: z.string(),
  /** 이 대화가 이미 보낸, 글자까지 같은 열린 보고라 새로 쓰지 않았다 (id = 그 보고) */
  same: z.literal(true).optional(),
  /** 쓰지 않는 칸. 12/25 전에 켜진 앱 밖 MCP 입구가 「N건 더 보낼 수 있다」로 읽고, 없으면 오류를 낸다. 한도가 없어 늘 NO_LIMIT이다. 그런 입구가 남지 않으면 뺀다 */
  left: z.number().optional(),
}).strict()
export type ReportSaved = z.infer<typeof ReportSaved>
export const ScreenSaved = z.object({ saved: z.number(), raised: z.number() }).strict()
export type ScreenSaved = z.infer<typeof ScreenSaved>
export const ReportAnswered = z.object({ report: Report }).strict()
export type ReportAnswered = z.infer<typeof ReportAnswered>
/** POST /api/proposals/screen-now: 검수 대화를 연다 */
export const ScreenStarted = z.object({ chat: z.string().optional(), reason: z.string().optional() }).strict()
export type ScreenStarted = z.infer<typeof ScreenStarted>
/** GET /api/proposals/queue: 검수 대화가 읽는 글 (MCP feedback_reports) */
export const ScreenQueue = z.object({ text: z.string() }).strict()
export type ScreenQueue = z.infer<typeof ScreenQueue>
