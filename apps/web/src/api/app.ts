// ---------- 앱 자체: 업데이트 상태 · 기본정보 (서버 routes/settings.ts). 호출은 AppUpdate.tsx · AppInfo.tsx가 req로 직접 한다 ----------
import type { AppFolders } from '@rw/core/contract/app'
import { json, req, send } from './http'

export type { AppFolders, AppInfo, AppStatus, BundledBuild, ResolvedFeedback } from '@rw/core/contract/app'

/** 앱 폴더와 작업 폴더 (서버 routes/appFolders.ts, 설정 › 앱 기본정보) */
export const appFoldersApi = {
  get: () => req('/api/app/folders').then((r) => json<AppFolders>(r)),
  /** 빈 글이면 작업 폴더를 지운다 */
  setWork: (path: string) => req('/api/app/folders/work', send('PUT', { path })).then((r) => json<AppFolders>(r)),
}
export type { Inspection } from '@rw/core/contract/register'
