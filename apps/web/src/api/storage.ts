// ---------- 저장 공간 (앱이 쌓은 것의 크기, 서버 routes/storage.ts) ----------
import type { StorageUse } from '@rw/core/contract/storage'
import { json, req } from './http'

export const storageApi = { use: () => req('/api/storage').then((r) => json<StorageUse>(r)) }
