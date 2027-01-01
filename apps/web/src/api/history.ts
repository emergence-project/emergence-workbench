// ---------- 파일 이력 (노트 머리줄 시계, 서버 routes/history.ts) ----------
import type { BlockMark } from '@rw/core'
import { json, req } from './http'
import type { FileChange, FileHistory, FileLastChange, FileSaved, FileVersions, FixReverted } from '@rw/core/contract/history'

export type { FileChange, FileChangePlace, FileCommit, FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

const enc = encodeURIComponent
/** block을 주면 그 블록을 고친 커밋만 (명세 123) */
export const fileHistory = (rid: string, path: string, block?: BlockMark) => req(`/api/researches/${enc(rid)}/history?path=${enc(path)}${block ? `&n=${block.n}&kind=${block.kind}&title=${enc(block.title)}${block.label ? `&label=${enc(block.label)}` : ''}` : ''}`).then((r) => json<FileHistory>(r))
export const fileVersions = (rid: string, path: string, to: string, from?: string) =>
  req(`/api/researches/${enc(rid)}/history/versions?path=${enc(path)}&to=${enc(to)}${from ? `&from=${enc(from)}` : ''}`).then((r) => json<FileVersions>(r))
/** 문서 정보 칸 「고친 때」: 마지막 커밋과 커밋하지 않은 고침 (11/30 8e) */
export const fileLastChange = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history/last?path=${enc(path)}`).then((r) => json<FileLastChange>(r))
/** 저장본이 언제 · 누가 · 어느 커밋과 브랜치의 것인지 (병합 편집기) */
export const fileSaved = (rid: string, path: string) => req(`/api/researches/${enc(rid)}/history/saved?path=${enc(path)}`).then((r) => json<FileSaved>(r))
/** 커밋 하나가 이 파일에서 바꾼 곳과 늘고 준 줄 수 (이력 카드 본문줄, 12/1). path는 그 커밋 때의 경로 */
export const fileChange = (rid: string, path: string, commit: string) => req(`/api/researches/${enc(rid)}/history/change?path=${enc(path)}&commit=${enc(commit)}`).then((r) => json<FileChange>(r))
/** 버전 기록에서 에이전트의 작은 고침 하나를 되돌린다 (명세 136 5). 그 뒤에 바뀐 문단이면 409 */
export const revertFix = (rid: string, path: string, commit: string) => req(`/api/researches/${enc(rid)}/history/revert`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, commit }) }).then((r) => json<FixReverted>(r))
/** 작업 노트를 고른 커밋 때의 글로 되돌린다 (명세 156 Q17). 되돌린 것도 커밋으로 남는다. 올리지 않은 고침이 있으면 409 */
export const restoreVersion = (rid: string, body: { path: string; commit: string }) => req(`/api/researches/${enc(rid)}/history/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<FixReverted>(r))
