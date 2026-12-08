// ---------- 소개 절 확인 기록 (피드백 폴더 about.yaml, 서버 routes/about.ts) ----------
import { json, req, send } from './http'
import type { AboutChanges, AboutCheckBody, AboutChecks, AgentGuide, AgentGuideSkills, ProtectedEdit, ProtectedList, ProtectedPicked } from '@rw/core/contract/about'

export type { AboutChanges, AboutCheck, AboutChecks, AgentGuide } from '@rw/core/contract/about'

export const aboutChecks = () => req('/api/about/checks').then((r) => json<AboutChecks>(r))
export const setAboutCheck = (b: AboutCheckBody) => req('/api/about/checks', send('PUT', b)).then((r) => json<AboutChecks>(r))
/** 업데이트 하나가 바꾼 소개 문장과 요약 (이력 표의 줄을 누를 때) */
export const aboutChanges = (pr: number) => req(`/api/about/changes?pr=${pr}`).then((r) => json<AboutChanges>(r))
/** 그 종류의 대화가 받는 지침 (설정 › 에이전트 › 받는 지침 · 프로젝트 정보 › 규칙, 12/4 D1). 프롬프트에 넣는 글 그대로 */
export const protectedList = () => req('/api/agent-guide/protected').then((r) => json<ProtectedList>(r))
export const agentGuide = (kind: AgentGuide['kind'], project?: string) =>
  req(`/api/agent-guide?kind=${kind}${project ? `&project=${encodeURIComponent(project)}` : ''}`).then((r) => json<AgentGuide>(r))
/** 그 종류의 대화가 받는 스킬 (설정 › 에이전트 › 지침 · 스킬 · 훅) */
export const agentGuideSkills = (kind: AgentGuide['kind'], project?: string) =>
  req(`/api/agent-guide/skills?kind=${kind}${project ? `&project=${encodeURIComponent(project)}` : ''}`).then((r) => json<AgentGuideSkills>(r))

/** 보호 경로를 설정에서 고친다 (서버 routes/protectedEdit.ts). 쓰는 길은 화면의 머리가 있어야 한다 */
const EDIT = '/api/agent-guide/protected'
const screen = (init: RequestInit): RequestInit => { const headers = new Headers(init.headers); headers.set('x-rw-screen', '1'); return { ...init, headers } }
const edit = (r: Promise<Response>) => r.then((x) => json<ProtectedEdit>(x))
export const protectedEdit = {
  get: () => edit(req(`${EDIT}/edit`)),
  save: (groups: string[][], labels?: string[]) => edit(req(`${EDIT}/edit`, screen(send('PUT', { groups, ...(labels && { labels }) })))),
  /** Finder · 탐색기로 폴더를 고른다 (저장소 기준 · ~/ 꼴, 취소하면 null) */
  pick: () => req(`${EDIT}/pick`, screen({ method: 'POST' })).then((x) => json<ProtectedPicked>(x)),
  dismiss: () => edit(req(`${EDIT}/edit`, screen({ method: 'DELETE' }))),
}
