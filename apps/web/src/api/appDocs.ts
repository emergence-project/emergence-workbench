// ---------- 앱 문서 (명세 133, 서버 routes/appDocs.ts) ----------
import type { AppDocActed, AppDocBundle, AppDocChat, AppDocCheck, AppDocCheckBody, AppDocFile, AppDocOk, AppDocOpen, AppDocPrDid, AppDocReach, AppDocs as Served, AppDocsTree, AppDocWriteAct, AppDocWriteBody, AppDocWritten } from '@rw/core/contract/appDocs'
import type { DevStatusReply, DocSearch } from '@rw/core/contract/devStatus'
import { entrustApi } from './entrust'
import { enc, json, req, send } from './http'

/** 서버의 답에, 맡긴 명세의 읽지 않은 보고가 끝난 때(report)와 PR의 합치기를 기다리며 멈춘 이유(wait)를 얹은 것: 내 차례의 수가 이 목록 하나에서 나온다 */
export type AppDocs = Served & { report?: string; wait?: { at: string; why: string } }

export type { AppDoc, AppDocBundle, AppDocFile, AppDocsTree, AppDocSource, AppDocCourse, AppDocWrite, AppDocWriteBody, AppDocWritten, AppDocCheck, AppDraft } from '@rw/core/contract/appDocs'

export type { DevStatusReply } from '@rw/core/contract/devStatus'

/** 고치고 승인하는 길은 화면의 머리가 있어야 한다 (서버 routes/appDocs.ts) */
const screen = (init: RequestInit): RequestInit => { const headers = new Headers(init.headers); headers.set('x-rw-screen', '1'); return { ...init, headers } }

export const appDocsApi = {
  list: async (): Promise<AppDocs> => {
    const list = await req('/api/app-docs').then((r) => json<Served>(r)), mine = list.editable ? await entrustApi.unread() : undefined
    return { ...list, ...mine }
  },
  tree: () => req('/api/app-docs/tree').then((r) => json<AppDocsTree>(r)),
  file: (path: string, from?: string) => req(`/api/app-docs/file?path=${enc(path)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<AppDocFile>(r)),
  status: () => req('/api/app-docs/status').then((r) => json<DevStatusReply>(r)),
  pr: (number: number) => req(`/api/app-docs/pr?number=${number}`).then((r) => json<AppDocPrDid>(r)),
  search: (q: string) => req(`/api/app-docs/search?q=${enc(q)}`).then((r) => json<DocSearch>(r)),
  write: (b: AppDocWriteBody) => req('/api/app-docs/write', screen(send('POST', b))).then((r) => json<AppDocWritten>(r)),
  act: (id: string, act: AppDocWriteAct['act']) => req('/api/app-docs/write/act', screen(send('POST', { id, act } satisfies AppDocWriteAct))).then((r) => json<AppDocActed>(r)),
  check: (b: AppDocCheckBody) => req('/api/app-docs/check', screen(send('POST', b))).then((r) => json<AppDocCheck>(r)),
  /** 묶어서 승인하는 화면 (명세 143). 쓰는 길과 같은 문이라 화면의 머리가 있어야 한다 */
  bundle: (path: string) => req(`/api/app-docs/bundle?path=${enc(path)}`, screen({})).then((r) => json<AppDocBundle>(r)),
  dropCheck: (id: string) => req(`/api/app-docs/check?id=${enc(id)}`, screen({ method: 'DELETE' })).then((r) => json<AppDocOk>(r)),
  takeTodo: (todo: string) => req('/api/app-docs/todo/take', screen(send('POST', { todo }))).then((r) => json<AppDocChat>(r)),
  reach: (path: string) => req(`/api/app-docs/reach?path=${enc(path)}`).then((r) => json<AppDocReach>(r)),
  open: (path: string, from?: string) => req('/api/app-docs/open', send('POST', { path, ...(from && { from }) } satisfies AppDocOpen)).then((r) => json<AppDocOk>(r)),
}
