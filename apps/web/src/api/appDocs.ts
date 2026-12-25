// ---------- 앱 문서 (명세 133, 서버 routes/appDocs.ts) ----------
import type { AppDocActed, AppDocChat, AppDocCheck, AppDocCheckBody, AppDocFile, AppDocOk, AppDocOpen, AppDocReach, AppDocs, AppDocsTree, AppDocWriteAct, AppDocWriteBody, AppDocWritten } from '@rw/core/contract/appDocs'
import type { DevStatusReply, DocSearch } from '@rw/core/contract/devStatus'
import { enc, json, req, send } from './http'

export type { AppDoc, AppDocFile, AppDocs, AppDocsTree, AppDocSource, AppDocCourse, AppDocWrite, AppDocWriteBody, AppDocWritten, AppDocCheck, AppDraft } from '@rw/core/contract/appDocs'

export type { DevStatusReply } from '@rw/core/contract/devStatus'

/** 고치고 승인하는 길은 화면의 머리가 있어야 한다 (서버 routes/appDocs.ts) */
const screen = (init: RequestInit): RequestInit => { const headers = new Headers(init.headers); headers.set('x-rw-screen', '1'); return { ...init, headers } }

export const appDocsApi = {
  list: () => req('/api/app-docs').then((r) => json<AppDocs>(r)),
  tree: () => req('/api/app-docs/tree').then((r) => json<AppDocsTree>(r)),
  file: (path: string, from?: string) => req(`/api/app-docs/file?path=${enc(path)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<AppDocFile>(r)),
  status: () => req('/api/app-docs/status').then((r) => json<DevStatusReply>(r)),
  search: (q: string) => req(`/api/app-docs/search?q=${enc(q)}`).then((r) => json<DocSearch>(r)),
  write: (b: AppDocWriteBody) => req('/api/app-docs/write', screen(send('POST', b))).then((r) => json<AppDocWritten>(r)),
  act: (id: string, act: AppDocWriteAct['act']) => req('/api/app-docs/write/act', screen(send('POST', { id, act } satisfies AppDocWriteAct))).then((r) => json<AppDocActed>(r)),
  check: (b: AppDocCheckBody) => req('/api/app-docs/check', screen(send('POST', b))).then((r) => json<AppDocCheck>(r)),
  dropCheck: (id: string) => req(`/api/app-docs/check?id=${enc(id)}`, screen({ method: 'DELETE' })).then((r) => json<AppDocOk>(r)),
  takeTodo: (todo: string) => req('/api/app-docs/todo/take', screen(send('POST', { todo }))).then((r) => json<AppDocChat>(r)),
  reach: (path: string) => req(`/api/app-docs/reach?path=${enc(path)}`).then((r) => json<AppDocReach>(r)),
  open: (path: string, from?: string) => req('/api/app-docs/open', send('POST', { path, ...(from && { from }) } satisfies AppDocOpen)).then((r) => json<AppDocOk>(r)),
}
