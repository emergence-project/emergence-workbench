// ---------- 앱 문서 (명세 133, 서버 routes/appDocs.ts) ----------
import type { AppDocFile, AppDocOk, AppDocOpen, AppDocs, AppDocsTree } from '@rw/core/contract/appDocs'
import type { DevStatusReply, DocSearch } from '@rw/core/contract/devStatus'
import { enc, json, req, send } from './http'

export type { AppDoc, AppDocFile, AppDocs, AppDocsTree, AppDocSource, AppDraft } from '@rw/core/contract/appDocs'

export type { DevStatusReply } from '@rw/core/contract/devStatus'

export const appDocsApi = {
  list: () => req('/api/app-docs').then((r) => json<AppDocs>(r)),
  tree: () => req('/api/app-docs/tree').then((r) => json<AppDocsTree>(r)),
  file: (path: string, from?: string) => req(`/api/app-docs/file?path=${enc(path)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<AppDocFile>(r)),
  status: () => req('/api/app-docs/status').then((r) => json<DevStatusReply>(r)),
  search: (q: string) => req(`/api/app-docs/search?q=${enc(q)}`).then((r) => json<DocSearch>(r)),
  open: (path: string, from?: string) => req('/api/app-docs/open', send('POST', { path, ...(from && { from }) } satisfies AppDocOpen)).then((r) => json<AppDocOk>(r)),
}
