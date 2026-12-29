/**
 * 작업 현황에 쓰는 대화의 줄 (12/23, 명세 127): 한 대화가 맡긴 대화 · 작업에 이은 대화 · 관련 대화의 지금 상태. 화면에만 준다:
 * 중앙 에이전트에게 주는 목록(agentKid.ts kidOf · digestOf)과 깨우는 일은 그대로다.
 * 모델을 부르지 않는다. 요청 요약과 「지금」은 대화에 이미 있는 글에서 고른다. 작업마다의 상태는 화면(workLines.ts)이 이 줄로 정한다.
 */
import { chatWorking } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID, type ChatItem, type QueueWhy } from '@rw/core/contract/agentChats'
import type { BoardAsk, BoardKid, ChatBoard } from '@rw/core/contract/agentBoard'
import { TALK_WAIT_MIN } from '@rw/core/contract/agentTalk'
import { apiLimitKind } from './agentApiLimit.js'
import { queueLine } from './appMemory.js'
import { rowOf } from './agentChatsBase.js'
import { LIVE, type Stored } from './agentChatsStored.js'
import { kidReport, oneLine } from './agentCentralDigest.js'
import { alarmAt, pendingWait } from './agentJobs.js'
import { kidOf, waitingCard } from './agentKid.js'
import { AGENT_NAME } from './agentKinds.js'
import { lastError } from './agentLastError.js'
import { clockOf } from './clockText.js'
import { noteOf } from './agentWork.js'
import { t } from './i18n.js'
import type { TalkAsk } from './talkLedger.js'
import { scanTasks } from './tasks.js'
import type { Workbench } from './workbench.js'

const BRIEF_CHARS = 160
const NOW_CHARS = 160

/** 글의 첫 뜻 있는 줄: 제목 줄 · 「…:」로 끝나는 머리 줄은 건너뛰고, 목록 · 굵은 글 표시를 뗀다 */
export function firstLine(text: string, n: number): string | undefined {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !/^(```|---+$|\|)/.test(l))
  const bare = (l: string) => l.replace(/^(#{1,6}|[-*•>]|\d+[.)])\s+/, '').replace(/\*\*|`/g, '').trim()
  const line = lines.find((l) => !/^#{1,6}\s/.test(l) && !/[:：]$/.test(bare(l))) ?? lines[0]
  return line === undefined ? undefined : oneLine(bare(line), n)
}

/** 시각을 24시간으로: 「1:20pm」 → 「13:20」 */
const hour24 = (s: string) => s.replace(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i, (_, h: string, m: string | undefined, p: string) => `${String(Number(h) % 12 + (/pm/i.test(p) ? 12 : 0)).padStart(2, '0')}:${m ?? '00'}`)

/**
 * 구독 사용량 한도로 멈춘 오류인가. until = 오류 글에 적힌 풀리는 때 (예: 「You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)」 → 13:20).
 * 콘솔(API) 지출 한도는 agentApiLimit.ts가 따로 안내하므로 여기서 잡지 않는다
 */
export function limitOf(error: string): { until?: string } | undefined {
  if (apiLimitKind(error) || !/(?:hit|reached) your [^\n]{0,40}\blimit\b|usage limit reached/i.test(error)) return undefined
  const until = /\bresets?\s+(?:at\s+)?([^\n(|]+)/i.exec(error)?.[1]?.trim().replace(/[.\s·]+$/, '')
  return until ? { until: hour24(until) } : {}
}

/** The last text since the last instruction. An app notice (auto) or a message still in line (queued) is not a new instruction, so the text before it stays */
function lastText(items: readonly ChatItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user' && !it.auto && !it.queued) return undefined
    if (it.kind === 'text' && !it.sub && it.text.trim()) return firstLine(it.text, NOW_CHARS)
  }
  return undefined
}

/** 「지금」: 앞에 있는 것이 이긴다 */
function nowOf(c: Stored, row: ReturnType<typeof rowOf>, error: string | undefined, limit: { until?: string } | undefined, why?: BoardMore['why'], goes?: string): string | undefined {
  if (row.waiting) return firstLine(row.waiting.text, NOW_CHARS)
  if (c.handedTo) return t(`${AGENT_NAME[c.handedTo.agent]}에 넘김`, `Handed over to ${AGENT_NAME[c.handedTo.agent]}`)
  const wait = limit && pendingWait(c)
  if (wait) return t(`사용량 한도로 멈춤. ${wait.title}`, `Stopped by the usage limit. ${wait.title}`)
  if (limit) return limit.until ? t(`사용량 한도로 멈춤. ${limit.until}에 풀립니다`, `Stopped by the usage limit. It resets at ${limit.until}`) : t('사용량 한도로 멈춤', 'Stopped by the usage limit')
  if (c.state === 'error') return firstLine(error ?? '', NOW_CHARS)
  if (c.state === 'queued') return queueLine(why)
  if (goes) return goes
  if (c.state === 'idle' && c.pr && c.ci && !c.merged) {
    return c.ci === 'pending' ? t('검사 결과를 기다립니다', 'Waiting for the check results') : c.ci === 'failed' ? t('검사가 실패했습니다', 'The checks failed') : t('검사를 통과했습니다', 'The checks passed')
  }
  const report = c.state === 'idle' ? kidReport(c.items) : undefined
  // 보고의 첫 줄은 「- 결론: …」이다(옛 보고는 바꾼 것): 이름표를 뗀다
  return (report && firstLine(report, NOW_CHARS)?.replace(/^(결론|변경|바꾼 것|Conclusion|Changed)[:：]\s*/, '')) || lastText(c.items) || c.todos.find((x) => x.state === 'in_progress')?.text || c.summary && firstLine(c.summary, NOW_CHARS) || undefined
}

/** 화면의 한 줄. central = 중앙이 허락에 답할 수 있는 대화 (중앙의 하위 대화 · 피드백 대화), why = 줄 선 까닭, goes = 쉬지만 다시 깨어날 까닭 (goesOf), from = 이 대화에 일을 넘긴 대화 */
export function boardKid(c: Stored, o: { central: boolean; loose?: boolean; feedback?: ReadonlyMap<string, string>; why?: BoardMore['why']; goes?: string; from?: Stored }): BoardKid {
  const { bundle: _b, summary: _s, report: _r, reported: _d, ...all } = kidOf(c)
  // 질문 카드는 허락 카드처럼 줄 아래에 펼치지 않고 「답하기 ›」로 그 대화에 가서 답한다 (12/27)
  const { wait: _w, ask: _a, ...bare } = all
  const question = !!waitingCard(c)?.questions
  const kid: typeof all = question ? bare : all
  const row = rowOf(c)
  const error = c.state === 'error' ? lastError(c.items) : undefined
  const limit = error === undefined ? undefined : limitOf(error)
  // 허락은 크리티컬하거나, 중앙이 답하지 않는 대화의 것이거나, 다시 켠 뒤 남은 카드면 사용자 차례. 계획 · 시안 · 에이전트의 물음은 늘
  const turn = question || (kid.wait ? kid.wait !== 'ask' || !!kid.ask?.critical || !o.central || c.state !== 'waiting' : !!row.asks)
  const asked = c.feedback && o.feedback?.get(c.feedback)
  const first = c.items.find((it) => it.kind === 'user' && !it.auto)
  const brief = asked ? firstLine(asked, BRIEF_CHARS) : first?.kind === 'user' ? firstLine(first.text, BRIEF_CHARS) : undefined
  // 다시 깨어날 것이 있어도 사용자의 답을 기다리면 그것이 먼저다
  const goes = c.state === 'idle' && !turn ? o.goes : undefined
  const line = nowOf(c, row, error, limit, o.why, goes), to = o.from?.handedTo && AGENT_NAME[o.from.handedTo.agent]
  const now = to ? [t(`${to}에 넘김`, `Handed over to ${to}`), line].filter(Boolean).join(' · ') : line
  return {
    ...kid, ...(brief && brief !== c.title && { brief }), ...(now && { now }), ...(limit && { limited: true as const }),
    ...(turn && { turn: true as const }), ...(row.asks && { asks: true as const }), ...(o.loose && { loose: true as const }), ...(goes && { goes: true as const }),
  }
}

const keysOf = (c: Stored) => [...(c.feedback ? [c.feedback] : []), ...(c.bundle ?? [])]
/**
 * 같은 피드백을 두 대화가 맡았으면 먼저 보일 것: 답을 기다리는 것 → 일하는 것 → 그 밖 → 보관 · 합쳐진 것.
 * A resting conversation must not hide the one that works on the feedback only because a CI or merge notice touched it later
 */
const weight = (c: Stored) => (c.archived || c.merged ? 0 : rowOf(c).wait ? 3 : LIVE.has(c.state) ? 2 : 1)
/** 오류 · 멈춤은 무게가 아니라 순서다: 무게에 넣으면 실패한 옛 대화가, 다시 맡아 PR을 올리고 쉬는 하위 대화를 가린다 */
const halted = (c: Stored) => Number(c.state === 'error' || c.state === 'stopped')

/** 한 피드백에 한 줄 (명세 127 C1). 맡은 피드백이 모두 앞의 줄에 있으면 뺀다. 무게가 같으면 맡긴 대화(parent) → 오류 · 멈춤 → 늦게 움직인 대화 차례다 */
export function onePerFeedback(chats: Stored[]): Stored[] {
  const seen = new Set<string>()
  return [...chats].sort((a, b) => weight(b) - weight(a) || Number(!!b.parent) - Number(!!a.parent) || halted(b) - halted(a) || b.updated.localeCompare(a.updated)).filter((c) => {
    const keys = keysOf(c)
    if (keys.length && keys.every((k) => seen.has(k))) return false
    for (const k of keys) seen.add(k)
    return true
  })
}

/** 프로젝트의 주 대화가 연 대화인가 (agentTalk.ts openByMain: parent를 적지 않고 첫 지시의 출처와 주 대화의 줄로만 남긴다) */
const openedBy = (c: Stored, main: string) => c.items.some((it) => it.kind === 'user' && it.from?.what === 'open' && it.from.id === main)

/** 주 대화가 연 대화를 가리는 물음 하나로 (그 대화의 줄은 한 번만 읽는다) */
function openedTest(main: Stored): (k: Stored) => boolean {
  const lines = new Set(main.items.flatMap((it) => (it.kind === 'talk' && it.what === 'open' ? [it.to.id] : [])))
  return (k) => lines.has(k.id) || openedBy(k, main.id)
}

/** 넘긴 일을 지금 가진 대화 (한도로 Codex · 다른 계정에 넘김, agentHandOver.ts). 넘겨받은 대화를 지웠으면 마지막으로 남은 대화 */
export function ownerOf(c: Stored, byId: ReadonlyMap<string, Stored>): Stored {
  const seen = new Set<string>()
  let o = c
  while (o.handedTo && !seen.has(o.id)) { seen.add(o.id); const next = byId.get(o.handedTo.id); if (!next) break; o = next }
  return o
}

/** 쉬는 대화가 다시 깨어날 까닭 (12/27): 확인 예약 · 뒤에서 도는 일 · 부탁의 답 · 다시 맡긴 대화. 하나라도 있으면 멈춘 것이 아니다. opened = 그 대화가 다시 맡긴 대화도 볼 것인가 */
export function goesOf(c: Stored, byId: ReadonlyMap<string, Stored>, asks: readonly TalkAsk[], opened = true): string | undefined {
  if (c.state !== 'idle' || c.archived) return undefined
  const at = alarmAt(c)
  if (at) return t(`계산이 도는 중 · ${clockOf(new Date(at))}에 결과를 확인합니다`, `Running · checks the result at ${clockOf(new Date(at))}`)
  if (c.tasks) return t('뒤에서 도는 일이 끝나면 이어서 합니다', 'Continues when its background work ends')
  const to = asks.find((a) => a.from === c.id), other = to && byId.get(to.to)
  if (other) return t(`「${other.title}」의 답을 기다립니다`, `Waits for an answer from "${other.title}"`)
  if (!opened || !c.main) return undefined
  const mine = openedTest(c), n = [...byId.values()].filter((k) => k.id !== c.id && k.rid === c.rid && chatWorking(k) && mine(k)).length
  return n ? t(`주 대화가 다시 맡긴 대화 ${n}개가 일하는 중`, `${n} conversation${n > 1 ? 's' : ''} it handed work to ${n > 1 ? 'are' : 'is'} working`) : undefined
}

/** 주 대화가 맡기지 않은 같은 프로젝트의 대화 가운데 보일 것 (12/27): 할 일이 있으면 작업 목록에, 묻기만 했으면 움직이는 동안만 「관련 대화」에 */
function areaOf(k: Stored, main: Stored): 'work' | 'ask' | undefined {
  if (k.rid !== main.rid || k.id === main.id || k.main || k.archived || k.retired || k.handedTo || k.machine || k.asked || k.screen || k.debate || k.rid === DEBATE_RID) return undefined
  if (noteOf(k)?.items.some((x) => x.stage === 'todo' || x.stage === 'doing')) return 'work'
  return k.merged ? undefined : 'ask'
}

export interface BoardMore { /** 줄 선 까닭. restart = 업데이트 기다림 */ why?: QueueWhy | 'restart'; /** 답을 기다리는 부탁 모두 (talkLedger.ts) */ asks?: readonly TalkAsk[] }

/** 대화 하나의 작업 현황. feedback = 피드백 키마다 본문, why = 줄 선 까닭 (agentChatsView.ts waitWhy) */
export function boardOf(c: Stored, all: Iterable<Stored>, feedback: ReadonlyMap<string, string>, { why, asks = [] }: BoardMore = {}): ChatBoard {
  const central = c.rid === CENTRAL_RID, byId = new Map([...all].map((k) => [k.id, k]))
  const opened = c.main ? openedTest(c) : () => false
  const mine = (k: Stored) => k.parent === c.id || opened(k)
  const loose = (k: Stored) => central && !!k.feedback && !mine(k)
  const others = (ks: Stored[]) => [...new Set(ks)].filter((k) => k.id !== c.id && k.rid !== CENTRAL_RID)
  // 작업에 이은 대화는 늘 보낸다: 같은 피드백을 맡은 다른 대화에 가려 「지운 대화」로 보이지 않게
  const linked = others((noteOf(c)?.items ?? []).flatMap((x) => x.chats ?? []).flatMap((k) => byId.get(k.id) ?? []).map((k) => ownerOf(k, byId)))
  const taken = new Set(linked.flatMap(keysOf)), isLinked = new Set(linked)
  const free = others([...byId.values()].filter((k) => k.id !== c.id && k.rid !== CENTRAL_RID && (mine(k) || loose(k))).map((k) => ownerOf(k, byId)))
    .filter((k) => !isLinked.has(k) && !(k.feedback && keysOf(k).every((x) => taken.has(x))))
  const line = (k: Stored) => boardKid(k, { central: (central && mine(k)) || !!k.feedback, loose: !isLinked.has(k) && loose(k), feedback, why, goes: goesOf(k, byId, asks), from: k.handedFrom ? byId.get(k.handedFrom) : undefined })
  const kids = [...linked, ...onePerFeedback(free)].map(line)
  const known = new Set(kids.map((k) => k.id))
  const area = c.main ? [...byId.values()].flatMap((k): BoardKid[] => {
    const where = known.has(k.id) ? undefined : areaOf(k, c)
    if (!where) return []
    const row = line(k)
    return where === 'ask' && !chatWorking(k) && !row.goes && !row.turn ? [] : [{ ...row, area: where, opened: k.parent && byId.get(k.parent)?.rid === CENTRAL_RID ? 'central' : 'me' }]
  }) : []
  const held = central ? (c.held ?? []).map((h) => { const brief = firstLine(h.task, BRIEF_CHARS); return { title: h.title, ...(brief && brief !== h.title && { brief }), ...(h.at && { at: h.at }), ...(h.work && { work: h.work }) } }) : []
  const talk = asks.flatMap((a): BoardAsk[] => {
    const other = a.from === c.id ? byId.get(a.to) : a.to === c.id ? byId.get(a.from) : undefined
    return other ? [{ id: other.id, rid: other.rid, title: other.title, what: a.from === c.id ? 'sent' : 'got', text: firstLine(a.text, NOW_CHARS) ?? '', at: new Date(a.due - TALK_WAIT_MIN * 60_000).toISOString() }] : []
  })
  return { kids: [...kids, ...area], ...(held.length && { held }), ...(talk.length && { asks: talk }) }
}

/** 그 대화 자신의 지금 상태: 직접 하는 작업은 이것으로 「진행 중 · 멈춤 · 내 차례」를 정한다. 맡긴 대화가 일하는 것은 직접 하는 일이 도는 것이 아니다 */
export const boardSelf = (c: Stored, all: Iterable<Stored>, { why, asks = [] }: BoardMore = {}): BoardKid =>
  boardKid(c, { central: false, why, goes: goesOf(c, new Map([...all].map((k) => [k.id, k])), asks, false) })

/** 프로젝트 대화의 줄에 작업 노트를 잇는다 (형식 2 작업은 대화마다 하나). wbOf = 등록한 프로젝트의 workbench, 없으면 undefined */
export function withTasks(b: ChatBoard, wbOf: (rid: string) => Workbench | undefined): ChatBoard {
  const notes = new Map<string, string>()
  for (const rid of new Set(b.kids.map((k) => k.rid).filter((r) => !r.startsWith('_')))) {
    const wb = wbOf(rid)
    for (const x of wb ? scanTasks(wb).tasks : []) if (x.format === 2 && x.v2?.chat) notes.set(x.v2.chat, x.id)
  }
  return notes.size ? { ...b, kids: b.kids.map((k) => { const task = notes.get(k.id); return task ? { ...k, task } : k }) } : b
}
