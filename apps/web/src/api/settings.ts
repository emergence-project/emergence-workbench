// ---------- 화면 설정 (서버 routes/settings.ts) ----------
import type { AgentSettings, AgentSettingsBody, AiKeyBody, AiKeyView, AiUseBody, CodexStatus, CommonRulesSaved, CommonRulesView, MyGuides, MyGuideSaved, SettingsBody, SettingsView, SyncSettingsBody, SyncSettingsView } from '@rw/core/contract/settings'
import type { AddFolderBody, EnvFoldersView, EnvNetBody, RemoveFolderBody } from '@rw/core/contract/envFolders'
import { sendSecured } from './appPassword'
import { json, req, send } from './http'

export type { CommonRulesView } from '@rw/core/contract/settings'

export const settingsCalls = {
  settings: () => req('/api/settings').then((r) => json<SettingsView>(r)).then((r) => r.ui),
  /** AI 키 (11/8): 넣기 · 지우기는 설정 › 에이전트 › 계정, 고르기는 설정 › 에이전트 (11/20). 키는 보내기만 하고 받을 때는 끝 네 자만 */
  aiKey: () => req('/api/settings/ai-key').then((r) => json<AiKeyView>(r)),
  saveAiKey: (body: AiKeyBody, password: string) => req('/api/settings/ai-key', sendSecured('PUT', body, password)).then((r) => json<AiKeyView>(r)),
  removeAiKey: (provider: AiKeyBody['provider'], password: string) => req(`/api/settings/ai-key/${provider}`, sendSecured('DELETE', {}, password)).then((r) => json<AiKeyView>(r)),
  /** 쓴 만큼 돈을 내는 키(Claude · Gemini)를 고를 때만 비밀번호를 싣는다 */
  useAi: (provider: AiUseBody['provider'], password?: string) => req('/api/settings/ai-key/use', password === undefined ? send('PUT', { provider }) : sendSecured('PUT', { provider }, password)).then((r) => json<AiKeyView>(r)),
  codexStatus: () => req('/api/settings/codex').then((r) => json<CodexStatus>(r)),
  installCodex: () => req('/api/settings/codex/install', { method: 'POST' }).then((r) => json<CodexStatus>(r)),
  loginCodex: (password: string) => req('/api/settings/codex/login', sendSecured('POST', {}, password)).then((r) => json<CodexStatus>(r)),
  /** 「다른 계정으로」: 로그아웃한 뒤 브라우저에서 다시 로그인 (11/9) */
  switchCodex: (password: string) => req('/api/settings/codex/switch', sendSecured('POST', {}, password)).then((r) => json<CodexStatus>(r)),
  agentSettings: () => req('/api/settings/agents').then((r) => json<AgentSettings>(r)),
  saveAgentSettings: (patch: AgentSettingsBody) => req('/api/settings/agents', send('PUT', patch)).then((r) => json<AgentSettings>(r)),
  /** 설정 › 에이전트 › 환경의 폴더 (명세 138): 같은 폴더를 다시 추가하면 범위만 바뀐다 */
  envFolders: () => req('/api/settings/env-folders').then((r) => json<EnvFoldersView>(r)),
  addEnvFolder: (b: AddFolderBody) => req('/api/settings/env-folders', send('POST', b)).then((r) => json<EnvFoldersView>(r)),
  saveEnvNet: (b: EnvNetBody) => req('/api/settings/env-net', send('POST', b)).then((r) => json<EnvFoldersView>(r)),
  removeEnvFolder: (b: RemoveFolderBody) => req('/api/settings/env-folders/remove', send('POST', b)).then((r) => json<EnvFoldersView>(r)),
  /** 설정 › 동기화 (10/19) */
  syncSettings: () => req('/api/settings/sync').then((r) => json<SyncSettingsView>(r)),
  saveSyncSettings: (patch: SyncSettingsBody) => req('/api/settings/sync', send('PUT', patch)).then((r) => json<SyncSettingsView>(r)),
  /** 설정 › 에이전트 › 공통 규칙: 개인 저장소 사본의 rules/research.md */
  commonRules: () => req('/api/settings/common-rules').then((r) => json<CommonRulesView>(r)),
  saveCommonRules: (body: string, baseHash: string) => req('/api/settings/common-rules', send('PUT', { body, baseHash })).then((r) => json<CommonRulesSaved>(r)),
  /** 앱에 든 지침을 내 글로 (명세 157) */
  myGuides: () => req('/api/settings/my-guides').then((r) => json<MyGuides>(r)),
  saveMyGuide: (id: string, b: { body: string; baseHash: string; appHash: string }) => req(`/api/settings/my-guides/${id}`, send('PUT', b)).then((r) => json<MyGuideSaved>(r)),
  useMyGuide: (id: string, b: { use: 'mine' | 'app'; baseHash: string; appHash?: string }) => req(`/api/settings/my-guides/${id}/use`, send('POST', b)).then((r) => json<MyGuideSaved>(r)),
  saveSettings: (ui: SettingsBody['ui']) => req('/api/settings', send('PUT', { ui })).then((r) => json<SettingsView>(r)).then((r) => r.ui),
}
