/**
 * 대화가 쓰는 바깥 MCP 서버 (설정 › 에이전트 › 에이전트 도구와 연결 › 대화가 쓰는 도구, 12/2 시안 「에이전트 설정 탭 넷」 4절).
 * 목록은 대화가 도는 컴퓨터의 Claude Code 사용자 설정(~/.claude.json mcpServers)이고, 쓰는 환경(명세 138)은 그 컴퓨터의 앱 설정에 둔다.
 * 서버 routes/agentMcp.ts · 화면 api/agentMcp.ts. 화면에는 명령의 첫 낱말 · 주소의 호스트 · 열쇠 이름만 보낸다(열쇠 값 · 인자는 보내지 않는다)
 */
import { z } from 'zod'
import { CHAT_ENVS, CONV_KINDS } from '../agent-kinds.js'

/** 옛 「쓰는 대화」: 모든 대화 · 쓰지 않음 · 한 종류. 앞 버전의 앱과 주고받고, 앞 버전이 적은 값을 옮길 때만 쓴다 (서버 agentMcp.ts envsFromUse) */
export const McpUse = z.union([z.literal('all'), z.literal('off'), z.enum(CONV_KINDS)])
export const MCP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/

export const AgentMcpServer = z.object({
  name: z.string(),
  type: z.enum(['stdio', 'http', 'sse']),
  /** 어디서 도나: 명령이면 명령의 첫 낱말(npx · uvx …), 주소면 호스트 */
  where: z.string(),
  /** 열쇠 이름 (환경 변수 · 머리). 값은 보내지 않는다 */
  keys: z.array(z.string()),
  use: McpUse,
  /** 쓰는 환경. 앞 버전의 서버가 보낸 답에는 없다: 받은 컴퓨터가 use로 채운다 (서버 routes/agentMcp.ts) */
  envs: z.array(z.enum(CHAT_ENVS)).optional(),
}).strict()

export const AgentMcpList = z.object({
  servers: z.array(AgentMcpServer),
  /** 이 컴퓨터에 Claude Code가 있어 더하고 뺄 수 있나 */
  canEdit: z.boolean(),
  /** 서버를 쓰는 맥: 서버의 목록 */
  place: z.object({ server: z.string() }).strict().optional(),
}).strict()

const Key = z.object({ name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/), value: z.string().min(1).max(4000) }).strict()
/** 더하기: 명령(줄 하나, 띄어 쓴 인자) 또는 주소 하나. 열쇠는 명령이면 환경 변수, 주소면 머리 */
export const AgentMcpAddBody = z.object({
  name: z.string().regex(MCP_NAME_RE),
  command: z.string().min(1).max(1000).optional(),
  url: z.string().url().max(1000).optional(),
  keys: z.array(Key).max(10).default([]),
  use: McpUse.default('all'),
}).strict().refine((b) => !!b.command !== !!b.url, { message: 'Expected a command or a URL' })
/** 환경 하나에서 켜고 끈다. { use }는 앞 버전의 앱이 보낸다 */
export const AgentMcpUseBody = z.union([z.object({ env: z.enum(CHAT_ENVS), on: z.boolean() }).strict(), z.object({ use: McpUse }).strict()])

export type McpUse = z.infer<typeof McpUse>
export type AgentMcpServer = z.infer<typeof AgentMcpServer>
export type AgentMcpList = z.infer<typeof AgentMcpList>
export type AgentMcpAddBody = z.input<typeof AgentMcpAddBody>
export type AgentMcpUseBody = z.infer<typeof AgentMcpUseBody>
