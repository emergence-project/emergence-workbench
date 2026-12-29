/**
 * 중앙 방의 받는 이 (11/20 사용자 결정 "그냥 답변하면 메인 에이전트가 받고, @을 하면 특정 에이전트만 받고, 전체한테 말하는 것도 두자"):
 * 그냥 → 방장, @이름 → 부른 사람만, @모두 · @all → 모두(방장은 마지막, @all도 받자는 11/20 사용자 요청). 서버(agentRoom.ts)와 입력란의 「받는 이」가 같은 계산을 쓴다
 */
import type { AgentKind, RoomState, RoomVerdict } from './contract/agentChats.js'

const ALIAS: Record<string, AgentKind | 'all'> = { claude: 'claude-code', codex: 'codex', gemini: 'gemini', 모두: 'all', all: 'all', everyone: 'all' }
const BUILTIN_NAME: Record<string, string> = { 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini' }
/** 방에서 부르는 이름: 기본 제공 셋, 사용자가 더한 에이전트(x-이름, 12/14)는 그 이름 */
export const roomName = (a: AgentKind): string => BUILTIN_NAME[a] ?? a.replace(/^x-/, '')

/** 이름 → 에이전트. custom = 부를 수 있는 사용자가 더한 에이전트 (x-이름, 12/14, 대소문자 없이). 모르는 이름은 undefined */
function whoOf(name: string, custom: readonly AgentKind[]): AgentKind | 'all' | undefined {
  const w = name.toLowerCase()
  // hasOwn: @constructor처럼 객체가 물려받은 이름은 부른 것이 아니다
  return (Object.hasOwn(ALIAS, w) ? ALIAS[w] : undefined) ?? custom.find((c) => c.startsWith('x-') && c.slice(2).toLowerCase() === w)
}

/** 이름 뒤에 붙는 조사 · 부름말 (긴 것부터) */
const PARTICLE = '(?:에게만|한테만|에게는|한테는|에게도|한테도|는요|은요|이랑|에게|한테|하고|으로|님|씨|이|가|은|는|을|를|와|과|도|야|아|의|랑|로|께|만)(?![가-힣])'
/**
 * 대화에서 부른 이름의 꼴 (12/29): 「@Codex가」 · 「@Codex야」 · 「(@Codex)」 · 「@Codex,@Gemini」도 부른 것이다.
 * 앞은 줄 처음 · 빈칸 · 여는 괄호와 따옴표 · 쉼표라 메일 주소(a@codex.io)는 아니다. 영문 이름 뒤의 한글은 무엇이든 이름의 끝이고, 「모두」 뒤는 조사만 (「@모두들」은 아니다)
 */
const CALL = new RegExp(`(^|[\\s,(（\\[「『"'“‘·]|(?<=@[A-Za-z0-9]{1,40}${PARTICLE}))@(?:([A-Za-z][A-Za-z0-9]*)(${PARTICLE})?(?=$|[가-힣\\s,!?:;)）\\]」』"'”’·…~]|\\.(?![A-Za-z0-9])|(?<=[가-힣])@)|(모두)(${PARTICLE})?(?=$|[\\s.,!?:;)）\\]」』"'”’·…~]))`, 'g')

/** 대화의 글에서 부른 이름: @Claude · @Codex · @Gemini · @모두(@all) · 더한 에이전트. 모르는 @이름은 부른 것이 아니다 */
export function mentionsOf(text: string, custom: readonly AgentKind[] = []): (AgentKind | 'all')[] {
  const out = new Set<AgentKind | 'all'>()
  for (const m of text.matchAll(CALL)) { const a = whoOf(m[2] ?? m[4]!, custom); if (a) out.add(a) }
  return [...out]
}

/** 부른 이름(과 붙은 조사)만 뺀 글: 토론의 물음 · 기록의 물음. @property처럼 부른 것이 아닌 @단어는 그대로 둔다 (12/29) */
export function withoutCalls(text: string, custom: readonly AgentKind[] = []): string {
  const cut = text.replace(CALL, (all: string, before: string, name?: string, _p?: string, every?: string) => (whoOf(name ?? every!, custom) ? `${before}\0` : all))
  // 이름만 있던 괄호와 이름을 잇던 쉼표도 뺀다
  return cut.replace(/[(（]\0(?:\s*[,·]?\s*\0)*\s*[)）]/g, '').replace(/\0(?:\s*[,:·])?/g, '').replace(/[ \t]+/g, ' ').replace(/ (?=\n|$)|(?<=\n) /g, '').trim()
}

/**
 * 기록에서 부른 에이전트 (11/21 시안 「기록과 에이전트의 경계」 안 A3): @claude · @codex · @gemini처럼 이름을 적은 것만 부른 것이다.
 * 이름 없는 @(「10 @ 5 K에서 잰 값」)와 @모두는 글이다 (12/27 사용자 결정: 입력란이 알약으로 보이는 것과 같게). 부르지 않은 글은 null
 * 대화보다 좁게 읽는다: 앞은 줄 처음이나 빈칸, 뒤는 빈칸 · 문장 부호 · 끝이고 조사는 붙이지 않는다
 */
export function calledAgent(text: string): AgentKind | null {
  for (const m of text.matchAll(/(?:^|\s)@([A-Za-z][A-Za-z0-9]*)(?=$|[\s.,!?:;)])/g)) { const a = whoOf(m[1]!, []); if (a && a !== 'all') return a }
  return null
}

/** 받는 이: others = 방장이 아닌 부른 사람(방에 있는 사람만), host = 방장도 받는가. 부른 사람이 방에 없으면 방장이 받는다 */
export function routeOf(text: string, room: Pick<RoomState, 'host' | 'members'>): { others: AgentKind[]; host: boolean; all: boolean } {
  const inRoom = room.members.map((m) => m.agent).filter((a) => a !== room.host)
  const named = mentionsOf(text, inRoom), all = named.includes('all')
  const others = all ? inRoom : inRoom.filter((a) => named.includes(a))
  return { others, host: all || named.includes(room.host) || !others.length, all }
}

/** 판정 (11/20 2단계 "판정 · 검증에만 씀"): 방 사람 답의 첫 줄 「판정: 맞음 | 틀림 | 모름 — 근거」(영어 Verdict: right | wrong | unsure) */
const VERDICT_WORD: Record<string, RoomVerdict> = { 맞음: 'yes', 예: 'yes', right: 'yes', yes: 'yes', correct: 'yes', 틀림: 'no', 아니오: 'no', wrong: 'no', no: 'no', incorrect: 'no', 모름: 'unsure', unsure: 'unsure', unknown: 'unsure' }
/** 답 글의 판정 (첫 줄에 없으면 없음: 판정이 아닌 물음에는 칩을 그리지 않는다) */
export function verdictOf(text: string): RoomVerdict | undefined {
  const m = /^[\s*_>#-]*(?:판정|verdict)\s*[:：]\s*\**\s*([가-힣]+|[A-Za-z]+)/i.exec(text.trimStart().split('\n')[0] ?? '')
  return m ? VERDICT_WORD[m[1]!.toLowerCase()] : undefined
}
/** 한 차례의 판정 모음: 일치(같은 판정이 모두) · 엇갈림 */
export function tallyOf(votes: RoomVerdict[]): { agree: boolean; top: RoomVerdict; count: number; total: number } | undefined {
  const known = votes.filter((v) => v !== 'unsure')
  if (!votes.length) return undefined
  const n = (v: RoomVerdict) => votes.filter((x) => x === v).length
  const top = (['yes', 'no', 'unsure'] as const).reduce((a, b) => (n(b) > n(a) ? b : a))
  return { agree: known.length > 0 && known.every((v) => v === known[0]) && known.length === votes.length, top, count: n(top), total: votes.length }
}
