/**
 * 앱 피드백 API의 계약 (feedback/날짜.md · status.yaml · reviews.yaml, 서버 routes/feedback.ts · 화면 api/feedback.ts).
 * 연구 저장소 코멘트 올리기(/researches/:rid/records/…)도 같은 라우트 파일에 있어 여기 둔다.
 * 칸 이름과 뜻은 피드백 규약 docs/feedback/README.md(다른 앱도 따른다), 파일 형식은 서버 feedback.ts 머리 주석, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import { FEEDBACK_MISSES } from '../feedback-lessons.js'
import { RepoInfo } from './research.js'

export { FEEDBACK_MISSES, type FeedbackMiss } from '../feedback-lessons.js'

/** 피드백 모드는 등록 전에 수정 · 질문 · 제안을 고른다 (10/9). 디자인 · 버그 · 기능은 이전 기록, 미분류는 10/9 전 기록과 소개의 피드백 */
export const FEEDBACK_KINDS = ['디자인', '버그', '기능', '수정', '질문', '제안', '미분류'] as const
/** 처리 기록의 상태 (status.yaml state) */
export const FEEDBACK_STATES = ['반영', '거절', '확인 필요', '답변', '동의', '나중에', '보류', '승인'] as const
/** 결과를 알린 답에는 승인 · 진행 · 반려, 결정을 묻는 답에는 진행 · 중단 (10/9). 논의는 두 답 모두 (11/8 안 C) */
export const FEEDBACK_VERDICTS = ['승인', '반려', '진행', '중단', '논의'] as const

const kind = z.enum(FEEDBACK_KINDS)
/** 어디서 남겼는지. 없으면 이 앱의 피드백 모드, '미리보기'는 채팅의 앱 미리보기 댓글, 그 밖은 피드백 파일을 보낸 사람 이름 (11/8, 서버 feedbackBundle.ts) */
const source = z.string()

// ---------- 응답 ----------

/** 날짜 파일의 피드백 하나 */
export const FeedbackEntry = z.object({
  date: z.string(),
  time: z.string(),
  kind,
  /** 화면 부위 이름 */
  target: z.string(),
  text: z.string(),
  route: z.string().optional(),
  snippet: z.string().optional(),
  /** 열린 노트: "프로젝트 › 노트 이름 (경로)" */
  note: z.string().optional(),
  viewport: z.string().optional(),
  theme: z.string().optional(),
  /** 남길 때 돌고 있던 앱의 커밋 */
  version: z.string().optional(),
  /** 화면 그림 경로 (feedback/ 기준) */
  picture: z.string().optional(),
  source: source.optional(),
  /**
   * 누가 남겼는지: central = 중앙 대화가 사용자의 말로 남김 (MCP feedback_add, 11/30). 원문 정보 줄 `- 남긴 이: 중앙 대화`.
   * 서버가 사용자가 피드백 카드에서 「올리기」를 누른 길(POST /agent-chats/:id/feedback-card, 12/1)에서만 적고, 요청 글 속 같은 줄은 글로 남는다. 없으면 사용자가 직접 남김
   */
  by: z.enum(['central', 'chat', 'agent']).optional(),
  /** by = agent: 사용자가 받은 에이전트 제안의 보고 id (원문 정보 줄 `- 남긴 이: 에이전트 제안 <id>`, 12/2, docs/feedback/README.md 9절) */
  report: z.string().optional(),
  /** 보낸 사람이 지금 쓰는 이름 (같은 앱 번호의 가장 최근 폴더 이름). source와 같으면 비운다 */
  sender: z.string().optional(),
}).strict()

/**
 * 보고서를 작업 명세로 (12/2 PR1b, 규약 4절): 받은 에이전트가 보고서만 보고 모호함 없이 일하게 하는 칸. 모두 에이전트가 처리 기록에 적고, 없으면 옛 양식.
 * 완료 조건 한 줄: pr = PR에서 통과, app = 지금 앱 버전에 그 PR이 들어 있고 앱에서 확인한 시각(YYYY-MM-DDTHH:MM). app이 있어야 ✓.
 * user = 에이전트가 확인할 수 없어 사용자가 앱에서 볼 조건 (「내가 확인」, 12/28). 항목을 승인하는 것이 그 확인이다
 */
export const FeedbackDoneWhen = z.object({ text: z.string(), pr: z.literal(true).optional(), app: z.string().optional(), user: z.literal(true).optional() }).strict()
/** 범위: 바꾼다 · 바꾸지 않는다 (한 줄에 하나) */
export const FeedbackScope = z.object({ change: z.array(z.string()), keep: z.array(z.string()) }).strict()
/** 명세 칸 넷: 완료 조건 · 범위 · 대상(화면 주소 · data-ui · 파일) · 확인 방법. 처리와 다시 처리한 이력(revised)이 함께 쓴다 */
const specFields = {
  done_when: z.array(FeedbackDoneWhen).optional(),
  scope: FeedbackScope.optional(),
  target: z.string().optional(),
  verify: z.string().optional(),
}

/** 다시 처리하기 전의 처리 (status.yaml revised) */
export const FeedbackRevision = z.object({
  /** 이 처리를 되돌려 보낸 반려의 시각 */
  at: z.string(),
  understood: z.string().optional(),
  cause: z.string().optional(),
  note: z.string().optional(),
  commit: z.string().optional(),
  handled_at: z.string().optional(),
  by: z.string().optional(),
  /** 이 처리가 반려된 까닭과, 다음에 다르게 할 것 한 줄 (다시 처리한 에이전트가 적는다) */
  miss: z.enum(FEEDBACK_MISSES).optional(),
  lesson: z.string().optional(),
  /** 그 처리의 전후 그림 [전, 후] (feedback/ 기준) */
  pictures: z.array(z.string()).optional(),
  mockups: z.array(z.string()).optional(),
  ...specFields,
}).strict()
/** 코멘트에 단 답 (status.yaml replies). to = 그 코멘트의 at. mockups = 이 답에 붙인 시안 (feedback/ 기준 그림 · html 경로) */
export const FeedbackReply = z.object({ at: z.string(), to: z.string(), note: z.string(), by: z.string().optional(), mockups: z.array(z.string()).optional() }).strict()
/** 처리 기록 (feedback/status.yaml 한 항목) */
export const FeedbackStatus = z.object({
  state: z.enum(FEEDBACK_STATES),
  commit: z.string().optional(),
  note: z.string().optional(),
  theme: z.string().optional(),
  clean: z.string().optional(),
  understood: z.string().optional(),
  cause: z.string().optional(),
  merged_into: z.string().optional(),
  /**
   * 남은 일이 기다리는 다른 PR의 번호 (명세 145). 있는 동안은 사용자 차례도 에이전트 차례도 아니다 (feedback-buckets.ts waitingFor).
   * 그 PR이 합쳐지거나 닫히면 앱이 이 칸을 지우고 waited_pr을 적어 에이전트 차례로 돌린다. 새 처리를 적으면 둘 다 사라진다
   */
  waits_pr: z.number().int().positive().optional(),
  waited_pr: z.object({ number: z.number().int().positive(), state: z.enum(['merged', 'closed']), at: z.string() }).strict().optional(),
  area: z.string().optional(),
  /** 에이전트가 가린 종류. 있으면 날짜 파일의 종류 대신 쓴다 */
  kind: kind.optional(),
  ask: z.string().optional(),
  rework: z.string().optional(),
  /**
   * 사용자가 이 처리를 한 대화에서 결과를 보고 끝낸 시각 (12/1, 규약 4절 · 6절 3). 사용자가 직접 연 대화의 에이전트만 적고,
   * 차례 계산은 이 처리의 승인을 다시 묻지 않는다 (feedback-buckets.ts confirmedInChat). 앱의 대화가 쓰는 길(feedback_answer)에는 이 칸이 없다
   */
  confirmed: z.string().optional(),
  revised: z.array(FeedbackRevision).optional(),
  /** 처리한 시각 · 처리한 에이전트 · 고친 코드가 들어간 앱 버전 · 전후 그림 · 코멘트에 단 답 */
  handled_at: z.string().optional(),
  by: z.string().optional(),
  version: z.string().optional(),
  pictures: z.array(z.string()).optional(),
  /** 이 처리에 붙인 시안: feedback/ 기준 그림과 같은 이름의 .html (11/19 피드백에서 시안 보기) */
  mockups: z.array(z.string()).optional(),
  replies: z.array(FeedbackReply).optional(),
  ...specFields,
}).strict()

/**
 * GET /feedback/wait: 이 피드백이 기다리는 PR의 지금 (명세 145).
 * risk = 고위험이라 사용자의 허락이 있어야 합쳐짐. chat = 그 PR을 만든 이 컴퓨터의 대화(없으면 앱 밖에서 만든 PR). sent = 지금 커밋에 합치기 준비를 이미 맡김
 */
export const FeedbackWait = z.object({
  number: z.number(), title: z.string(), url: z.string(), state: z.enum(['open', 'merged', 'closed']),
  ci: z.enum(['passed', 'failed', 'pending', 'none']), risk: z.boolean(),
  chat: z.object({ id: z.string(), title: z.string() }).strict().optional(), sent: z.boolean(),
}).strict()
/** POST /feedback/wait/request: 그 PR을 만든 대화에 합칠 준비를 맡긴다 (사용자가 화면에서만) */
export const FeedbackWaitBody = z.object({ key: z.string().min(1) }).strict()

/** 피드백과 대화의 연결 하나 (명세 155). role: owner = 맡음(처리 기록을 적는 대화), maker = 만듦(고친 PR을 낸 대화, 맡은 대화가 작업 목록으로 일을 맡긴 대화) */
export const FeedbackLink = z.object({ key: z.string(), chat: z.string(), title: z.string(), role: z.enum(['owner', 'maker']) }).strict()
/** GET /feedback/links: 피드백 하나(key)의 관련 대화, 또는 대화 하나(chat)의 관련 피드백 */
export const FeedbackLinksQuery = z.union([z.object({ key: z.string().min(1) }).strict(), z.object({ chat: z.string().min(1) }).strict()])
export const FeedbackLinks = z.object({ links: z.array(FeedbackLink) }).strict()

/** 승인·반려 한 번. approved = 일부 반영에서 승인한 완료 조건의 글 (12/26): 이 칸이 있는 승인은 그 조건만 승인하고 항목은 닫지 않는다 */
export const FeedbackVerdictEntry = z.object({ verdict: z.enum(FEEDBACK_VERDICTS), at: z.string(), note: z.string().optional(), edited: z.string().optional(), approved: z.array(z.string()).optional() }).strict()
/** 최신 승인·반려와 그 전의 것들(history, 오래된 것부터) */
export const FeedbackReview = FeedbackVerdictEntry.extend({ history: z.array(FeedbackVerdictEntry).optional() }).strict()
/**
 * 사용자가 보고서를 고친 것 (12/2 PR1b): 처리 기록은 에이전트만 쓰므로 사용자 답 파일의 코멘트 한 줄에 고친 값만 적는다(규약 5절).
 * 답 없는 코멘트라 에이전트 차례가 되고(6절 1), 에이전트가 다음 판에 반영한 뒤 그 코멘트에 답한다. 칸마다 고친 뒤의 값 전체.
 * 빈 값 (12/2 검토): 완료 조건은 한 줄 이상, 범위는 바꾼다 · 바꾸지 않는다 중 한 줄 이상이어야 한다(빈 목록은 거절).
 * decided: ''는 「정한 것을 지움」이다. 제목 · 완료 조건 · 범위의 줄은 한 줄 글이라 줄바꿈을 받지 않는다(정한 것은 여러 줄)
 */
const oneLine = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\r\n]*$/, 'one line, no line break')
export const FeedbackReportEdit = z.object({
  title: oneLine(500).optional(),
  done_when: z.array(oneLine(500)).min(1).max(20).optional(),
  scope: z.object({ change: z.array(oneLine(300)).max(20), keep: z.array(oneLine(300)).max(20) }).strict()
    .refine((x) => x.change.length + x.keep.length > 0, 'scope needs at least one line').optional(),
  decided: z.string().trim().max(2000).optional(),
}).strict()
/** 코멘트 한 번 (reviews.yaml comments): 승인·반려를 바꾸지 않는 말. edit = 보고서를 고친 코멘트 */
export const FeedbackComment = z.object({ at: z.string(), note: z.string(), edited: z.string().optional(), edit: FeedbackReportEdit.optional() }).strict()
/** 같은 지적이라 대표 항목으로 합친 예전 코멘트 (원문 그대로) */
export const MergedFeedback = z.object({
  date: z.string(), time: z.string(), kind, target: z.string(), text: z.string(), n: z.number(),
  picture: z.string().optional(), source: source.optional(),
}).strict()
/** 피드백 하나와 처리 기록. status가 없으면 처리 대기 */
export const FeedbackItem = FeedbackEntry.extend({
  /** 같은 날 같은 키(분·부위) 중 몇 번째인지 (고치기·지우기에 씀) */
  n: z.number(),
  /** status.yaml · reviews.yaml의 키 */
  key: z.string(),
  status: FeedbackStatus.optional(),
  /** 사용자의 승인·반려 (feedback/reviews.yaml, 맥 앱만 씀) */
  review: FeedbackReview.optional(),
  /** 사용자의 코멘트 (시각순) */
  comments: z.array(FeedbackComment).optional(),
  merged: z.array(MergedFeedback).optional(),
  /** 반영 커밋이 지금 돌고 있는 앱에 들어 있는가 (실사용만, 모르면 없음) */
  inApp: z.boolean().optional(),
  /** 에이전트가 맡아 처리 중 (feedback/handoff.yaml, 11/8). until이 지나면 저절로 풀린다 */
  claim: z.object({ machine: z.string(), at: z.string(), until: z.string() }).strict().optional(),
  /** 사용자가 맡은 대화에서 답했고 그 대화가 일하는 중 (서버가 목록을 줄 때 붙인다). 그동안은 에이전트 차례다 */
  talking: z.boolean().optional(),
  /** 시안 html의 제목: 경로 → <title> (서버가 목록을 줄 때 읽어 붙인다. 기록에는 없다) */
  mockupTitles: z.record(z.string(), z.string()).optional(),
}).strict()
/** DELETE /feedback/claim: 그 항목의 맡음 풀기 */
export const FeedbackClaimBody = z.object({ key: z.string().min(1) })

/** GET /feedback: 오늘 남긴 피드백과 피드백 모드 설정. issues = 공개 저장소의 새 이슈 주소 */
export const FeedbackToday = z.object({
  issues: z.string().nullable(),
  version: z.string().nullable(),
  enabled: z.boolean(),
  publishable: z.boolean(),
  autoPublish: z.boolean(),
  /** 저절로 등록하면 남기고 나서 기다리는 초 (설정 › 동기화). 수동이면 null */
  delay: z.number().nullable().optional(),
  lastAutoPublish: z.object({ at: z.number(), error: z.string().nullable() }).strict().nullable(),
  entries: z.array(FeedbackEntry),
}).strict()
/**
 * GET /feedback/personal · POST /feedback/personal/sync (11/9, 11/8 20:45 질문 진행): 개인 저장소(피드백 · 공통 규칙) 사본이 GitHub와 같은지와 마지막 받기.
 * 설정 › 저장소의 「앱」 묶음이 보인다. 개인 저장소가 없는 앱(설치 파일)은 repo가 null.
 * app은 이 앱의 코드 저장소가 GitHub와 같은지 (12/23). 설치 파일로 깐 앱과 예제 모드는 null
 * lastOk: 앱이 켜진 뒤 마지막으로 받은 때, pushError: 마지막으로 저절로 올리기가 안 된 까닭. 계정의 「메모」 줄이 보인다 (2027-01-01)
 * differs: 개인 저장소에서 GitHub와 글이 다른 파일 수. repo.ahead는 글이 다 올라간 뒤에도 남아 쓰지 않는다 (2027-01-02). 읽지 못했으면 null
 */
export const PersonalRepo = z.object({ repo: RepoInfo.nullable(), differs: z.number().nullable(), app: RepoInfo.nullable(), lastPull: z.object({ at: z.number(), error: z.string().nullable() }).strict().nullable(), lastOk: z.number().nullable(), pushError: z.string().nullable() }).strict()
/** POST /feedback/export: 피드백을 묶은 파일(내려받기 폴더)과 담은 항목 수 */
export const FeedbackExported = z.object({ file: z.string(), count: z.number() }).strict()
/** POST /feedback/import 몸: 보내기로 만든 파일 그대로 (날짜 → 날짜 파일 글, 그림 이름 → base64) */
export const FeedbackBundleBody = z.object({ format: z.string(), version: z.number().optional(), from: z.string().max(200), id: z.string().max(40).optional(), exportedAt: z.string().optional(), days: z.record(z.string(), z.string()), pictures: z.record(z.string(), z.string()).optional() })
/** POST /feedback/import: 보낸 사람(폴더 이름)과 가져온 항목 · 날짜 파일 · 그림 수 */
export const FeedbackImported = z.object({ from: z.string(), count: z.number(), days: z.number(), pictures: z.number() }).strict()
/** GET /feedback/all. user: 피드백을 남기는 GitHub 계정 (모르면 null), statusError: status.yaml을 읽지 못한 이유 */
export const FeedbackAll = z.object({ enabled: z.boolean(), entries: z.array(FeedbackItem), user: z.string().nullable(), statusError: z.string().nullable() }).strict()
/** GET /feedback/item?key=: 한 항목 전문 (원문 · 처리 기록 · 사용자 답 · 코멘트, 잘리지 않음. MCP feedback_read, 11/30) */
export const FeedbackOne = z.object({ entry: FeedbackItem }).strict()
/** POST /feedback */
export const FeedbackAdded = z.object({ entry: FeedbackEntry.extend({ n: z.number() }).strict() }).strict()
/** PUT /feedback/review (verdict: null이고 남은 것이 없으면 null) */
export const FeedbackReviewed = z.object({ review: FeedbackReview.nullable() }).strict()
/** POST /feedback/comment */
export const FeedbackCommented = z.object({ comment: FeedbackComment }).strict()
/** PATCH /feedback · /feedback/review */
export const FeedbackOk = z.object({ ok: z.literal(true) }).strict()
/** GET /feedback/unpublished · /researches/:rid/records/unpublished: 아직 GitHub에 없는 파일. count: 그 안의 피드백 항목 수 (피드백만) */
export const UnpublishedFiles = z.object({ files: z.array(z.string()), count: z.number().int().nonnegative().optional() }).strict()
/** POST /feedback/publish. commit: 이번에 새로 만든 커밋 (없으면 null) */
export const FeedbackPublished = z.object({ commit: z.string().nullable(), pushed: z.boolean(), message: z.string() }).strict()
/** POST /researches/:rid/records/publish: 올린 파일도 (서버 pathsync.ts). adopted: 이 컴퓨터의 브랜치를 올린 커밋으로 옮겼는지, merged: GitHub의 글과 합친 파일 */
export const RecordsPublished = FeedbackPublished.extend({ files: z.array(z.string()), adopted: z.boolean().optional(), merged: z.array(z.string()).optional() }).strict()
/** GET /researches/:rid/records/publish: 기록 저절로 올리기가 켜졌는지와 마지막 결과(at: ms, error: 실패 문장) */
export const RecordsPublishState = z.object({
  autoPublish: z.boolean(),
  /** 자동으로 올리면 쓰고 나서 기다리는 초 (설정 › 동기화, 10/19). 수동이면 null */
  delay: z.number().nullable().optional(),
  last: z.object({ at: z.number(), error: z.string().nullable() }).strict().nullable(),
}).strict()

// ---------- 요청 ----------
// 빈 글, 길이, 있는 항목인지, 승인·진행을 쓸 수 있는 답인지는 서버 feedback.ts가 본다.

/** 사용자가 등록할 때 고르는 유형 (10/9). 고치기에서 kind를 보내면 머리줄의 유형이 바뀐다 (10/11) */
export const FEEDBACK_PICKABLE_KINDS = ['수정', '질문', '제안'] as const
/**
 * 피드백 하나 남기기. image = 화면 그림 (data:image/jpeg|png;base64,…).
 * 새 항목의 유형은 등록할 때 고르는 수정 · 질문 · 제안과 소개에서 보내는 미분류뿐이다 (11/30 피드백 「중앙 대화 › 도구」: 중앙이 옛 유형 버그 · 기능으로 등록했다). 옛 유형은 이전 기록에만
 */
export const NewFeedbackBody = z.object({
  kind: z.enum([...FEEDBACK_PICKABLE_KINDS, '미분류'], { message: '새 피드백의 유형은 수정 · 질문 · 제안 (소개에서는 미분류)' }),
  target: z.string(),
  text: z.string(),
  route: z.string().optional(),
  snippet: z.string().optional(),
  note: z.string().optional(),
  viewport: z.string().optional(),
  theme: z.string().optional(),
  image: z.string().optional(),
})
/** 남긴 피드백 고치기(text) · 지우기(text: null) */
export const EditFeedbackBody = z.object({ date: z.string(), time: z.string(), target: z.string(), n: z.number().optional(), text: z.string().nullable(), kind: z.enum(FEEDBACK_PICKABLE_KINDS).optional() })
/** 승인·반려·진행·중단·논의 (verdict: null이면 마지막 것을 취소) */
/** part = 일부 반영에서 통과한 완료 조건만 승인 (승인에만, 12/26). 어느 조건인지는 서버가 처리 기록에서 읽는다 */
/** base = 사용자가 본 판의 처리 시각(handled_at). 그 사이 새 판이 생겼으면 409 (1/2). 논의는 만들지도 끝내지도 않으므로 견주지 않는다 */
export const FeedbackReviewBody = z.object({ key: z.string(), verdict: z.enum(FEEDBACK_VERDICTS).nullable(), note: z.string().optional(), part: z.literal(true).optional(), base: z.string().optional() })
export const FeedbackCommentBody = z.object({ key: z.string(), note: z.string() })
/** POST /feedback/report-edit: 보고서 고치기. base(필수) = 고친 값을 견준 판의 처리 시각(handled_at): 그 사이 새 판이 생겼으면 409 */
export const FeedbackReportEditBody = z.object({ key: z.string(), base: z.string().min(1), edit: FeedbackReportEdit }).strict()
/** 내가 쓴 글(수정 요청 · 승인 · 코멘트) 고치기: at으로 찾는다 */
export const FeedbackNoteBody = z.object({ key: z.string(), at: z.string(), note: z.string() })

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]
export type FeedbackPickableKind = (typeof FEEDBACK_PICKABLE_KINDS)[number]
export type FeedbackState = (typeof FEEDBACK_STATES)[number]
export type FeedbackVerdict = (typeof FEEDBACK_VERDICTS)[number]
export type FeedbackEntry = z.infer<typeof FeedbackEntry>
export type PersonalRepo = z.infer<typeof PersonalRepo>
export type FeedbackExported = z.infer<typeof FeedbackExported>
export type FeedbackBundleBody = z.infer<typeof FeedbackBundleBody>
export type FeedbackImported = z.infer<typeof FeedbackImported>
export type FeedbackRevision = z.infer<typeof FeedbackRevision>
export type FeedbackDoneWhen = z.infer<typeof FeedbackDoneWhen>
export type FeedbackScope = z.infer<typeof FeedbackScope>
export type FeedbackReportEdit = z.infer<typeof FeedbackReportEdit>
export type FeedbackReportEditBody = z.input<typeof FeedbackReportEditBody>
export type FeedbackReply = z.infer<typeof FeedbackReply>
export type FeedbackStatus = z.infer<typeof FeedbackStatus>
export type FeedbackWait = z.infer<typeof FeedbackWait>
export type FeedbackWaitBody = z.infer<typeof FeedbackWaitBody>
export type FeedbackLink = z.infer<typeof FeedbackLink>
export type FeedbackLinks = z.infer<typeof FeedbackLinks>
export type FeedbackLinksQuery = z.infer<typeof FeedbackLinksQuery>
export type FeedbackVerdictEntry = z.infer<typeof FeedbackVerdictEntry>
export type FeedbackReview = z.infer<typeof FeedbackReview>
export type FeedbackComment = z.infer<typeof FeedbackComment>
export type MergedFeedback = z.infer<typeof MergedFeedback>
export type FeedbackItem = z.infer<typeof FeedbackItem>
export type FeedbackClaimBody = z.infer<typeof FeedbackClaimBody>
export type FeedbackToday = z.infer<typeof FeedbackToday>
export type FeedbackAll = z.infer<typeof FeedbackAll>
export type FeedbackAdded = z.infer<typeof FeedbackAdded>
export type FeedbackOne = z.infer<typeof FeedbackOne>
export type FeedbackReviewed = z.infer<typeof FeedbackReviewed>
export type FeedbackCommented = z.infer<typeof FeedbackCommented>
export type FeedbackOk = z.infer<typeof FeedbackOk>
export type UnpublishedFiles = z.infer<typeof UnpublishedFiles>
export type FeedbackPublished = z.infer<typeof FeedbackPublished>
export type RecordsPublished = z.infer<typeof RecordsPublished>
export type RecordsPublishState = z.infer<typeof RecordsPublishState>
export type NewFeedbackBody = z.input<typeof NewFeedbackBody>
export type EditFeedbackBody = z.input<typeof EditFeedbackBody>
export type FeedbackReviewBody = z.input<typeof FeedbackReviewBody>
export type FeedbackCommentBody = z.input<typeof FeedbackCommentBody>
export type FeedbackNoteBody = z.input<typeof FeedbackNoteBody>
