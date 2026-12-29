/**
 * 에이전트 지침 탭의 이름들 (명세 133 PR 3): 환경 · 앱이 넣는 글의 묶음 · 상황에 따라 붙는 글.
 * 글의 제목은 여기에 적지 않는다. 글에서 읽는다 (C20)
 */
import { AGENT_ENVS, type AgentEnv, type AgentEnvironments, type AgentHook, type BriefGroup, type BriefWhen } from '@rw/core/contract/agentEnvironments'
import { ABOUT_INDEX } from './about/aboutIndex'
import { lang, t } from './i18n'
import type { Route } from './router'

/** 탭 안에서 여는 것. 글(doc)의 주소는 앱 문서의 model.routeOf가 정하고, 나머지는 guideRoute */
export type GuideTarget =
  | { kind: 'env'; id: AgentEnv }
  | { kind: 'bundle'; id: GuideBundleId }
  | { kind: 'doc'; path: string }
  | { kind: 'locks' }
/** 탭이 스스로 그리는 화면 */
export type GuidePage = Exclude<GuideTarget, { kind: 'doc' }>
export type GuideBundleId = 'forms' | 'rules' | 'skills' | 'manage'

/** 화면마다 주소 하나: #/docs/guides/<환경 · 묶음 · locks> */
export const guideRoute = (to: GuidePage): Route => ({ page: 'docs', view: 'guides', id: to.kind === 'locks' ? 'locks' : to.id })
export function guidePageOf(id: string): GuidePage | undefined {
  const env = AGENT_ENVS.find((x) => x === id), bundle = BUNDLE_IDS.find((x) => x === id)
  return env ? { kind: 'env', id: env } : bundle ? { kind: 'bundle', id: bundle } : id === 'locks' ? { kind: 'locks' } : undefined
}
const BUNDLE_IDS: readonly GuideBundleId[] = ['forms', 'rules', 'skills', 'manage']

const ENV_NAME: Record<AgentEnv, () => string> = {
  central: () => t('중앙', 'Central'),
  project: () => t('프로젝트', 'Projects'),
  library: () => t('라이브러리', 'Library'),
  app: () => t('앱 개발', 'App development'),
  outside: () => t('앱 밖 개발', 'Development outside the app'),
}
export const envName = (id: AgentEnv): string => ENV_NAME[id]()

/** 앱을 쓰는 대화의 환경. 관리자 앱이 아니면 이 셋만 보인다: 앱 개발의 글은 그 앱에서 쓰지 않는다 */
const USE_ENVS: readonly AgentEnv[] = ['central', 'project', 'library']
/** 이 앱에 있는 지침 화면인가 */
export const guideShown = (to: GuidePage, admin: boolean): boolean => admin || (to.kind === 'env' && USE_ENVS.includes(to.id))

/** 왼쪽 목록의 하위 줄 = 첫 화면의 상자, 같은 이름과 차례 (C28). 첫 화면(AgentGuideHome)도 이 목록으로 그린다. */
export function guideSubs(d: AgentEnvironments, admin = true): { key: string; name: string; to: GuideTarget }[] {
  if (!admin) return USE_ENVS.map((id) => ({ key: id, name: envName(id), to: { kind: 'env', id } }))
  return [
    ...(d.docs.agents ? [{ key: d.docs.agents.path, name: d.docs.agents.title[lang], to: { kind: 'doc' as const, path: d.docs.agents.path } }] : []),
    ...(d.docs.forms.length ? [{ key: 'forms', name: bundleName('forms'), to: { kind: 'bundle' as const, id: 'forms' as const } }] : []),
    ...AGENT_ENVS.map((id) => ({ key: id, name: envName(id), to: { kind: 'env' as const, id } })),
  ]
}

/** 묶음의 이름과 설명은 목차(docs/about/index.yaml)의 것이다 */
const bundle = (id: GuideBundleId) => ABOUT_INDEX.tabs.flatMap((x) => x.groups ?? []).flatMap((g) => g.items).find((it) => typeof it !== 'string' && it.id === id)
const words = (id: GuideBundleId, k: 'name' | 'summary'): string => { const b = bundle(id); return b && typeof b !== 'string' ? b[k][lang] : id }
export const bundleName = (id: GuideBundleId): string => words(id, 'name')
export const bundleSum = (id: GuideBundleId): string => words(id, 'summary')
export const locksName = () => t('잠긴 글 목록', 'Locked texts')
export const guidePageName = (to: GuidePage): string => (to.kind === 'env' ? envName(to.id) : to.kind === 'bundle' ? bundleName(to.id) : locksName())

const GROUPS: Record<BriefGroup, () => string> = {
  duty: () => t('맡은 일', 'Its job'), hand: () => t('일 맡기기', 'Handing out work'), wake: () => t('자동으로 깨어날 때', 'When the app wakes it'),
  decide: () => t('누가 정하는가', 'Who decides what'), review: () => t('살피고 기록하기', 'Reviewing and recording'), tidy: () => t('정리와 답', 'Tidying up and replying'),
  scope: () => t('범위와 수정', 'Scope and editing'), notes: () => t('이 프로젝트의 노트 목록', 'The notes of this project'), check: () => t('확인하고 올리기', 'Checking and submitting'),
  work: () => t('일하는 법', 'How to work'), answer: () => t('알리고 답하기', 'Reporting and replying'), feedback: () => t('피드백 처리', 'Feedback handling'),
  parent: () => t('중앙이 연 대화', 'Opened by Central'), common: () => t('모든 대화가 받는 글', 'What every conversation receives'),
}
export const groupName = (g: BriefGroup): string => GROUPS[g]()

const WHENS: Record<BriefWhen, () => string> = {
  memo: () => t('중앙 메모', 'the central memo'), kids: () => t('하위 대화의 상태', 'the state of its conversations'), feedback: () => t('피드백 처리 규칙', 'the feedback handling rules'),
  parent: () => t('중앙이 연 대화의 안내', 'guidance for conversations Central opened'), others: () => t('다른 대화가 고치는 파일', 'files other conversations are changing'),
  plan: () => t('계획 먼저 세우기', 'planning first'), title: () => t('제목 짓기', 'naming the conversation'),
}
export const whenName = (w: BriefWhen): string => WHENS[w]()

const HOOKS: Record<AgentHook, () => string> = {
  anchor: () => t('요약한 뒤 지시를 다시 붙임', 'adds your instructions back after a summary'), about: () => t('고친 파일의 소개를 건넴', 'hands over the About section of a changed file'),
  allowed: () => t('잠긴 글의 승인을 알림', 'tells that you allowed a locked file'),
}
export const hookName = (h: AgentHook): string => HOOKS[h]()

/** 글자 수를 짧게: 7,431 → 7.4천 자, 23,100 → 2.3만 자 */
export function shortLength(chars: number): string {
  const n = (v: number) => String(Math.round(v * 10) / 10)
  return lang === 'ko' ? (chars >= 10_000 ? `${n(chars / 10_000)}만 자` : chars >= 1_000 ? `${n(chars / 1_000)}천 자` : `${chars}자`) : (chars >= 1_000 ? `${n(chars / 1_000)}k characters` : `${chars} characters`)
}
