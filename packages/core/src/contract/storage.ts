/**
 * 저장 공간의 계약 (명세 93의 읽기 조각): 앱이 쌓은 것의 개수와 크기 (서버 routes/storage.ts · 화면 api/storage.ts). 지우기는 없다.
 */
import { z } from 'zod'

export const StorageKind = z.enum(['latex-build', 'figure-cache', 'library-build', 'template-previews', 'old-index', 'archived-chats', 'output-versions', 'note-trash', 'moved-records', 'broken-edits'])
export type StorageKind = z.infer<typeof StorageKind>

/** cache = 앱이 다시 만들 수 있는 것, kept = 다시 만들지 못하는 것 */
export const STORAGE_KINDS: Record<StorageKind, 'cache' | 'kept'> = {
  'latex-build': 'cache', 'figure-cache': 'cache', 'library-build': 'cache', 'template-previews': 'cache', 'old-index': 'cache',
  'archived-chats': 'kept', 'output-versions': 'kept', 'note-trash': 'kept', 'moved-records': 'kept', 'broken-edits': 'kept',
}

export const StorageRow = z.object({
  kind: StorageKind,
  group: z.enum(['cache', 'kept']),
  files: z.number().int(),
  bytes: z.number().int(),
}).strict()
export type StorageRow = z.infer<typeof StorageRow>

/** GET /storage */
export const StorageUse = z.object({ rows: z.array(StorageRow) }).strict()
export type StorageUse = z.infer<typeof StorageUse>
