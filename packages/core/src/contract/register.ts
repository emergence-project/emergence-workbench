/**
 * 프로젝트 등록 창의 GitHub 목록 계약 (서버 routes/researches.ts · githubRepos.ts, 화면 api/register.ts).
 */
import { z } from 'zod'
import { OutputFormatChoices, PROJECT_COLORS, PROJECT_KINDS, ProjectChatStart } from './research.js'

/** 이 컴퓨터가 로그인한 GitHub 계정의 저장소 하나 */
export const GitHubRepoItem = z.object({
  owner: z.string(),
  name: z.string(),
  /** clone에 넘길 주소 */
  url: z.string(),
  private: z.boolean(),
  description: z.string(),
  updatedAt: z.string(),
  /** 이미 등록한 프로젝트 id */
  registeredId: z.string().optional(),
  /** 받을 폴더에 같은 이름의 폴더가 이미 있으면 그 경로 */
  localPath: z.string().optional(),
}).strict()

/** GET /researches/github-repos. parent: 받을 폴더의 기본값, home: 앱이 도는 컴퓨터의 홈(화면이 ~로 줄인다). 로그인을 못 찾으면 ok: false와 이유 */
export const GitHubRepoList = z.union([
  z.object({ parent: z.string(), home: z.string().optional(), ok: z.literal(true), source: z.enum(['gh', 'git', 'account', 'sample']), repos: z.array(GitHubRepoItem) }).strict(),
  z.object({ parent: z.string(), home: z.string().optional(), ok: z.literal(false), reason: z.string() }).strict(),
])

/** POST /researches/pick-folder: 맥의 Finder 폴더 고르기 창. 취소하면 path: null. what: 고르는 것 (papers = 논문 PDF를 둘 폴더, 없으면 연구 저장소) */
export const PickFolderBody = z.object({ start: z.string().optional(), what: z.enum(['papers']).optional() }).strict()
export const PickedFolder = z.object({ path: z.string().nullable() }).strict()

// ---------- GitHub 주소로 등록 · 검사 · 등록 (routes/researches.ts, 화면 RegisterDialog.tsx · GoogleSettings.tsx) ----------
/** POST /researches/github: GitHub 저장소 주소를 읽는다 (https://github.com/이름/저장소, git@github.com:…, 이름/저장소) */
export const GitHubUrlBody = z.object({ url: z.string() }).strict()
/** 읽은 주소와 받을 폴더의 기본값 */
export const GitHubRepoParsed = z.object({ owner: z.string(), name: z.string(), url: z.string(), parent: z.string() }).strict()
/** POST /researches/clone: parent 폴더 아래로 받는다. 등록은 받은 뒤 평소처럼 경로로 */
export const CloneBody = z.object({ url: z.string(), parent: z.string() }).strict()
export const Cloned = z.object({ path: z.string() }).strict()

/**
 * 이미 있는 프로젝트의 원래 내용 (명세 171). 제목 · 설명은 workbench/research.yaml, 유형 · 분야 · 색은 저장소에 없어
 * 다른 컴퓨터가 맞추기로 올린 값이 있을 때만 있다
 */
export const FoundProject = z.object({
  title: z.string(), question: z.string(), summary: z.string().optional(),
  kind: z.enum(PROJECT_KINDS).optional(), kindName: z.string().optional(), fields: z.array(z.string()).optional(), color: z.enum(PROJECT_COLORS).optional(),
}).strict()
/** POST /researches/github-project: 저장소를 받기 전에 프로젝트가 있는지 GitHub에 묻는다. asked: false는 묻지 못함(연결 · 권한): 받은 뒤 다시 본다 */
export const GitHubProject = z.union([
  z.object({ asked: z.literal(false) }).strict(),
  z.object({ asked: z.literal(true), project: FoundProject.nullable() }).strict(),
])

/** 서식 파일이 정의하는 기호와 환경 */
export const TexDefinitions = z.object({ commands: z.array(z.string()), environments: z.array(z.string()) }).strict()
/** POST /researches/inspect: 등록 전에 폴더를 살핀다 */
export const InspectBody = z.object({ path: z.string() }).strict()
export const Inspection = z.object({
  path: z.string(),
  exists: z.boolean(),
  isDirectory: z.boolean(),
  isGitRepo: z.boolean(),
  hasWorkbench: z.boolean(),
  /** 저장소 안에서 찾은, 함께 쓸 만한 서식 파일 (저장소 기준 경로) */
  repoPreambles: z.array(z.string()),
  /** 저장소 서식마다 그 안에서 정의하는 기호와 환경 */
  repoPreambleDetails: z.record(z.string(), TexDefinitions),
  /** 이미 등록되어 있으면 그 프로젝트 id */
  alreadyRegistered: z.string().nullable(),
  suggestedTitle: z.string(),
  /** workbench/가 이미 있으면 거기 적힌 제목 */
  title: z.string().optional(),
  /** workbench/가 이미 있으면 그 프로젝트의 원래 내용. 등록 창은 고칠 수 없게 보이고 그대로 연다 (명세 171) */
  project: FoundProject.optional(),
  /** 앱이 도는 컴퓨터의 홈: 화면이 이 홈만 ~로 줄인다 */
  home: z.string().optional(),
  /** 등록은 되지만 알아 둘 점 */
  warnings: z.array(z.string()),
  /** 등록할 수 없는 이유 */
  errors: z.array(z.string()),
}).strict()

/** 새 프로젝트를 만들 때 함께 정하는 것 (명세 171). 이미 프로젝트가 있는 폴더를 열 때는 쓰지 않는다 */
const ProjectSetup = {
  summary: z.string().optional(),
  color: z.enum(PROJECT_COLORS).optional(),
  /** 사용자가 더한 유형의 이름 */
  kindName: z.string().optional(),
  /** 카드 그림: figure:<그림 id>. 컴퓨터에서 고른 파일은 만든 뒤에 올린다 */
  image: z.string().optional(),
  /** PDF 서식 id */
  latexTemplate: z.string().optional(),
  outputFormats: OutputFormatChoices.optional(),
  /** 「에이전트가 지킬 것」: workbench/rules/project.md로 쓴다 */
  rules: z.string().max(20_000).optional(),
  /** 참고 자료로 고른 개념노트의 이름 (research.yaml의 concepts:) */
  concepts: z.array(z.string()).max(200).optional(),
  chat: ProjectChatStart.optional(),
}

/**
 * POST /researches: 등록. workbench/가 없으면 createWorkbench가 true일 때만 만든다.
 * kind · fields의 값 검사(research·work, 분야 수와 길이)는 서버(registry)가 메시지와 함께 한다. tags는 예전 화면이 보내던 모양
 */
export const RegisterBody = z.object({
  path: z.string(),
  createWorkbench: z.boolean().optional(),
  title: z.string().optional(),
  question: z.string().optional(),
  kind: z.unknown().optional(),
  fields: z.unknown().optional(),
  tags: z.array(z.string()).optional(),
  libraryPreambles: z.array(z.string()).optional(),
  repoPreambles: z.array(z.string()).optional(),
  ...ProjectSetup,
}).strict()

/** POST /researches/new: 저장소 없이 새로 시작. parent(없으면 앱이 저장소를 두는 폴더) 아래에 제목 이름의 폴더를 만들고 git 저장소로 시작한 뒤 등록한다 */
export const NewProjectBody = z.object({
  title: z.string().min(1),
  parent: z.string().optional(),
  question: z.string().optional(),
  kind: z.unknown().optional(),
  fields: z.unknown().optional(),
  ...ProjectSetup,
}).strict()

export type FoundProject = z.infer<typeof FoundProject>
export type GitHubProject = z.infer<typeof GitHubProject>
export type GitHubUrlBody = z.infer<typeof GitHubUrlBody>
export type GitHubRepoParsed = z.infer<typeof GitHubRepoParsed>
export type CloneBody = z.infer<typeof CloneBody>
export type Cloned = z.infer<typeof Cloned>
export type TexDefinitions = z.infer<typeof TexDefinitions>
export type InspectBody = z.infer<typeof InspectBody>
export type Inspection = z.infer<typeof Inspection>
export type RegisterBody = z.infer<typeof RegisterBody>
export type NewProjectBody = z.infer<typeof NewProjectBody>

export type GitHubRepoItem = z.infer<typeof GitHubRepoItem>
export type GitHubRepoList = z.infer<typeof GitHubRepoList>
export type PickFolderBody = z.infer<typeof PickFolderBody>
export type PickedFolder = z.infer<typeof PickedFolder>
