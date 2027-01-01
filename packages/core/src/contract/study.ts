/**
 * 공부 주제 API의 계약 (라이브러리 study/<id>.yaml, 서버 routes/study.ts · 화면 api/study.ts).
 * 파일 형식은 docs/repo-format.md §10.6, 여기는 앱 서버와 화면 사이의 모양이다. (11/10 사용자 결정 "공부는 지식 라이브러리에", 안 A)
 */
import { z } from 'zod'
import { CheckState } from './concepts.js'
import { STUDY_ABOUT, STUDY_KINDS, STUDY_STATES } from '../study.js'

export { STUDY_KINDS, STUDY_STATES }
export const StudyKind = z.enum(STUDY_KINDS)
export const StudyState = z.enum(STUDY_STATES)

/** 끝낼 날과 그날의 이름 (시험일 등) */
export const StudyDue = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: z.string().optional() }).strict()
/** 주제 설명 (명세 181): 칸마다 여러 줄. 적은 칸만 있다 */
export const StudyAbout = z.partialRecord(z.enum(STUDY_ABOUT), z.array(z.string()))

/** 공부 현황이 읽는 장 하나 (12/29): 책마다 따로 받지 않게 목록에 함께 싣는다 */
export const StudyPart = z.object({
  title: z.string(),
  state: StudyState,
  /** 공부한 날(YYYY-MM-DD, 오래된 것부터). 상태를 바꾸거나 체크한 날을 앱이 적는다 */
  days: z.array(z.string()),
  /** 첫 학습 목표 */
  goal: z.string().optional(),
  /** 이은 노트 수 */
  notes: z.number(),
  /** 체크하지 않은 할 일 */
  todo: z.array(z.string()),
  /** 아직 없는 개념노트 */
  missing: z.array(z.object({ id: z.string(), title: z.string() }).strict()),
}).strict()
/** 사이드바 · 목록의 주제 하나 */
export const StudyBookRow = z.object({
  id: z.string(),
  title: z.string(),
  kind: StudyKind,
  /** 한 줄 설명 */
  summary: z.string().optional(),
  due: StudyDue.optional(),
  chapters: z.number(),
  /** 상태가 끝인 장 수 */
  done: z.number(),
  parts: z.array(StudyPart),
  /** 딸린 장이 없는 할 일 가운데 체크하지 않은 것 */
  todo: z.array(z.string()),
  /** 장에 적힌 노트 가운데 공부 노트로 다듬는 중인 수 (명세 175). 없으면 칸이 없다 */
  polishing: z.number().optional(),
  /** 보관한 주제 (12/31). 아니면 칸이 없다 */
  archived: z.literal(true).optional(),
  /** 마지막으로 문제를 풀거나 노트를 복습한 날 (명세 181 PR 4) */
  reviewed: z.string().optional(),
}).strict()
export const StudyBooks = z.object({ enabled: z.boolean(), books: z.array(StudyBookRow) }).strict()

/** 장에 이은 개념노트 (없는 id면 missing = 아직 만들지 않은 노트). done: 이 장에서 정리함 (11/11 체크리스트) */
export const StudyConcept = z.object({ id: z.string(), title: z.string(), checked: CheckState, missing: z.boolean(), done: z.boolean(),
  /** 제목 · 틀뿐인 노트 (지식 점검의 「비어 있음」과 같은 판정). 아니면 칸이 없다 */
  empty: z.literal(true).optional(),
  /** 공부 노트로 다듬는 중 (명세 175). 개념노트로 옮기면 칸이 없다 */
  studying: z.literal(true).optional(),
  /** 이 개념노트를 고치는 중인 사본(공부 노트)의 id (명세 175). 반영하면 칸이 없다 */
  copy: z.string().optional() }).strict()
/** 읽을 것 하나: 문헌(references.bib 키 + 쪽 · 절) 또는 글과 주소. label은 화면에 보일 짧은 이름(저자 연도), 키가 bib에 없거나 주소의 노트를 찾지 못하면 missing */
export const StudyRead = z.object({
  key: z.string().optional(),
  at: z.string().optional(),
  text: z.string().optional(),
  url: z.string().optional(),
  done: z.boolean(),
  label: z.string(),
  title: z.string().optional(),
  missing: z.boolean(),
}).strict()
export const StudyTodo = z.object({ text: z.string(), done: z.boolean() }).strict()
/** 참고 자료 하나 (명세 181): 라이브러리의 문헌 키, 또는 글과 주소. use는 쓰임(주교재 · 문제 …) */
export const StudyRef = z.object({ key: z.string().optional(), text: z.string().optional(), url: z.string().optional(), use: z.string().optional(), label: z.string(), title: z.string().optional(), missing: z.boolean() }).strict()
/** 장(회차) 하나: 학습 목표, 체크리스트 셋(읽을 것 · 개념노트 · 할 일). 11/11 사용자 결정 "회차별 계획". group은 장을 묶는 과목 (명세 181) */
export const StudyChapter = z.object({ title: z.string(), group: z.string().optional(), state: StudyState, days: z.array(z.string()), goals: z.array(z.string()), read: z.array(StudyRead), concepts: z.array(StudyConcept), do: z.array(StudyTodo) }).strict()
/** GET /study/:id */
export const StudyBook = z.object({
  id: z.string(),
  title: z.string(),
  kind: StudyKind,
  summary: z.string().optional(),
  due: StudyDue.optional(),
  /** 이 주제가 시작된 프로젝트 id */
  from: z.string().optional(),
  about: StudyAbout,
  /** 참고 자료. 옛 파일의 출처(source)는 맨 앞의 주교재로 보인다 */
  refs: z.array(StudyRef),
  /** 딸린 장이 없는 읽을 것 · 할 일 */
  read: z.array(StudyRead),
  do: z.array(StudyTodo),
  chapters: z.array(StudyChapter),
  archived: z.literal(true).optional(),
  /** 이 주제의 공부 노트인데 어느 장에도 적히지 않은 것 (명세 175) */
  loose: z.array(z.object({ id: z.string(), title: z.string() }).strict()).optional(),
  hash: z.string(),
}).strict()

// ---------- 요청 ----------

const readIn = z.object({ key: z.string().optional(), at: z.string().optional(), text: z.string().optional(), url: z.string().optional(), done: z.boolean().optional() }).strict()
const conceptIn = z.union([z.string(), z.object({ id: z.string(), done: z.boolean().optional() }).strict()])
const todoIn = z.union([z.string(), z.object({ text: z.string(), done: z.boolean().optional() }).strict()])
const refIn = z.object({ key: z.string().optional(), text: z.string().optional(), url: z.string().optional(), use: z.string().optional() }).strict()
/** was: 고치기 전의 차례(0부터). 있으면 그 장의 공부한 날과 앱이 모르는 칸을 이어받는다 */
const chapterIn = z.object({ title: z.string(), group: z.string().optional(), state: StudyState, goals: z.array(z.string()).optional(), read: z.array(readIn).optional(), concepts: z.array(conceptIn), do: z.array(todoIn).optional(), was: z.number().int().min(0).optional() }).strict()
/** 체크리스트 칸 셋 */
export const STUDY_LISTS = ['read', 'concepts', 'do'] as const
/** POST /study: 새 주제. 장은 제목 하나, 또는 제목과 과목 · 읽을 것(노트나 작업물로 「모음」을 시작할 때, 명세 175) */
export const NewStudyBookBody = z.object({ title: z.string(), kind: StudyKind.optional(), summary: z.string().optional(), due: StudyDue.optional(), source: z.string().optional(), chapters: z.array(z.union([z.string(), z.object({ title: z.string(), group: z.string().optional(), read: z.array(readIn).optional() }).strict()])) })
/** PUT /study/:id: 보낸 칸만 고친다 (명세 181). 빈 글 · null · 빈 목록은 그 칸을 지운다 */
export const SaveStudyBookBody = z.object({
  title: z.string().optional(), kind: StudyKind.optional(), summary: z.string().optional(), due: StudyDue.nullable().optional(), about: StudyAbout.optional(),
  refs: z.array(refIn).optional(), read: z.array(readIn).optional(), do: z.array(todoIn).optional(), chapters: z.array(chapterIn).optional(),
  baseHash: z.string().min(1, 'baseHash (the hash received when reading) is required'),
}).strict()
/** POST /study/:id/note: 장의 목록에 적어 둔 노트를 공부 노트로 만든다 (명세 175). concept = 목록에 적힌 id */
export const NewStudyNoteBody = z.object({ concept: z.string().min(1) }).strict()
/** POST /study-copy/seen: 사본을 만든 뒤 바뀐 개념노트의 글을 봤다. hash = 창이 보인 그 글의 해시 (명세 175) */
export const StudyCopySeenBody = z.object({ doc: z.string().min(1), hash: z.string().min(1) }).strict()
export type StudyCopySeenBody = z.infer<typeof StudyCopySeenBody>
export const StudyCreated = z.object({ id: z.string() }).strict()
/** POST /study/:id/check: 체크 하나만 바꾼다(파일을 새로 읽어 그 칸만). item은 그 칸의 키 · id · 글로, 그새 줄이 바뀌었으면 409. chapter가 null이면 딸린 장이 없는 항목 */
export const StudyCheckBody = z.object({ chapter: z.number().int().min(0).nullable(), list: z.enum(STUDY_LISTS), index: z.number().int().min(0), item: z.string(), done: z.boolean() }).strict()
/** POST /study/:id/state: 장 하나의 상태만 바꾼다. title은 화면에 보이던 장의 제목으로, 그새 장이 바뀌었으면 409 */
export const StudyStateBody = z.object({ chapter: z.number().int().min(0), title: z.string(), state: StudyState }).strict()
/** POST /study/:id/archive: 보관하거나 꺼낸다 (12/31). 다른 칸은 그대로 */
export const StudyArchiveBody = z.object({ archived: z.boolean() }).strict()

export type StudyArchiveBody = z.infer<typeof StudyArchiveBody>
export type StudyDue = z.infer<typeof StudyDue>
export type StudyAbout = z.infer<typeof StudyAbout>
export type StudyRef = z.infer<typeof StudyRef>
export type StudyStateBody = z.infer<typeof StudyStateBody>
export type StudyKind = z.infer<typeof StudyKind>
export type StudyState = z.infer<typeof StudyState>
export type StudyPart = z.infer<typeof StudyPart>
export type StudyBookRow = z.infer<typeof StudyBookRow>
export type StudyBooks = z.infer<typeof StudyBooks>
export type StudyConcept = z.infer<typeof StudyConcept>
export type StudyChapter = z.infer<typeof StudyChapter>
export type StudyRead = z.infer<typeof StudyRead>
export type StudyTodo = z.infer<typeof StudyTodo>
export type StudyCheckBody = z.infer<typeof StudyCheckBody>
export type StudyBook = z.infer<typeof StudyBook>
export type NewStudyBookBody = z.infer<typeof NewStudyBookBody>
export type SaveStudyBookBody = z.infer<typeof SaveStudyBookBody>
export type NewStudyNoteBody = z.infer<typeof NewStudyNoteBody>
export type StudyCreated = z.infer<typeof StudyCreated>
