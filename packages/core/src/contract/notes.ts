/**
 * 주제와 노트 API의 계약 (10/5 "주제와 노트": 노트 한 목록 · 노트 머리말 · 링크 · 주제 카드, 서버 routes/notes.ts · topics.ts · 화면 api/notes.ts).
 * 주제 하나의 모양(Topic)은 research.ts에 있다. 파일 형식은 docs/repo-format.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'
import type { BlockStatus as CoreBlockStatus } from '../block-header.js'
import { CheckState } from './concepts.js'
import { Topic, TOPIC_COLORS } from './research.js'

/** 노트 폴더에 두고 노트가 부를 수 있는 그림 파일 (그림 · PDF). 서버가 이것만 내주고(manuscript.ts noteAsset), 화면이 이것만 노트 폴더의 그림으로 읽는다 */
export const NOTE_ASSET = /\.(png|jpe?g|gif|svg|webp|pdf)$/i
/** 노트 성격 하나 (없으면 미분류). design(설계)은 업무 프로젝트에만 고르게 한다 */
export const NOTE_CATEGORIES = ['proof', 'calc', 'theory', 'check', 'summary', 'explore', 'design'] as const
export const NoteCategory = z.enum(NOTE_CATEGORIES)
/** 색 점 값 (노트 상태 이름, @rw/core BLOCK_STATUSES) */
export const BlockStatus = z.enum(['in-progress', 'blocked', 'stopped', 'solved']) satisfies z.ZodType<CoreBlockStatus>

// ---------- 응답 ----------

/** 노트 한 줄: 연구노트(note) · 계산 노트(calc) */
export const NoteRow = z.object({
  /** 노트 폴더 이름. 고칠 때는 file로 가리킨다 */
  id: z.string(),
  type: z.enum(['note', 'calc']),
  /** 본문 파일 (저장소 기준). 머리말을 고칠 때 이것으로 가리킨다 */
  file: z.string(),
  /** 연구노트·계산 노트를 원고 API로 열 때의 key */
  ms: z.string().optional(),
  format: z.enum(['md', 'tex']),
  title: z.string(),
  status: BlockStatus,
  /** 다시 열 조건 (멈춘 노트) */
  resume: z.string().optional(),
  kind: NoteCategory.optional(),
  /** kind를 적지 않아 폴더에서 정한 값 (calc/ → 계산) */
  kindAuto: z.literal(true).optional(),
  description: z.string().optional(),
  /** 적은 설명이 없어 본문 첫 문단에서 뽑은 설명 */
  descriptionAuto: z.literal(true).optional(),
  /** 주제 id, 첫째 = 주 주제. 비면 "노트들" */
  topics: z.array(z.string()),
  /** 나온 작업의 id (note.yaml task, 명세 156). 이것이 있고 주제가 없으면 작업 노트다 (note-task.ts isTaskNote). 그 작업 파일이 없으면 없음 */
  task: z.string().optional(),
  /** 작업에 딸린 노트를 이 컴퓨터에서 만든 때 (폴더가 생긴 때, ms) */
  madeAt: z.number().optional(),
  /** 보고 노트(작업에 딸린 「요약」)가 링크한 같은 작업의 노트 파일, 처음 나온 순서. 읽을 때마다 본문에서 센다 (명세 156 C21) */
  reads: z.array(z.string()).optional(),
  star: z.boolean(),
  /** 고치기 잠금 (note.yaml locked: true, 명세 70): 앱과 에이전트가 본문을 고치지 않는다 */
  locked: z.literal(true).optional(),
  /** 사용자의 확인 (note.yaml checked, 명세 156): ok = 정본(✓), changed = 확인 뒤 본문이 바뀜. 확인 전이거나 LaTeX 노트면 없음 */
  review: CheckState.exclude(['none']).optional(),
  /** 확인한 날 (YYYY-MM-DD) */
  reviewedAt: z.string().optional(),
  mtime: z.number(),
  /** 머리말 파일의 해시 (고칠 때 baseHash) */
  hash: z.string(),
}).strict()
/** GET /researches/:rid/notes: 최근 고친 것부터 */
export const NoteList = z.object({ notes: z.array(NoteRow) }).strict()
/** PATCH /researches/:rid/notes/head: 고친 뒤의 줄 */
export const NoteOne = z.object({ note: NoteRow }).strict()

/** checked · unfinished: 확인 상태와 미완성 (색인에 있는 노트만) */
const conceptRef = z.object({ id: z.string(), title: z.string(), checked: CheckState.optional(), unfinished: z.literal(true).optional() }).strict()
const linkedNote = NoteRow.pick({ id: true, type: true, file: true, title: true, status: true, mtime: true })
/** 다른 프로젝트의 것이면 그 프로젝트 */
const project = z.object({ rid: z.string(), title: z.string() }).strict().optional()
/** GET /researches/:rid/notes/links */
export const NoteLinks = z.object({
  /** 쓰는 개념노트: 본문에 처음 나온 순서, 그 뒤에 머리말 concepts: */
  concepts: z.array(conceptRef),
  /** 본문이 가리키는 개념노트만 ([[이름]] · 끼워 넣기 · 앱 주소) */
  bodyConcepts: z.array(conceptRef),
  /** 본문이 가리키는 노트 ([[이름]] · 끼워 넣기 · 상대 경로 · 앱 주소). 앱 주소면 다른 프로젝트의 노트도 */
  notes: z.array(linkedNote.extend({ project }).strict()),
  /** 본문이 가리키는 작업 (상대 경로 · 앱 주소) */
  tasks: z.array(z.object({ id: z.string(), title: z.string(), project }).strict()),
  /** 찾지 못한 [[이름]] */
  missing: z.array(z.string()),
  /** 이 노트를 같은 방법으로 가리키는 이 프로젝트의 노트: 최근 고친 순 */
  citedBy: z.array(linkedNote.strict()),
}).strict()
/**
 * GET /researches/:rid/notes/leans: 「확인함」인 노트 가운데, 본문이 링크한 글(노트 · 개념노트)의 본문이 확인한 뒤에 바뀐 것 (명세 156 C23 · C30).
 * 바뀐 글은 최근 고친 것부터. 확인할 때 note.yaml checked.leans에 적은 해시와 견주고, 해시가 없는 글은 버전 기록에서 읽는다
 */
export const NoteLeans = z.object({ leans: z.array(z.object({
  file: z.string(),
  changed: z.array(z.discriminatedUnion('kind', [
    linkedNote.extend({ kind: z.literal('note'), project }).strict(),
    z.object({ kind: z.literal('concept'), id: z.string(), title: z.string() }).strict(),
  ])),
}).strict()) }).strict()
/** POST /researches/:rid/notes/reveal */
export const NoteOk = z.object({ ok: z.literal(true) }).strict()

const statsShape = {
  notes: z.number(),
  byStatus: z.object({ 'in-progress': z.number(), blocked: z.number(), stopped: z.number(), solved: z.number() }).strict(),
  /** 노트들이 가진 성격 (null = 미분류), 많은 것부터 */
  kinds: z.array(z.object({ kind: NoteCategory.nullable(), count: z.number() }).strict()),
  /** 노트를 마지막으로 고친 때 (ms). 노트가 없으면 없음 */
  updated: z.number().optional(),
}
/** 주제 하나(또는 주제 없는 노트 묶음)의 노트 수 · 성격 · 최근 시각 */
export const TopicStats = z.object(statsShape).strict()
/** GET /researches/:rid/topics/overview. loose = 주제가 없는 노트 묶음("노트들"), hash = research.yaml (고칠 때 baseHash) */
export const TopicsOverview = z.object({ topics: z.array(Topic.extend(statsShape).strict()), loose: TopicStats, hash: z.string() }).strict()
/** POST · PATCH 주제, 그림 올리기 */
export const TopicSaved = z.object({ topic: Topic, hash: z.string() }).strict()
/** DELETE 주제: 남은 주제와 머리말에서 그 주제를 뺀 노트 수 */
export const TopicDeleted = z.object({ topics: z.array(Topic), notes: z.number(), hash: z.string() }).strict()

// ---------- 요청 ----------
// 이름 길이 · 있는 주제인지 · 그림 경로 · baseHash가 지금 것과 같은지는 서버 noteList.ts · topics.ts가 본다.

/** 노트 머리말에서 고칠 칸만. kind · description이 null이면 지운다 */
export const NoteHeadPatch = z.object({
  title: z.string().optional(),
  topics: z.array(z.string()).nullable().optional(),
  /** 작업에서 떼기만 한다 (「주제 없는 노트」로 끌어 놓을 때). 작업에 딸리게 하는 것은 「옮기기…」의 일이다 */
  task: z.null().optional(),
  kind: z.union([NoteCategory, z.literal('')]).nullable().optional(),
  description: z.string().nullable().optional(),
  star: z.boolean().optional(),
})
/** 고칠 수 없는 키는 서버가 이름을 들어 거절하므로 지우지 않고 넘긴다 */
export const NoteHeadBody = z.object({ file: z.string(), patch: NoteHeadPatch.passthrough(), baseHash: z.string().optional() })
export const NoteRevealBody = z.object({ file: z.string() })

/** 주제 카드 미리보기에서 고칠 칸만. 빈 글·null이면 지운다, color 'default'는 기본색 */
export const TopicPreviewPatch = z.object({
  text: z.string().nullable().optional(),
  image: z.string().nullable().optional(),
  color: z.union([z.enum(TOPIC_COLORS), z.literal('default'), z.literal('')]).nullable().optional(),
})
const topicFields = {
  description: z.string().nullable().optional(),
  preview: TopicPreviewPatch.nullable().optional(),
  /** 읽을 때 받은 research.yaml hash (없으면 서버가 거절한다) */
  baseHash: z.string().optional(),
}
export const NewTopicBody = z.object({ title: z.string(), ...topicFields })
/** 주제 목록 통째로 바꾸기 (예전 화면). 목록 안 모양은 서버 saveTopics가 검사한다 */
export const TopicsPutBody = z.object({ baseHash: z.string(), topics: z.array(z.unknown()) })
export const TopicPatchBody = z.object({ title: z.string().optional(), star: z.boolean().optional(), done: z.boolean().optional(), ...topicFields })

export type NoteCategory = z.infer<typeof NoteCategory>
export type BlockStatus = z.infer<typeof BlockStatus>
export type NoteRow = z.infer<typeof NoteRow>
export type NoteList = z.infer<typeof NoteList>
export type NoteOne = z.infer<typeof NoteOne>
export type NoteLinks = z.infer<typeof NoteLinks>
export type NoteLeans = z.infer<typeof NoteLeans>
export type NoteOk = z.infer<typeof NoteOk>
export type TopicStats = z.infer<typeof TopicStats>
export type TopicsOverview = z.infer<typeof TopicsOverview>
export type TopicSaved = z.infer<typeof TopicSaved>
export type TopicDeleted = z.infer<typeof TopicDeleted>
export type NoteHeadPatch = z.input<typeof NoteHeadPatch>
export type NoteHeadBody = z.input<typeof NoteHeadBody>
export type NoteRevealBody = z.input<typeof NoteRevealBody>
export type TopicPreviewPatch = z.input<typeof TopicPreviewPatch>
export type NewTopicBody = z.input<typeof NewTopicBody>
export type TopicPatchBody = z.input<typeof TopicPatchBody>
