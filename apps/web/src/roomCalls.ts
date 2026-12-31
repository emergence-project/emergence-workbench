import { mentionsOf, roomName } from '@rw/core'
import type { AgentKind } from './api'
import { t } from './i18n'

/**
 * 중앙 입력란에서 부른 이름의 칩 (12/31 사용자 결정 「@codex 자체가 칩으로」). 기록 입력란(recordAgent.ts)과 같은 방식:
 * 보내고 남기는 글은 맨 앞의 `@Codex …` 그대로이고, 입력란에서만 그 앞부분을 칩으로 보인다. 여기는 글을 읽고 만드는 것만.
 * 조사가 붙은 이름(「@Codex가」)은 글자로 둔다: 빼면 문장이 깨진다. 그래도 부른 것이다 (core의 mentionsOf)
 */
export type Call = AgentKind | 'all'
export const callName = (c: Call): string => c === 'all' ? t('모두', 'all') : roomName(c)

/** 이름 → 부른 것. known = 방에 있는 에이전트 */
function callOf(name: string, known: readonly AgentKind[]): Call | undefined {
  const c = mentionsOf(`@${name}`, known)[0]
  return c && (c === 'all' || known.includes(c)) ? c : undefined
}
const NAME = '[A-Za-z][A-Za-z0-9]*|모두'
const LEAD = new RegExp(`^\\s*@(${NAME})(?:[ \\t\\n]|$)`)
const TYPED = new RegExp(`(?:^|\\s)@(${NAME}) $`)
/** 명령(/토론)으로 시작한 글: 이름은 명령 뒤에 있어야 읽히므로 칩으로 만들지 않는다 */
export const isCommand = (text: string): boolean => /^\s*\//.test(text)

/** 글 맨 앞에서 부른 이름들과 그 뒤의 글 */
export function splitCalls(text: string, known: readonly AgentKind[]): { calls: Call[]; body: string } {
  const calls: Call[] = []
  let body = text
  for (let m = LEAD.exec(body); m; m = LEAD.exec(body)) {
    const c = callOf(m[1]!, known)
    if (!c) break
    if (!calls.includes(c)) calls.push(c)
    body = body.slice(m[0].length)
  }
  return { calls, body }
}

/** 보내고 남길 글. 명령은 맨 앞에서만 읽히므로 이름을 뒤에, 목록 · 제목처럼 줄 처음이어야 하는 글은 다음 줄에 둔다 */
export function joinCalls(calls: readonly Call[], body: string): string {
  if (!calls.length) return body
  const names = calls.map((c) => `@${callName(c)}`).join(' ')
  if (isCommand(body)) return `${body.trimEnd()} ${names}`
  return `${names}${/^\s*(?:[-*+•#>|]|\d+[.)]\s|```|\$\$)/.test(body) ? '\n' : ' '}${body}`
}

/** 이름을 끝까지 치고 빈칸을 넣었다: 커서 바로 앞의 이름을 빼낸다. at = 빼낸 자리 (커서를 둘 곳) */
export function typedCall(body: string, caret: number, known: readonly AgentKind[]): { call: Call; body: string; at: number } | null {
  if (isCommand(body)) return null
  const m = TYPED.exec(body.slice(0, caret)), call = m && callOf(m[1]!, known)
  if (!m || !call) return null
  const at = caret - m[1]!.length - 2
  return { call, body: body.slice(0, at) + body.slice(caret), at }
}
