// ---------- 시작 준비 (계정, 홈 카드, 서버 routes/setup.ts) ----------
import type { McpAgentKey, OutsideKey, SetupFetchBody, SetupGitBody, SetupLibraryBody, SetupPersonalBody, SetupPersonalCreateBody, SetupView } from '@rw/core/contract/setup'
import { json, req, send } from './http'

export type { SetupView } from '@rw/core/contract/setup'
export const setupApi = {
  get: () => req('/api/setup').then((r) => json<SetupView>(r)),
  setGit: (body: SetupGitBody) => req('/api/setup/git', send('PUT', body)).then((r) => json<SetupView>(r)),
  fetchProject: (body: SetupFetchBody) => req('/api/setup/fetch', send('POST', body)).then((r) => json<SetupView>(r)),
  setLibrary: (body: SetupLibraryBody) => req('/api/setup/library', send('PUT', body)).then((r) => json<SetupView>(r)),
  createLibrary: () => req('/api/setup/library/create', send('POST', {})).then((r) => json<SetupView>(r)),
  createPersonal: (body: SetupPersonalCreateBody) => req('/api/setup/personal/create', send('POST', body)).then((r) => json<SetupView>(r)),
  setPersonal: (body: SetupPersonalBody) => req('/api/setup/personal', send('PUT', body)).then((r) => json<SetupView>(r)),
  /** 앱 밖 에이전트의 접속을 받거나 막기 (명세 195) */
  setAgentAccess: (key: OutsideKey, allowed: boolean) => req(`/api/setup/agents/${key}/access`, send('PUT', { allowed })).then((r) => json<SetupView>(r)),
  /** 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2) */
  setOutsideChats: (on: boolean) => req('/api/setup/outside-chats', send('PUT', { on })).then((r) => json<SetupView>(r)),
  /** 바깥 에이전트에 이 앱의 MCP 입구를 등록 */
  registerAgent: (key: McpAgentKey) => req(`/api/setup/agents/${key}/register`, send('POST', {})).then((r) => json<SetupView>(r)),
}
