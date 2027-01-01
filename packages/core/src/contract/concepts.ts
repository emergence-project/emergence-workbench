/**
 * 개념노트 API의 계약 (shared-library/concepts/, 서버 routes/concepts.ts · 화면 api/concepts.ts).
 * 파일 형식은 docs/repo-format.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'

/** 확인 표시: 없음 · 확인한 본문 그대로 · 확인한 뒤 본문이 바뀜 */
export const CHECK_STATES = ['none', 'ok', 'changed'] as const
export const CheckState = z.enum(CHECK_STATES)

// ---------- 노트 하나 (서버 conceptNotes.ts) ----------

export const ConceptMeta = z.object({
  title: z.string(),
  aliases: z.array(z.string()),
  subject: z.string().optional(),
  /** 분류 id (subjects.yaml). 없으면 빈 목록 */
  subjects: z.array(z.string()),
  study: z.string().optional(),
  /** 공부 노트 (명세 175): 이 노트를 다듬는 공부의 id (study/<id>.yaml). 있으면 지식의 목록 · 지도 · 점검에 나오지 않는다 */
  studyNote: z.string().optional(),
  /** 개념노트의 사본인 공부 노트 (명세 175): 원래 개념노트의 id와, 사본의 바탕이 된 본문의 해시 */
  studyOf: z.object({ id: z.string(), hash: z.string() }).strict().optional(),
  checked: z.object({ at: z.string(), hash: z.string() }).strict().optional(),
  locked: z.boolean(),
  /** 사람이 "검토 예정"으로 골라 둔 노트 */
  review: z.literal('todo').optional(),
  /** 출처: references.bib 키 */
  sources: z.array(z.string()),
  /** 관련 개념 (제목·별칭) */
  related: z.array(z.string()),
  /** 지식 종류 (명세 165): shared면 프로젝트 공통지식, 없으면 일반지식 */
  scope: z.literal('shared').optional(),
  /** 아직 bib 키로 바꾸지 못한 출처 글 */
  sourcesUnsorted: z.array(z.string()),
}).strict()
/** GET · PUT /concepts/:id, checked · locked · review · subjects */
export const ConceptMd = z.object({
  /** 노트 id: 라이브러리 안 경로에서 .md를 뺀 것. 영문 · 숫자 이름의 concepts/<id>.md는 <id> (명세 86, core concept-id.ts) */
  id: z.string(),
  /** 라이브러리 안 파일 경로 (`/` 구분) */
  file: z.string(),
  meta: ConceptMeta,
  body: z.string(),
  /** 본문이 시작하는 파일 줄 번호 (1부터, 머리말 다음). 기록의 줄 번호는 파일 줄 번호다 (10/18 개념노트 기록) */
  bodyLine: z.number().int().positive(),
  /** 파일 전체의 해시 (저장 충돌 확인) */
  hash: z.string(),
  unfinished: z.array(z.string()),
  checked: CheckState,
  /** 파일을 마지막으로 고친 때 (ms). 머리줄 「저장됨 · N분 전」에 쓴다 (명세 70 ④, 프로젝트 노트의 row.mtime과 같은 뜻) */
  mtime: z.number().optional(),
}).strict()
/** 본문 밖 메모 (concepts/<id>.memo.md) */
export const ConceptMemo = z.object({ id: z.string(), text: z.string(), hash: z.string(), exists: z.boolean() }).strict()
/** 기호 모음 (concepts/macros.tex → KaTeX macros) */
export const ConceptMacros = z.object({ file: z.string(), exists: z.boolean(), macros: z.record(z.string(), z.string()) }).strict()

// ---------- 색인 (서버 conceptIndex.ts) ----------

export const CONCEPT_ISSUES = ['empty', 'emptySection', 'todo', 'brokenLink', 'noSource', 'unknownCite'] as const
export const CONCEPT_CHECKS = ['unchecked', 'changedAfterCheck', 'draftsToReview', 'nonEnglishTitles'] as const
export const CONCEPT_SORTS = ['title', 'subject', 'sources', 'links', 'issues', 'mtime', 'projects', 'aliases', 'checked'] as const

export const ConceptRow = z.object({
  id: z.string(),
  /** 지식 화면의 주제 key: Study에서 옮긴 노트는 Study 파일 이름, 아니면 제목 */
  key: z.string(),
  title: z.string(),
  subject: z.string(),
  subjects: z.array(z.string()),
  aliases: z.array(z.string()),
  /** 미완성인 이유 (없으면 빈 배열) */
  unfinished: z.array(z.string()),
  checked: CheckState,
  locked: z.boolean(),
  /** 한 줄 요약: 본문 첫 문단의 첫 문장 (없으면 칸이 없다, 11/30 없는 개념노트 화면의 「비슷한 노트」) */
  summary: z.string().optional(),
  /** 공부 노트 (명세 175): 다듬는 공부의 id */
  studyNote: z.string().optional(),
  /** 사본이면 원래 개념노트의 id */
  studyOf: z.string().optional(),
  /** [[링크]]에 쓸 이름: 파일 이름, 같은 파일 이름이 또 있으면 경로 (명세 86 PR 3, 목록에만) */
  link: z.string().optional(),
}).strict()
export const ConceptTableRow = ConceptRow.extend({
  sources: z.number(),
  links: z.number(),
  issues: z.array(z.enum(CONCEPT_ISSUES)),
  mtime: z.number(),
  projects: z.array(z.string()),
}).strict()
/** GET /concepts/list: 한 쪽 */
export const ConceptList = z.object({ total: z.number(), items: z.array(ConceptTableRow) }).strict()
/** 분류마다 노트 수. 분류 나무(subjects.yaml)가 있으면 name · parent · model: 'ids'도 */
export const SubjectCount = z.object({ subject: z.string(), count: z.number(), name: z.string().optional(), parent: z.string().nullable().optional(), model: z.literal('ids').optional() }).strict()
/** GET /concepts/subjects */
export const ConceptSubjects = z.object({ subjects: z.array(SubjectCount) }).strict()
/** GET /concepts/resolve: [[이름]]이 가리키는 노트 (없으면 null) */
export const ConceptResolved = z.object({ note: ConceptRow.nullable() }).strict()
/** GET /concepts/rows */
export const ConceptRows = z.object({ items: z.array(ConceptRow) }).strict()
/** GET /concepts/:id/links: 나가는 링크 · 들어오는 링크 · 노트가 없는 링크 이름 */
export const ConceptLinks = z.object({ out: z.array(ConceptRow), back: z.array(ConceptRow), missing: z.array(z.string()) }).strict()
// ---------- 없는 개념노트 (서버 conceptRelink.ts, 11/30 결정 2 B) ----------

/** 그 이름을 [[링크]]한 라이브러리 개념노트 하나. hash는 화면이 「링크를 이 노트로」에 그대로 돌려보낸다 */
export const ConceptLinker = z.object({ id: z.string(), title: z.string(), locked: z.boolean(), checked: CheckState, hash: z.string() }).strict()
/** 이름 · 다른 이름이 비슷한 노트 (색인 trigram 5개, 옛 형식 .tex는 제목만 견준다) */
export const ConceptSimilar = z.object({ id: z.string(), title: z.string(), subject: z.string(), summary: z.string().optional(), format: z.enum(['md', 'tex']) }).strict()
/** GET /concepts/missing?name=: 없는 이름의 화면. note가 있으면 그 이름은 이미 노트가 있다 (그 노트를 연다) */
export const ConceptMissing = z.object({
  name: z.string(),
  note: ConceptRow.nullable(),
  /** 가리키는 라이브러리 개념노트 (본문 [[링크]] · 머리말 related) */
  concepts: z.array(ConceptLinker),
  /** 가리키는 프로젝트 노트 수 (등록한 연구 모두. 바꾸지 않고 세기만) */
  projectNotes: z.number(),
  similar: z.array(ConceptSimilar),
}).strict()
/** POST /concepts/relink: from 이름의 링크를 to 노트로. notes는 화면이 읽을 때 받은 {id: hash} 전부 */
export const ConceptRelinkBody = z.object({ from: z.string().min(1), to: z.string().min(1), notes: z.record(z.string(), z.string()) }).strict()
export const ConceptRelinked = z.object({
  /** 링크에 쓴 새 제목 */
  title: z.string(),
  changed: z.array(z.string()),
  /** 잠겨서 그대로 둔 노트 */
  locked: z.array(z.string()),
  /** 바꿀 링크가 없던 노트 (코드 안의 [[…]]만 있는 등) */
  unchanged: z.array(z.string()),
  failed: z.array(z.object({ id: z.string(), error: z.string() }).strict()),
  /** 되돌리기 표 (바꾼 노트가 있을 때만, 서버 메모리에 둔다) */
  undo: z.string().optional(),
}).strict()
export const ConceptRelinkUndoBody = z.object({ undo: z.string().min(1) }).strict()
/** 되돌리기: 그 사이 또 바뀐 노트는 건너뛴다 */
export const ConceptRelinkUndone = z.object({ restored: z.array(z.string()), skipped: z.array(z.string()), failed: z.array(z.object({ id: z.string(), error: z.string() }).strict()) }).strict()
/** GET /concepts/search (에이전트 입구 library_search): 낱말이 든 노트와 그 줄 */
export const ConceptSearch = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string(), studyNote: z.string().optional(), hits: z.array(z.object({ line: z.number(), heading: z.string(), text: z.string() }).strict()) }).strict()),
}).strict()
/** 규칙 파일 하나 (서버 agentRules.ts) */
export const RuleFile = z.object({ file: z.string(), text: z.string(), truncated: z.literal(true).optional() }).strict()
/** GET /concepts/rules: 라이브러리 README의 개념노트 절. 라이브러리가 없으면 null */
export const ConceptRules = z.object({ rules: RuleFile.nullable() }).strict()
/** 연구 공통 규칙 (GET /api/rules/common): 모든 연구 저장소에 통하는 규칙 한 파일. 없으면 null */
export const CommonRules = z.object({ rules: RuleFile.nullable() }).strict()

// ---------- 지식 첫 화면 (서버 conceptBrief.ts) ----------

/** 수와 id 목록 */
export const IdCount = z.object({ count: z.number(), ids: z.array(z.string()) }).strict()
/** 같은 이름 한 묶음. name은 노트에 적힌 글자 그대로(비교용 key 아님), to는 [[name]]이 여는 노트 */
export const SameName = z.object({
  name: z.string(),
  to: z.string(),
  notes: z.array(z.object({ id: z.string(), title: z.string(), as: z.enum(['title', 'alias', 'id']) }).strict()),
}).strict()
/** 점검의 자세한 칸 (?detail=1, MCP library_check). 첫 화면은 받지 않는다 */
export const ConceptBriefDetail = z.object({
  /** 끊긴 링크가 있는 노트(stats.brokenLink와 같은 노트)와 그 링크 이름 */
  brokenLinks: z.array(z.object({ id: z.string(), names: z.array(z.string()) }).strict()),
  /** 다른 개념노트가 [[링크]] · related로 가리키지 않는 노트 (빈 노트도 센다, 프로젝트 노트의 링크는 보지 않는다) */
  noIncoming: IdCount,
  /** 노트 머리말에 있지만 subjects.yaml에 없는 분류와 그 노트. subjects.yaml이 없으면 null */
  unknownSubjects: z.array(z.object({ subject: z.string(), ids: z.array(z.string()) }).strict()).nullable(),
}).strict()
export const ConceptBrief = z.object({
  total: z.number(),
  /** 최근 고친 개념노트 */
  recent: z.array(z.object({ id: z.string(), title: z.string(), subject: z.string(), mtime: z.number() }).strict()),
  /** 점검(사용자 차례): 연구가 쓰는 노트 중 확인 전 · 확인 뒤 바뀜, 초안이 다 된 공부할 것(ids는 항목 id, concepts는 개념노트 id) */
  check: z.object({
    used: z.number(),
    unchecked: IdCount,
    changedAfterCheck: IdCount,
    draftsToReview: IdCount.extend({ concepts: z.array(z.string()) }).strict(),
    /** 이름 규칙에 맞지 않아 색인이 읽지 않은 concepts/ 안 파일 이름 (명세 54 · B) */
    unreadFiles: z.array(z.string()),
    /** 두 노트 이상이 같은 이름(제목 · 별칭 · 파일 이름의 key)을 가진 곳 (명세 58). to는 [[그 이름]]이 여는 노트 */
    sameNames: z.array(SameName),
    /** 제목이 영어가 아닌 노트 (12/25, 알리기만). 라이브러리 README가 제목에 다른 언어를 정했으면 null */
    nonEnglishTitles: IdCount.nullable(),
  }).strict(),
  /** 통계(이상, 에이전트 차례) */
  stats: z.object({ empty: IdCount, emptySection: IdCount, todo: IdCount, brokenLink: IdCount, noSource: IdCount, unknownCite: IdCount }).strict(),
  detail: ConceptBriefDetail.optional(),
}).strict()

// ---------- 출처와 쓰는 곳 ----------

/** references.bib 항목 하나 (서버 materials.ts parseBib). source는 어느 .bib에서 왔는지 (라이브러리 bib는 빈 글) */
export const ConceptBibEntry = z.object({
  key: z.string(),
  type: z.string(),
  title: z.string().optional(),
  author: z.string().optional(),
  editor: z.string().optional(),
  year: z.string().optional(),
  eprint: z.string().optional(),
  doi: z.string().optional(),
  journal: z.string().optional(),
  booktitle: z.string().optional(),
  publisher: z.string().optional(),
  file: z.string().optional(),
  source: z.string(),
  /** 화면이 missing으로 가르려고 둔 칸 (서버는 보내지 않는다) */
  missing: z.undefined().optional(),
}).strict()
/** 개념노트 출처 한 건: references.bib 항목, 또는 bib에 없는 키 */
export const ConceptSource = z.union([ConceptBibEntry, z.object({ key: z.string(), missing: z.literal(true) }).strict()])
/** GET /concepts/:id/sources. cited: 본문 [@키], unsorted: 아직 bib 키로 바꾸지 못한 출처 글 */
export const ConceptSources = z.object({ sources: z.array(ConceptSource), cited: z.array(z.string()), unsorted: z.array(z.string()) }).strict()
/** 이 개념을 쓰는 프로젝트 하나: 프로젝트 전체 연결(research.yaml), 기대는 노트(머리말 concepts:, file = 본문 파일), 개념노트 출처가 그 bib에 있는지 */
export const ConceptUse = z.object({
  rid: z.string(),
  project: z.string(),
  linked: z.boolean(),
  notes: z.array(z.object({ file: z.string(), title: z.string() }).strict()),
  cites: z.array(z.object({ key: z.string(), projectKey: z.string().optional() }).strict()),
}).strict()
/** GET /concepts/:id/usage */
export const ConceptUsage = z.object({ uses: z.array(ConceptUse) }).strict()
/** GET /concepts/bib: 편집기의 [@ 찾기 */
export const ConceptBib = z.object({ items: z.array(z.object({ key: z.string(), title: z.string().optional(), author: z.string().optional(), year: z.string().optional() }).strict()) }).strict()

// ---------- 요청 ----------
// baseHash가 지금 파일과 맞는지, 잠금은 서버 conceptNotes.ts가 본다.

export const ConceptBodyBody = z.object({ body: z.string(), baseHash: z.string() })
/** PUT /concepts/:id/scope (명세 165): 프로젝트 공통지식으로 적거나(true) 지운다 */
export const ConceptScopeBody = z.object({ shared: z.boolean(), baseHash: z.string() }).strict()
/** POST /concepts/:id/title (명세 58): 새 제목. 옛 제목은 별칭으로 남는다 */
/** aliases: 되돌리기가 옛 별칭을 그대로 돌려놓을 때만 보낸다 (없으면 옛 제목을 별칭 끝에 더함) */
export const ConceptTitleBody = z.object({ title: z.string().min(1), baseHash: z.string(), aliases: z.array(z.string()).optional() }).strict()

export type CheckState = z.infer<typeof CheckState>
export type ConceptMeta = z.infer<typeof ConceptMeta>
export type ConceptMd = z.infer<typeof ConceptMd>
export type ConceptMemo = z.infer<typeof ConceptMemo>
export type ConceptMacros = z.infer<typeof ConceptMacros>
export type ConceptIssue = (typeof CONCEPT_ISSUES)[number]
export type ConceptCheck = (typeof CONCEPT_CHECKS)[number]
export type ConceptSort = (typeof CONCEPT_SORTS)[number]
export type ConceptRow = z.infer<typeof ConceptRow>
export type ConceptTableRow = z.infer<typeof ConceptTableRow>
export type ConceptList = z.infer<typeof ConceptList>
export type SubjectCount = z.infer<typeof SubjectCount>
export type ConceptSubjects = z.infer<typeof ConceptSubjects>
export type ConceptResolved = z.infer<typeof ConceptResolved>
export type ConceptRows = z.infer<typeof ConceptRows>
export type ConceptLinks = z.infer<typeof ConceptLinks>
export type ConceptSearch = z.infer<typeof ConceptSearch>
export type ConceptLinker = z.infer<typeof ConceptLinker>
export type ConceptSimilar = z.infer<typeof ConceptSimilar>
export type ConceptMissing = z.infer<typeof ConceptMissing>
export type ConceptRelinkBody = z.input<typeof ConceptRelinkBody>
export type ConceptRelinked = z.infer<typeof ConceptRelinked>
export type ConceptRelinkUndoBody = z.input<typeof ConceptRelinkUndoBody>
export type ConceptRelinkUndone = z.infer<typeof ConceptRelinkUndone>
export type RuleFile = z.infer<typeof RuleFile>
export type ConceptRules = z.infer<typeof ConceptRules>
export type CommonRules = z.infer<typeof CommonRules>
export type IdCount = z.infer<typeof IdCount>
export type SameName = z.infer<typeof SameName>
export type ConceptBriefDetail = z.infer<typeof ConceptBriefDetail>
export type ConceptBrief = z.infer<typeof ConceptBrief>
export type ConceptBibEntry = z.infer<typeof ConceptBibEntry>
export type ConceptSource = z.infer<typeof ConceptSource>
export type ConceptSources = z.infer<typeof ConceptSources>
export type ConceptUse = z.infer<typeof ConceptUse>
export type ConceptUsage = z.infer<typeof ConceptUsage>
export type ConceptBib = z.infer<typeof ConceptBib>
export type ConceptBodyBody = z.input<typeof ConceptBodyBody>
export type ConceptScopeBody = z.input<typeof ConceptScopeBody>
export type ConceptTitleBody = z.input<typeof ConceptTitleBody>
