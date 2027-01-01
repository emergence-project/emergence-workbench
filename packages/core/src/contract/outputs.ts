/**
 * 작업물 API의 계약 (12/2 사용자 결정 「작업물 · Outputs」, 서버 routes/outputs.ts · 화면 api/outputs.ts).
 * 작업물 = 노트와 원고를 뺀, 여기서 만든 파일(계산 결과 · 데이터 · 그림 · 보고서 · 시안). 폴더는 workbench/outputs/<날짜>-<이름>/.
 * 파일 형식은 docs/repo-format.md §17, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'

/** 종류: 그림 · 데이터 · 보고서 · 시안 · 그 밖의 파일 (output.yaml에 없으면 확장자로 정한다) */
export const OUTPUT_KINDS = ['figure', 'data', 'report', 'mockup', 'other'] as const
/** 갈래: 사람이 보는 파일 · 다시 계산에 쓰는 데이터 (12/9 사용자 결정, 확장자로 정한다) */
export const OUTPUT_GROUPS = ['file', 'data'] as const
/** 파일에 적는 상태. 「쓰임」은 적지 않고 근거에서 계산한다 */
export const OUTPUT_STORED = ['waiting', 'checked', 'archived'] as const
/** 화면에 보이는 상태: 근거로 쓰이면 쓰임 */
export const OUTPUT_STATES = ['waiting', 'checked', 'used', 'archived'] as const
/** 미리보기 모양: 그림 · 글 · 표 · 화면(html) · 없음 */
export const OUTPUT_PREVIEWS = ['image', 'text', 'table', 'html', 'none'] as const

/** 판 하나 (1부터). by = 'me'(사용자) 또는 건넨 대화 id(대화 밖 에이전트는 그 이름) */
export const OutputVersion = z.object({
  n: z.number(),
  at: z.string(),
  by: z.string(),
  /** 건넨 대화의 이름 (건넬 때 적어 둔 것) */
  title: z.string().optional(),
  /** 건넨 에이전트 (claude-code · codex …) */
  agent: z.string().optional(),
  note: z.string().optional(),
  size: z.number(),
  /** 이 판의 파일이 이 컴퓨터에 남아 있다 (10MB가 넘는 파일의 지금 판은 사본을 두지 않는다) */
  kept: z.boolean(),
}).strict()

/** 가리키는 곳 하나: 노트(본문에 경로) · 흐름의 시도(files) · 라이브러리 그림(figures.yaml from) · 작업(outputs · 실행 기록의 out). 작업은 근거로 세지 않는다 (output-uses.ts) */
export const OutputUse = z.object({
  kind: z.enum(['note', 'concept', 'attempt', 'figure', 'task']),
  label: z.string(),
  /** 노트: 본문 파일 · 개념노트: 개념 id · 시도: <흐름>/<글자> · 그림: 그림 id · 작업: 작업 id */
  ref: z.string(),
  /** 작업만: 그 작업이 어디까지 왔나 */
  task: z.enum(['open', 'done', 'closed']).optional(),
  /** 노트가 이 작업물과 다른 프로젝트에 있을 때 그 프로젝트 (공용 그림을 거친 쓰임만) */
  rid: z.string().optional(),
  /** 이 작업물을 가져온 공용 그림을 ![[이름]]으로 넣은 노트 · 개념노트: 그 공용 그림 (명세 51 B) */
  via: z.object({ id: z.string(), name: z.string() }).strict().optional(),
  /** 노트만: 사용자가 아직 보지 않은 새 판이 오기 전부터 쓰던 노트라, 그 판으로 함께 바뀌었다 (명세 114) */
  changed: z.literal(true).optional(),
}).strict()

export const OutputRow = z.object({
  /** 폴더 이름 <YYYY-MM-DD>-<이름> */
  id: z.string(),
  /** 저장소 기준 폴더 (끝에 /) */
  folder: z.string(),
  /** 지금 판의 파일 이름 */
  name: z.string(),
  description: z.string().optional(),
  /** 옛 종류 (output.yaml · output_add의 kind, 화면은 쓰지 않는다) */
  kind: z.enum(OUTPUT_KINDS),
  /** 갈래: 확장자로 정한다 */
  group: z.enum(OUTPUT_GROUPS),
  /** 확장자 (점 없이, 소문자) */
  ext: z.string(),
  state: z.enum(OUTPUT_STATES),
  stored: z.enum(OUTPUT_STORED),
  /** 지금 판의 크기 · 모든 판의 크기 */
  size: z.number(),
  total: z.number(),
  /** 10MB가 넘어 git에 올리지 않음 (이 컴퓨터에만 있음) */
  outsideGit: z.boolean(),
  /** 지금 판의 파일이 없음 (폴더에서 지우거나 이름을 바꿈) */
  missing: z.literal(true).optional(),
  /** 판 (오래된 것부터) */
  versions: z.array(OutputVersion),
  uses: z.array(OutputUse),
  created: z.string(),
  /** 마지막 판의 시각 */
  updated: z.string(),
  archived: z.string().optional(),
  /** 처음 건넨 대화 */
  chat: z.string().optional(),
  preview: z.enum(OUTPUT_PREVIEWS),
  /** 글 · 표 미리보기의 앞부분 */
  text: z.string().optional(),
  /** 글마다 주소가 있는 HTML 슬라이드: 작업물 탭에서 글을 보던 자리에서 고친다 (12/27) */
  slides: z.literal(true).optional(),
  /** 그 밖의 고칠 수 있는 HTML: 고칠 글은 앱이 찾는다 (명세 169). slides = 막대의 「수정」, mockup = 댓글이 기본이고 ⋯의 「직접 수정」 */
  page: z.enum(['slides', 'mockup']).optional(),
  /** tex(beamer) 슬라이드: 「수정」이 HTML 판을 에이전트에게 부탁한다 (명세 169) */
  beamer: z.literal(true).optional(),
  /** output.yaml의 hash (고칠 때 baseHash로) */
  hash: z.string(),
}).strict()

/** GET /researches/:rid/outputs */
export const OutputList = z.object({
  outputs: z.array(OutputRow),
  /** 모든 작업물의 모든 판 크기 */
  size: z.number(),
  /** 정리해도 될 것: 보관한 지 TIDY_DAYS일이 넘고 근거로 쓰이지 않음 (알림만, 앱은 지우지 않는다) */
  tidy: z.object({ ids: z.array(z.string()), size: z.number(), days: z.number() }).strict(),
  /** 읽지 못한 폴더 */
  diagnostics: z.array(z.object({ id: z.string(), error: z.string() }).strict()).optional(),
}).strict()
/**
 * GET /outputs/inbox: 에이전트 › 작업물 받은편지함 (12/8, 12/2 시안 F 안 A).
 * 모든 프로젝트에서 기다림인 작업물(최근 판부터)과, 작업물이 있는 프로젝트마다의 수 · 크기 (관리는 그 프로젝트의 자료 › 작업물)
 */
export const OutputInbox = z.object({
  waiting: z.array(z.object({ rid: z.string(), output: OutputRow }).strict()),
  places: z.array(z.object({
    rid: z.string(),
    title: z.string(),
    /** 기다림 수 · 모든 작업물 수 · 모든 판 크기 */
    waiting: z.number(),
    count: z.number(),
    size: z.number(),
  }).strict()),
}).strict()
/** 고치기 · 건네기의 답 */
export const OutputOne = z.object({ output: OutputRow }).strict()
export const OutputOk = z.object({ ok: z.literal(true) }).strict()

// ---------- 요청 ----------

/** PATCH /researches/:rid/outputs/:oid: 상태(사용자만) · 설명 */
export const OutputPatchBody = z.object({
  baseHash: z.string(),
  state: z.enum(OUTPUT_STORED).optional(),
  description: z.string().max(500).optional(),
  /** 파일 이름 바꾸기 (12/28): 사용자가 앱에서 만든 작업물만. 확장자는 그대로여야 한다 */
  name: z.string().max(120).optional(),
})
/** POST /researches/:rid/outputs/slides (사용자만, 12/28): 새 HTML 슬라이드. from = 사본을 만들 슬라이드 작업물 */
export const OutputSlidesBody = z.object({ from: z.string().max(80).optional() })
/** 앱 안 편집기로 고치는 글 작업물의 확장자 (명세 92). html은 화면이 슬라이드(OutputRow.slides)일 때만 고친다 (12/27) */
export const OUTPUT_TEXT_EDIT = ['md', 'txt', 'tex', 'tikz', 'svg', 'csv', 'tsv', 'html', 'htm'] as const
/** PUT /researches/:rid/outputs/:oid/text: 지금 판을 앱에서 고쳐 「나」의 새 판으로 (사용자만, 명세 92) */
export const OutputTextBody = z.object({ baseHash: z.string(), text: z.string(), /** 이 판의 한 줄 (끌어 고친 것을 적는다, 명세 122) */ note: z.string().max(200).optional() })
/** POST /researches/:rid/outputs/:oid/drawing: tikz 작업물을 그린다. text = 저장하기 전의 글 (사용자만), v = 앞 판 */
export const OutputDrawBody = z.object({ v: z.number().int().positive().optional(), text: z.string().max(1024 * 1024).optional() })
/** 그림(PDF 한 쪽)과 끌 수 있는 자리. left · top은 그림 폭 · 높이의 몫, unit은 x · y가 1 늘 때 옮겨 가는 만큼 [x의 left, x의 top, y의 left, y의 top] */
export const OutputDrawing = z.object({
  pdf: z.string(),
  points: z.array(z.object({ name: z.string(), left: z.number(), top: z.number(), unit: z.tuple([z.number(), z.number(), z.number(), z.number()]) })),
}).strict()
/** DELETE /researches/:rid/outputs/:oid (사용자만, 근거로 쓰이면 거절) */
export const OutputDeleteBody = z.object({ baseHash: z.string() })
/** POST /researches/:rid/outputs/:oid/open: 판 하나를 이 컴퓨터의 기본 앱으로 (없으면 지금 판) */
/** print = 슬라이드를 PDF로 내보내기: 기본 브라우저에서 인쇄 창까지 연다 (맥 앱 창은 스스로 인쇄하지 못한다, 명세 169) */
export const OutputOpenBody = z.object({ v: z.number().int().positive().optional(), print: z.literal(true).optional() })
/**
 * POST /researches/:rid/outputs: 대화가 만든 파일을 작업물로 건넨다 (MCP output_add).
 * path = 저장소 안 또는 임시 폴더의 파일. 같은 대화가 같은 이름을 다시 건네면 새 판이 된다
 */
export const OutputAddBody = z.object({
  path: z.string().min(1),
  /** 작업물의 파일 이름 (없으면 원래 이름) */
  name: z.string().max(120).optional(),
  /** 새 판을 붙일 작업물 (폴더 이름): 사용자가 앱에서 만든 것이나 이 대화가 건넨 것. 파일 이름은 그 작업물의 것을 쓴다 (12/28) */
  output: z.string().max(80).optional(),
  description: z.string().max(500).optional(),
  kind: z.enum(OUTPUT_KINDS).optional(),
  /** 이 판의 한 줄 */
  note: z.string().max(200).optional(),
  /** 공부 주제(_study:<주제>)에 건넬 때 이을 장의 차례 (1부터, 2027-01-01) */
  chapter: z.number().int().min(1).optional(),
  /** 건네는 대화 id와 이름 (MCP 입구가 채운다) */
  chat: z.string().max(80).optional(),
  chatTitle: z.string().max(200).optional(),
})

export type OutputKind = (typeof OUTPUT_KINDS)[number]
export type OutputGroup = (typeof OUTPUT_GROUPS)[number]
export type OutputStored = (typeof OUTPUT_STORED)[number]
export type OutputState = (typeof OUTPUT_STATES)[number]
export type OutputPreview = (typeof OUTPUT_PREVIEWS)[number]
export type OutputVersion = z.infer<typeof OutputVersion>
export type OutputUse = z.infer<typeof OutputUse>
export type OutputRow = z.infer<typeof OutputRow>
export type OutputList = z.infer<typeof OutputList>
export type OutputInbox = z.infer<typeof OutputInbox>
export type OutputOne = z.infer<typeof OutputOne>
export type OutputOk = z.infer<typeof OutputOk>
export type OutputPatchBody = z.input<typeof OutputPatchBody>
export type OutputSlidesBody = z.input<typeof OutputSlidesBody>
export type OutputTextBody = z.input<typeof OutputTextBody>
export type OutputDrawBody = z.input<typeof OutputDrawBody>
export type OutputDrawing = z.infer<typeof OutputDrawing>
export type OutputDeleteBody = z.input<typeof OutputDeleteBody>
export type OutputOpenBody = z.input<typeof OutputOpenBody>
export type OutputAddBody = z.input<typeof OutputAddBody>
