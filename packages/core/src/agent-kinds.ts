/**
 * 대화 종류 (12/1 시안 「에이전트 설정 탭 넷」 2절 「대화 종류별 설정」): 설정 › 에이전트 › 대화 기본 설정의 표의 줄.
 * 계정 · 시작 권한 · 모델 · 노력이 모두 이 한 판별로 종류를 정한다 (그 전에는 계정만 피드백 > 앱 > 중앙 > 프로젝트 넷이었고,
 * 하위 · 기록 대화가 앱 · 프로젝트와 겹쳤다).
 * 차례: 중앙 > 피드백 검수 > 피드백 처리 > 기록 > 하위 > 앱 고치기 > 프로젝트. 피드백 대화는 하위(parent)여도 피드백, 기록 대화는 프로젝트여도 기록이다.
 * 화면도 부르므로 zod를 쓰는 contract를 가져오지 않는다: rid 둘은 contract/agentChatsItems.ts의 APP_RID · CENTRAL_RID와 같다(시험이 본다)
 */

/** 표의 줄 차례 (기본 줄은 따로): 중앙 · 프로젝트 대화 · 하위 대화 · 피드백 처리 · 피드백 검수 · 앱 고치기 · 기록 */
export const CONV_KINDS = ['central', 'project', 'sub', 'feedback', 'screen', 'app', 'record'] as const
export type ConvKind = (typeof CONV_KINDS)[number]
/** 앱 고치기 · 중앙 대화의 rid (contract의 APP_RID · CENTRAL_RID) */
export const KIND_RIDS = { app: '_app', central: '_central' } as const

/** 종류를 가르는 대화의 칸: feedback = 맡은 피드백, record = 부른 기록, parent = 연 대화(중앙 · 피드백), screen = 에이전트 제안을 검수하는 대화(12/2) */
export interface KindChat { rid: string; feedback?: string; record?: unknown; parent?: string; screen?: boolean }

export function convKindOf(c: KindChat): ConvKind {
  if (c.rid === KIND_RIDS.central) return 'central'
  if (c.screen) return 'screen'
  if (c.feedback) return 'feedback'
  if (c.record) return 'record'
  if (c.parent) return 'sub'
  if (c.rid === KIND_RIDS.app) return 'app'
  return 'project'
}

/**
 * 대화의 환경 (명세 138): 폴더를 정하는 자리. 하위 대화와 기록 대화는 맡은 일의 환경을 따르므로 rid만 본다.
 * 토론방(contract의 DEBATE_RID)은 중앙과 같은 폴더에서 읽기만 하므로 중앙이다
 */
export const CHAT_ENVS = ['central', 'project', 'app'] as const
export type ChatEnv = (typeof CHAT_ENVS)[number]
export const envOf = (rid: string): ChatEnv => (rid === KIND_RIDS.app ? 'app' : rid === KIND_RIDS.central || rid === '_debate' ? 'central' : 'project')

/**
 * 고르지 않은 종류가 먼저 따르는 종류 (계정만): 하위 대화는 맡은 일(앱 고치기 · 프로젝트), 기록은 프로젝트 대화.
 * 이 PR 전에는 하위 · 기록 대화가 그 종류의 계정을 썼다: 고르지 않으면 그대로 그 계정으로 돈다
 */
export function kindVia(kind: ConvKind, c: Pick<KindChat, 'rid'>): 'app' | 'project' | undefined {
  if (kind === 'sub') return c.rid === KIND_RIDS.app ? 'app' : 'project'
  if (kind === 'screen') return 'app'
  return kind === 'record' ? 'project' : undefined
}

/**
 * 계정을 고르는 종류 (contract/claudeAccounts.ts ACCOUNT_ROLES): 피드백 검수(12/2)는 따로 고르지 않고 앱 고치기의 계정을 쓴다.
 * 계정 상태는 서버를 쓰는 맥이 서버에서 읽어 오는 모양이라, 옛 버전이 모르는 칸을 늘리지 않으려고
 */
export type AccountConvKind = Exclude<ConvKind, 'screen'>
export const accountKindOf = (k: ConvKind): AccountConvKind => (k === 'screen' ? 'app' : k)
