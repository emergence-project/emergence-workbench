/**
 * 프로젝트(연구 하나) API의 계약 (서버 routes/researches.ts · project.ts · topics.ts · manuscript.ts …, 화면 api/research.ts).
 * 파일 형식은 docs/repo-format.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import type { JournalEntry as JournalEntryType } from '../journal.js'
import type { PdfBox as PdfBoxType } from '../synctex.js'
import { AgentId } from './agentIds.js'
import { FileLastChange } from './history.js'
import { MADE_FORMATS } from '../output-formats.js'

// ---------- 다른 갈래도 쓰는 것 ----------

/** LaTeX 오류 하나. file은 workbench 기준 상대 경로(밖이면 절대 경로), inBlock: 노트 본문 안의 오류인지 */
export const LatexProblem = z.object({ file: z.string(), line: z.number(), message: z.string(), inBlock: z.boolean() }).strict()
/** 노트·라이브러리 노트 컴파일 결과 */
/** 컴파일한 PDF에 넣은 기록 (10/19 "PDF에 기록"). failed: 기록을 넣으니 컴파일이 실패해 기록 없이 다시 만든 것 */
export const CompiledRecords = z.object({ added: z.number(), failed: z.boolean() }).strict()
export const CompileResult = z.object({ ok: z.boolean(), durationMs: z.number(), hasPdf: z.boolean(), problems: z.array(LatexProblem), logTail: z.string(), records: CompiledRecords.optional() }).strict()

/** 프로젝트 정보의 저장소 칸 (서버 gitsync.ts) */
export const RepoInfo = z.object({
  /** ok: 이 폴더가 저장소 맨 위. none: git 저장소가 아님. inside: 다른 저장소(top) 안의 폴더 */
  state: z.enum(['ok', 'none', 'inside']),
  top: z.string().optional(),
  /** 브랜치 이름. 브랜치가 아닌 커밋을 꺼내 둔 상태면 null */
  branch: z.string().nullable().optional(),
  remote: z.object({ name: z.string(), shown: z.string(), web: z.string().nullable() }).strict().nullable().optional(),
  upstream: z.string().nullable().optional(),
  last: z.object({ sha: z.string(), subject: z.string(), date: z.string() }).strict().nullable().optional(),
  dirty: z.number().optional(),
  untracked: z.number().optional(),
  ahead: z.number().nullable().optional(),
  behind: z.number().nullable().optional(),
  /** 마지막으로 원격을 확인한 시각 (ms). 실패했으면 fetchError(쉬운 말)와 fetchDetail(git 원문) */
  fetchedAt: z.number().nullable().optional(),
  fetchError: z.string().optional(),
  fetchDetail: z.string().optional(),
  /** 따라가는 브랜치가 원격의 기본 브랜치가 아니면 그 기본 브랜치 이름 (「main으로 돌리기」) */
  defaultBranch: z.string().optional(),
  /** workbench/가 있지만 git에 한 번도 커밋되지 않았다 (다른 컴퓨터에서 보이지 않는다). 「커밋하고 올리기」 */
  workbenchUnpublished: z.boolean().optional(),
}).strict()

/** 주제 카드 바탕색: 기본(프로젝트 색) 말고 정해 둔 다섯 색 */
export const TOPIC_COLORS = ['violet', 'blue', 'teal', 'orange', 'gray'] as const
export const TopicPreview = z.object({ text: z.string().optional(), image: z.string().optional(), color: z.enum(TOPIC_COLORS).optional() }).strict()
/** 주제 (workbench/topics.yaml 한 항목) */
export const Topic = z.object({
  id: z.string(),
  title: z.string(),
  /** 원고의 장 id */
  parts: z.array(z.string()),
  done: z.boolean(),
  star: z.boolean(),
  /** 메인 노트 main .tex (저장소 기준) */
  manuscript: z.string().optional(),
  description: z.string().optional(),
  preview: TopicPreview.optional(),
}).strict()

// ---------- 프로젝트 목록 (routes/researches.ts) ----------

/** 프로젝트 성격: 연구 · 업무 (서버 registry.ts) */
export const PROJECT_KINDS = ['research', 'work'] as const
/** 프로젝트 진행 상태: 진행 · 멈춤 · 완료 */
export const PROJECT_STATES = ['active', 'paused', 'done'] as const
/** 카드에 보이는 짧은 설명의 글자 수 (research.yaml의 summary:, 명세 171) */
export const PROJECT_SUMMARY_MAX = 80
/** 새로 더한 유형의 이름 길이와, 더할 수 있는 수 */
export const PROJECT_KIND_NAME_MAX = 20
export const PROJECT_KINDS_MAX = 24
/** 프로젝트 하나의 분야 수와 이름 길이 */
export const PROJECT_FIELDS_MAX = 30
export const PROJECT_FIELD_NAME_MAX = 60
/**
 * 유형 한 줄 (명세 171). id는 처음부터 있는 둘이면 research · work, 사용자가 더한 것이면 그 이름이다.
 * name은 더한 것의 이름, 또는 처음 둘의 이름을 고쳤을 때 그 이름. used = 이 유형인 프로젝트 수: 쓰는 유형과 처음 둘은 지우지 않는다
 */
export const ProjectKindRow = z.object({ id: z.string(), name: z.string().optional(), used: z.number() }).strict()
/** GET · POST /project-kinds */
export const ProjectKindList = z.object({ kinds: z.array(ProjectKindRow) }).strict()
export const ProjectKindBody = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), name: z.string() }).strict(),
  z.object({ op: z.literal('rename'), id: z.string(), name: z.string() }).strict(),
  z.object({ op: z.literal('remove'), id: z.string() }).strict(),
])
/**
 * 이 프로젝트의 새 대화가 시작하는 값 (명세 171 고급 설정). 이 컴퓨터의 설정에만 있다. 없는 칸은 앱의 대화 기본 설정을 따른다.
 * model · effort는 agent(없으면 Claude)의 것이다
 */
export const ProjectChatStart = z.object({
  agent: AgentId.optional(),
  model: z.string().max(200).optional(),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
  trust: z.enum(['auto', 'ask', 'plan', 'read']).optional(),
}).strict()
/** 프로젝트 색 (레일 버튼 · 홈 카드 · 고치기 창 띠). 없으면 자동. 값은 화면의 format.ts 표 (주황은 "사용자 차례"와 헷갈려 없다) */
export const PROJECT_COLORS = ['indigo', 'violet', 'cyan', 'pink', 'teal', 'purple', 'slate', 'maroon', 'forest', 'olive', 'green', 'navy', 'mauve', 'brown'] as const
/** 등록한 프로젝트(연구 저장소). 성격 · 분야 · 진행 상태 · 순서는 이 컴퓨터의 설정에만 있다 */
export const ResearchListItem = z.object({
  id: z.string(),
  path: z.string(),
  title: z.string(),
  kind: z.enum(PROJECT_KINDS),
  /** 보이는 유형 이름: 사용자가 더한 유형이거나 처음 둘의 이름을 고쳤을 때만 (명세 171) */
  kindName: z.string().optional(),
  /** 이 프로젝트의 새 대화가 시작하는 값 */
  chat: ProjectChatStart.optional(),
  /** 분야 (개념노트 분류에서 고른 이름) */
  fields: z.array(z.string()),
  state: z.enum(PROJECT_STATES),
  /** 왼쪽 띠에 늘 보이기. 띠는 진행 중인 프로젝트와 이것을 켠 프로젝트만 보인다 (10/10 12:59) */
  rail: z.boolean(),
  /** 고른 색. 없으면 자동 (10/10 12:56) */
  color: z.enum(PROJECT_COLORS).optional(),
  /** 예전 모양(업무 + 분야). 구글 동기화 · 검색용 */
  tags: z.array(z.string()),
  available: z.boolean(),
  problem: z.string().optional(),
}).strict()
export const Engine = z.enum(['xelatex', 'lualatex', 'pdflatex'])
/** POST /researches: 등록한 프로젝트. unset = 등록은 했지만 넣지 못한 것의 이름과 까닭 */
export const RegisteredResearch = ResearchListItem.extend({ unset: z.array(z.string()).optional() }).strict()
/** GET /researches */
/** admin: 피드백을 직접 받는 관리자 앱(바깥 앱이 아닌 앱, adminApp.ts, 11/13 "관리자가 아니면 비활성화") */
export const ResearchList = z.object({ engine: Engine, sandbox: z.boolean(), admin: z.boolean(), researches: z.array(ResearchListItem) }).strict()
/** 최근에 목록에서 뺀 프로젝트 한 줄 (12/2, 이 컴퓨터의 설정에 최근 것만). missing: 폴더나 workbench/를 찾을 수 없음 */
export const RemovedProject = z.object({ id: z.string(), path: z.string(), title: z.string(), removedAt: z.string(), missing: z.boolean() }).strict()
/** GET /researches/removed: 새것부터 */
export const RemovedProjects = z.object({ removed: z.array(RemovedProject) }).strict()
/** PUT /researches/order */
export const ResearchOrder = z.object({ researches: z.array(ResearchListItem) }).strict()
/** 프로젝트마다 확인할 것의 수: counts = tasks(판단할 맡긴 일) + edits(에이전트 고침 검토 · 고치기 요청) + records(물은 기록) + problems(결정할 흐름) + reviews(검토할 문서) */
export const ProjectIssues = z.object({
  counts: z.record(z.string(), z.number()),
  tasks: z.record(z.string(), z.number()),
  edits: z.record(z.string(), z.number()),
  /** 에이전트가 사용자에게 물은 기록 중 답을 기다리는 것 (10/15) */
  records: z.record(z.string(), z.number()),
  /** 결정을 기다리는 흐름(workbench/problems/)의 방향 보고 (11/11). 흐름이 읽기 전용이 된 뒤(명세 113) 늘 0이다: 옛 화면이 읽으니 한 판 더 두고 지운다 (Parallel Change) */
  problems: z.record(z.string(), z.number()),
  /** 완료 조건을 통과해 승인만 남은 맡긴 일 (11/23). counts에 넣지 않는다: 레일 · 탭 · 알림은 결정할 것만 센다 */
  confirm: z.record(z.string(), z.number()),
  /** 사용자 검토를 기다리는 문서(status in-review 등, 명세 59 덧붙임). 현황 화면 · 기록 칸의 「검토할 문서」와 같은 셈 */
  reviews: z.record(z.string(), z.number()),
}).strict()

// ---------- 프로젝트 요약 (GET /researches/:rid) ----------


/** 진술: 정의·공리·보조정리·명제·정리 (서버 statements.ts) */
export const Statement = z.object({
  id: z.string(),
  kind: z.string(),
  label: z.string().optional(),
  title: z.string().optional(),
  uses: z.array(z.string()),
  proofs: z.array(z.string()),
  source: z.string().optional(),
  page: z.string().optional(),
  /** 저장소 기준 파일 경로 */
  file: z.string(),
  mtime: z.number(),
  hash: z.string(),
}).strict()

/** 노트 구분: 원고(논문 원문) · 연구노트(workbench/notes/, 주제 폴더 workbench/topics/<주제>/) · 계산 노트(workbench/calc/) */
export const NOTE_KINDS = ['paper', 'note', 'calc'] as const
/** 메인 노트 하나 (research.yaml의 sources.manuscript, 연구노트·계산 노트는 저절로). declared: research.yaml에 적은 것 */
export const ManuscriptSource = z.object({ path: z.string(), name: z.string(), kind: z.enum(NOTE_KINDS), declared: z.literal(true).optional() }).strict()
/** 프로젝트가 이미 가진 정본 (research.yaml의 sources:, 서버 workbench.ts) */
export const ProjectSources = z.object({
  canon: z.array(z.object({ path: z.string(), note: z.string() }).strict()),
  tasks: z.string().optional(),
  bib: z.array(z.string()),
  materials: z.array(z.string()),
  reviews: z.array(z.string()),
  /** 첫째 메인 노트 (= manuscripts[0]) */
  manuscript: ManuscriptSource.optional(),
  manuscripts: z.array(ManuscriptSource),
}).strict()
/** 프로젝트가 고른, 에이전트가 만드는 형식 (output-formats.ts) */
const MADE = { report: z.enum(MADE_FORMATS.makeReport), table: z.enum(MADE_FORMATS.makeTable), figure: z.enum(MADE_FORMATS.makeFigure), slides: z.enum(MADE_FORMATS.makeSlides) }
export const OutputFormatChoices = z.object(MADE).partial().strict()
/** research.yaml (서버 workbench.ts의 ResearchInfo) */
export const ResearchInfo = z.object({
  title: z.string(),
  question: z.string(),
  /** 카드에 보이는 짧은 설명. 없으면 카드는 설명(question)을 보인다 */
  summary: z.string().optional(),
  started: z.string(),
  sources: ProjectSources,
  agentStatus: z.boolean(),
  concepts: z.array(z.string()),
  latexTemplate: z.string().optional(),
  latexMacros: z.string().optional(),
  /** 프로젝트 카드 그림 (figure:<그림 id> 또는 예전 저장소 기준 경로) */
  image: z.string().optional(),
  /** 고유 폴더 folders: 의 줄 그대로 ("폴더 — 설명"). 없으면 칸이 없다 */
  folders: z.array(z.string()).optional(),
  /** 이 프로젝트에서 에이전트가 만드는 형식 output-formats: (명세 163). 고른 칸만, 없으면 앱 설정을 따른다 */
  outputFormats: OutputFormatChoices.optional(),
}).strict()
/** 끝내지 않은 할 일 하나: 기록 파일(comments/<대상>.md)의 할 일 기록 */
export const OpenTodo = z.object({
  /** 기록 대상 (project · note-<폴더> · topic-<id> …) */
  target: z.string(),
  /** 기록 id (c-YYYYMMDD-HHMM) */
  id: z.string(),
  /** 기록 파일 머리의 이름 (연구노트 …, 주제 …) */
  where: z.string(),
  /** 기록 파일의 원래 대상 (노트 경로 · 주제 id). 화면이 그곳으로 이동할 때 쓴다 */
  source: z.string().optional(),
  /** 본문 첫 줄 (없으면 인용) */
  text: z.string(),
  /** 적은 날 YYYY-MM-DD (기록 id에서) */
  written: z.string(),
  /** 글 앞의 마감 YYYY-MM-DD */
  due: z.string().optional(),
}).strict()
export type OpenTodo = z.infer<typeof OpenTodo>
export const ResearchSummary = z.object({
  id: z.string(),
  root: z.string(),
  engine: Engine,
  research: ResearchInfo,
  /** 진술 (저장소의 statements/). 없으면 빈 목록 */
  statements: z.array(Statement),
  /** 끝내지 않은 할 일 (정본은 기록 파일, 2026-10-16). 사이드바 수 · 첫 화면 할 일 · 달력 마감이 이것을 쓴다 */
  todos: z.array(OpenTodo),
}).strict()

// ---------- 저장소와 GitHub (routes/sync.ts) ----------

/** 저장소와 GitHub의 차이 (서버 gitsync.ts) */
export const RepoSync = z.object({
  branch: z.string(),
  upstream: z.string(),
  ahead: z.number(),
  behind: z.number(),
  dirty: z.number(),
  /** 겹치는 저장소 기준 경로 (정렬, 20개까지)와 전체 수 */
  conflicts: z.array(z.string()).max(20),
  conflictCount: z.number().int().nonnegative(),
  fetchedAt: z.number().nullable(),
  fetchError: z.string().optional(),
  /** 추적 브랜치가 원격의 기본 브랜치가 아닐 때 그 기본 브랜치 이름 (저절로 받기 · 기록 올리기를 멈춘다, 10/22) */
  defaultBranch: z.string().optional(),
  /** 앱에서 안전하게 받아올 수 있는지 */
  canUpdate: z.boolean(),
}).strict()
/** GET /sync. 저장소 맨 위가 아니거나 추적 브랜치가 없으면 null */
export const SyncReply = z.object({ sync: RepoSync.nullable() }).strict()
export const SyncUpdated = z.object({ sync: RepoSync }).strict()
export const RepoReply = z.object({ repo: RepoInfo }).strict()

// ---------- 공통 응답 ----------

export const Saved = z.object({ hash: z.string() }).strict()
export const Ok = z.object({ ok: z.literal(true) }).strict()
/** 원고 위치 → PDF 영역 (@rw/core synctex.ts) */
export const PdfBox = z.object({ page: z.number(), h: z.number(), v: z.number(), width: z.number(), height: z.number() }).strict() satisfies z.ZodType<PdfBoxType>
export const PdfBoxes = z.object({ boxes: z.array(PdfBox) }).strict()
/** PDF 위치 → 노트 줄. 노트 밖(틀·서식)이면 inBlock=false */
export const SourceSpot = z.object({ file: z.string(), line: z.number(), inBlock: z.boolean() }).strict()
/** PDF 위치 → 원고 장 파일과 줄 (원고 밖이면 null) */
export const ManuscriptSpot = z.object({ spot: z.object({ file: z.string(), line: z.number() }).strict().nullable() }).strict()

// ---------- 일지 (routes/journal.ts) ----------

export const JOURNAL_KINDS = ['memo', 'todo', 'status', 'done'] as const
/** 일지 기록 하나 (@rw/core journal.ts) */
export const JournalEntry = z.object({
  date: z.string(),
  time: z.string(),
  kind: z.enum(JOURNAL_KINDS),
  /** 블록 id, 노트 파일 또는 '연구' */
  target: z.string(),
  text: z.string(),
  done: z.boolean().optional(),
  index: z.number(),
  link: z.string().optional(),
}).strict() satisfies z.ZodType<JournalEntryType>
export const JournalList = z.object({ entries: z.array(JournalEntry) }).strict()
export const JournalEntryReply = z.object({ entry: JournalEntry }).strict()
/** PATCH /journal/:date/:index. 고친 뒤 그 자리에 기록이 없으면(글을 비워 지운 것 등) null */
export const JournalEdited = z.object({ entry: JournalEntry.nullable() }).strict()

// ---------- 진술 · 프로젝트 정보 (routes/statements.ts · project.ts) ----------

export const StatementDoc = z.object({ content: z.string(), hash: z.string(), file: z.string() }).strict()
/** 프로젝트 자체 작업 목록 (sources.tasks 파일의 상태·내용 열이 있는 첫 마크다운 표) */
export const TaskTable = z.object({ file: z.string(), columns: z.array(z.string()), rows: z.array(z.array(z.string())) }).strict()
/** 검토 상태가 있는 문서 (sources.reviews 폴더, frontmatter의 status) */
export const ReviewDoc = z.object({ file: z.string(), title: z.string(), status: z.string(), updated: z.string().optional() }).strict()
/** GET /project. hash: research.yaml의 해시 (정보 고칠 때 baseHash) */
export const ProjectInfo = z.object({
  hash: z.string(),
  sources: ProjectSources,
  agentStatus: z.boolean(),
  tasks: TaskTable.nullable(),
  reviews: z.array(ReviewDoc),
}).strict()
export const InfoSaved = z.object({ ok: z.literal(true), hash: z.string() }).strict()
/** STATUS.md 미리보기 */
export const AgentStatusPreview = z.object({ markdown: z.string() }).strict()
/** POST /researches/:rid/agent-status: STATUS.md를 썼는지(내용이 같으면 쓰지 않는다)와 그 파일 */
export const AgentStatusWritten = z.object({ written: z.boolean(), file: z.string() }).strict()
/** GET /researches/:rid/agent-rules: 저장소 맨 위 AGENTS.md · CLAUDE.md (서버 agentRules.ts projectRules)와 workbench/decisions/의 결정 (projectFolders.ts listDecisions, 이름순) */
export const AgentRules = z.object({
  files: z.array(z.object({ file: z.string(), text: z.string(), truncated: z.literal(true).optional() }).strict()),
  decisions: z.array(z.object({ file: z.string(), title: z.string(), status: z.string() }).strict()),
}).strict()
/** 지침 파일 (명세 126, 서버 guideFiles.ts): 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/. locked = 머리말의 `locked: true` */
export const GuideFile = z.object({ file: z.string(), title: z.string(), locked: z.boolean() }).strict()
export const GuideList = z.object({ files: z.array(GuideFile) }).strict()
/** GET /researches/:rid/guides/doc: body는 머리말을 뺀 본문, hash는 파일 전체의 것 (고칠 때 baseHash) */
export const GuideDoc = GuideFile.extend({ body: z.string(), hash: z.string() }).strict()
/** PUT /researches/:rid/guides/doc · /guides/lock (사용자만) */
export const GuideBody = z.object({ file: z.string().min(1), body: z.string(), baseHash: z.string() }).strict()
export const GuideLockBody = z.object({ file: z.string().min(1), locked: z.boolean(), baseHash: z.string() }).strict()

// ---------- 메인 노트 = 원고 · 연구노트 · 계산 노트 (routes/manuscript.ts) ----------

/** 원고의 장. 장 파일이면 id = file, 한 파일 원고의 절이면 id = "file#라벨"이고 line이 그 \section 줄 */
export const ManuscriptPart = z.object({ id: z.string(), file: z.string(), title: z.string(), appendix: z.boolean(), line: z.number().optional() }).strict()
/** 연구노트 카드 상태: 진행 중 · 일시 정지 · 정지 · 완결 */
export const NOTE_STATES = ['active', 'paused', 'stopped', 'done'] as const
/** 원고 PDF 상태 (서버 manuscriptFreshness.ts) */
export const ManuscriptPdfStatus = z.object({
  hasPdf: z.boolean(),
  pdfState: z.enum(['missing', 'current', 'stale', 'unknown']),
  lastSuccessAt: z.string().optional(),
  lastCompile: z.object({ at: z.string(), ok: z.boolean() }).strict().optional(),
  /** 보이는 PDF를 만든 컴파일 시각, 그 컴파일에 오류가 있었는지 */
  pdfAt: z.string().optional(),
  pdfErrors: z.boolean().optional(),
}).strict()
/**
 * 메인 노트 하나 (GET /manuscripts의 한 항목, PATCH /notes/meta). key: research.yaml에 적은 첫째 원고는 '', 나머지는 경로에서.
 * PDF 상태 칸은 GET /manuscript만 채운다 (여기는 hasPdf뿐)
 */
export const ManuscriptInfo = ManuscriptPdfStatus.partial().extend({
  key: z.string(),
  main: z.string(),
  name: z.string(),
  kind: z.enum(NOTE_KINDS),
  parts: z.array(ManuscriptPart),
  hasPdf: z.boolean(),
  /** summary·summaryAuto·done·state·resume는 연구노트·계산 노트만 (note.yaml, 없으면 본문 첫 문단에서 뽑은 설명) */
  summary: z.string().optional(),
  summaryAuto: z.boolean().optional(),
  done: z.boolean().optional(),
  state: z.enum(['paused', 'stopped', 'done']).optional(),
  resume: z.string().optional(),
  /** 연구노트·계산 노트인데 머리나 제목·저자 줄이 남아 있음 */
  needsBodyOnly: z.boolean().optional(),
  /** 컴파일·내보내기 때 앱이 저자 줄을 붙이는 원고 (본문만 있고 \author가 없는 원고) */
  addsAuthors: z.boolean().optional(),
  /** 머리(\documentclass)가 있어 내보내기가 파일을 그대로 묶는 노트 */
  ownHeader: z.boolean().optional(),
  /** 'md' = Markdown + KaTeX 노트 (note.md), 없으면 LaTeX */
  format: z.literal('md').optional(),
}).strict()
/** GET /manuscript: 메인 노트 하나와 PDF 상태 */
export const ManuscriptView = ManuscriptInfo.extend(ManuscriptPdfStatus.shape).strict()
export const ManuscriptList = z.array(ManuscriptInfo)
/** POST /manuscript/compile. template: 노트를 감싼 PDF 서식의 id (자기 머리가 있는 원고면 없음) */
export const ManuscriptCompileResult = CompileResult.extend(ManuscriptPdfStatus.shape).extend({ template: z.string().optional() }).strict()
/** GET /manuscript/part. movedTo = 옛 경로(주제를 바꿔 폴더가 옮겨 간 노트)로 불렀을 때 지금 경로 */
export const PartDoc = z.object({ content: z.string(), hash: z.string(), movedTo: z.string().optional() }).strict()
/** 메인 노트로 고를 수 있는 .tex와 지금 research.yaml의 해시 */
export const MainNoteCandidate = z.object({ path: z.string(), title: z.string() }).strict()
export const MainNoteCandidates = z.object({ candidates: z.array(MainNoteCandidate), hash: z.string() }).strict()
/** POST /notes */
export const CreatedNote = z.object({ path: z.string(), name: z.string(), kind: z.enum(['note', 'calc']), copied: z.number(), skipped: z.array(z.string()), /** 딸린 작업의 id */ task: z.string().optional() }).strict()
/** 운영 문서 (명세 158): folder = workbench/operations/ 바로 아래 폴더의 이름, 맨 위면 null */
export const OperatingDoc = z.object({ file: z.string(), title: z.string(), folder: z.string().nullable() }).strict()
/** 화면의 운영 문서 줄. last: 마지막에 고친 이와 때, mtime: 파일을 고친 때(ISO), waiting: 기다리는 수정안의 수 */
export const OperatingDocRow = OperatingDoc.extend({ last: FileLastChange, mtime: z.string(), waiting: z.number(), locked: z.boolean() }).strict()
/** GET /operating-docs. deeper: 두 겹 이상 깊은 폴더에 있어 보이지 않는 글의 수 */
export const OperatingDocList = z.object({ docs: z.array(OperatingDocRow), deeper: z.number() }).strict()
/** 「규칙과 운영」의 자리 (명세 158): rules = workbench/rules/, operations = workbench/operations/ */
export const DocSide = z.enum(['rules', 'operations'])
const DocTitle = z.string().trim().min(1).max(120)
/** POST /project-docs. newFolder = 폴더도 새로 만든다 (같은 이름이 있으면 거절) */
export const CreateProjectDocBody = z.object({ side: DocSide, title: DocTitle, folder: z.string().nullable(), newFolder: z.boolean().optional() }).strict()
/** POST /project-docs/move. folder = null이면 그 자리의 맨 위 */
export const MoveProjectDocBody = z.object({ file: z.string(), side: DocSide, folder: z.string().nullable() }).strict()
/** POST /project-docs/title */
export const RenameProjectDocBody = z.object({ file: z.string(), title: DocTitle }).strict()
/** POST /project-docs/folder: 이름 바꾸기와 다른 쪽으로 옮기기 */
export const MoveDocFolderBody = z.object({ side: DocSide, name: z.string(), to: z.object({ side: DocSide, name: z.string() }).strict() }).strict()
/** 옮긴 폴더의 글 (새 자리) */
export const MovedDocFolder = z.object({ docs: z.array(OperatingDoc) }).strict()
/** POST /project-docs/note/preview. 연구노트를 운영 문서로 (명세 158 PR 3). folder = 운영의 폴더, 맨 위면 null */
export const NoteToDocPreviewBody = z.object({ note: z.string().min(1), folder: z.string().nullable() }).strict()
/** 옮기기 전에 보일 것. refuse = 옮기지 못하는 까닭. checked · task = 없어지는 ✓와 「나온 작업」, links = 이 노트를 가리켜 끊기는 링크가 있는 노트, files = 휴지통에 남는 그림과 파일, unread = 읽지 못한 프로젝트 */
export const NoteToDocPlan = z.object({
  plan: z.string(), refuse: z.string().optional(), checked: z.boolean(), task: z.string().optional(),
  links: z.array(z.object({ rid: z.string(), doc: z.string(), title: z.string() }).strict()), files: z.array(z.string()), unread: z.array(z.string()).optional(),
}).strict()
/** POST /project-docs/note. plan = 사용자가 본 계획의 지문. 그새 바뀌었으면 옮기지 않는다 */
export const NoteToDocBody = NoteToDocPreviewBody.extend({ plan: z.string().min(1) }).strict()
/** undo = 되돌리기 표 (POST /api/docs/undo) */
export const NoteToDocMoved = OperatingDoc.extend({ undo: z.string() }).strict()
/** POST /operating-docs. file = 파일 이름(영문 소문자 · 숫자 · 하이픈.md). 없으면 제목으로 짓는다 */
export const CreateOperatingDocBody = z.object({ title: z.string().trim().min(1).max(120), folder: z.string().nullable().optional(), file: z.string().optional() }).strict()
/** POST /manuscript/body-only. template: research.yaml에 새로 적은 서식 */
export const BodyOnlyResult = z.object({ path: z.string(), removedHead: z.boolean(), removedFront: z.number(), macros: z.number(), template: z.string().optional() }).strict()
export const AllBodyOnlyResult = z.object({ notes: z.number(), template: z.string().optional() }).strict()

// ---------- 지운 노트 (routes/noteTrash.ts) ----------

/** 15일 보관하는 지운 연구노트·계산 노트. from: 원래 있던 곳 (저장소 기준), at·until: 지운 때와 정말 지워지는 때 (ISO) */
/** 지운 노트를 휴지통에 두는 날 수 (10/4 「15일 보관 후 삭제」). 서버가 until을 이 값으로 셈하고, 화면의 안내 글이 같은 값을 말한다 */
export const TRASH_DAYS = 15
export const TrashedNote = z.object({ id: z.string(), name: z.string(), from: z.string(), at: z.string(), until: z.string() }).strict()
export const TrashList = z.array(TrashedNote)
export const RestoredNote = z.object({ path: z.string() }).strict()

/** 프로젝트 대화가 쓰기 도구로 덮어쓰기 전에 남긴 사본 (명세 136, 서버 agentWriteCopies.ts). file: 저장소 기준 경로, at: 남긴 때 (ISO), size: 바이트, chat: 남긴 대화 */
export const WriteCopy = z.object({ id: z.string(), file: z.string(), at: z.string(), size: z.number(), chat: z.string().optional() }).strict()
export const WriteCopyList = z.array(WriteCopy)
/** 되살린 결과. kept: 되살리기 전의 글을 남긴 사본 (git에 없는 글이었을 때) */
export const RestoredCopy = z.object({ file: z.string(), kept: WriteCopy.optional() }).strict()

// ---------- 자료 (routes/materials.ts) ----------

/** refs.bib 논문 하나 (서버 materials.ts). file: 받아 둔 PDF, source: 어느 .bib에서 왔는지 */
export const BibEntry = z.object({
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
}).strict()
/** workbench/materials/의 파일은 이름만, sources.materials 폴더의 파일은 저장소 기준 경로 */
export const MaterialFile = z.object({ name: z.string(), size: z.number(), mtime: z.number(), kind: z.enum(['pdf', 'slides', 'image', 'other']), bibKey: z.string().optional() }).strict()
export const MaterialList = z.object({ bib: z.array(BibEntry), files: z.array(MaterialFile) }).strict()
export const MaterialUploaded = z.object({ name: z.string() }).strict()
/** 기록 글 속 저장소 경로를 연 결과 (10/19): 적힌 자리 · 옮긴 곳 · 지운 파일(지우기 전 판) · 없음. short: moved 가운데 옮긴 것이 아니라 앞 폴더를 줄여 적은 것 */
export const RepoFile = z.object({
  asked: z.string(), path: z.string(),
  status: z.enum(['here', 'moved', 'deleted', 'missing']),
  at: z.string().optional(), commit: z.string().optional(), short: z.boolean().optional(),
  kind: z.enum(['markdown', 'text', 'pdf', 'image', 'html', 'other']),
  text: z.string().optional(), truncated: z.boolean().optional(),
  /** 파일 탭에서 고칠 수 있는 파일일 때만 (서버 repoEdit.ts). 저장할 때 baseHash로 보낸다 */
  hash: z.string().optional(),
}).strict()
/** PUT /researches/:rid/file (사용자만): 저장소의 글 파일 하나를 통째로 저장한다 */
export const RepoFileSave = z.object({ path: z.string().min(1), text: z.string(), baseHash: z.string() }).strict()
/** 노트에 적힌 커밋 번호 가운데 GitHub에서 열리는 것: 적힌 번호 그대로와 저장소의 웹 주소 (없으면 null) */
export const RepoCommits = z.object({ web: z.string().nullable(), shas: z.array(z.string()) }).strict()
/** 프로젝트 정보 › 파일 (10/21): 저장소 파일 목록 · 커밋 안 한 변경 · git으로 읽었는지(아니면 폴더를 훑음) · 너무 많아 자른 것 */
export const RepoTree = z.object({
  files: z.array(z.object({ path: z.string(), size: z.number() }).strict()),
  changed: z.array(z.string()),
  source: z.enum(['git', 'folder']),
  truncated: z.boolean(),
}).strict()
export const RepoFileOpen = z.object({ path: z.string().min(1) }).strict()

// ---------- 주제 (routes/topics.ts) ----------

/** GET·PUT /topics. hash: research.yaml의 해시 (고칠 때 baseHash) */
export const TopicList = z.object({ topics: z.array(Topic), hash: z.string() }).strict()

// ---------- 요청 ----------
// 값의 뜻(길이·있는 id·해시)은 서버가 본다.

/** 성격 · 분야 · 진행 상태 · 띠에 보이기 · 색 중 보낸 것만. tags: 예전 모양 (구글에서 되살리기) */
export const ProfileBody = z.object({
  kind: z.enum(PROJECT_KINDS).optional(),
  /** 사용자가 더한 유형의 이름. null이면 kind 그대로. kind만 보내면 null과 같다 */
  kindName: z.string().nullable().optional(),
  /** null이면 앱의 대화 기본 설정을 따른다 */
  chat: ProjectChatStart.nullable().optional(),
  fields: z.array(z.string()).optional(),
  state: z.enum(PROJECT_STATES).optional(),
  rail: z.boolean().optional(),
  /** null이면 자동으로 */
  color: z.enum(PROJECT_COLORS).nullable().optional(),
  tags: z.array(z.string()).optional(),
})
export const OrderBody = z.object({ ids: z.array(z.string()) })
export const ContentBody = z.object({ content: z.string(), baseHash: z.string() })
/** 사람이 직접 남기는 일지 기록 (메모 · 할 일). target이 없으면 연구 전체 */
export const JournalAddBody = z.object({ kind: z.enum(['memo']), text: z.string(), target: z.string().optional() })
/** 할 일 끝냄(done) 또는 글 고치기(text). was·link: 읽을 때의 글과 연결 (그새 바뀌었으면 409) */
export const JournalPatchBody = z.object({ was: z.string(), done: z.boolean().optional(), text: z.string().optional(), link: z.string().optional() })
export const InfoBody = z.object({ title: z.string().optional(), question: z.string().optional(), summary: z.string().optional(), started: z.string().optional(), image: z.string().optional(), folders: z.array(z.string()).optional(), /** null은 그 칸을 지워 앱 설정을 따름 */ outputFormats: z.object({ report: MADE.report.nullable(), table: MADE.table.nullable(), figure: MADE.figure.nullable(), slides: MADE.slides.nullable() }).partial().strict().optional(), baseHash: z.string().optional() })
export const PartSaveBody = z.object({ file: z.string(), content: z.string(), baseHash: z.string() })
export const MainNoteBody = z.object({ path: z.string(), name: z.string().optional(), baseHash: z.string().optional() })
/** 연구노트·계산 노트의 note.yaml 정보. baseHash: 노트 목록 줄의 hash */
export const NoteMetaBody = z.object({ summary: z.string().optional(), done: z.boolean().optional(), state: z.enum(NOTE_STATES).optional(), resume: z.string().optional(), baseHash: z.string().optional() })
/** from: 복사할 원고 key (없으면 빈 노트). chat: 앱 안 에이전트 대화가 만들면 그 대화 (12/28, 이 노트의 댓글을 먼저 받는다) */
/** chat = 노트를 만든 대화. 작업을 맡은 대화면 노트가 그 작업에 딸린다 (명세 156) */
export const CreateNoteBody = z.object({ kind: z.enum(['note', 'calc']), name: z.string(), from: z.string().optional(), chat: z.string().max(200).optional() })

export type LatexProblem = z.infer<typeof LatexProblem>
export type CompileResult = z.infer<typeof CompileResult>
export type RepoInfo = z.infer<typeof RepoInfo>
export type TopicColor = (typeof TOPIC_COLORS)[number]
export type TopicPreview = z.infer<typeof TopicPreview>
export type Topic = z.infer<typeof Topic>
export type ProjectKind = (typeof PROJECT_KINDS)[number]
export type ProjectState = (typeof PROJECT_STATES)[number]
export type ProjectKindRow = z.infer<typeof ProjectKindRow>
export type ProjectKindList = z.infer<typeof ProjectKindList>
export type ProjectKindBody = z.infer<typeof ProjectKindBody>
export type ProjectChatStart = z.infer<typeof ProjectChatStart>
export type ProjectColor = (typeof PROJECT_COLORS)[number]
export type ResearchListItem = z.infer<typeof ResearchListItem>
export type RegisteredResearch = z.infer<typeof RegisteredResearch>
export type ResearchList = z.infer<typeof ResearchList>
export type ResearchOrder = z.infer<typeof ResearchOrder>
export type RemovedProject = z.infer<typeof RemovedProject>
export type RemovedProjects = z.infer<typeof RemovedProjects>
export type ProjectIssues = z.infer<typeof ProjectIssues>
export type Statement = z.infer<typeof Statement>
export type NoteKind = (typeof NOTE_KINDS)[number]
export type ManuscriptSource = z.infer<typeof ManuscriptSource>
export type ProjectSources = z.infer<typeof ProjectSources>
export type ResearchInfo = z.infer<typeof ResearchInfo>
export type ResearchSummary = z.infer<typeof ResearchSummary>
export type RepoSync = z.infer<typeof RepoSync>
export type SyncReply = z.infer<typeof SyncReply>
export type SyncUpdated = z.infer<typeof SyncUpdated>
export type RepoReply = z.infer<typeof RepoReply>
export type Saved = z.infer<typeof Saved>
export type Ok = z.infer<typeof Ok>
export type PdfBox = z.infer<typeof PdfBox>
export type PdfBoxes = z.infer<typeof PdfBoxes>
export type SourceSpot = z.infer<typeof SourceSpot>
export type ManuscriptSpot = z.infer<typeof ManuscriptSpot>
export type JournalEntry = z.infer<typeof JournalEntry>
export type JournalList = z.infer<typeof JournalList>
export type JournalEntryReply = z.infer<typeof JournalEntryReply>
export type JournalEdited = z.infer<typeof JournalEdited>
export type StatementDoc = z.infer<typeof StatementDoc>
export type TaskTable = z.infer<typeof TaskTable>
export type ReviewDoc = z.infer<typeof ReviewDoc>
export type ProjectInfo = z.infer<typeof ProjectInfo>
export type InfoSaved = z.infer<typeof InfoSaved>
export type AgentStatusPreview = z.infer<typeof AgentStatusPreview>
export type AgentRules = z.infer<typeof AgentRules>
export type GuideFile = z.infer<typeof GuideFile>
export type GuideList = z.infer<typeof GuideList>
export type GuideDoc = z.infer<typeof GuideDoc>
export type AgentStatusWritten = z.infer<typeof AgentStatusWritten>
export type ManuscriptPart = z.infer<typeof ManuscriptPart>
export type NoteState = (typeof NOTE_STATES)[number]
export type ManuscriptPdfStatus = z.infer<typeof ManuscriptPdfStatus>
export type ManuscriptInfo = z.infer<typeof ManuscriptInfo>
export type ManuscriptView = z.infer<typeof ManuscriptView>
export type ManuscriptList = z.infer<typeof ManuscriptList>
export type ManuscriptCompileResult = z.infer<typeof ManuscriptCompileResult>
export type PartDoc = z.infer<typeof PartDoc>
export type MainNoteCandidate = z.infer<typeof MainNoteCandidate>
export type MainNoteCandidates = z.infer<typeof MainNoteCandidates>
export type OperatingDoc = z.infer<typeof OperatingDoc>
export type OperatingDocRow = z.infer<typeof OperatingDocRow>
export type OperatingDocList = z.infer<typeof OperatingDocList>
export type CreateProjectDocBody = z.infer<typeof CreateProjectDocBody>
export type DocSide = z.infer<typeof DocSide>
export type MovedDocFolder = z.infer<typeof MovedDocFolder>
export type NoteToDocPreviewBody = z.input<typeof NoteToDocPreviewBody>
export type NoteToDocBody = z.input<typeof NoteToDocBody>
export type NoteToDocPlan = z.infer<typeof NoteToDocPlan>
export type NoteToDocMoved = z.infer<typeof NoteToDocMoved>
export type CreatedNote = z.infer<typeof CreatedNote>
export type BodyOnlyResult = z.infer<typeof BodyOnlyResult>
export type AllBodyOnlyResult = z.infer<typeof AllBodyOnlyResult>
export type TrashedNote = z.infer<typeof TrashedNote>
export type TrashList = z.infer<typeof TrashList>
export type RestoredNote = z.infer<typeof RestoredNote>
export type WriteCopy = z.infer<typeof WriteCopy>
export type WriteCopyList = z.infer<typeof WriteCopyList>
export type RestoredCopy = z.infer<typeof RestoredCopy>
export type BibEntry = z.infer<typeof BibEntry>
export type MaterialFile = z.infer<typeof MaterialFile>
export type MaterialList = z.infer<typeof MaterialList>
export type MaterialUploaded = z.infer<typeof MaterialUploaded>
export type RepoFile = z.infer<typeof RepoFile>
export type RepoCommits = z.infer<typeof RepoCommits>
export type RepoTree = z.infer<typeof RepoTree>
export type RepoFileOpen = z.infer<typeof RepoFileOpen>
export type TopicList = z.infer<typeof TopicList>
export type ProfileBody = z.input<typeof ProfileBody>
export type OrderBody = z.input<typeof OrderBody>
export type ContentBody = z.input<typeof ContentBody>
export type JournalAddBody = z.input<typeof JournalAddBody>
export type JournalPatchBody = z.input<typeof JournalPatchBody>
export type InfoBody = z.input<typeof InfoBody>
export type PartSaveBody = z.input<typeof PartSaveBody>
export type MainNoteBody = z.input<typeof MainNoteBody>
export type NoteMetaBody = z.input<typeof NoteMetaBody>
export type CreateNoteBody = z.input<typeof CreateNoteBody>
