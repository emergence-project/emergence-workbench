/**
 * 맡긴 일 API의 계약 (workbench/tasks/*.md, 서버 routes/tasks.ts · 화면 api/tasks.ts).
 * 서버는 요청 몸을 이 정의로 검사하고, 테스트는 응답이 이 정의와 정확히 맞는지 본다. 화면은 타입만 가져간다.
 * 파일 형식은 docs/agent-delegated-work.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import { AgentId, CHAT_EFFORTS, ChatModel } from './agentChatsItems.js'

// ---------- 응답 ----------

export const TASK_STATES = ['working', 'proposed', 'result', 'done', 'paused', 'stopped'] as const
export const VERDICTS = ['approve', 'send-back', 'pause', 'discard'] as const

const TaskAsk = z.object({ q: z.string(), options: z.array(z.string()) }).strict()
const TaskIssue = z.object({ text: z.string(), impact: z.string().optional(), next: z.number().optional() }).strict()
/** near · gap · rests · first = 주제 탐색 후보의 네 칸 (형식 2, 명세 102 절 1 · 5): 가까운 연구 · 빈자리 · 기대는 주장 id · 첫 걸음 */
const TaskNext = z.object({
  task: z.string(), endCondition: z.string().optional(), started: z.string().optional(), dropped: z.boolean().optional(),
  near: z.string().optional(), gap: z.string().optional(), rests: z.array(z.string()).optional(), first: z.string().optional(),
}).strict()
const TaskAnswer = z.object({ n: z.number(), answer: z.string(), note: z.string().optional(), at: z.string() }).strict()
const TaskJudgment = z.object({ at: z.string(), verdict: z.enum(VERDICTS), note: z.string().optional(), seconds: z.number().optional() }).strict()

export const TaskDiagnostic = z.object({
  file: z.string(),
  /** format = 이 앱이 모르는 작업 형식 (명세 105) */
  code: z.enum(['filename', 'frontmatter', 'yaml', 'schema', 'read', 'format']),
  message: z.string(),
  line: z.number(),
  column: z.number().optional(),
}).strict()

/**
 * 읽기 전용 작업 (명세 105): 모르는 형식(format)이거나 머리말에 오류(invalid)가 있어 앱이 내용을 풀지 않고, 그 파일에 쓰지 않는다.
 * errors = 오류 위치(파일 · 줄 · 이유). 이 표시가 있는 작업은 제목(읽을 수 있을 때)과 id · file · hash · mtime만 파일에서 온 값이다.
 * 나머지 칸은 비어 있고 state는 자리만 채운 `stopped`라 읽지 않는다.
 */
export const TaskReadOnly = z.object({ reason: z.enum(['format', 'invalid']), errors: z.array(TaskDiagnostic) }).strict()

// ---------- 형식 2 (명세 106, 설계는 명세 102 절 1 · 2 · 7) ----------
// 파일의 칸 이름은 줄표로 잇고(judged-at), 이 계약은 낙타 꼴이다(judgedAt).

/** 근거 종류의 저장값: 계산(실행 id) · 문헌 · 추론 · 사용자 판단 */
export const EVIDENCE_KINDS = ['run', 'lit', 'reason', 'user'] as const
/**
 * 형식 2 주장에 적힐 수 있는 판정 (명세 180). reject = 기각: 근거를 보고 주장이 아니라고 답했다. 폐기(discard)는 답하지 않고 쓰지 않는 것이다.
 * 이 판은 읽기만 한다: 판정 요청(VerdictBody)은 아직 VERDICTS만 받는다. 옛 형식 작업에는 없다
 */
export const CLAIM_VERDICTS = [...VERDICTS, 'reject'] as const
/** 폐기 이유 (명세 180): 연구 방향이 바뀜 · 물음이 목적에 맞지 않음 · 겹치거나 필요 없음 · 계산 방법에 오류가 있음 · 원자료를 믿기 어려움. 뒤의 둘은 그 근거를 쓴 다른 글도 다시 봐야 한다 */
export const DISCARD_WHYS = ['direction', 'off-question', 'duplicate', 'method-error', 'bad-data'] as const
/** 작업의 유형: 탐색 · 검증 · 규명 · 개선. 맨 앞의 유형이 종료 기준을 정한다 */
export const TASK_TYPES = ['explore', 'verify', 'explain', 'improve'] as const
/** 목표를 이뤘는가: 달성 · 미달성 · 판단 유보. 작업 상태와 따로다 */
export const GOAL_RESULTS = ['met', 'unmet', 'undecided'] as const
/** 물음의 처리: 답함 · 나중에 정하기 · 근거를 더 요청함 · 정하지 않아도 됨. 없으면 답을 기다린다 */
export const QUESTION_STATES = ['answered', 'later', 'more', 'skip'] as const
/** 앞 작업을 이은 까닭: 추가 연구 · 재검증 · 정정 */
export const FOLLOW_WHYS = ['extend', 'recheck', 'correct'] as const
/** 1절(사용자 구역)을 누가 채웠나: none = 비어 있음(에이전트가 한 번 채울 수 있음) · agent = 에이전트 제안 · 미확인 · user = 사용자가 확인해 잠김 */
export const PLAN_BY = ['none', 'agent', 'user'] as const
/** 사용자가 작업을 닫은 꼴: 멈춤 · 버림 · 이대로 끝냄 */
export const CLOSED_KINDS = ['pause', 'drop', 'done'] as const
/** 판정이 이력으로 내려간 까닭: 재보고 · 새 주장으로 바뀜 · 사용자가 판정을 바꿈 */
export const HISTORY_BY = ['rereport', 'replaced', 'rejudge'] as const
/** 주장 id: 서버가 C-01부터 매기고 다시 쓰지 않는다 */
export const CLAIM_ID = /^C-\d{2,}$/

/** 문헌 근거의 확인 수준: 원문 확인 · 초록만. `kind: lit`인 근거에만 적는다 (명세 102의 12/18 정함 15) */
export const EVIDENCE_LEVELS = ['full', 'abstract'] as const
export const ClaimEvidence = z.object({ kind: z.enum(EVIDENCE_KINDS), ref: z.string().optional(), note: z.string().optional(), level: z.enum(EVIDENCE_LEVELS).optional() }).strict()
  .refine((e) => e.level === undefined || e.kind === 'lit', { message: 'level is only for evidence of kind lit', path: ['level'] })
export const ClaimHistory = z.object({
  verdict: z.enum(CLAIM_VERDICTS), reason: z.string().optional(), at: z.string(), sentAt: z.string().optional(), endedAt: z.string(), by: z.enum(HISTORY_BY),
}).strict()
/** 지문 항목의 종류 (명세 102 절 6): 주장의 칸 넷 · 실행 기록 한 줄 · 파일 · 문헌의 서지 칸 · 기록 본문 · 근거의 note */
export const MARK_KINDS = ['statement', 'condition', 'question', 'negative', 'run', 'file', 'lit', 'record', 'note', 'evidence-note', 'level', 'correction', 'block', 'block-ref'] as const
/** mark의 items가 아니라 more에 적는 종류 (2026-12-22~): 실행 · 기록 근거의 글 · 문헌의 확인 수준 · 판정 때 알던 정정(ref = 정정한 실행 id) · 주장이 가리키는 노트의 블록과 그 블록이 참조한 블록(ref = 이름표, 명세 123). 옛 판은 items의 모르는 항목을 바뀜으로 보므로 따로 둔다 */
export const MARK_MORE_KINDS: readonly (typeof MARK_KINDS)[number][] = ['evidence-note', 'level', 'correction', 'block', 'block-ref']
/** 판정 때 지문을 적지 못한 까닭: 파일이 300개를 넘는 폴더 · 읽지 못함 */
export const MARK_SKIPS = ['too-many', 'no-access'] as const
/** 판 1의 지문 항목. hash는 전체 SHA-256, git = 판정 때 git이 추적했는가(file만) */
export const MarkItem = z.object({
  kind: z.enum(MARK_KINDS), ref: z.string().optional(), path: z.string().optional(),
  hash: z.string().regex(/^[0-9a-f]{64}$/).optional(), git: z.boolean().optional(), skip: z.enum(MARK_SKIPS).optional(),
}).refine((i) => (i.hash === undefined) !== (i.skip === undefined), { message: 'hash or skip' })
/** 판정 때의 지문 (명세 102 절 6). 적고 견주는 것은 taskMarks.ts다. 모르는 version도 읽을 수 있게 항목의 모양은 여기서 보지 않는다 */
export const ClaimMark = z.object({
  version: z.number(), at: z.string().optional(), items: z.array(z.record(z.string(), z.unknown())),
  /** 판 1에 더한 항목 (2026-12-22~, 항목의 모양은 items와 같다). 없으면 그 전의 지문이라 그 종류는 견주지 못한다. 옛 판의 앱은 이 칸을 읽지 않는다 */
  more: z.array(z.record(z.string(), z.unknown())).optional(),
}).strict()
/** 이 주장을 확인하며 쓴 다른 정리와, 여기서 성립하는지 본 그 정리의 조건 (명세 123 차례 4). theorem = 블록의 이름표나 정리의 이름 */
export const ClaimUse = z.object({ theorem: z.string(), conditions: z.array(z.object({ condition: z.string(), why: z.string() }).strict()) }).strict()
/** 막힌 길: 실패한 방법과 까닭. evidence(실행 id · 반례 · 오류)가 있으면 근거로 확인한 실패, 없으면 근거 없이 그만둔 것이다 */
export const ClaimTried = z.object({ at: z.string().optional(), method: z.string(), why: z.string(), evidence: z.string().optional() }).strict()
export const Claim = z.object({
  id: z.string().regex(CLAIM_ID),
  statement: z.string(),
  /** 이 주장이 확인하는 노트 블록의 이름표 (명세 123 기계 검증) */
  block: z.string().regex(/^[a-z0-9]{5}$/).optional(),
  evidence: z.array(ClaimEvidence),
  uses: z.array(ClaimUse).optional(),
  tried: z.array(ClaimTried).optional(),
  condition: z.string().optional(),
  /** 「안 됨」(부정 결과) 표시 하나. 「없다」 주장은 칸이 없다 */
  negative: z.boolean().optional(),
  /** 사용자가 판정할 것 */
  question: z.string().optional(),
  /** 「주장으로 남기기」의 출처: 대화와, 그 대화의 처음부터 센 답의 줄 번호(1부터) */
  from: z.object({ chat: z.string(), turn: z.number().optional() }).strict().optional(),
  verdict: z.enum(CLAIM_VERDICTS).optional(),
  /** 폐기 이유. 판정이 폐기일 때만 있다 */
  discardWhy: z.enum(DISCARD_WHYS).optional(),
  /** 판정의 한 줄 이유 · 「의견 보내기」의 의견 글 */
  reason: z.string().optional(),
  judgedAt: z.string().optional(),
  /** 「의견 보내기」의 의견을 담당 대화에 넣은 시각. send-back인데 없으면 「의견 전달 못 함」 */
  sentAt: z.string().optional(),
  mark: ClaimMark.optional(),
  history: z.array(ClaimHistory),
  /** 이 주장을 대신한 새 주장 id */
  replacedBy: z.string().optional(),
}).strict()

/** 대표 상태 여덟 (명세 102 절 7의 차례): 닫음 · 재확인 필요 · 판정 대기 · 의견 전달 못 함 · 완료 조건 확인 대기 · 에이전트 차례 · 멈춘 주장 있음/모두 폐기됨 · 끝남 */
export const TASK_STATUS_TOPS = ['closed', 'recheck', 'judge', 'undelivered', 'confirm', 'agent', 'held', 'done'] as const
/** 「내 차례 사유」의 종류. plan-confirm · end-confirm은 대표 상태 「완료 조건 확인 대기」의 두 사유다 */
export const TASK_TURN_REASONS = ['recheck', 'judge', 'undelivered', 'plan-confirm', 'end-confirm'] as const
/** 대표 상태의 덧말 */
export const TASK_STATUS_NOTES = ['pause', 'drop', 'done', 'rereport', 'first-report', 'paused-claims', 'all-discarded'] as const
/** 주의 태그 (차례 아님): 지문을 비교하지 못한 주장 · 닫은 작업의 근거 변경 */
export const TASK_CAUTIONS = ['mark-unable', 'closed-changed'] as const
export const TaskStatus = z.object({
  top: z.enum(TASK_STATUS_TOPS),
  note: z.enum(TASK_STATUS_NOTES).optional(),
  /** 내 차례 사유 목록. 닫은 작업은 비어 있다 */
  reasons: z.array(z.object({ kind: z.enum(TASK_TURN_REASONS), count: z.number(), claims: z.array(z.string()).optional() }).strict()),
  /** 사용자 차례인가 (reasons가 하나라도 있음) */
  mine: z.boolean(),
  cautions: z.array(z.object({ kind: z.enum(TASK_CAUTIONS), claims: z.array(z.string()) }).strict()),
}).strict()

/** 본문의 다섯 절 (머리 줄을 뺀 글). plan = 1절(사용자 구역) · summary = 2절 요약 · process = 3절 · issues = 4절 남은 문제 · opinion = 5절(사용자 구역) */
export const TaskSections = z.object({ plan: z.string(), summary: z.string(), process: z.string(), issues: z.string(), opinion: z.string() }).strict()
/** 사용자가 정할 물음 하나. state가 없으면 답을 기다린다: 점검만 하면 그대로 남는다 */
export const TaskQuestion = z.object({
  id: z.string(), text: z.string(), at: z.string().optional(), options: z.array(z.string()).optional(),
  state: z.enum(QUESTION_STATES).optional(), answer: z.string().optional(), answeredAt: z.string().optional(),
}).strict()
/** 동결 기록: 확정한 결론과, 그 결론이 그 자체로 완결된 이유. claims = 그 결론이 기댄 주장 */
export const TaskFrozen = z.object({ at: z.string(), conclusion: z.string(), why: z.string(), limits: z.string().optional(), claims: z.array(z.string()) }).strict()
export const TaskV2 = z.object({
  planBy: z.enum(PLAN_BY),
  planConfirmedAt: z.string().optional(),
  endConfirmedAt: z.string().optional(),
  closed: z.object({ kind: z.enum(CLOSED_KINDS), at: z.string(), note: z.string().optional() }).strict().optional(),
  types: z.array(z.enum(TASK_TYPES)).optional(),
  goalResult: z.enum(GOAL_RESULTS).optional(),
  questions: z.array(TaskQuestion).optional(),
  frozen: TaskFrozen.optional(),
  /** 이 작업이 이은 앞 작업 */
  follows: z.object({ task: z.string(), why: z.enum(FOLLOW_WHYS) }).strict().optional(),
  /** 담당 대화 id. 앱 밖 에이전트 · task_add 인계로 생긴 작업은 없다 */
  chat: z.string().optional(),
  /** 절이 없거나 겹치거나 순서가 다르면 없다. 그때 sectionsError가 까닭이고 서버는 본문을 쓰지 않는다 */
  sections: TaskSections.optional(),
  sectionsError: z.string().optional(),
  claims: z.array(Claim),
  /** 저장하지 않고 읽을 때마다 계산한다 */
  status: TaskStatus,
  /**
   * 보고(task_report)의 baseHash로 보내는 값. 에이전트 구역(2–4절 · 주장의 에이전트 칸 · next · outputs)과 사용자 구역(1절 · 5절 · 판정)을 따로 해시해 이은 글이다.
   * 서버는 에이전트 구역만 충돌로 보고, 사용자 구역이 달라졌으면 userChanged로 알린다. 파일 전체의 hash와 다르다.
   */
  reportHash: z.string(),
}).strict()

export const Task = z.object({
  /** 파일 이름 (날짜-이름) */
  id: z.string(),
  /** 저장소 기준 경로 */
  file: z.string(),
  title: z.string(),
  topic: z.string().optional(),
  /** 우선순위 (10/13 W1): 1 먼저 · 2 보통 · 3 나중. 없으면 보통 */
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  agent: z.string(),
  created: z.string(),
  state: z.enum(TASK_STATES),
  task: z.string(),
  endCondition: z.string().optional(),
  references: z.array(z.string()),
  avoid: z.string().optional(),
  resultAt: z.string().optional(),
  conclusion: z.string().optional(),
  /** 지금 상태 한 줄 (10/30, 오르카의 체크포인트): 에이전트가 일하는 도중 고비마다 덮어쓴다. 결과를 보고하면 지운다 */
  checkpoint: z.string().optional(),
  checkpointAt: z.string().optional(),
  endCheck: z.enum(['pass', 'fail', 'unknown']).optional(),
  asks: z.array(TaskAsk),
  issues: z.array(TaskIssue),
  next: z.array(TaskNext),
  outputs: z.array(z.string()),
  check: z.object({ machine: z.string().optional(), repro: z.string().optional(), human: z.string().optional() }).strict(),
  proposal: z.object({ endCondition: z.array(z.string()), reason: z.string().optional() }).strict().optional(),
  answers: z.array(TaskAnswer),
  judged: z.array(TaskJudgment),
  /** 머리말 뒤 보고서 본문 */
  body: z.string(),
  hash: z.string(),
  mtime: z.number(),
  /** 있으면 읽기 전용: 화면은 쓰기 단추를 숨기고, 서버는 이 작업의 모든 쓰기를 거절한다 */
  readOnly: TaskReadOnly.optional(),
  /**
   * 형식 2 작업 (명세 106): 내용은 v2에 있다. 옛 칸은 옛 화면이 깨지지 않게 채운 자리 값이다:
   * state = 계산한 대표 상태를 옛 상태로 옮긴 값(파일에는 없다), task = 1절 글, 그 밖의 옛 칸(conclusion · asks · issues · answers · judged · check)은 빈다.
   */
  format: z.literal(2).optional(),
  v2: TaskV2.optional(),
}).strict()

/** GET /tasks. rules = 규칙 문서 경로 (에이전트에게 줄 말에 넣는다). format2 = 이 저장소가 형식 2 쓰기를 켰다(`task-format: 2`): 옛 형식 작업을 읽기 화면으로 보인다 (명세 107 C17) */
export const TaskScan = z.object({ tasks: z.array(Task), diagnostics: z.array(TaskDiagnostic), rules: z.string(), format2: z.boolean().optional() }).strict()
/** 보고를 적은 브랜치가 저장소의 기본 브랜치가 아닐 때만 (에이전트에게 알린다) */
const OtherBranch = z.object({ branch: z.string(), defaultBranch: z.string() }).strict()
/** GET /tasks/:id, POST judge · answer · report (otherBranch는 report만) */
export const TaskOne = z.object({ task: Task, otherBranch: OtherBranch.optional() }).strict()
/** POST /tasks (맡기기) */
/** already = 이미 이 기록에서 전환한 작업이 있어 새로 만들지 않고 그것을 돌려줌 */
export const TaskCreated = z.object({ task: Task, rules: z.string(), already: z.literal(true).optional() }).strict()
/** POST next: start면 새로 맡긴 일(started)도 */
export const TaskNextDone = z.object({ task: Task, started: Task.optional() }).strict()

// ---------- 요청 ----------
// 모양(글인지, 목록인지)만 여기서 본다. 빈 제목, 주제 id 모양, 상태에 따른 규칙은 서버 tasks.ts가 본다.

const optionalText = z.string().nullish()
/** 1부터 세는 번호. 숫자 글("2")도 받는다 */
const ordinal = z.union([z.number().int().positive(), z.string().regex(/^\d+$/).transform(Number)])
const baseHash = z.string().min(1, 'baseHash (the hash received when reading) is required')

/** 새 대화에 맡길 때 고른 것 (대화 입력란의 고르기와 같은 값). 고르지 않은 칸은 대화 종류별 설정을 따른다 */
export const TaskStart = z.object({ agent: AgentId.optional(), model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional(), account: z.string().min(1).max(64).optional() }).strict()
export const NewTaskBody = z.object({
  title: z.string(),
  task: z.string(),
  endCondition: optionalText,
  topic: optionalText,
  agent: optionalText,
  references: z.array(z.string()).optional(),
  avoid: optionalText,
  /** 파일 이름에 쓸 영어 낱말 (12/2 피드백: 한국어 제목은 이름을 만들지 못해 <날짜>-task로만 정해졌다). 없으면 제목에서, 제목에 영문이 없으면 task-<짧은 해시> */
  slug: optionalText,
  /** 있으면 같은 요청에서 새 대화를 열어 맡긴다 (형식 2, 사용자만, 명세 108) */
  start: TaskStart.optional(),
  /** 이 질문 · 지시 기록에서 전환한다: 원문을 1절에 인용하고 기록에 작업 경로를 적는다 (형식 2, 사용자만) */
  record: z.object({ target: z.string().min(1), id: z.string().min(1) }).strict().optional(),
})
/** POST claims-from-chat: 대화의 답에서 고른 문장을 주장으로. at = 그 답의 시각 */
export const KeepClaimBody = z.object({ chat: z.string().min(1), at: z.string().min(1), statement: z.string().min(1).max(4000) }).strict()
export const ClaimKept = z.object({ task: Task, claim: z.string() }).strict()
export const JudgeBody = z.object({
  verdict: z.enum(VERDICTS),
  note: z.string().optional(),
  /** 판단에 쓴 시간 (화면이 잰다) */
  seconds: z.number().nonnegative().optional(),
  /** 완료 조건 제안을 고쳐서 승인할 때 */
  endCondition: z.string().optional(),
  baseHash,
})
export const AnswerBody = z.object({ n: ordinal, answer: z.string(), note: z.string().optional(), baseHash })
export const NextBody = z.object({ i: ordinal, action: z.enum(['start', 'drop', 'restore']), edit: NewTaskBody.partial().optional(), baseHash })
/**
 * 에이전트의 보고 (10/21, 파일을 직접 고치지 않고 MCP task_report로): 완료 조건 제안(proposal) 또는 결과(result).
 * 칸 이름은 docs/agent-delegated-work.md 2.2. 본문 두 절(요약과 결론 · 근거)은 summary · evidence로
 */
export const ReportBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('proposal'), endCondition: z.array(z.string()).min(1), reason: z.string().optional(), baseHash }),
  z.object({
    kind: z.literal('result'),
    conclusion: z.string(),
    endCheck: z.enum(['pass', 'fail', 'unknown']),
    summary: z.string(),
    evidence: z.string(),
    ask: z.array(z.union([z.string(), TaskAsk])).max(3).optional(),
    issues: z.array(TaskIssue).optional(),
    next: z.array(z.object({ task: z.string(), endCondition: z.string().optional() })).optional(),
    outputs: z.array(z.string()).optional(),
    checkMachine: z.string().optional(),
    baseHash,
  }),
])

/** POST checkpoint: 지금 상태 한 줄 (MCP task_checkpoint). 첫 줄 = 방금 한 일 · 자리 · 다음 */
export const CheckpointBody = z.object({ text: z.string().trim().min(1).max(300), baseHash }).strict()

// ---------- 형식 2의 쓰기 (명세 106 PR 2, 명세 102 절 4 · 5) ----------

const claimId = z.string().regex(CLAIM_ID)
/** 조건마다 여기서 성립하는지 적는다. holds가 거짓인 정리는 근거로 받지 않는다 */
export const ReportUse = z.object({ theorem: z.string().trim().min(1).max(200), conditions: z.array(z.object({ condition: z.string().trim().min(1).max(1000), holds: z.boolean(), why: z.string().trim().min(1).max(1000) }).strict()).min(1).max(30) }).strict()
/** 막힌 길은 더하기만 한다: 앞에 적은 것은 바뀌거나 빠지지 않는다 */
export const ReportTried = z.object({ method: z.string().trim().min(1).max(1000), why: z.string().trim().min(1).max(2000), evidence: z.string().trim().min(1).max(1000).optional() }).strict()
const extra = { uses: z.array(ReportUse).max(30).optional(), tried: z.array(ReportTried).max(30).optional() }
/** 주장을 더한다. id는 서버가 매긴다. replaces = 대신할 옛 주장 id. 판정 · 지문 · from 칸은 받지 않는다(strict) */
export const ReportClaimAdd = z.object({
  statement: z.string().trim().min(1), evidence: z.array(ClaimEvidence), condition: z.string().optional(), negative: z.boolean().optional(),
  question: z.string().optional(), replaces: claimId.optional(), ...extra,
}).strict()
/** 주장의 에이전트 칸을 고친다: 보낸 칸만. 빈 글 · 빈 목록 · false는 그 칸을 비운다 */
export const ReportClaimUpdate = z.object({
  id: claimId, statement: z.string().trim().min(1).optional(), evidence: z.array(ClaimEvidence).optional(), condition: z.string().optional(),
  negative: z.boolean().optional(), question: z.string().optional(), ...extra,
}).strict()
const ReportNext = z.object({
  task: z.string().trim().min(1), endCondition: z.string().optional(),
  near: z.string().optional(), gap: z.string().optional(), rests: z.array(claimId).optional(), first: z.string().optional(),
}).strict()
/** 사용자 구역 가운데 그사이 바뀐 것 */
export const USER_ZONES = ['plan', 'opinion', 'verdicts'] as const
/**
 * 형식 2 작업의 보고 (MCP task_report의 새 계약). 보낸 칸만 고친다(필드 마스크). 모르는 칸은 거절한다(strict):
 * 판정 · 지문 · from · plan-by · 상태 칸은 이 계약에 없어 400이다.
 * taskId가 없으면 chat(앱 안 대화)의 작업을 찾거나 만들고, 둘 다 없으면 새로 만든다. title · slug는 만들 때만 읽는다.
 */
export const Report2Body = z.object({
  taskId: z.string().optional(),
  /** 앱 안 대화의 id. MCP 입구가 붙인다 (에이전트가 넘기는 칸이 아니다) */
  chat: z.string().optional(),
  baseHash: z.string().optional(),
  title: z.string().optional(),
  slug: z.string().optional(),
  /** 1절 제안: plan-by가 none일 때 한 번만 */
  plan: z.object({ goal: z.string().trim().min(1), endCondition: z.array(z.string().trim().min(1)).min(1), plan: z.string().trim().min(1) }).strict().optional(),
  /** 2절 요약 · 3절 과정 · 4절 남은 문제: Markdown 글 하나씩. 보낸 절은 그 절 본문을 통째로 바꾼다 */
  summary: z.string().optional(),
  process: z.string().optional(),
  issues: z.string().optional(),
  claims: z.object({ add: z.array(ReportClaimAdd).optional(), update: z.array(ReportClaimUpdate).optional() }).strict().optional(),
  next: z.array(ReportNext).optional(),
  outputs: z.array(z.string()).optional(),
}).strict()
export const Report2Reply = z.object({
  taskId: z.string(), hash: z.string(),
  /** 이번에 더한 주장의 id (add의 차례대로) */
  claimIds: z.array(z.string()),
  userChanged: z.array(z.enum(USER_ZONES)).optional(),
  otherBranch: OtherBranch.optional(),
}).strict()

/**
 * 검산한 실행: 원래 실행과 결과 넷(일치 · 불일치 · 검산 불가 · 기준 없음) · 쓴 비교 기준 · 실제 오차.
 * 일치 · 불일치는 쓴 기준(criterion)이 있어야 하고, 기준 없이 다시 돌린 검산(no-criterion)은 차이(diff)가 있어야 한다 (명세 102의 12/18 정함 17).
 */
export const RUN_CHECK_RESULTS = ['match', 'mismatch', 'unable', 'no-criterion'] as const
const RunChecksShape = z.object({
  taskId: z.string(), runId: z.string().regex(/^R\d+$/), result: z.enum(RUN_CHECK_RESULTS),
  criterion: z.string().optional(), diff: z.union([z.string(), z.number()]).optional(),
}).strict()
const blank = (v: string | number | undefined) => v === undefined || (typeof v === 'string' && !v.trim())
/** 에이전트가 보내는 검산: 위의 두 규칙을 본다 */
export const RunChecks = RunChecksShape.superRefine((c, ctx) => {
  if ((c.result === 'match' || c.result === 'mismatch') && blank(c.criterion)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['criterion'], message: `checks.result ${c.result} needs criterion (the comparison you used). Without one, send result no-criterion with diff.` })
  if (c.result === 'no-criterion' && blank(c.diff)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['diff'], message: 'checks.result no-criterion needs diff (the difference you saw).' })
})
/** 실행의 종류: 계산 · 형식 검증 · 빌드. 비면 계산으로 읽는다 (명세 102의 12/18 정함 16). 같은 파일의 검토 줄은 `kind: review`다(명세 110) */
export const RUN_KINDS = ['calc', 'formal', 'build'] as const
/**
 * 수치 · 기호 계산이 주장에 대해 말하는 것 (명세 123). 근거의 세기를 함께 적는다.
 * 수치: 반례 없음(표본인지 범위 전체인지와 그 범위) · 반례 있음(그 값). 기호: 식 확인됨(쓴 조건) · 식이 다름(다른 값을 찾은 때만) · 확인 못 함.
 */
export const FINDING_RESULTS = { numeric: ['none-found', 'counterexample'], symbolic: ['holds', 'differs', 'undecided'] } as const
const said = z.string().trim().min(1).max(500)
const RunFindingShape = z.object({
  method: z.enum(['numeric', 'symbolic']),
  result: z.enum([...FINDING_RESULTS.numeric, ...FINDING_RESULTS.symbolic]),
  /** 쓴 방법과 도구 */
  tool: said,
  coverage: z.enum(['sample', 'whole']).optional(),
  range: said.optional(),
  /** 쓴 조건. 없으면 빈 목록 */
  assumes: z.array(said).max(20).optional(),
  /** 반례나, 두 식이 다른 값 */
  at: said.optional(),
})
/** 에이전트가 보내는 결과: 방법에 맞는 결과인지, 근거의 세기를 적었는지 본다 */
export const RunFinding = RunFindingShape.strict().superRefine((f, ctx) => {
  const need = (path: 'result' | 'coverage' | 'range' | 'assumes' | 'at', message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })
  if (!FINDING_RESULTS[f.method].some((r) => r === f.result)) return need('result', `finding.result for ${f.method} is one of: ${FINDING_RESULTS[f.method].join(', ')}.`)
  if (f.result === 'none-found' && !f.coverage) need('coverage', 'none-found needs coverage: sample (points or random cases) or whole (interval arithmetic or every case checked exactly).')
  if (f.result === 'none-found' && !f.range) need('range', 'none-found needs range: what was covered.')
  if (f.result === 'counterexample' && !f.at) need('at', 'counterexample needs at: the values, and the size of the violation against the numerical error.')
  if (f.result === 'holds' && !f.assumes) need('assumes', 'holds needs assumes: the conditions used, or [] if none.')
  if (f.result === 'differs' && !f.at) need('at', 'differs needs at: a value where the two sides differ. If the tool only failed to simplify, send undecided.')
})
/** 원래 실행의 비교 기준: 허용 오차나 비교 방법 글 */
export const RunCompare = z.union([z.object({ rtol: z.number().nonnegative().optional(), atol: z.number().nonnegative().optional() }).strict(), z.string().trim().min(1)])
/** 바깥 코드: 주소@40자 커밋. 브랜치 · 태그는 받지 않는다 */
export const RUN_EXT = /^\S+@[0-9a-f]{40}$/
/** 결과 한 줄의 한도(글자)와 Lean 출력의 한도(바이트). 넘으면 원문은 data-space/에 두고 경로 · sha · 크기만 적는다 (제안값, 명세 115에서 맞춘다) */
export const RUN_RESULT_MAX = 1000
export const RUN_LEAN_MAX = 16 * 1024
/**
 * 실행 기록 하나 덧붙이기 (MCP task_run_add). 에이전트가 넘기는 칸: cmd · result · out · checks, 필요할 때 in · ext · compare · supersedes · lean.
 * id · 시각 · 에이전트 · 대화 · 커밋 · dirty · 환경 · 작업물의 판과 sha는 서버가 채운다.
 */
export const RunBody = z.object({
  taskId: z.string().optional(),
  chat: z.string().optional(),
  /** 중복 방지 키: 같은 키 같은 내용이면 앞의 id를 돌려주고, 내용이 다르면 거절한다 */
  requestId: z.string().trim().min(1).max(200),
  /** 실행의 종류. 비우면 calc */
  kind: z.enum(RUN_KINDS).optional(),
  title: z.string().optional(),
  slug: z.string().optional(),
  /** 저장소 맨 위에서 그대로 다시 돌리는 명령 (시드 · 인자 포함) */
  cmd: z.string().trim().min(1),
  result: z.string().trim().min(1),
  out: z.array(z.string().trim().min(1)).optional(),
  checks: RunChecks.optional(),
  in: z.array(z.string().trim().min(1)).optional(),
  ext: z.array(z.string().regex(RUN_EXT, 'ext must be address@40-character commit (no branch or tag)')).optional(),
  compare: RunCompare.optional(),
  supersedes: z.string().regex(/^R\d+$/).optional(),
  /** 형식 검증의 출력 (#check · #print axioms 등) */
  lean: z.string().optional(),
  finding: RunFinding.optional(),
}).strict()
const RunFile = z.object({ path: z.string(), sha: z.string(), bytes: z.number() })
/** runs.jsonl의 한 줄. 모르는 칸은 읽을 때 버린다(같은 판 안에서 뒤 버전이 더한 선택 칸). out의 한 칸: 작업물이면 output · version, 파일이면 path. 없는 파일은 missing */
export const RunRecord = z.object({
  format: z.literal(1),
  id: z.string(), at: z.string(), agent: z.string(), chat: z.string().optional(), requestId: z.string(),
  /** 읽은 줄에는 늘 있다: 줄에 없으면 calc */
  kind: z.enum(RUN_KINDS).default('calc'),
  /** 앱이 채우는 모델 id. 앱이 모르면 없다 (명세 102의 12/18 정함 18) */
  model: z.string().optional(),
  cmd: z.string(),
  result: z.string().optional(), resultFile: RunFile.optional(),
  out: z.array(z.object({ path: z.string().optional(), output: z.string().optional(), version: z.number().optional(), sha: z.string().optional(), bytes: z.number().optional(), missing: z.boolean().optional() })).optional(),
  in: z.array(z.string()).optional(), ext: z.array(z.string()).optional(),
  checks: RunChecksShape.optional(), compare: RunCompare.optional(), supersedes: z.string().optional(),
  lean: z.string().optional(), leanFile: RunFile.optional(),
  /** 모르는 값(뒤 판이 더한 결과)이면 이 칸만 버리고 실행은 읽는다 */
  finding: RunFindingShape.optional().catch(undefined),
  commit: z.string().optional(), dirty: z.boolean().optional(),
  env: z.object({ host: z.string(), locks: z.array(z.string()) }),
  /** 에이전트가 넘긴 칸의 해시: 같은 requestId가 같은 내용인지 가린다 */
  fingerprint: z.string().optional(),
})
export const RunReply = z.object({ taskId: z.string(), runId: z.string(), existing: z.boolean().optional() }).strict()
/** 증명 검토의 결과 (명세 110): 반론 있음 · 반론 못 찾음 · 판단 불가. 「반론 못 찾음」은 증명됨이 아니다 */
export const REVIEW_RESULTS = ['objection', 'no-objection', 'inconclusive'] as const
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/)
/** 검토한 글의 해시: 주장 문장 · 조건 · 증명. 지금과 다르면 그 검토는 옛 글을 본 것이다 */
export const ReviewSeen = z.object({ statement: Sha256, condition: Sha256, proof: Sha256 })
/** runs.jsonl의 증명 검토 줄. 실행이 아니라 cmd · commit · env가 없다. id는 실행과 한 줄로 센다. part = 3절의 제목(없으면 3절 전체) */
export const ReviewRecord = z.object({
  format: z.literal(1), id: z.string(), kind: z.literal('review'), at: z.string(), agent: z.string(), model: z.string().optional(), chat: z.string().optional(), requestId: z.string(),
  claim: z.string(), part: z.string().optional(), seen: ReviewSeen, result: z.enum(REVIEW_RESULTS), note: z.string(), supersedes: z.string().optional(),
})
/** 한 작업의 실행 기록. duplicates = 두 기기가 같은 실행 id를 만든 줄의 id, skipped = 읽지 못했거나 모르는 판의 줄 수 */
export const TaskRuns = z.object({ runs: z.array(RunRecord), duplicates: z.array(z.string()), skipped: z.number(), /** 실행이 적은 커밋 가운데 이 컴퓨터에 없는 것 */ lost: z.array(z.string()).optional(),
  /** 증명 검토. old = 검토한 뒤 주장 · 조건 · 증명이 바뀜 */ reviews: z.array(ReviewRecord.extend({ old: z.boolean().optional() })).optional() }).strict()

// ---------- 시도 기록 (명세 180) ----------
// 작업 옆 <id>.attempts.jsonl에 덧붙이는 줄 셋: 시작 · 끝 · 고침. 시작할 때의 이유와 예상은 뒤에 고치지 않는다.
// 모르는 칸은 읽을 때 버린다(같은 판 안에서 뒤 버전이 더한 선택 칸).

/** 시도의 끝: 예상을 지지함 · 반대됨 · 판정하지 못함 · 도중에 멈춤 */
export const ATTEMPT_OUTCOMES = ['support', 'against', 'unclear', 'stopped'] as const
export const ATTEMPT_ID = /^A[1-9]\d*$/
const attemptId = z.string().regex(ATTEMPT_ID)
const attemptText = z.string().trim().min(1)
const attemptLine = { format: z.literal(1), at: z.string(), agent: z.string().optional(), chat: z.string().optional() }
export const AttemptStart = z.object({
  ...attemptLine, kind: z.literal('start'), id: attemptId, title: attemptText,
  /** 속한 방법의 이름. 이력 그림의 줄이 된다 */
  method: attemptText,
  /** 앞 시도에서 바꾼 것 */
  change: z.string().optional(),
  why: attemptText, expect: z.string().optional(),
  /** 근거로 쓴 앞 시도 */
  uses: z.array(attemptId).default([]),
})
export const AttemptEnd = z.object({
  ...attemptLine, kind: z.literal('end'), of: attemptId, outcome: z.enum(ATTEMPT_OUTCOMES), result: attemptText,
  /** 예상과 견준 것 */
  compare: z.string().optional(),
  learned: z.string().optional(),
  /** 실행 기록의 id와 작업물 */
  runs: z.array(z.string()).default([]), outputs: z.array(z.string()).default([]),
})
/** 고침: 이름 · 방법 · 바꾼 것 · 쓴 근거만. by = 고친 이 */
export const AttemptFix = z.object({
  ...attemptLine, kind: z.literal('fix'), of: attemptId, by: z.enum(['user', 'agent']),
  set: z.object({ title: attemptText.optional(), method: attemptText.optional(), change: z.string().optional(), uses: z.array(attemptId).optional() }),
})
/** 시도 기록의 한 줄 */
export const AttemptLine = z.discriminatedUnion('kind', [AttemptStart, AttemptEnd, AttemptFix])
/** 시도 하나. title · method · change · uses는 고침을 반영한 지금 값이고, start는 시작할 때 적은 줄 그대로다 */
export const Attempt = z.object({
  id: attemptId, title: z.string(), method: z.string(), change: z.string().optional(), uses: z.array(attemptId),
  start: AttemptStart, end: AttemptEnd.optional(), fixes: z.array(AttemptFix),
}).strict()
/** 한 작업의 시도 (시작한 차례). duplicates = 두 기기가 같은 id로 시작한 것, skipped = 읽지 못했거나 모르는 줄 · 시작이 없는 끝과 고침의 수 */
export const TaskAttempts = z.object({ attempts: z.array(Attempt), duplicates: z.array(z.string()), skipped: z.number() }).strict()

// ---------- 독립 검산 (명세 110) ----------

/** 검산을 연다. criterion을 비우면 차이만 보고한다 */
export const RunCheckBody = z.object({ criterion: z.string().trim().max(500).optional(), start: TaskStart }).strict()
export const RunCheckStarted = z.object({ chat: z.string() }).strict()
/** 증명 검토를 연다. part를 비우면 3절 전체 */
/** 옛 형식 작업 옮기기 (명세 113): 화면이 고른 작업과 에이전트를 보내고, 연 대화가 작업마다 task_convert를 부른다 */
export const ConvertStart = z.object({ tasks: z.array(z.string()).min(1).max(500), start: TaskStart }).strict()
export const ConvertBody = z.object({ chat: z.string() }).strict()
/** archived = 원문의 자리 (저장소 뿌리에서) */
export const ConvertReply = z.object({ taskId: z.string(), archived: z.string().optional(), task: Task }).strict()
export const ReviewStart = z.object({ claim: z.string(), part: z.string().optional(), start: TaskStart }).strict()
/** 검토 대화의 보고 (MCP proof_review_add). 주장과 증명은 앱이 연 때 정했으므로 받지 않는다 */
export const ReviewBody = z.object({ chat: z.string().min(1), requestId: z.string().trim().min(1), result: z.enum(REVIEW_RESULTS), note: z.string().trim().min(1).max(1000), supersedes: z.string().optional() }).strict()

// ---------- 사용자의 판정 · 확인 · 닫기 (명세 107). 사용자만: 에이전트 이름표가 붙은 요청은 403이다 ----------

/** 지문 항목을 견준 결과의 까닭. 앞의 일곱은 바뀜, 뒤의 다섯은 비교 못 함이다 */
export const MARK_WHYS = ['edited', 'superseded', 'mismatch', 'objection', 'gone', 'added', 'removed', 'absent', 'no-mark', 'no-access', 'too-many', 'not-found'] as const
export const MarkCompare = z.enum(['match', 'changed', 'unable'])
/** 항목 하나. 승인한 주장은 판정 때의 지문을 지금과 견준 것, 그 밖의 주장은 now 없이 지금 지문이다. text = 화면에 그대로 보일 재확인 사유 · 주의 글 */
export const MarkCheck = z.object({
  kind: z.enum(MARK_KINDS), ref: z.string().optional(), path: z.string().optional(), name: z.string(), hash: z.string().optional(),
  now: MarkCompare.optional(), why: z.enum(MARK_WHYS).optional(), text: z.string().optional(),
}).strict()
export const ClaimMarks = z.object({
  id: z.string(),
  /** 지금 주장과 근거의 지문 하나. 판정 요청에 그대로 싣는다 */
  seen: z.string(),
  /** 승인한 주장에만: 판정 때와 지금 */
  result: MarkCompare.optional(),
  /** 지문 전체를 견줄 수 없는 까닭 (판정 때 지문 없음 · 모르는 판) */
  text: z.string().optional(),
  items: z.array(MarkCheck),
  /** 실행이 적어 둔 해시와 지금 파일이 다른 것 (실행 뒤에 바뀐 파일). 판정과 상관없이 알리는 주의이고 판정을 막지 않는다 */
  drift: z.array(z.object({ run: z.string(), text: z.string() }).strict()).optional(),
}).strict()
/** 의견 전달: waiting = 모으는 중이거나 대화의 차례가 끝나기를 기다림 · no-chat = 받을 대화가 없음(맡은 대화도 프로젝트의 주 대화도 받지 못함) · stopped = 사용자가 멈춘 대화라 깨우지 않음 · none = 보낼 의견이 없음 · unsent = 보내지 못한 의견이 남음 */
export const OPINION_DELIVERY = ['none', 'waiting', 'unsent', 'no-chat', 'stopped'] as const
/** GET tasks/:id/marks. status는 지문까지 본 상태다(GET tasks/:id의 status는 지문을 보지 않는다) */
export const TaskMarks = z.object({ hash: z.string(), status: TaskStatus, claims: z.array(ClaimMarks), delivery: z.enum(OPINION_DELIVERY) }).strict()

export const VerdictBody = z.object({
  verdict: z.enum(VERDICTS),
  /** 한 줄 이유. 「의견 보내기」는 의견 글이고 꼭 있어야 한다 */
  reason: z.string().max(10_000).optional(),
  /** 화면이 본 지문 (ClaimMarks.seen) */
  seen: z.string().min(1),
}).strict()
/** 1절 저장. text가 없으면 「계획 승인」(글은 그대로). start = 「승인하고 시작」: 승인한 뒤 작업을 받을 대화에 시작하라고 보낸다. baseHash = 읽은 reportHash */
export const PlanBody = z.object({ text: z.string().max(200_000).optional(), start: z.literal(true).optional(), baseHash }).strict()
/** PUT plan의 답. started는 start를 보냈을 때만: false면 승인은 했지만 대화에 보내지 못했다 */
export const PlanReply = z.object({ task: Task, started: z.boolean().optional() }).strict()
/** 5절 저장. baseHash = 읽은 reportHash */
export const OpinionBody = z.object({ text: z.string().max(200_000), baseHash }).strict()
/** 완료 조건 확인 (주장 없는 작업). baseHash = 읽은 reportHash */
export const EndConfirmBody = z.object({ baseHash }).strict()
/** 제목 고치기. was = 고치기 시작할 때 본 제목: 그사이 제목이 바뀌었으면 409다 (제목은 reportHash에 들지 않는다) */
export const TitleBody = z.object({ title: z.string().max(1000), was: z.string() }).strict()
export const CloseBody = z.object({ kind: z.enum(CLOSED_KINDS), note: z.string().max(1000).optional() }).strict()
/** POST verdict · send-opinions의 답 */
export const VerdictReply = z.object({ task: Task, delivery: z.enum(OPINION_DELIVERY) }).strict()

/** GET tasks/of-chat: 그 대화의 작업 (없으면 task 없음) */
export const TaskOfChat = z.object({ task: Task.optional() }).strict()

export type TaskState = (typeof TASK_STATES)[number]
export type Verdict = (typeof VERDICTS)[number]
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number]
export type Attempt = z.infer<typeof Attempt>
export type AttemptEnd = z.infer<typeof AttemptEnd>
export type AttemptFix = z.infer<typeof AttemptFix>
export type TaskAttempts = z.infer<typeof TaskAttempts>
export type TaskAsk = z.infer<typeof TaskAsk>
export type TaskIssue = z.infer<typeof TaskIssue>
export type TaskNext = z.infer<typeof TaskNext>
export type TaskAnswer = z.infer<typeof TaskAnswer>
export type TaskJudgment = z.infer<typeof TaskJudgment>
export type Task = z.infer<typeof Task>
export type ClaimEvidence = z.infer<typeof ClaimEvidence>
export type ClaimHistory = z.infer<typeof ClaimHistory>
export type ClaimMark = z.infer<typeof ClaimMark>
export type Claim = z.infer<typeof Claim>
export type TaskStatus = z.infer<typeof TaskStatus>
export type TaskSections = z.infer<typeof TaskSections>
export type TaskV2 = z.infer<typeof TaskV2>
export type PlanBy = (typeof PLAN_BY)[number]
export type UserZone = (typeof USER_ZONES)[number]
export type Report2Body = z.input<typeof Report2Body>
export type Report2Reply = z.infer<typeof Report2Reply>
export type RunBody = z.input<typeof RunBody>
export type ClaimTried = z.infer<typeof ClaimTried>
export type RunRecord = z.infer<typeof RunRecord>
export type RunReply = z.infer<typeof RunReply>
export type TaskRuns = z.infer<typeof TaskRuns>
export type RunCheckBody = z.infer<typeof RunCheckBody>
export type ReviewStart = z.infer<typeof ReviewStart>
export type ConvertStart = z.infer<typeof ConvertStart>
export type ConvertReply = z.infer<typeof ConvertReply>
export type ReviewSeen = z.infer<typeof ReviewSeen>
export type ReviewRecord = z.infer<typeof ReviewRecord>
export type RunCheckStarted = z.infer<typeof RunCheckStarted>
export type TaskOfChat = z.infer<typeof TaskOfChat>
export type MarkItem = z.infer<typeof MarkItem>
export type MarkCheck = z.infer<typeof MarkCheck>
export type ClaimMarks = z.infer<typeof ClaimMarks>
export type TaskMarks = z.infer<typeof TaskMarks>
export type OpinionDelivery = (typeof OPINION_DELIVERY)[number]
export type VerdictBody = z.input<typeof VerdictBody>
export type PlanBody = z.input<typeof PlanBody>
export type PlanReply = z.infer<typeof PlanReply>
export type OpinionBody = z.input<typeof OpinionBody>
export type EndConfirmBody = z.input<typeof EndConfirmBody>
export type TitleBody = z.input<typeof TitleBody>
export type CloseBody = z.input<typeof CloseBody>
export type VerdictReply = z.infer<typeof VerdictReply>
export type TaskDiagnostic = z.infer<typeof TaskDiagnostic>
export type TaskReadOnly = z.infer<typeof TaskReadOnly>
export type TaskScan = z.infer<typeof TaskScan>
export type TaskOne = z.infer<typeof TaskOne>
export type TaskCreated = z.infer<typeof TaskCreated>
export type TaskNextDone = z.infer<typeof TaskNextDone>
/** 보내는 쪽(화면) 모양. 서버가 받은 뒤의 모양은 z.output */
export type NewTaskBody = z.input<typeof NewTaskBody>
export type TaskStart = z.infer<typeof TaskStart>
export type KeepClaimBody = z.input<typeof KeepClaimBody>
export type ClaimKept = z.infer<typeof ClaimKept>
export type JudgeBody = z.input<typeof JudgeBody>
export type AnswerBody = z.input<typeof AnswerBody>
export type NextBody = z.input<typeof NextBody>
export type CheckpointBody = z.input<typeof CheckpointBody>
