/**
 * 저장 공간의 계약 (명세 93의 읽기 조각): 앱이 쌓은 것의 개수와 크기 (서버 routes/storage.ts · 화면 api/storage.ts). 지우기는 없다.
 */
import { z } from 'zod'

/** 서버는 이 차례로 센다: 파일이 많은 묶음을 뒤에 두어, 나머지가 먼저 보이게 */
export const StorageKind = z.enum([
  'latex-build', 'figure-cache', 'library-build', 'template-previews', 'old-index', 'archived-chats', 'output-versions', 'note-trash', 'moved-records', 'broken-edits',
  'open-chats', 'chat-uploads', 'chat-mockups', 'server-log', 'accounts', 'verification-work', 'agent-packages', 'chat-worktrees',
])
export type StorageKind = z.infer<typeof StorageKind>

/** cache = 앱이 다시 만들 수 있는 것, kept = 다시 만들지 못하는 것, account = 로그인 정보가 있는 계정 폴더: 크기만 세고, 지우기를 만들어도 지울 대상에 넣지 않는다 */
export const StorageGroup = z.enum(['cache', 'kept', 'account'])
export type StorageGroup = z.infer<typeof StorageGroup>
export const STORAGE_KINDS: Record<StorageKind, StorageGroup> = {
  'latex-build': 'cache', 'figure-cache': 'cache', 'library-build': 'cache', 'template-previews': 'cache', 'old-index': 'cache',
  'archived-chats': 'kept', 'output-versions': 'kept', 'note-trash': 'kept', 'moved-records': 'kept', 'broken-edits': 'kept',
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
