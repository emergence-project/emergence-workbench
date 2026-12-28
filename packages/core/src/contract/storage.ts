/**
 * 저장 공간의 계약 (명세 93): 앱이 쌓은 것의 개수와 크기, 정리할 목록 · 정리하기, 앱 휴지통 (서버 routes/storage.ts · 화면 api/storage.ts)
 */
import { z } from 'zod'
import { ArchiveMove } from './comments.js'

/** 서버는 이 차례로 센다: 파일이 많은 묶음을 뒤에 두어, 나머지가 먼저 보이게 */
export const StorageKind = z.enum([
  'latex-build', 'figure-cache', 'library-build', 'template-previews', 'old-index', 'archived-chats', 'output-versions', 'note-trash', 'moved-records', 'broken-edits',
  'app-trash', 'open-chats', 'chat-uploads', 'chat-mockups', 'server-log', 'accounts', 'verification-work', 'agent-packages', 'chat-worktrees',
])
export type StorageKind = z.infer<typeof StorageKind>

/** cache = 앱이 다시 만들 수 있는 것, kept = 다시 만들지 못하는 것, account = 로그인 정보가 있는 계정 폴더: 크기만 세고, 지우기를 만들어도 지울 대상에 넣지 않는다 */
export const StorageGroup = z.enum(['cache', 'kept', 'account'])
export type StorageGroup = z.infer<typeof StorageGroup>
export const STORAGE_KINDS: Record<StorageKind, StorageGroup> = {
  'latex-build': 'cache', 'figure-cache': 'cache', 'library-build': 'cache', 'template-previews': 'cache', 'old-index': 'cache',
  'archived-chats': 'kept', 'output-versions': 'kept', 'note-trash': 'kept', 'moved-records': 'kept', 'broken-edits': 'kept', 'app-trash': 'kept',
  'open-chats': 'kept', 'chat-uploads': 'kept', 'chat-mockups': 'kept', 'server-log': 'kept', accounts: 'account',
  // 작업 폴더에는 올리지 않은 고침이 있을 수 있다
  'verification-work': 'cache', 'agent-packages': 'cache', 'chat-worktrees': 'kept',
}

export const StorageRow = z.object({
  kind: StorageKind,
  group: StorageGroup,
  /** false면 아직 세는 중이라 files와 bytes가 0이다 */
  counted: z.boolean(),
  files: z.number().int(),
  /** 파일 크기의 합. 디스크에서 다른 파일과 함께 쓰는 몫을 빼지 않아, 실제로 차지하는 크기보다 클 수 있다 */
  bytes: z.number().int(),
}).strict()
export type StorageRow = z.infer<typeof StorageRow>

/** GET /storage: 다 세지 못했으면 센 묶음까지 준다. 화면은 모두 counted가 될 때까지 다시 묻는다 */
export const StorageUse = z.object({ rows: z.array(StorageRow) }).strict()
export type StorageUse = z.infer<typeof StorageUse>

// ---------- 정리 (명세 93) ----------

/** 정리하는 방식: delete = 바로 지운다(앱이 다시 만든다), trash = 앱 휴지통에 15일 둔다, archive = 끝낸 기록을 comments/archive/로 옮긴다(지우지 않는다) */
export const TidyWay = z.enum(['delete', 'trash', 'archive'])
export type TidyWay = z.infer<typeof TidyWay>
/**
 * 정리할 수 있는 묶음. 여기 없는 묶음은 크기만 보인다: 열린 대화 · 대화에 올린 파일 · 남겨 둔 시안 · 대화의 작업 폴더(올리지 않은 고침이 있을 수 있다) ·
 * 계정 폴더(로그인 정보) · 서버 기록 파일(도는 서버가 늘 쓰는 중이다)
 */
export const TidyKind = z.enum([
  'latex-build', 'figure-cache', 'library-build', 'template-previews', 'old-index', 'verification-work', 'agent-packages',
  'archived-chats', 'output-versions', 'note-trash', 'moved-records', 'broken-edits',
  'done-records',
])
export type TidyKind = z.infer<typeof TidyKind>
export const TIDY_WAYS: Record<TidyKind, TidyWay> = {
  'latex-build': 'delete', 'figure-cache': 'delete', 'library-build': 'delete', 'template-previews': 'delete', 'old-index': 'delete', 'verification-work': 'delete', 'agent-packages': 'delete',
  'archived-chats': 'trash', 'output-versions': 'trash', 'note-trash': 'trash', 'moved-records': 'trash', 'broken-edits': 'trash',
  'done-records': 'archive',
}

/** 고르는 단위 하나. 쓰는 중인 것 · git에 오른 것은 목록에 없다 */
export const TidyItem = z.object({
  id: z.string(),
  name: z.string(),
  /** 어느 프로젝트의 것인가 (앱 설정 폴더의 것이면 없음) */
  place: z.string().optional(),
  files: z.number().int(),
  bytes: z.number().int(),
  /** done-records만: 보관할 완료 기록의 수 (files와 bytes는 0) */
  records: z.number().int().optional(),
}).strict()
export type TidyItem = z.infer<typeof TidyItem>

/** hash = 이 목록의 지문. 지울 때 baseHash로 보낸다: 그 사이 바뀌었으면 409 */
export const TidyGroup = z.object({ kind: TidyKind, way: TidyWay, items: z.array(TidyItem), hash: z.string() }).strict()
export type TidyGroup = z.infer<typeof TidyGroup>
/** GET /storage/tidy?kind=: 묶음 하나, kind가 없으면 모두 */
export const TidyList = z.object({ groups: z.array(TidyGroup) }).strict()
export type TidyList = z.infer<typeof TidyList>

/** POST /storage/tidy: 화면의 사용자만 부른다 (에이전트는 403) */
export const TidyBody = z.object({ kind: TidyKind, ids: z.array(z.string()).min(1).max(20_000), baseHash: z.string() }).strict()
export type TidyBody = z.infer<typeof TidyBody>
export const TidyDone = z.object({
  /** 정리한 항목 수와 그 크기 */
  items: z.number().int(), files: z.number().int(), bytes: z.number().int(),
  /** 정리하지 못한 항목과 까닭 (그 사이 쓰는 중이 됨 등). 그대로 남아 있다 */
  failed: z.array(z.object({ id: z.string(), name: z.string(), why: z.string() }).strict()),
  /** done-records만: 옮긴 기록 (「꺼내기」에 그대로 보낸다) */
  moved: z.array(z.object({ rid: z.string(), moves: z.array(ArchiveMove) }).strict()).optional(),
}).strict()
export type TidyDone = z.infer<typeof TidyDone>

/** 앱 휴지통에 두는 날 수 */
export const APP_TRASH_DAYS = 15
export const AppTrashItem = z.object({
  id: z.string(),
  /** 읽지 못한 항목(trash.yaml이 깨짐)이면 없음: 되살리거나 저절로 비우지 못한다 */
  kind: TidyKind.optional(),
  name: z.string(),
  place: z.string().optional(),
  at: z.string(),
  /** 이때가 지나면 비운다 (읽지 못한 항목이면 없음) */
  until: z.string().optional(),
}).strict()
export type AppTrashItem = z.infer<typeof AppTrashItem>
/** GET /storage/trash. 읽을 때 15일이 지난 것을 비운다 */
export const AppTrash = z.object({ items: z.array(AppTrashItem), days: z.number().int() }).strict()
export type AppTrash = z.infer<typeof AppTrash>
/** POST /storage/trash/restore · /storage/trash/empty: 화면의 사용자만 */
export const AppTrashRestoreBody = z.object({ id: z.string() }).strict()
export const AppTrashEmptyBody = z.object({ ids: z.array(z.string()).min(1).max(20_000) }).strict()
