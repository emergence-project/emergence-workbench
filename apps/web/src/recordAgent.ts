import { isCustomAgent } from './agentKind'
import type { AgentKind } from './api'

/**
 * 기록에서 부른 에이전트 (12/26 사용자 결정 「@를 붙일 때 에이전트를 나타내는 알약으로」).
 * 파일에는 글 맨 앞의 `@codex …`로 남고, 화면에서는 그 앞부분을 알약으로 보인다. 여기는 글을 읽고 만드는 것만.
 */
export const CALL_NAMES: Partial<Record<AgentKind, string>> = { 'claude-code': 'claude', codex: 'codex', gemini: 'gemini' }
const KIND: Record<string, AgentKind> = { claude: 'claude-code', codex: 'codex', gemini: 'gemini' }
export type ComposerKind = '메모' | '할 일' | '질문'

/** 글 맨 앞에서 부른 에이전트와 그 뒤의 글 */
export function leadAgent(text: string): { agent: AgentKind; rest: string } | null {
  const custom = /^\s*@(x-[A-Za-z][A-Za-z0-9]{0,23})(?:[ \t]|(?=\n)|$)/.exec(text)
  if (custom && isCustomAgent(custom[1])) return { agent: custom[1], rest: text.slice(custom[0].length) }
  const m = /^\s*@(claude|codex|gemini)(?:[ \t]|(?=\n)|$)/i.exec(text)
  return m ? { agent: KIND[m[1]!.toLowerCase()]!, rest: text.slice(m[0].length) } : null
}
export const withAgent = (agent: AgentKind, rest: string): string => `@${CALL_NAMES[agent] ?? agent} ${rest}`

/** 적던 글에서 이름을 끝까지 적은 @에이전트를 빼낸다. at = 빼낸 자리 (커서를 둘 곳) */
export function takeCall(text: string): { agent: AgentKind; rest: string; at: number } | null {
  const m = /(^|\s)@(claude|codex|gemini)(?=$|[\s.,!?:;)])[ \t]?/i.exec(text)
  if (!m) return null
  const at = m.index + m[1]!.length
  return { agent: KIND[m[2]!.toLowerCase()]!, rest: text.slice(0, at) + text.slice(m.index + m[0].length), at }
}

export interface Said { text: string; kind: ComposerKind }
/** 입력란에 보일 것. 할 일은 에이전트를 부르지 않으므로 글 그대로 */
export function readSaid(d: Said): { kind: ComposerKind; agent: AgentKind | null; body: string } {
  const lead = d.kind === '할 일' ? null : leadAgent(d.text)
  return lead ? { kind: '질문', agent: lead.agent, body: lead.rest } : { kind: d.kind, agent: null, body: d.text }
}
/** 글 칸에 적었다: 부른 에이전트를 지키고, 새로 부르면 바꾼다. at이 있으면 커서를 그 자리로 */
export function writeBody(d: Said, body: string): Said & { at?: number } {
  if (d.kind === '할 일') return { text: body, kind: d.kind }
  const now = readSaid(d), call = takeCall(body), agent = call?.agent ?? now.agent
  if (call) return { text: withAgent(call.agent, call.rest), kind: '질문', at: call.at }
  // 이름을 끝까지 치면 바로 알약이 되니, 이어서 치는 띄어쓰기는 글이 아니다
  if (agent && !now.body && body === ' ') return { text: d.text, kind: '질문' }
  return { text: agent ? withAgent(agent, body) : body, kind: agent ? '질문' : d.kind }
}
/** 종류를 골랐다: 질문은 마지막에 부른 에이전트를 붙이고, 메모 · 할 일은 부르지 않는다 */
export function chooseKind(d: Said, kind: ComposerKind, last: AgentKind): Said {
  const { agent, body } = readSaid(d), lead = leadAgent(body), plain = lead?.rest ?? body
  if (kind === '질문') return { kind, text: withAgent(agent ?? lead?.agent ?? last, plain) }
  // 할 일에 글자로 적은 부르기는 할 일일 때만 글이다: 메모에 남으면 곧바로 질문이 된다
  return { kind, text: kind === '메모' ? plain : body }
}
/** 부를 에이전트를 바꾼다. null이면 부르지 않는 질문으로 남는다 */
export const chooseAgent = (d: Said, agent: AgentKind | null): Said =>
  ({ kind: '질문', text: agent ? withAgent(agent, readSaid(d).body) : readSaid(d).body })
/** 보낼 글이 있나: 부르기만 한 것은 빈 것이다 */
export const hasSaid = (d: Said): boolean => readSaid(d).body.trim() !== ''

/** 첫 줄을 제목으로 보일 수 있는 길이 */
const TITLE_MAX = 60
/** 목록 · 제목 · 표 · 코드 · 수식으로 시작하면 첫 줄만 떼어 낼 수 없다 */
const BLOCK = /^(?:[-*+•]\s|\d+[.)]\s|#{1,6}\s|>|\||```|~~~|\$\$|\\\[|!\[)/
/** 메모 · 질문의 첫 줄 제목 (12/26 사용자 결정 「제목 칸 없이 첫 줄을 제목처럼」). 한 줄뿐이거나 첫 줄이 길면 null: 글 그대로 보인다 */
export function firstLineTitle(text: string): { title: string; rest: string } | null {
  const body = text.trim(), cut = body.indexOf('\n')
  if (cut < 0) return null
  const title = body.slice(0, cut).trim(), rest = body.slice(cut + 1).replace(/^\s*\n/, '')
  return title.length > TITLE_MAX || BLOCK.test(title) || !rest.trim() ? null : { title, rest }
}
