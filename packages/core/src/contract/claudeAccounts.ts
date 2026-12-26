// Claude 계정 여럿 (11/16 사용자 "pro 계정을 주로 답변용으로" · "로그인 정보를 담아두고 쉽게 전환"):
// 이 컴퓨터에 로그인한 기본 계정 말고 계정을 더 더해, 대화 종류마다 어느 계정으로 돌지 고른다. 로그인 정보는 Claude Code가 계정마다 따로 된 폴더(맥은 키체인)에 둔다
import { z } from 'zod'

/** 이 컴퓨터의 Claude Code에 로그인한 계정 id (터미널의 claude와 같다) */
export const DEFAULT_ACCOUNT = 'default'
/** 대화의 계정 고르기에서 「대화 종류의 계정을 따름」 (12/1): 계정 id가 아니라 직접 고른 것을 푸는 값 (계정 id는 default · a + 16진수 6자) */
export const KIND_ACCOUNT = 'kind'
/**
 * 계정을 쓰는 대화 종류: 중앙 · 피드백 처리 · 앱 고치기 · 프로젝트 대화 · 하위 대화 · 기록 (하위 · 기록은 12/1, agent-kinds.ts convKindOf).
 * 모두 기본 계정을 쓰고, 중앙만 따로 고를 수 있다 (12/26 명세 138, 명세 137 「중앙이 쓸 계정」). 나머지 종류의 값은 12/1에 고른 옛 계정이다 (old)
 */
export const ACCOUNT_ROLES = ['central', 'feedback', 'app', 'project', 'sub', 'record'] as const

export const LimitWindow = z.object({ used: z.number(), resetsAt: z.string().optional() }).strict()
export const ClaudeAccountRow = z.object({
  id: z.string(),
  name: z.string(),
  /** 기기 기본 로그인에 사용자가 이름을 붙였다 (12/26). 없으면 name은 「이 컴퓨터」이고 표는 이메일 앞부분을 보인다 */
  named: z.literal(true).optional(),
  email: z.string().optional(),
  plan: z.string().optional(),
  login: z.boolean(),
  /** 더할 때 고른 종류 (11/30 API 키 1단계, 사용자 선택 (라)): console = 콘솔 계정(API 사용량 청구, `claude auth login --console`). 없으면 Claude 구독 */
  type: z.literal('console').optional(),
  /** 로그인한 것이 무엇으로 청구되나 (계정 폴더의 .claude.json에서 읽음): console = 콘솔(선불 크레딧 · API 사용량), subscription = Claude 구독. 모르면 없음.
   *  콘솔로 더했는데 subscription이면 콘솔 로그인 화면이 구독 조직으로 이어진 것이다(11/30 맥 시험) */
  billing: z.enum(['console', 'subscription']).optional(),
  /** 쓴 만큼 돈을 낼 수 있거나 확인하지 못했으면 그 이유 (콘솔 · API 키 · 추가 사용량). 사용자는 고를 수 있고, 앱과 에이전트는 고르지 않는다 */
  cost: z.string().optional(),
  /** 콘솔 계정의 이번 달 추정 지출(달러, SDK total_cost_usd가 세션마다 늘어난 만큼의 합)과 사용자가 적은 월 한도(달러). 정확한 값은 콘솔 */
  spend: z.object({ month: z.string(), usd: z.number(), limit: z.number().optional() }).strict().optional(),
  /** 5시간 · 이번 주 한도를 얼마 썼나 (%, 다시 차는 시각). 그 에이전트가 남긴 마지막 사용 정보에서, 못 읽으면 없음 (11/20 시안 4절) */
  limits: z.object({ five: LimitWindow.optional(), week: LimitWindow.optional(), at: z.string() }).strict().optional(),
  /** 로그인 중: 브라우저에서 열 주소 (열리지 않았을 때), 코드를 붙여 넣을 수 있음 */
  signing: z.object({ url: z.string().optional(), error: z.string().optional(), /** 다른 기기에서 건 Codex 로그인(--device-auth)의 한 번 쓰는 코드 (12/2): 로그인 페이지에 넣는다 */ userCode: z.string().optional() }).strict().optional(),
}).strict()
export const ClaudeAccounts = z.object({
  /** 어느 에이전트의 계정인가 (11/20: Codex도 계정 여럿) */
  kind: z.enum(['claude', 'codex']),
  accounts: z.array(ClaudeAccountRow),
  /** 기본 계정 id (11/16 사용자 "기본으로 설정하는 계정은 별도 설정"): 고르지 않은 대화 종류와 그 밖의 Claude 일(제목 짓기 · 묻기 등)이 쓴다. default = 이 컴퓨터 */
  base: z.string(),
  /** 대화 종류마다 쓰는 계정 id (중앙 밖은 기본 계정, 옛 계정을 그대로 쓰는 동안은 그 계정) */
  roles: z.object({ central: z.string().optional(), feedback: z.string().optional(), app: z.string().optional(), project: z.string().optional(), sub: z.string().optional(), record: z.string().optional() }).strict(),
  /** 고르지 않아 기본 계정(하위 · 기록은 먼저 맡은 일 · 프로젝트 대화)을 따르는 종류 (12/1). roles의 그 칸은 따른 값이다 */
  unset: z.array(z.enum(ACCOUNT_ROLES)).optional(),
  /** 종류마다 고른 옛 계정이 기본 계정과 달라 알릴 것이 있음 (12/26 명세 138). held = 기본 계정이 돈이 들 수 있어 옛 계정을 그대로 쓴다, 아니면 앱이 기본 계정으로 합쳤다. 사용자가 기본 계정을 고르면 사라진다 */
  old: z.object({ held: z.boolean(), roles: z.partialRecord(z.enum(ACCOUNT_ROLES), z.string()) }).strict().optional(),
  /** 대화 종류마다, 그 종류의 계정과 다른 계정을 직접 골라 도는 열린(보관하지 않은) 대화 수 (12/1, 0이면 없음) */
  picked: z.object({ central: z.number().optional(), feedback: z.number().optional(), app: z.number().optional(), project: z.number().optional(), sub: z.number().optional(), record: z.number().optional() }).strict().optional(),
  /** Claude Code가 이 컴퓨터에 있나 (없으면 더하지 못함) */
  cli: z.boolean(),
  /**
   * 서버를 쓰는 맥이 읽은 서버의 계정 (12/1 사용자 결정 「기기별 계정을 모아 보고 함께 관리하는 중앙 통제실」, 시안 E8eUvtr1hE7hxxUf9vXzQz 4절):
   * 대화는 서버에서 돌아 서버의 계정을 쓴다. error = 서버에 닿지 않아 이 맥의 목록을 보인다. 더하기 · 로그인 · 빼기는 그 기기에서만
   */
  place: z.object({ server: z.string(), error: z.string().optional() }).strict().optional(),
}).strict()
export const AddAccountBody = z.object({ name: z.string().trim().min(1).max(30), type: z.enum(['subscription', 'console']).optional(), limit: z.number().positive().max(1_000_000).optional() }).strict()
/** 계정 이름 수정 (12/26). 기기 기본 로그인은 비우면 붙인 이름을 지운다 */
export const RenameAccountBody = z.object({ name: z.string().trim().max(30) }).strict()
/** 콘솔 계정의 월 한도(달러). null = 지움 */
export const SpendLimitBody = z.object({ limit: z.number().positive().max(1_000_000).nullable() }).strict()
export const AccountCodeBody = z.object({ code: z.string().trim().min(1).max(2000) }).strict()
/** 기본 계정 · 중앙이 쓸 계정 */
export const AccountRolesBody = z.object({ role: z.enum(['base', 'central']), id: z.string().min(1).max(40) }).strict()

export type AccountRole = (typeof ACCOUNT_ROLES)[number]
export type ClaudeAccountRow = z.infer<typeof ClaudeAccountRow>
export type ClaudeAccounts = z.infer<typeof ClaudeAccounts>
export type AccountKind = ClaudeAccounts['kind']
export type LimitWindow = z.infer<typeof LimitWindow>
