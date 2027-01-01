// ---------- 홈 「한 일 달력」 아래의 메모 (서버 routes/memos.ts, 12/1) ----------
import { enc, json, req, send } from './http'
import type { MemoMoved, Memos, MemoToProject } from '@rw/core/contract/memos'

export type { Memo, MemoMoved, Memos } from '@rw/core/contract/memos'

/** 어디에도 속하지 않는 메모 전부 (on: 피드백 폴더가 있어 메모를 둘 수 있는지) */
export const memosApi = {
  list: () => req('/api/memos').then((r) => json<Memos>(r)),
  add: (text: string) => req('/api/memos', send('POST', { text })).then((r) => json<Memos>(r)),
  edit: (id: string, baseHash: string, change: { text?: string; done?: boolean }) => req(`/api/memos/${enc(id)}`, send('PATCH', { baseHash, ...change })).then((r) => json<Memos>(r)),
  remove: (id: string, baseHash: string) => req(`/api/memos/${enc(id)}?baseHash=${enc(baseHash)}`, { method: 'DELETE' }).then((r) => json<Memos>(r)),
  /** 피드백 「제안」으로 옮기기. key = 피드백 화면의 그 항목 */
  toFeedback: (id: string, baseHash: string) => req(`/api/memos/${enc(id)}/feedback`, send('POST', { baseHash })).then((r) => json<MemoMoved>(r)),
  /** 프로젝트의 기록에 「메모」로 옮기기 */
  toProject: (rid: string, id: string, baseHash: string) => req(`/api/researches/${enc(rid)}/memos/${enc(id)}`, send('POST', { baseHash })).then((r) => json<MemoToProject>(r)),
}
