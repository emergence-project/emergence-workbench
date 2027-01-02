/**
 * 앱 밖 에이전트의 권한과 이력의 계약 (명세 195 PR 2, 설정 › 에이전트 › 에이전트 도구와 연결).
 * 권한은 회사마다 둔다: 읽은 내용이 가는 곳이 회사다
 */
import { z } from 'zod'

/** 이 앱을 MCP로 부르는 바깥 에이전트 (POST /setup/agents/:key/register로 버튼 하나에 등록) */
export const McpAgentKey = z.enum(['claude-desktop', 'claude-code', 'codex', 'antigravity', 'grok'])
/** 밝힌 이름으로 가른 에이전트. other = 목록에 없는 이름 */
export const OutsideKey = z.enum([...McpAgentKey.options, 'other'])
export const OutsideCompany = z.enum(['anthropic', 'openai', 'google', 'xai', 'other'])
export const COMPANY_OF: Record<z.infer<typeof OutsideKey>, z.infer<typeof OutsideCompany>> = { 'claude-desktop': 'anthropic', 'claude-code': 'anthropic', codex: 'openai', antigravity: 'google', grok: 'xai', other: 'other' }

/** 회사 하나의 권한. 읽기를 끈 곳에는 쓰지도 못한다. say = 중앙에 말하기: 중앙의 대화를 읽을 수 있을 때만(chats, scope null) 듣는다. scope = 읽을 프로젝트 id들 (null = 모든 프로젝트와 중앙 · 앱의 대화) */
export const OutsidePerms = z.object({ allowed: z.boolean(), projects: z.boolean(), library: z.boolean(), chats: z.boolean(), write: z.boolean(), say: z.boolean(), scope: z.array(z.string().max(200)).max(500).nullable() }).strict()
/** on = 맨 위의 전체 스위치. at = 그 회사의 에이전트가 마지막으로 부른 때 */
export const OutsideView = z.object({ on: z.boolean(), companies: z.array(OutsidePerms.extend({ key: OutsideCompany, at: z.string().nullable() }).strict()) }).strict()

/** PUT /setup/outside: 전체 스위치 (사용자만) */
export const OutsideOnBody = z.object({ on: z.boolean() }).strict()
/** PUT /setup/outside/:company: 보낸 칸만 바꾼다 (사용자만) */
export const OutsidePermsBody = OutsidePerms.partial().strict()
/** GET /outside/access: 앱 밖 입구가 도구마다 먼저 부른다 */
export const OutsideAllowed = z.object({ allowed: z.literal(true) }).strict()

/** app = 사용법 · 규칙 · 피드백처럼 접속만으로 쓰는 것 */
export const OutsideArea = z.enum(['app', 'projects', 'library', 'chats'])
/** 이력 한 줄: 도구를 한 번 부른 것이거나, 사용자가 권한을 바꾼 것(set). 글의 내용과 찾은 말은 적지 않는다 */
export const OutsideLogRow = z.object({
  id: z.string(), at: z.string(), company: OutsideCompany.nullable(),
  agent: OutsideKey.optional(), /** 목록에 없는 에이전트가 밝힌 이름 */ name: z.string().optional(),
  tool: z.string().optional(), area: OutsideArea.optional(), write: z.boolean().optional(),
  project: z.string().optional(), /** 노트 파일 · 개념노트 id · 대화 제목 등 */ what: z.string().optional(),
  /** refused = 권한이 없어 막음, failed = 막지는 않았지만 되지 않음 */
  result: z.enum(['refused', 'failed']).optional(),
  set: z.object({ perm: z.enum(['on', ...OutsidePerms.keyof().options]), to: z.boolean().optional(), /** 고른 프로젝트 수 (scope, null = 모두) */ count: z.number().nullable().optional() }).strict().optional(),
}).strict()
/** GET /setup/outside/log?company=&kind=&offset=: 최근 것부터. kind=changed는 고친 것 · 막힌 것 · 권한을 바꾼 것만 */
export const OutsideLogQuery = z.object({ company: OutsideCompany, kind: z.enum(['all', 'changed']).optional(), offset: z.coerce.number().int().min(0).optional() }).strict()
export const OutsideLog = z.object({ rows: z.array(OutsideLogRow), more: z.boolean() }).strict()

export type McpAgentKey = z.infer<typeof McpAgentKey>
export type OutsideKey = z.infer<typeof OutsideKey>
export type OutsideCompany = z.infer<typeof OutsideCompany>
export type OutsidePerms = z.infer<typeof OutsidePerms>
export type OutsideView = z.infer<typeof OutsideView>
export type OutsideOnBody = z.input<typeof OutsideOnBody>
export type OutsidePermsBody = z.input<typeof OutsidePermsBody>
export type OutsideAllowed = z.infer<typeof OutsideAllowed>
export type OutsideArea = z.infer<typeof OutsideArea>
export type OutsideLogRow = z.infer<typeof OutsideLogRow>
export type OutsideLogQuery = z.input<typeof OutsideLogQuery>
export type OutsideLog = z.infer<typeof OutsideLog>
