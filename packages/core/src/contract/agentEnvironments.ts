/**
 * 에이전트가 환경마다 실제로 받는 것 (명세 133 PR 3, 서버 agentEnvironments.ts · routes/agentEnvironments.ts, 화면 AgentEnvironments.tsx). 읽기만 한다.
 * 글은 대화를 열 때 쓰는 함수의 결과다. 화면용 사본이 아니다.
 */
import { z } from 'zod'
import { MyGuideState } from './settings.js'

/** 환경 다섯, 화면에 보이는 차례 (앱 문서 › 에이전트 지침의 첫 화면과 왼쪽 하위 줄이 함께 쓴다) */
export const AGENT_ENVS = ['central', 'project', 'library', 'app', 'outside'] as const
export type AgentEnv = (typeof AGENT_ENVS)[number]

/** 앱이 넣는 글의 묶음, 화면에 보이는 차례. common = 중앙이 첫 말과 따로 받는, 모든 대화가 함께 받는 줄 */
export const BRIEF_GROUPS = ['duty', 'hand', 'wake', 'decide', 'review', 'tidy', 'scope', 'notes', 'check', 'work', 'answer', 'feedback', 'parent', 'common'] as const
export type BriefGroup = (typeof BRIEF_GROUPS)[number]

/** 늘 붙지 않는 글: 이름만 보인다. memo · kids는 중앙의 첫 말에, title은 아직 제목을 짓지 않은 대화에 붙는다 */
export const BRIEF_WHENS = ['memo', 'kids', 'feedback', 'parent', 'others', 'plan', 'title'] as const
export type BriefWhen = (typeof BRIEF_WHENS)[number]

/** 앱이 거는 훅 (agentRunner.ts) */
export const AGENT_HOOKS = ['about', 'allowed', 'anchor'] as const
export type AgentHook = (typeof AGENT_HOOKS)[number]

const Words = z.object({ ko: z.string(), en: z.string() }).strict()

/** 받는 글 파일 하나 */
export const EnvFile = z.object({
  /** 그 글이 있는 저장소 기준 경로. 사용자의 공통 규칙은 rules/<이름> */
  path: z.string(),
  /** 글에서 읽은 제목. 스킬은 폴더 이름 */
  title: z.string(),
  /** app 앱의 지침, admin 관리자 앱만 받는 지침, user 사용자의 공통 규칙, repo 그 저장소의 규칙, forms 양식(답 · 물음만 늘 받음), skill 필요할 때 읽는 스킬 */
  layer: z.enum(['app', 'admin', 'user', 'repo', 'forms', 'skill']),
  /** 대화가 받는 글 (머리말을 뺀 본문). 스킬과 앱 밖 개발은 null: 앱이 넣지 않고 에이전트가 읽는다 */
  text: z.string().nullable(),
  /** 설치된 앱 판의 글이 main의 글과 다른가. 모르면(git이 없는 앱 등) false */
  changed: z.boolean(),
  /** 사용자가 내 글로 바꾼 적이 있는 앱의 글 (명세 157). text는 고른 글이다 */
  mine: MyGuideState.optional(),
}).strict()
export type EnvFile = z.infer<typeof EnvFile>

/** 앱이 넣는 글의 한 줄 */
export const EnvLine = z.object({ group: z.enum(BRIEF_GROUPS), text: z.string() }).strict()
export type EnvLine = z.infer<typeof EnvLine>

export const EnvSkill = z.object({ name: z.string(), description: z.string() }).strict()

export const AgentEnvironment = z.object({
  id: z.enum(AGENT_ENVS),
  /** 프로젝트와 라이브러리: 무엇을 연 대화인가 */
  project: z.object({ id: z.string(), title: z.string() }).strict().nullable(),
  files: z.array(EnvFile),
  /** 앱이 넣는 글, 받는 차례대로 (앱 밖 개발은 비어 있다) */
  lines: z.array(EnvLine),
  /** 받는 글 원문, 받는 차례대로. system = 시스템 프롬프트에 붙는 글, first = 첫 말 앞에 붙는 글 */
  texts: z.array(z.object({ at: z.enum(['system', 'first']), text: z.string() }).strict()),
  /** 위 원문의 글자 수와 어림한 토큰 수. 앱 밖 개발은 셀 수 없어 null */
  chars: z.number().int().nullable(),
  tokens: z.number().int().nullable(),
  /** 늘 붙지 않는 글의 이름 */
  situations: z.array(z.enum(BRIEF_WHENS)),
  /** 받는 스킬. repo = 그 저장소의 것, user = 사용자의 것. 앱 밖 개발은 user를 모르므로 비운다 */
  skills: z.object({ user: z.array(EnvSkill), repo: z.array(EnvSkill) }).strict(),
  /** null = 그 도구의 설정을 따름 (앱 밖 개발) */
  hooks: z.array(z.enum(AGENT_HOOKS)).nullable(),
  /** 앱 MCP 도구의 이름 */
  tools: z.array(z.string()),
  /** 이 컴퓨터에서 명령이 OS 격리 안에서 도는가. null = 앱이 정하지 않음 (앱 밖 개발) */
  boxed: z.boolean().nullable(),
}).strict()
export type AgentEnvironment = z.infer<typeof AgentEnvironment>

/** 지침 글 하나 (첫 화면의 상자) */
export const GuideDoc = z.object({
  path: z.string(),
  /** 글에서 읽은 제목: 머리말 title → 첫 제목 → 파일 이름. 스킬은 폴더 이름 */
  title: Words,
  /** 무엇을 정한 글인지 한 줄 (짝인 소개 절의 요약이나 스킬의 설명). 없으면 null */
  summary: Words.nullable(),
  /** 이 글을 받는 환경. 빈 목록은 필요할 때 찾아 읽는 글 */
  envs: z.array(z.enum(AGENT_ENVS)),
  /** 이 글과 짝인 소개 절 (<쪽>/<절>): 결정과 이유를 글 끝에 잇고, 옛 소개 주소를 이 글로 보낸다 */
  about: z.string().nullable(),
  /** 묶음 화면에서 이 글이 든 갈래의 이름 (양식) */
  group: Words.optional(),
}).strict()
export type GuideDoc = z.infer<typeof GuideDoc>

export const GuideDocs = z.object({
  agents: GuideDoc.nullable(),
  /** 양식 (.agents/forms/), 그 폴더의 README.md에 적은 차례대로 */
  forms: z.array(GuideDoc),
  rules: z.array(GuideDoc),
  skills: z.array(GuideDoc),
  design: GuideDoc.nullable(),
  manage: z.array(GuideDoc),
  /** 지침을 다루는 법 넷 */
  about: z.array(GuideDoc),
}).strict()
export type GuideDocs = z.infer<typeof GuideDocs>

/** GET /api/agent-environments: 첫 화면 */
export const AgentEnvironments = z.object({
  envs: z.array(z.object({ id: z.enum(AGENT_ENVS), files: z.number().int(), chars: z.number().int().nullable(), tokens: z.number().int().nullable() }).strict()),
  docs: GuideDocs,
}).strict()
export type AgentEnvironments = z.infer<typeof AgentEnvironments>

/** GET /api/agent-environments/env?id=&project= : 환경 하나. project는 프로젝트 환경에서만 보고, 없으면 첫 프로젝트 */
export const AgentEnvironmentQuery = z.object({ id: z.enum(AGENT_ENVS), project: z.string().max(200).optional() })
