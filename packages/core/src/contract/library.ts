/**
 * 공유 라이브러리 API의 계약 (shared-library, 서버 routes/library.ts · 화면 api/library.ts).
 * 개념노트(Markdown)는 concepts.ts, 논문 · 그림 목록은 papers.ts · figures.ts에 있다.
 * 파일 형식은 docs/repo-format.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import { CheckState } from './concepts.js'
import { CompileResult, RepoInfo } from './research.js'

/** 라이브러리 노트를 쓰는 프로젝트 노트 하나 */
/** file · noteTitle: 머리말 concepts:로 기대는 노트의 본문 파일과 제목 (없으면 프로젝트 전체) */
export const LibraryUse = z.object({ rid: z.string(), project: z.string(), file: z.string().optional(), noteTitle: z.string().optional() }).strict()

export const LIBRARY_KINDS = ['concept', 'paper'] as const
/** 공유 라이브러리의 개념노트 · 문헌노트 (서버 libraryNotes.ts) */
export const LibraryNote = z.object({
  kind: z.enum(LIBRARY_KINDS),
  id: z.string(),
  title: z.string(),
  status: z.string(),
  /** 구조만 있고 내용이 없는 노트 */
  empty: z.boolean(),
  /** 개념노트를 가져온 Study 노트 (vault 기준 경로) */
  study: z.string().optional(),
  /** 문헌노트: 저자 · 연도 · arXiv */
  authors: z.string().optional(),
  year: z.string().optional(),
  eprint: z.string().optional(),
  mtime: z.number(),
  hash: z.string(),
  /** md: Markdown 개념노트 (없으면 LaTeX). 미완성인 이유 · 확인함 상태 · 고치기 잠금 */
  format: z.literal('md').optional(),
  unfinished: z.array(z.string()).optional(),
  checked: CheckState.optional(),
  locked: z.boolean().optional(),
  /** 공부 노트 (명세 175): 다듬는 공부의 id. 노트를 고르는 목록과 지도에는 나오지 않는다 */
  studyNote: z.string().optional(),
}).strict()
/** 라이브러리 서식 (preamble/*.tex) */
export const LibraryPreamble = z.object({
  /** 파일 이름에서 .tex를 뺀 것 (예: base) */
  name: z.string(),
  /** 라이브러리 안 경로 (예: preamble/base.tex) */
  file: z.string(),
  title: z.string(),
  description: z.string(),
  place: z.enum(['first', 'last']),
  status: z.string().optional(),
  /** 정의한 명령(\foo)과 환경 */
  commands: z.array(z.string()),
  environments: z.array(z.string()),
}).strict()
/** GET /library. usedBy의 열쇠는 '<kind>:<id>' */
export const LibraryInfo = z.object({
  path: z.string().nullable(),
  preambles: z.array(LibraryPreamble),
  notes: z.array(LibraryNote),
  usedBy: z.record(z.string(), z.array(LibraryUse)),
  study: z.string().nullable(),
}).strict()
/** 이 컴퓨터에 연결된 클라우드 하나 (명세 172). id = 그 클라우드 폴더의 경로. account = 같은 서비스의 계정을 가르는 말 */
export const CloudPlace = z.object({ id: z.string(), name: z.string(), account: z.string().optional() }).strict()
/**
 * GET · PUT /library/places: 설정 › 라이브러리의 「저장 위치」 (명세 172).
 * text.at: here = 이 컴퓨터만, folder = 동기화 폴더가 맞춤(명세 91). canGithub = GitHub로 올릴 수 있다(저장소가 이어졌거나, 설치판에서 로그인함). signedIn = 앱에 GitHub로 로그인함.
 * files.at: 클라우드의 id · here(이 컴퓨터) · gone(적힌 폴더가 지금 없음: 클라우드 연결이 끊긴 때). folder = 새 PDF를 두는 폴더. onGithub = 이 컴퓨터에 둔 PDF도 계정 동기화가 GitHub에 올린다
 */
export const LibraryPlaces = z.object({
  text: z.object({ at: z.enum(['github', 'here', 'folder']), account: z.string().nullable(), canGithub: z.boolean(), signedIn: z.boolean() }).strict(),
  files: z.object({ at: z.string(), folder: z.string().nullable(), clouds: z.array(CloudPlace), onGithub: z.boolean() }).strict(),
}).strict()
export const SetLibraryPlacesBody = z.object({ text: z.enum(['github', 'here']).optional(), files: z.string().optional() }).strict()
/** GET /library/repo: 라이브러리 폴더의 Git 상태 (폴더가 없으면 null). gitMissing: 이 컴퓨터에서 git을 쓸 수 없어 git을 부르지 않았다 (12/1). diverged: 이 컴퓨터와 GitHub 양쪽에 새 커밋이 있어 저절로 받기가 멈췄다. notPushed: 받을 것은 없지만 「합치기」가 합친 것을 아직 GitHub에 올리지 못했다. 둘은 함께 오지 않고, 동기화 폴더가 맞추는 라이브러리에는 없다 (12/26). POST /library/repo/merge의 답도 같다 */
export const LibraryRepo = z.object({ repo: RepoInfo.nullable(), gitMissing: z.boolean().optional(), diverged: z.boolean().optional(), notPushed: z.boolean().optional(), unpushed: z.boolean().optional() }).strict()
/**
 * GET /library/repo/start: 「git 저장소로 시작」의 미리보기 (12/1). hash: 계획의 지문(담을 파일 이름 · 빼는 것 · 더할 줄. 파일 내용은 들지 않는다. 「시작」이 그대로 보낸다), files: 첫 커밋에 드는 파일 수,
 * 빼는 것은 pdfDirs(라이브러리 안 PDF 폴더)와 그 안 파일 수 pdfs · big(1MB 넘는 파일) · repos(안의 다른 git 저장소) · secrets(비밀값으로 보이는 이름) · junk(.DS_Store · ._* 수),
 * review: 담지만 확인할 파일(.key), hidden: 함께 커밋하는 맨 위 숨김 항목, add: .gitignore에 더하는 줄
 */
export const LibraryGitPlan = z.object({
  hash: z.string(), files: z.number(), pdfDirs: z.array(z.string()), pdfs: z.number(), big: z.array(z.string()), repos: z.array(z.string()), secrets: z.array(z.string()),
  junk: z.number(), review: z.array(z.string()), hidden: z.array(z.object({ name: z.string(), files: z.number() }).strict()), add: z.array(z.string()),
}).strict()
/** POST /library/repo/start 몸: 사용자가 본 미리보기의 hash. 지금 계획과 다르면 409 */
export const StartLibraryGitBody = z.object({ hash: z.string().min(1) }).strict()
/** POST /library/repo/start: 커밋한 파일 수. ignoreWritten이 거짓이면 그사이 .gitignore가 바뀌어 고치지 않았다 (빼는 줄은 git 폴더의 info/exclude에 남음) */
export const LibraryGitStarted = z.object({ files: z.number(), ignoreWritten: z.boolean() }).strict()
/** 라이브러리 맨 위의 글 하나. title: 첫 제목, fixed: 늘 운영 문서라 뺄 수 없다 */
export const LibraryDoc = z.object({ file: z.string(), title: z.string().optional(), fixed: z.literal(true).optional() }).strict()
/** GET /library/docs · PUT /library/docs. docs: 운영 문서, others: 운영 문서로 정할 수 있는 맨 위의 다른 글(지금은 개념노트) */
export const LibraryDocs = z.object({ docs: z.array(LibraryDoc), others: z.array(LibraryDoc) }).strict()
/** GET /library/docs/:file */
export const LibraryDocText = z.object({ text: z.string(), hash: z.string() }).strict()
/** GET /library/notes/:kind/:id */
export const LibraryNoteText = z.object({ content: z.string(), hash: z.string() }).strict()
/** PUT /library/notes/:kind/:id (바뀌었으면 409와 currentHash) */
export const LibraryNoteSaved = z.object({ hash: z.string() }).strict()
/** POST /library/notes/:kind/:id/compile: 컴파일 결과와 인용 경고 */
export const LibraryCompiled = CompileResult.extend({ warnings: z.array(z.string()) }).strict()
/** POST /library/concepts. existed: 그 이름(제목 · 별칭)의 노트가 이미 있어 만들지 않고 그 노트를 준다 */
export const ConceptCreated = z.object({ id: z.string(), existed: z.literal(true).optional() }).strict()
/** POST /library/papers: 이미 있으면 created: false */
export const LibraryPaperCreated = z.object({ id: z.string(), created: z.boolean() }).strict()
/** POST /researches/:rid/concepts: 프로젝트 전체가 기대는 개념노트 (research.yaml의 concepts:) */
export const ProjectConcepts = z.object({ concepts: z.array(z.string()) }).strict()
/** POST /researches/:rid/concepts/link: 여러 개를 한 번에 잇기 (에이전트 도구 concept_link). 하나라도 없으면 404로 아무것도 잇지 않는다 */
export const LinkedConcept = z.object({ id: z.string(), title: z.string() }).strict()
export const ConceptsLinked = z.object({ added: z.array(LinkedConcept), already: z.array(LinkedConcept) }).strict()
/** GET /study/note: 머리말을 뗀 본문 */
export const StudyText = z.object({ title: z.string(), text: z.string() }).strict()

// ---------- 요청 ----------
// 종류 · id 모양, 있는 서식 · 키 · Study 노트인지는 서버가 본다.

/** PUT /library/docs: 맨 위의 글 하나를 운영 문서로 정하거나(on) 개념노트로 돌린다 */
export const SetLibraryDocBody = z.object({ file: z.string().min(1), on: z.boolean() }).strict()
/** PUT /library/docs/:file (바뀌었으면 409) */
export const SaveLibraryDocBody = z.object({ text: z.string(), baseHash: z.string() }).strict()
export const SaveLibraryNoteBody =z.object({ content: z.string(), baseHash: z.string() })
/** template: 설정의 LaTeX 서식 id. 비우면 article */
export const CompileLibraryNoteBody = z.object({ template: z.string().optional() })
/** format: 'tex'면 옛 LaTeX (없으면 Markdown). study를 주면 그 Study 노트 원문을 재료로 붙인다 */
export const NewConceptBody = z.object({ title: z.string().optional(), study: z.string().optional(), format: z.string().optional(),
  /** 프로젝트 공통지식으로 만든다 (「프로젝트」 탭의 만들기, 명세 165) */
  shared: z.boolean().optional() })
/** 프로젝트 bib의 항목에서 문헌노트 */
/** rid가 있으면 그 프로젝트 bib에서 먼저 찾고, 없으면 공유 라이브러리 references.bib에서 찾는다 (문헌 라이브러리의 정보 칸은 rid 없이) */
export const NewLibraryPaperBody = z.object({ rid: z.string().optional(), key: z.string() })
export const LinkConceptBody = z.object({ id: z.string(), on: z.boolean() })
export const LinkConceptsBody = z.object({ ids: z.array(z.string().min(1)).min(1).max(50) }).strict()

export type LibraryUse = z.infer<typeof LibraryUse>
export type LibraryKind = (typeof LIBRARY_KINDS)[number]
export type LibraryNote = z.infer<typeof LibraryNote>
export type LibraryPreamble = z.infer<typeof LibraryPreamble>
export type LibraryInfo = z.infer<typeof LibraryInfo>
export type CloudPlace = z.infer<typeof CloudPlace>
export type LibraryPlaces = z.infer<typeof LibraryPlaces>
export type SetLibraryPlacesBody = z.infer<typeof SetLibraryPlacesBody>
export type LibraryRepo = z.infer<typeof LibraryRepo>
export type LibraryGitPlan = z.infer<typeof LibraryGitPlan>
export type LibraryGitStarted = z.infer<typeof LibraryGitStarted>
export type LibraryDoc = z.infer<typeof LibraryDoc>
export type LibraryDocs = z.infer<typeof LibraryDocs>
export type LibraryDocText = z.infer<typeof LibraryDocText>
export type LibraryNoteText =z.infer<typeof LibraryNoteText>
export type LibraryNoteSaved = z.infer<typeof LibraryNoteSaved>
export type LibraryCompiled = z.infer<typeof LibraryCompiled>
export type ConceptCreated = z.infer<typeof ConceptCreated>
export type LibraryPaperCreated = z.infer<typeof LibraryPaperCreated>
export type ProjectConcepts = z.infer<typeof ProjectConcepts>
export type LinkedConcept = z.infer<typeof LinkedConcept>
export type ConceptsLinked = z.infer<typeof ConceptsLinked>
export type StudyText = z.infer<typeof StudyText>
export type SaveLibraryNoteBody = z.input<typeof SaveLibraryNoteBody>
export type CompileLibraryNoteBody = z.input<typeof CompileLibraryNoteBody>
export type NewConceptBody = z.input<typeof NewConceptBody>
export type NewLibraryPaperBody = z.input<typeof NewLibraryPaperBody>
export type LinkConceptBody = z.input<typeof LinkConceptBody>
