/**
 * 그림 라이브러리 API의 계약 (shared-library/figures · workbench/figures, 서버 routes/figures.ts · 화면 api/figures.ts).
 * 그림 분류(/figures/subjects)는 subjects.ts에 있다.
 * 파일 형식은 docs/repo-format.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import { OUTPUT_PREVIEWS } from './outputs.js'

export const FIGURE_KINDS = ['tikz', 'svg', 'png', 'jpg', 'pdf'] as const
/** tikz 원본 옆에 쓰는 SVG 사본의 파일 이름 (x.tikz → x.tikz.svg). 서버가 이 이름으로 쓰고 찾으며, 화면이 노트에 넣는 그림 글과 ![[이름]] 찾기에 쓴다 */
export const tikzSvgName = (file: string): string => { const dot = file.lastIndexOf('.'); return `${dot > 0 ? file.slice(0, dot) : file}.tikz.svg` }
/** 공용 그림의 scope (나머지는 프로젝트 id) */
export const LIBRARY_SCOPE = 'library'

/** 그림을 ![[이름]]으로 쓰는 노트 하나 */
export const FigureUse = z.object({
  /** 노트가 있는 프로젝트 (개념노트는 없음) */
  rid: z.string().optional(),
  type: z.enum(['note', 'calc', 'concept']),
  id: z.string(),
  /** 저장소 기준 본문 파일 */
  file: z.string(),
  title: z.string(),
}).strict()
export const FigureRow = z.object({
  /** <scope>/<파일 이름> */
  id: z.string(),
  /** 'library'(공용) 또는 프로젝트 id */
  scope: z.string(),
  file: z.string(),
  name: z.string(),
  kind: z.enum(FIGURE_KINDS),
  description: z.string().optional(),
  /** 분류 id (분류 나무가 없으면 빈 목록)와 고칠 때 보낼 figures.yaml hash */
  subjects: z.array(z.string()),
  subjectsHash: z.string(),
  /** 저장소 이름부터 적은 경로 */
  path: z.string(),
  mtime: z.number(),
  uses: z.array(FigureUse),
  /** tikz를 그림으로 바꾸려다 실패함 */
  broken: z.literal(true).optional(),
}).strict()
export const FigureProject = z.object({ id: z.string(), title: z.string() }).strict()
/** GET /figures */
export const FigureList = z.object({ library: z.string().nullable(), projects: z.array(FigureProject), figures: z.array(FigureRow) }).strict()
/** GET /figures/brief (그림 첫 화면). unclassified는 분류 나무가 있을 때만 */
export const FigureBrief = z.object({
  total: z.number(),
  projects: z.array(FigureProject),
  recent: z.array(FigureRow),
  check: z.object({ broken: z.number() }).strict(),
  stats: z.object({ tikz: z.number(), svg: z.number(), photo: z.number(), pdf: z.number(), unused: z.number(), unclassified: z.number().optional() }).strict(),
  store: z.object({ library: z.number(), projects: z.number(), inProjects: z.number() }).strict(),
}).strict()
/** 공용 그림을 가져온 곳 (figures.yaml의 from, 12/9): 프로젝트 · 작업물 · 가져온 판 */
export const FigureFrom = z.object({ project: z.string(), output: z.string(), v: z.number() }).strict()
/**
 * 그림 형식인 프로젝트 작업물 하나 (12/9 사용자 결정 「라이브러리 › 작업물 › 프로젝트별」): 라이브러리 화면이 그 프로젝트 줄에 보인다.
 * 상태(기다림 · 확인함)는 싣지 않는다: 상태는 프로젝트 화면의 것이다
 */
export const FigureOutput = z.object({
  /** 프로젝트 id · 이름 */
  rid: z.string(),
  project: z.string(),
  /** 작업물 폴더 이름 */
  id: z.string(),
  /** 지금 판의 파일 이름 · 확장자(점 없이, 소문자) · 그림 종류 */
  file: z.string(),
  ext: z.string(),
  kind: z.enum(FIGURE_KINDS),
  description: z.string().optional(),
  /** 지금 판 */
  v: z.number(),
  size: z.number(),
  updated: z.string(),
  /** 미리보기 (작업물 계약과 같은 값, 파일은 작업물의 file 주소) */
  preview: z.enum(OUTPUT_PREVIEWS),
  text: z.string().optional(),
  /** 공용 그림으로 가져옴: 그 그림 id와 가져온 판 */
  pulled: z.object({ id: z.string(), v: z.number() }).strict().optional(),
  /** 가져온 판보다 새 판이 있음 */
  newer: z.literal(true).optional(),
}).strict()
/** GET /figures/outputs[?rid=] */
export const FigureOutputList = z.object({ outputs: z.array(FigureOutput) }).strict()
/** PUT /figures/upload · POST /figures/import */
export const FigureAdded = z.object({ id: z.string() }).strict()
/** GET /figures/source?id=: 그림 원본 글과 그 hash (tikz · svg, 앱 안 편집기가 연다, 명세 92) */
export const FigureSourceText = z.object({ text: z.string(), hash: z.string() }).strict()
/** PATCH /figures/meta · POST /figures/open · DELETE /figures */
export const FigureOk = z.object({ ok: z.literal(true) }).strict()

// ---------- 요청 ----------
// 있는 그림인지, 이름에 쓸 수 없는 글자는 서버 figures.ts가 본다. 빈 글은 그 칸을 지운다.

export const FigureMetaBody = z.object({ id: z.string(), name: z.string().optional(), description: z.string().optional() })
/** DELETE /figures: 공용 그림 삭제 (사용자만, 쓰는 노트가 있으면 거절). baseHash = 목록 행의 subjectsHash (figures.yaml hash) */
export const FigureDeleteBody = z.object({ id: z.string(), baseHash: z.string() })
/** PUT /figures/source: 그림 원본(tikz · svg)을 앱에서 고친다 (사용자만, 명세 92). baseHash = 읽을 때의 원본 글 hash */
export const FigureSourceBody = z.object({ id: z.string(), baseHash: z.string(), text: z.string() })
/** POST /figures/preview: 저장하기 전의 tikz 글을 그린다 (사용자만, 명세 92 PR 4). 답은 작업물 그리기와 같은 OutputDrawing */
export const FigurePreviewBody = z.object({ text: z.string().max(1024 * 1024) })
/** reveal: Finder에서 보기 (없으면 맥 기본 앱으로 연다) */
export const FigureOpenBody = z.object({ id: z.string(), reveal: z.boolean().optional() })

/**
 * POST /figures/import: 프로젝트 작업물의 지금 판을 공용 그림(라이브러리 figures/)으로 가져온다 (12/9).
 * file = 공용 그림의 파일 이름 (없으면 작업물의 파일 이름, 확장자는 같아야). replace = 이 작업물에서 가져온 그림을 새 판으로 바꾼다
 */
export const FigureImportBody = z.object({
  rid: z.string(),
  output: z.string(),
  file: z.string().max(120).optional(),
  name: z.string().max(200),
  description: z.string().max(1000).optional(),
  replace: z.boolean().optional(),
})

export type FigureKind = (typeof FIGURE_KINDS)[number]
export type FigureUse = z.infer<typeof FigureUse>
export type FigureRow = z.infer<typeof FigureRow>
export type FigureProject = z.infer<typeof FigureProject>
export type FigureList = z.infer<typeof FigureList>
export type FigureBrief = z.infer<typeof FigureBrief>
export type FigureAdded = z.infer<typeof FigureAdded>
export type FigureOk = z.infer<typeof FigureOk>
export type FigureFrom = z.infer<typeof FigureFrom>
export type FigureOutput = z.infer<typeof FigureOutput>
export type FigureOutputList = z.infer<typeof FigureOutputList>
export type FigureImportBody = z.input<typeof FigureImportBody>
export type FigureMetaBody = z.input<typeof FigureMetaBody>
export type FigureOpenBody = z.input<typeof FigureOpenBody>
export type FigureDeleteBody = z.input<typeof FigureDeleteBody>
export type FigureSourceBody = z.input<typeof FigureSourceBody>
export type FigureSourceText = z.infer<typeof FigureSourceText>
