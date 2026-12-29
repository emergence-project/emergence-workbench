/**
 * 서버 호출. 갈래마다 api/<갈래>.ts에 타입과 호출을 두고, 여기서는 다시 내보내기만 한다.
 * 새 갈래는 api/에 파일을 만들고 아래에 한 줄을 더한다 (화면 파일은 계속 './api'에서 가져온다).
 */
import { feedbackCalls } from './api/feedback'
import { libraryCalls } from './api/library'
import { researchApi, researchListCalls } from './api/research'
import { settingsCalls } from './api/settings'

export { ConflictError, req } from './api/http'
export * from './api/research'
export * from './api/events'
export * from './api/library'
export * from './api/feedback'
export * from './api/about'
export * from './api/history'
export * from './api/canon'
export * from './api/settings'
export * from './api/knowledge'
export * from './api/concepts'
export * from './api/comments'
export * from './api/google'
export * from './api/backup'
export * from './api/phone'
export * from './api/terminal'
export * from './api/account'
export * from './api/devices'
export * from './api/latex'
export * from './api/tex'
export * from './api/network'
export * from './api/noteExport'
export * from './api/register'
export * from './api/search'
export * from './api/learn'
export * from './api/notes'
export * from './api/docs'
export * from './api/papers'
export * from './api/figures'
export * from './api/outputs'
export * from './api/tasks'
export * from './api/agentEdits'
export * from './api/agentChats'
export * from './api/agentHooks'
export * from './api/agentMcp'
export * from './api/app'
export * from './api/setup'
export * from './api/changes'

export const api = {
  ...researchListCalls,
  ...feedbackCalls,
  ...libraryCalls,
  ...settingsCalls,
  research: researchApi,
}

export * from './api/subjects'
export * from './api/study'
export * from './api/claudeAccounts'
export * from './api/nextAccounts'
export * from './api/entrust'
export * from './api/rules'
export * from './api/names'
export * from './api/appDocs'
export * from './api/appSpecs'
export * from './api/plugins'
export * from './api/days'
export * from './api/memos'
export * from './api/tutorial'
