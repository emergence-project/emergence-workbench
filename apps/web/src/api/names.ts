// ---------- 이름 사전 (docs/names.yaml, 서버 routes/names.ts) ----------
import { json, req } from './http'
import type { NamesView } from '@rw/core/contract/names'

export type { NameEntry, NamesView } from '@rw/core/contract/names'

export const namesView = () => req('/api/names').then((r) => json<NamesView>(r))
