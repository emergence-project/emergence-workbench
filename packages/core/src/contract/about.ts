/**
 * 소개 절 확인 기록 API의 계약 (피드백 폴더 about.yaml, 서버 aboutChecks.ts · routes/about.ts, 화면 api/about.ts · aboutChecks.ts).
 * 11/11 「안 C′」: 확인 단위는 절 하나, 확인함은 확인한 때의 PR 번호로 계산한다.
 */
import { z } from 'zod'

/** 절 하나의 기록 */
export const AboutCheck = z.object({
  /** 확인한 때 그 절의 마지막 PR (PR이 없던 절은 0) */
  checked: z.number().int().optional(),
  /** 확인한 날 (YYYY-MM-DD) */
  at: z.string().optional(),
  /** 고쳐 보낸 때 그 절의 마지막 PR */
  sentPr: z.number().int().optional(),
  /** 고쳐 보낸 시각 */
  sent: z.string().optional(),
  /** 업데이트 줄마다 확인한 날 (PR 번호 → YYYY-MM-DD, 11/20 시안 2절) */
  ok: z.record(z.string(), z.string()).optional(),
}).strict()

export const AboutChecks = z.object({
  /** 피드백 폴더가 있어 기록할 수 있는지 */
  enabled: z.boolean(),
  /** 기록 파일이 있는지 (없으면 아직 확인을 시작하지 않은 것: 확인 전을 세지 않는다) */
  exists: z.boolean(),
  /** 키는 <쪽>/<절> */
  sections: z.record(z.string(), AboutCheck),
  /** PR 번호 → 합친 날 (이력 보기, 앱 저장소가 없으면 빈 표) */
  prDates: z.record(z.string(), z.string()),
  /** PR 번호 → 업데이트 제목 (소개 이력 사이드바, 설정 › 업데이트 이력과 같은 말. 앱 저장소가 없으면 빈 표) */
  prTitles: z.record(z.string(), z.string()),
  /** PR 번호 → 그 업데이트의 커밋 (이력 카드 번호의 툴팁. 앱 저장소가 없으면 빈 표) */
  prCommits: z.record(z.string(), z.string()),
}).strict()

export const AboutCheckBody = z.object({
  key: z.string().min(1).max(200),
  action: z.enum(['check', 'ok', 'sent']),
  /** check · sent: 그때 그 절의 마지막 PR (없으면 0). ok: 확인한 업데이트 */
  pr: z.number().int().min(0),
})

/** GET /api/about/changes?pr=N */
export const AboutChangesQuery = z.object({ pr: z.coerce.number().int().positive() })

/** 업데이트 하나가 소개 글에서 바꾼 것 (GET /api/about/changes?pr=N) */
export const AboutChanges = z.object({
  pr: z.number().int(),
  /** 새로 생긴 문장 (한국어 · 영어 소스 둘 다. 화면이 지금 본문에서 찾는다) */
  sentences: z.array(z.string()),
  /** 커밋 본문의 요약 줄 */
  summary: z.array(z.string()),
}).strict()

export type AboutChanges = z.infer<typeof AboutChanges>
export type AboutCheck = z.infer<typeof AboutCheck>
export type AboutChecks = z.infer<typeof AboutChecks>
export type AboutCheckBody = z.infer<typeof AboutCheckBody>

/** GET /api/about/guide: 에이전트가 읽는 소개 절 (MCP about · pnpm agent:about과 같은 계산, about-guide.ts) */
export const AboutGuideQuery = z.object({
  section: z.string().max(200).optional(),
  file: z.string().max(500).optional(),
  tool: z.string().max(100).optional(),
  lang: z.enum(['ko', 'en']).optional(),
})

export const AboutGuide = z.object({
  /** 물음이 비면 목록 한 줄씩, 있으면 맞는 절의 전문 */
  text: z.string(),
  /** 맞은 절 키 */
  keys: z.array(z.string()),
  /** 읽지 못한 절 파일 (형식 오류) */
  errors: z.array(z.string()),
}).strict()

export type AboutGuideQuery = z.infer<typeof AboutGuideQuery>
export type AboutGuide = z.infer<typeof AboutGuide>

/** 받는 지침을 보이는 대화 종류 (서버 agentGuide.ts GUIDE_KINDS와 같은 목록) */
export const AGENT_GUIDE_KINDS = ['outside', 'app', 'feedback', 'central', 'project'] as const

/** GET /api/agent-guide?kind=&project=: 그 종류의 대화가 받는 지침 (12/4 D1, 설정 › 에이전트 › 받는 지침 · 프로젝트 정보 › 규칙) */
export const AgentGuideQuery = z.object({
  kind: z.enum(AGENT_GUIDE_KINDS),
  /** kind가 project일 때 그 연구 (없으면 저장소 규칙 층이 빈다) */
  project: z.string().max(200).optional(),
})

export const AgentGuide = z.object({
  kind: z.enum(AGENT_GUIDE_KINDS),
  /** 프롬프트에 넣는 글 그대로 */
  text: z.string(),
}).strict()

/** GET /api/agent-guide/skills?kind=&project=: 그 종류의 대화가 받는 스킬 (12/5 할 일 34). 이름이 같으면 사용자 스킬만 든다 */
export const AgentGuideSkills = z.object({
  /** ~/.claude/skills 의 이름 */
  user: z.array(z.string()),
  /** 작업 폴더 저장소의 .claude/skills. section = 그 스킬의 정본인 소개 절 (<쪽>/<절>) */
  repo: z.array(z.object({ name: z.string(), section: z.string().optional() }).strict()),
}).strict()
export type AgentGuideSkills = z.infer<typeof AgentGuideSkills>

/** GET /api/agent-guide/protected: 보호 경로 목록 (12/4 D3, 소개 › 개발 원칙 「허락 없이 고치지 않는 것」). 읽지 못하면 paths가 null */
export const ProtectedList = z.object({
  paths: z.array(z.string()).nullable(),
  /** 목록의 줄마다 한 묶음. 줄을 나눠 읽지 못하면 null (그때는 고치지 못한다) */
  groups: z.array(z.object({ ko: z.string(), en: z.string(), paths: z.array(z.string()) }).strict()).nullable(),
  /** 이 앱에서 고칠 수 있는가 (앱 저장소에 PR을 여는 앱만) */
  editable: z.boolean(),
}).strict()
export type ProtectedList = z.infer<typeof ProtectedList>

/** PUT /api/agent-guide/protected/edit: 묶음마다의 경로와 (고쳤으면) 한국어 설명 (화면의 사용자만) */
export const ProtectedEditBody = z.object({ groups: z.array(z.array(z.string().max(200)).max(50)).max(20), labels: z.array(z.string().max(200)).max(20).optional() }).strict()
/** POST /api/agent-guide/protected/pick: Finder · 탐색기로 고른 폴더를 목록에 적는 꼴로 (앱 저장소 기준 · ~/). 취소하면 null */
export const ProtectedPicked = z.object({ path: z.string().nullable() }).strict()
export type ProtectedPicked = z.infer<typeof ProtectedPicked>
/** 저장한 목록의 PR 하나 (GET · PUT · DELETE /api/agent-guide/protected/edit). 없으면 edit이 null */
export const ProtectedEdit = z.object({
  edit: z.object({
    state: z.enum(['opening', 'waiting', 'failed']),
    added: z.array(z.string()),
    removed: z.array(z.string()),
    /** 바꾼 묶음 설명 (12/8) */
    relabeled: z.array(z.object({ from: z.string(), to: z.string() }).strict()).optional(),
    url: z.string().optional(),
    /** PR 번호 */
    pr: z.number().optional(),
    ci: z.enum(['running', 'ok', 'failed']).optional(),
    error: z.string().optional(),
  }).strict().nullable(),
}).strict()
export type ProtectedEditBody = z.infer<typeof ProtectedEditBody>
export type ProtectedEdit = z.infer<typeof ProtectedEdit>

export type AgentGuideQuery = z.infer<typeof AgentGuideQuery>
export type AgentGuide = z.infer<typeof AgentGuide>
