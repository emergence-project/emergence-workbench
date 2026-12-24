/**
 * 에이전트 지침 탭의 이름들 (명세 133 PR 3): 환경 · 앱이 넣는 글의 묶음 · 상황에 따라 붙는 글.
 * 글의 제목은 여기에 적지 않는다. 글에서 읽는다 (C20)
 */
import { AGENT_ENVS, type AgentEnv, type AgentEnvironments, type AgentHook, type BriefGroup, type BriefWhen } from '@rw/core/contract/agentEnvironments'
import { lang, t } from './i18n'

/** 탭 안에서 여는 것. 라우터의 주소로 바꾸는 것은 이 탭을 놓는 화면이 한다 */
export type GuideTarget =
  | { kind: 'env'; id: AgentEnv }
  | { kind: 'bundle'; id: GuideBundleId }
  /** about = 짝인 소개 절. 소개 폴더에 있는 글(지침을 다루는 법 · 디자인 원칙)은 소개의 화면으로 연다 */
  | { kind: 'doc'; path: string; about: string | null }
  | { kind: 'locks' }
export type GuideBundleId = 'rules' | 'skills' | 'manage'

const ENV_NAME: Record<AgentEnv, () => string> = {
  central: () => t('중앙', 'Central'),
  project: () => t('프로젝트 · 라이브러리', 'Projects and library'),
  app: () => t('앱 개발', 'App development'),
  outside: () => t('앱 밖 개발', 'Development outside the app'),
}
export const envName = (id: AgentEnv): string => ENV_NAME[id]()

/** 왼쪽 목록의 하위 줄 = 첫 화면의 상자, 같은 이름과 차례 (C28). 첫 화면(AgentGuideHome)도 이 목록으로 그린다. 「양식」은 그 글이 생기면(PR 6c) 둘째에 더한다 */
export function guideSubs(d: AgentEnvironments): { key: string; name: string; to: GuideTarget }[] {
  const { agents } = d.docs
  return [
    ...(agents ? [{ key: agents.path, name: agents.title[lang], to: { kind: 'doc' as const, path: agents.path, about: agents.about } }] : []),
    ...AGENT_ENVS.map((id) => ({ key: id, name: envName(id), to: { kind: 'env' as const, id } })),
  ]
}

const BUNDLES: Record<GuideBundleId, { name: () => string; sum: () => string }> = {
  rules: { name: () => t('규칙', 'Rules'), sum: () => t('에이전트가 늘 읽는 규칙입니다.', 'The rules agents always read.') },
  skills: { name: () => t('스킬', 'Skills'), sum: () => t('일의 종류마다 필요할 때 읽는 절차입니다.', 'Procedures agents read when a kind of work needs them.') },
  manage: { name: () => t('배포와 관리', 'Releases and upkeep'), sum: () => t('릴리스의 계약과 관리자 절차입니다.', 'The release contract and the maintainer procedures.') },
}
export const bundleName = (id: GuideBundleId): string => BUNDLES[id].name()
export const bundleSum = (id: GuideBundleId): string => BUNDLES[id].sum()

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
