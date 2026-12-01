// ---------- 파일 이력 (노트 머리줄 시계, 서버 routes/history.ts) ----------
import { json, req } from './http'
import type { FileChange, FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

export type { FileChange, FileChangePlace, FileCommit, FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

const enc = encodeURIComponent
export const fileHistory = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history?path=${enc(path)}`).then((r) => json<FileHistory>(r))
export const fileVersions = (rid: string, path: string, to: string, from?: string) =>
  req(`/api/researches/${enc(rid)}/history/versions?path=${enc(path)}&to=${enc(to)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<FileVersions>(r))
/** 문서 정보 칸 「고친 때」: 마지막 커밋과 커밋하지 않은 고침 (11/30 8e) */
export const fileLastChange = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history/last?path=${enc(path)}`).then((r) => json<FileLastChange>(r))
/** 커밋 하나가 이 파일에서 바꾼 곳과 늘고 준 줄 수 (이력 카드 본문줄, 12/1). path는 그 커밋 때의 경로 */
export const fileChange = (rid: string, path: string, commit: string) => req(`/api/researches/${enc(rid)}/history/change?path=${enc(path)}&commit=${enc(commit)}`).then((r) => json<FileChange>(r))
