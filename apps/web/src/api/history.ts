// ---------- 파일 이력 (노트 머리줄 시계, 서버 routes/history.ts) ----------
import { json, req } from './http'
import type { FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

export type { FileCommit, FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

const enc = encodeURIComponent
export const fileHistory = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history?path=${enc(path)}`).then((r) => json<FileHistory>(r))
export const fileVersions = (rid: string, path: string, to: string, from?: string) =>
  req(`/api/researches/${enc(rid)}/history/versions?path=${enc(path)}&to=${enc(to)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<FileVersions>(r))
/** 문서 정보 칸 「고친 때」: 마지막 커밋과 커밋하지 않은 고침 (11/30 8e) */
export const fileLastChange = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history/last?path=${enc(path)}`).then((r) => json<FileLastChange>(r))
