/**
 * 중앙 방 (11/20 사용자 결정 "중앙 = 여럿이 말하는 방", 시안 https://claude.ai/artifact/1e4G2p1cQjgVNSSAZ9RFHr §7 추천대로):
 *
 * - 방 사람: 방장(수정을 가진 사람, 왕관) 하나와 다른 에이전트. 사용자 말고 4명까지. 권한은 요약(read, 부르면 접힌 요약) · 답변과 제안(talk, 부르면 답하고 앱 개선을 카드로 제안, 12/26) · 수정(edit, 방장).
 * - 받는 이: 그냥 말하면 방장만, @이름이면 부른 사람만, @모두면 모두. @모두에서는 다른 사람이 먼저 답하고 방장이 마지막에 정리한다 (§7-4).
 * - 초대: 사용자는 언제나, 방장은 방 규칙이 허락하면 읽기만 · 발언까지 (까닭 한 줄, 사용자가 ×로 뺀다, §7-2). 방장이 한 번에 부르는 수는 규칙의 callMax (§7-3).
 * - 방 사람은 대화 세션을 열지 않는다: 부를 때마다 최근 방 대화와 물음을 한 번 읽고 답한다(읽기만). 방장은 아직 못 본 답을 다음 차례 앞에 받는다.
 * - 1단계: 방장은 Claude(중앙 대화)로 고정이다. 수정을 다른 에이전트에게 넘기기와 그때 하위 대화 마무리(§7-5)는 미룬다(11/20 "판정 · 검증에만 씀").
 * - 2단계(11/20, 시안 https://claude.ai/artifact/R88teWLKuf7DgokaYQA61n): 판정을 물으면 방 사람은 첫 줄을 「판정: 맞음 | 틀림 | 모름 — 근거」로 답하고 앱이 읽어 칩으로 보인다.
 *   방장 정리는 세 줄까지, 여럿을 부른 차례의 판정은 토론 기록(agent-room-log.json)에 남아 사용자가 「뒤집힘」을 표시한다. 서로의 답을 따지는 토론은 따로 연 토론 대화가 맡는다(agentDebate.ts).
 * 방 상태는 설정 폴더 agent-room.json (대화 파일 폴더 agent-chats/ 옆).
 */
import fs from 'node:fs'
import path from 'node:path'
import { CENTRAL_RID, DEBATE_DEFAULT, ROOM_MAX, RoomState as RoomStateSchema, VerdictEntry as VerdictEntrySchema, type AgentKind, type VerdictEntry, type Chat, type ChatItem, type ChatMessageBody, type CentralState, type DebateSeat, type RoomMember, type RoomPerm, type RoomRules, type RoomState } from '@rw/core/contract/agentChats'
import { clip, LIVE, type AgentChatsDeps, type Stored } from './agentChats.js'
import { ANSWER_MS, boundedAsk, readOnlyAsk } from './agentReviewers.js'
import { askedText } from './roomAttach.js'
import type { OnModel } from './agentRun.js'
import type { CentralChats } from './agentCentral.js'
import { openFeedbackCard } from './agentFeedbackCard.js'
import { FeedbackCardChats } from './agentFeedbackCardChats.js'
import { SUGGEST_GUIDE, suggestionsOf } from './roomSuggest.js'
import type { CentralMemoDeps } from './agentTidy.js'
import { roomName, routeOf, verdictOf, withoutCalls } from '@rw/core'
import { z } from 'zod'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { speaker } from './agentRelay.js'
import { writeAtomic } from './fsutil.js'

export { ROOM_MAX }
const now = () => new Date().toISOString()
type Member = Extract<ChatItem, { kind: 'member' }>
const SAVED = RoomStateSchema.omit({ asking: true, log: true })
type Saved = Omit<RoomState, 'asking' | 'log'>
const LOG = z.array(VerdictEntrySchema)
const NEWS = z.array(z.string())
/** 판정 기록에 남기는 수 (오래된 것부터 버림) */
const LOG_MAX = 500
/** 참가자의 답 하나를 남기고 방장에게 넘기는 길이 (글자). 둘이 다르면 방장이 잘린 답으로 정리한다 */
const ANSWER_MAX = 8000

export const ROOM_DEFAULT: Saved = {
  host: 'claude-code',
  members: [{ agent: 'claude-code', perm: 'edit', by: 'user', at: '2026-11-20T00:00:00.000Z' }, { agent: 'codex', perm: 'talk', by: 'user', at: '2026-11-20T00:00:00.000Z' }],
  rules: { hostInvite: true, defaultPerm: 'talk', callMax: 2 },
  debate: structuredClone(DEBATE_DEFAULT),
}

export { mentionsOf, routeOf } from '@rw/core'

/** 빈 답은 답이 아니라 오류다 (12/29): 토론 · 방장의 정리가 빈 글을 답으로 읽지 않게 */
export const EMPTY = () => t('답이 비었습니다', 'The answer was empty')
const nameOf = (a: AgentKind) => roomName(a)
const PERM_EN: Record<RoomPerm, string> = { read: 'summary', talk: 'answer and suggest', edit: 'edit (host)' }

/** 방 사람에게 줄 글: 방 안내 · 최근 방 대화 · 물음. suggest = 앱 개선을 카드로 제안할 수 있음 (12/26, roomSuggest.ts) */
export function memberPrompt(c: Pick<Stored, 'items'>, me: RoomMember, host: AgentKind, q: string, from: 'user' | 'host', suggest = false): string {
  const lines: string[] = []
  for (const it of c.items.slice(-40)) {
    if (it.kind === 'user' && !it.nudge) lines.push(`${speaker(it)}: ${clip(it.text, 800)}`)
    else if (it.kind === 'text' && !it.sub) lines.push(`${nameOf(host)} (host): ${clip(it.text, 800)}`)
    else if (it.kind === 'member' && it.text) lines.push(`${nameOf(it.by)}: ${clip(it.text, 800)}`)
  }
  const recent = lines.slice(-14)
  return [
    `You are ${nameOf(me.agent)}, a member of a group conversation in Emergence Workbench, the user's research workbench app. ${nameOf(host)} is the host: it holds the edit permission and does the work (sub-conversations, files, pull requests).`,
    `Your permission is "${PERM_EN[me.perm]}". You run read-only: do not edit files, write records or run commands that change anything; answer in the room.`,
    me.perm === 'read' ? 'Answer as a short summary of at most five lines.' : 'Give a second view, a check, or what you would do differently. Be concise by default. When the question is complex or the user asks for detail, explain the grounds, counterarguments and alternatives as fully as it needs.',
    'Reply in the language the user writes (usually Korean).',
    'If you are asked for a judgment or a check (is it right, does it hold, is it safe to merge), start with exactly one line `판정: 맞음 | 틀림 | 모름 — <one-line reason>` (in English: `Verdict: right | wrong | unsure — <reason>`), then the rest of your answer. Say 모름 rather than guess. Otherwise answer normally without that line.',
    ...(suggest ? [SUGGEST_GUIDE] : []),
    ...(recent.length ? ['', 'Recent conversation in the room:', ...recent] : []),
    '', from === 'host' ? `${nameOf(host)} (host) asks you:` : 'The user asks you:', q,
  ].join('\n')
}

export class RoomChats extends FeedbackCardChats {
  protected saved: Saved
  protected readonly asking = new Map<AgentKind, number>()
  /** 방 사람이 답하는 중이면 중앙 새로 시작을 미룬다: 답이 보관한 옛 중앙에 붙어 사라질 수 있다 (11/30 검토) */
  protected override centralBusy(): boolean { return this.asking.size > 0 }
  /** 중앙 대화마다 방장에게 넘긴 마지막 항목 수 (그 뒤의 방 사람 답 · 방 소식을 다음 차례 앞에 붙인다). 오래된 줄을 잘라 낸 수(trimmed)까지 센 값이다 */
  private readonly fed = new Map<string, number>()
  /** 방장이 부른 것 가운데 아직 답하는 중인 수 (방 규칙 callMax는 이것만 센다) */
  private hostCalls = 0
  /** 이번 차례에 방장에게 덧붙일 말 (@모두: 마지막에 정리) */
  private hostLine = ''
  /** 방장이 아직 못 본 토론 결과 (다음 차례 앞에 붙인다). 앱이 다시 켜져도 남게 파일에 둔다 (12/29) */
  private readonly news: string[]
  /** 지금 보내는 말에 붙인 토론 결과의 수: 보내기에 성공해야 지운다 */
  private newsSent = 0
  /** 방에서 답하는 중인 물음을 멈추는 손잡이 (토론의 것은 agentDebate.ts) */
  private readonly askStops = new Map<AgentKind, Set<AbortController>>()
  /** 방 사람 · 토론 참가자의 답 하나를 기다리는 동안 (12/29). 전에는 Codex만 한도가 있어, 답하지 않는 에이전트가 방과 토론을 붙잡았다 */
  protected answerMs = ANSWER_MS

  constructor(deps: AgentChatsDeps, memoDeps?: CentralMemoDeps) {
    super(deps, memoDeps)
    this.saved = this.load()
    this.news = this.loadNews()
  }

  private file(): string { return path.join(path.dirname(this.deps.dir), 'agent-room.json') }
  private load(): Saved {
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.file(), 'utf8'))
      // 11/20 「독립 | 토론」 고르기는 토론 대화로 옮겼다: 옛 파일의 rules.mode는 버린다
      if (raw && typeof raw === 'object' && 'rules' in raw && raw.rules && typeof raw.rules === 'object') Reflect.deleteProperty(raw.rules, 'mode')
      const s = SAVED.safeParse(raw)
      if (s.success) return s.data
    } catch { /* 처음이거나 못 읽으면 기본 방 */ }
    return structuredClone(ROOM_DEFAULT)
  }
  private newsFile(): string { return path.join(path.dirname(this.deps.dir), 'agent-room-news.json') }
  private loadNews(): string[] {
    try { const s = NEWS.safeParse(JSON.parse(fs.readFileSync(this.newsFile(), 'utf8'))); if (s.success) return s.data } catch { /* 없거나 못 읽으면 소식 없음 */ }
    return []
  }
  protected addNews(line: string): void { this.news.push(line); writeAtomic(this.newsFile(), `${JSON.stringify(this.news, null, 2)}\n`) }
  protected save(): void { writeAtomic(this.file(), `${JSON.stringify(this.saved, null, 2)}\n`) }

  roomState(): RoomState {
    const log = this.readLog()
    return { ...structuredClone(this.saved), asking: [...this.asking.keys()], log: { total: log.length, flipped: log.filter((x) => x.flipped).length, recent: log.slice(0, 20) } }
  }

  /** 단체방이 꺼져 있으면(12/2 새 설치) 방을 보내지 않는다: 화면의 「단체방 · 토론」 칸 · @ 메뉴 · /토론이 모두 이것을 읽는다 */
  override centralState(): CentralState { const base = super.centralState(); return this.groupRoom() ? { ...base, room: this.roomState() } : base }

  /** 방 소식을 중앙 대화에 남기고(있으면) 저장한다 */
  private changed(it: Omit<Extract<ChatItem, { kind: 'room' }>, 'kind' | 'at'>): RoomState {
    this.save()
    const c = this.central()
    if (c) { c.items.push({ kind: 'room', at: now(), ...it }); this.touch(c) }
    return this.roomState()
  }

  protected member(agent: AgentKind): RoomMember {
    const m = this.saved.members.find((x) => x.agent === agent)
    if (!m) throw new WorkbenchError(404, t(`${nameOf(agent)}는 방에 없습니다`, `${nameOf(agent)} is not in the room`))
    return m
  }

  /** 초대 (사용자: 아무 권한이나 수정 말고, 방장: 규칙이 허락하면 읽기만 · 발언까지와 까닭) */
  invite(agent: AgentKind, by: 'user' | 'host', perm?: RoomPerm, reason?: string): RoomState {
    const r = this.saved
    if (by === 'host' && !r.rules.hostInvite) throw new WorkbenchError(409, t('방 규칙상 방장은 초대할 수 없습니다. 사용자에게 부탁하세요', 'Room rules do not let the host invite. Ask the user'))
    this.otherRunner(agent) // 설정에 없는 x-이름이면 여기서 알린다
    if (r.members.some((x) => x.agent === agent)) throw new WorkbenchError(409, t(`${nameOf(agent)}는 이미 방에 있습니다`, `${nameOf(agent)} is already in the room`))
    if (r.members.length >= ROOM_MAX) throw new WorkbenchError(409, t(`방에는 ${ROOM_MAX}명까지 둡니다`, `The room holds at most ${ROOM_MAX}`))
    const p = perm ?? r.rules.defaultPerm
    if (p === 'edit') throw new WorkbenchError(409, by === 'host' ? t('방장은 「요약」과 「답변 · 제안」만 줄 수 있습니다', 'The host can give only "Summary" or "Answer · suggest"') : t('수정 넘기기는 다음 단계입니다. 지금은 방장(Claude)만 수정합니다', 'Handing over edit comes next. For now only the host (Claude) edits'))
    if (by === 'host' && !reason?.trim()) throw new WorkbenchError(400, t('방장이 초대할 때는 까닭 한 줄을 적습니다', 'The host gives a one-line reason when inviting'))
    r.members.push({ agent, perm: p, by, ...(reason?.trim() && { reason: clip(reason.trim(), 200) }), at: now() })
    return this.changed({ act: 'invite', agent, perm: p, by, ...(reason?.trim() && { reason: clip(reason.trim(), 200) }) })
  }

  /** 권한 바꾸기 (사용자만). 1단계는 방장의 수정을 넘기지 않는다 */
  setPerm(agent: AgentKind, perm: RoomPerm): RoomState {
    const m = this.member(agent)
    if (agent === this.saved.host || perm === 'edit') throw new WorkbenchError(409, t('수정 넘기기는 다음 단계입니다. 지금은 방장(Claude)만 수정합니다', 'Handing over edit comes next. For now only the host (Claude) edits'))
    if (m.perm === perm) return this.roomState()
    const prev = m.perm
    m.perm = perm
    return this.changed({ act: 'perm', agent, perm, prev, by: 'user' })
  }

  /** 참가자의 모델 · 노력 (사용자만, 12/26): 다음에 부를 때부터 쓴다. 방 소식은 남기지 않는다. 방장의 모델은 중앙 대화의 설정 하나만 정본이라 여기 두지 않는다 */
  setModel(agent: AgentKind, pick: Pick<RoomMember, 'model' | 'effort'>): RoomState {
    const m = this.member(agent)
    if (agent === this.saved.host) throw new WorkbenchError(409, t('방장의 모델은 중앙 대화의 모델 설정에서 바꿉니다', "The host's model is set in the central conversation"))
    Object.assign(m, pick)
    if (m.model === 'default') delete m.model
    this.save()
    const c = this.central()
    if (c) this.touch(c)
    return this.roomState()
  }

  /** 내보내기 (사용자: 방장 말고 누구나, 방장: 자기가 초대한 사람만) */
  removeMember(agent: AgentKind, by: 'user' | 'host'): RoomState {
    const m = this.member(agent)
    if (agent === this.saved.host) throw new WorkbenchError(409, t('방장은 내보낼 수 없습니다', 'The host cannot be removed'))
    if (by === 'host' && m.by !== 'host') throw new WorkbenchError(409, t('사용자가 초대한 사람은 사용자만 내보냅니다', 'Only the user removes members the user invited'))
    this.saved.members = this.saved.members.filter((x) => x.agent !== agent)
    return this.changed({ act: 'remove', agent, by })
  }

  setRules(r: Partial<RoomRules>): RoomState {
    this.saved.rules = { ...this.saved.rules, ...r }
    return this.changed({ act: 'rules', by: 'user' })
  }

  /** 방장이 방 사람에게 묻는다 (room_ask): 한 번에 callMax까지 */
  async hostAsk(agent: AgentKind, question: string): Promise<string> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const m = this.member(agent)
    if (agent === this.saved.host) throw new WorkbenchError(400, t('방장 자신에게는 묻지 않습니다', 'The host does not ask itself'))
    // 방장이 부른 것만 센다 (11/26): asking은 사용자가 @로 부른 것 · 토론 자리의 물음도 세므로, 그것으로 재면 토론 중에는 방장이 아무도 부르지 못했다
    if (this.hostCalls >= this.saved.rules.callMax) throw new WorkbenchError(409, t(`방 규칙상 한 번에 ${this.saved.rules.callMax}명까지 부릅니다. 앞 답을 기다리세요`, `Room rules allow ${this.saved.rules.callMax} at once. Wait for the earlier answer`))
    this.hostCalls++
    try {
      const it = await this.ask(c, m, question, 'host')
      return it.text ?? t(`(답하지 못함: ${it.error ?? ''})`, `(no answer: ${it.error ?? ''})`)
    } finally { this.hostCalls-- }
  }

  /** 방 사람 하나에게 묻고 답을 방에 남긴다. asked = 붙인 것까지 담은 물음 (roomAttach.ts) */
  protected async ask(c: Stored, m: RoomMember, q: string, from: 'user' | 'host', seen: Pick<Stored, 'items'> = c, asked: string | Promise<string> = q): Promise<Member> {
    const set = { model: m.model ?? 'default', ...(m.effort && { effort: m.effort }) }
    const it: Member = { kind: 'member', at: now(), by: m.agent, ...(from === 'host' && { q: clip(q, 2000), from: 'host' }), ...(m.perm === 'read' && { fold: true }), set }
    c.items.push(it)
    this.asking.set(m.agent, (this.asking.get(m.agent) ?? 0) + 1)
    this.touch(c)
    const t0 = Date.now(), stop = new AbortController(), stops = this.askStops.get(m.agent) ?? new Set<AbortController>()
    this.askStops.set(m.agent, stops.add(stop))
    try {
      const answer = (await this.oneShot(m.agent, memberPrompt(seen, m, this.saved.host, await asked, from, this.maySuggest(m)), set, (used) => { it.used = used }, stop.signal)).trim()
      // 답하는 사이 사용자가 권한을 낮췄으면 카드를 열지 않는다: 지금 권한으로 다시 본다
      const text = this.maySuggest(m) ? this.suggest(c, m.agent, answer) : answer
      if (!text) throw new Error(EMPTY())
      it.text = clip(text, ANSWER_MAX)
      const v = verdictOf(it.text)
      if (v) it.verdict = v
    } catch (e) {
      it.error = clip(e instanceof Error ? e.message : String(e), 500)
    } finally {
      stops.delete(stop)
      const n = (this.asking.get(m.agent) ?? 1) - 1
      if (n > 0) this.asking.set(m.agent, n)
      else this.asking.delete(m.agent)
      it.seconds = Math.round((Date.now() - t0) / 1000)
      this.touch(c)
    }
    return it
  }

  /** 방에서 답하는 중인 사람을 멈춘다 (사용자, 12/29). 그 답은 「멈췄습니다」로 남고, 다른 사람의 답과 방장의 차례는 이어진다 */
  stopAsk(agent: AgentKind): RoomState {
    for (const a of this.askStops.get(agent) ?? []) a.abort()
    return this.roomState()
  }
  override stopAll(): void {
    for (const x of this.askStops.values()) for (const a of x) a.abort()
    super.stopAll()
  }

  /** 앱 개선을 제안할 수 있나: 「답변 · 제안」 참가자이고 피드백 폴더가 있을 때 (방에서 나갔으면 아니다) */
  private maySuggest(m: RoomMember): boolean { return m.perm === 'talk' && !!this.deps.feedback && this.saved.members.includes(m) }
  /** 답에 적힌 제안마다 중앙 대화에 피드백 카드를 열고, 제안을 뺀 글을 돌려준다. 못 연 제안은 까닭과 함께 글에 남긴다 (잃지 않게) */
  private suggest(c: Stored, by: AgentKind, answer: string): string {
    const { rest, found } = suggestionsOf(answer), lines = rest ? [rest] : []
    for (const fb of found) {
      try { openFeedbackCard(c, fb, by) } catch (e) {
        lines.push(`${t('제안을 카드로 열지 못했습니다', 'The suggestion could not be opened as a card')}: ${e instanceof Error ? e.message : String(e)}\n\n**${fb.target}** (${fb.kind})\n${fb.text}`)
      }
    }
    return lines.join('\n\n') || (found.length ? t('앱 개선을 카드로 제안했습니다', 'Suggested an app improvement as a card') : '')
  }

  /**
   * 한 번 묻고 답 글을 받는다: Codex는 읽기만 하는 codex exec(검토와 같은 것), Gemini는 그 실행기를 읽기만으로. 예제 · 시험은 곁 질문 실행기. onModel = 실행 프로그램이 알린 모델.
   * cwd = 읽기만 할 작업 폴더 (없으면 중앙의 폴더). stop을 누르거나 answerMs가 지나면 그 실행을 끝내고 오류로 답한다
   */
  protected async oneShot(agent: AgentKind, prompt: string, seat?: Omit<DebateSeat, 'agent'>, onModel?: OnModel, stop?: AbortSignal, cwd = this.deps.project(CENTRAL_RID).repo): Promise<string> {
    return boundedAsk(nameOf(agent), this.answerMs, stop, async (signal) => {
      const pick = { signal, ...(seat?.model && seat.model !== 'default' && { model: seat.model }), ...(seat?.effort && { effort: seat.effort }), ...(onModel && { onModel }) }
      if (agent === 'codex' && this.deps.review) return this.deps.review({ prompt, cwd, ...pick })
      const run = this.otherRunner(agent)
      if (run) return readOnlyAsk(run, prompt, cwd, { ...pick, whole: true })
      const side = this.deps.runner.side
      if (!side) throw new WorkbenchError(404, t(`여기서는 ${nameOf(agent)}에게 물을 수 없습니다`, `${nameOf(agent)} cannot be asked here`))
      // 토론 자리(seat)의 「기본 모델」은 그 에이전트의 기본 모델: 모델을 빼면 곁 질문의 작은 모델(haiku)로 돌아 정리가 haiku로 됐다 (11/28)
      return side({ prompt, cwd, ...(seat && { model: seat.model ?? 'default' }), ...pick })
    })
  }

  /**
   * 되돌리면(rewind) 방장의 세션도 그 앞으로 돌아가 지운 차례에서 받은 방 사람의 답을 모른다 (11/26): 넘긴 줄 수를 잊어,
   * 다음 차례에 방장의 마지막 글 뒤의 것부터 다시 넘긴다. 전에는 줄 수가 줄기 전의 값이라 그 뒤의 답이 방장에게 가지 않았다
   */
  override async rewind(id: string, point: string): ReturnType<CentralChats['rewind']> {
    const r = await super.rewind(id, point)
    this.fed.delete(id)
    return r
  }

  /** 방장이 아직 못 본 방 사람의 답 · 방 소식 (agentCentral.ts의 send가 다음 차례 앞에 붙인다) */
  protected override roomNote(c: Stored): string {
    if (!this.groupRoom()) return ''
    // 줄 번호는 잘라 낸 줄까지 센다: 대화가 길어 앞을 잘라 내면(400줄) 그냥 센 자리는 늘 끝이라 방 사람의 답이 방장에게 가지 않았다
    const cut = c.trimmed ?? 0, first = !this.fed.has(c.id)
    // 앱이 다시 켜진 뒤 처음: 방장의 마지막 글 뒤의 것만 (그 앞의 답은 방장이 이미 봤다. 처음부터 다시 붙이면 토큰만 쓴다)
    const from = Math.max(0, first ? c.items.map((it) => it.kind === 'text' && !it.sub).lastIndexOf(true) + 1 : this.fed.get(c.id)! - cut)
    this.fed.set(c.id, cut + c.items.length)
    const lines: string[] = []
    for (const it of c.items.slice(from)) {
      if (it.kind === 'member' && it.text && it.from !== 'host') lines.push(`[${nameOf(it.by)} answered in the room:]\n${clip(it.text, ANSWER_MAX)}`)
      if (it.kind === 'room') lines.push(`[Room: ${it.by === 'host' ? 'you' : 'the user'} ${it.act === 'rules' ? 'changed the room rules' : `${it.act === 'invite' ? 'invited' : it.act === 'remove' ? 'removed' : 'changed the permission of'} ${it.agent ? nameOf(it.agent) : ''}${it.perm ? ` (${PERM_EN[it.perm]})` : ''}`}]`)
    }
    const r = this.saved
    const roster = `[Room members: ${r.members.map((m) => `${nameOf(m.agent)} ${PERM_EN[m.perm]}${m.agent === r.host ? ', you' : ''}`).join(' · ')}. Rules: you ${r.rules.hostInvite ? 'may invite (room_invite perm read = summary, talk = answer and suggest, with a reason)' : 'may not invite'}, ask at most ${r.rules.callMax} at once. When the user calls several, they answer independently, without seeing each other.]`
    const head = first || lines.some((l) => l.startsWith('[Room:')) ? [roster] : []
    const line = this.hostLine, news = [...this.news]
    this.hostLine = ''
    this.newsSent = news.length
    return [...head, ...lines, ...news, ...(line ? [line] : [])].join('\n')
  }

  /** 방장에게 보낸다. 넘긴 토론 결과와 답은 보내기에 성공해야 넘긴 것으로 친다 (12/29) */
  private toHost(id: string, m: ChatMessageBody, prompt?: string): Chat {
    const fed = this.fed.get(id)
    this.newsSent = 0
    try {
      const c = super.send(id, m, prompt)
      if (this.newsSent) { this.news.splice(0, this.newsSent); writeAtomic(this.newsFile(), `${JSON.stringify(this.news, null, 2)}\n`) }
      return c
    } catch (e) {
      if (fed === undefined) this.fed.delete(id)
      else this.fed.set(id, fed)
      throw e
    } finally { this.newsSent = 0 }
  }

  /** 받는 이 (그냥 → 방장, @이름 → 그 사람, @모두 → 모두, 방장은 마지막) */
  override send(id: string, m: ChatMessageBody, prompt?: string): Chat {
    const c = this.must(id)
    // 단체방이 꺼져 있으면 @이름도 방장(중앙)에게 그대로 간다
    if (c.rid !== CENTRAL_RID || prompt !== undefined || !this.groupRoom()) return this.toHost(id, m, prompt)
    const r = routeOf(m.text, this.saved)
    if (!r.others.length) return this.toHost(id, m)
    // 올린 파일을 이 대화의 것으로 옮겨, 부른 사람도 읽을 수 있는 경로로 바꾼다
    if (this.deps.uploads) ({ m } = this.deps.uploads.take(id, m))
    // 사용자의 말을 먼저 남기고, 부른 사람이 차례로 답한 뒤 방장에게 (방장의 차례가 그 말을 다시 남기면 이 자리로 옮긴다)
    const mine: ChatItem = { kind: 'user', at: now(), text: m.text, ...(m.attach?.length && { attach: m.attach.map((a) => ({ ...a, ...(a.text && { text: clip(a.text, 600) }) })) }) }
    c.items.push(mine)
    this.touch(c)
    const members = r.others.map((a) => this.member(a))
    // 독립(11/20 "독립적인 답"): 모두 이 말까지의 같은 대화만 보고 서로의 답을 가린 채 동시에, 방장만 다 나온 뒤 모두의 답을 본다.
    // 서로의 답을 따지는 일은 토론 대화가 맡는다 (/토론, agentDebate.ts)
    const seen = { items: c.items.slice() }
    void (async () => {
      const asked = askedText(m.text, m)
      const got = await Promise.all(members.map((x) => this.ask(c, x, m.text, 'user', seen, asked)))
      this.record(mine.at, m.text, got)
      if (!r.host || this.closing || this.chats.get(id) !== c) return
      // 답하지 못한 사람(연결 안 됨 등)을 "answered above"에 넣으면 방장이 없는 답을 있는 것처럼 정리한다
      const ok = got.filter((x) => x.text).map((x) => nameOf(x.by)), failed = got.filter((x) => !x.text).map((x) => nameOf(x.by))
      const who = `${ok.length ? `${ok.join(', ')} answered above, each on its own without seeing the others.` : 'Nobody else could answer.'}${failed.length ? ` ${failed.join(', ')} could not answer (error): say so, and do not guess what they would have said.` : ''}`
      if (r.all) this.hostLine = `[The user called everyone (@모두). ${who} Answer last and sum up in at most three short lines: who said what and where they differ; your own judgment; what to do. If it is a costly judgment and they disagree, suggest a debate (/토론).]`
      this.toHost(id, m)
      const at = c.items.lastIndexOf(mine), last = c.items.map((x) => x.kind).lastIndexOf('user')
      if (at >= 0 && last > at) { const [u] = c.items.splice(last, 1); c.items[at] = u!; this.touch(c) }
    })().catch(() => undefined)
    return this.get(id)
  }

  private logFile(): string { return path.join(path.dirname(this.deps.dir), 'agent-room-log.json') }
  protected readLog(): VerdictEntry[] {
    try { const s = LOG.safeParse(JSON.parse(fs.readFileSync(this.logFile(), 'utf8'))); if (s.success) return s.data } catch { /* 처음 */ }
    return []
  }
  /** 기록에 한 줄을 더한다 (최근 것이 앞) */
  protected addLog(e: VerdictEntry): void {
    writeAtomic(this.logFile(), `${JSON.stringify([e, ...this.readLog()].slice(0, LOG_MAX), null, 2)}\n`)
    const c = this.central()
    if (c) this.touch(c)
  }
  /** @모두 · 여럿을 부른 차례에 판정이 하나라도 있으면 기록에 남긴다 */
  private record(at: string, text: string, got: Member[]): void {
    const votes = got.flatMap((x) => (x.verdict ? [{ agent: x.by, v: x.verdict }] : []))
    if (got.length < 2 || !votes.length) return
    this.addLog({ at, q: clip(withoutCalls(text, got.map((x) => x.by)).replace(/\s+/g, ' '), 200), mode: 'independent', votes, flipped: false })
  }
  /** 사용자가 판정 기록 한 줄에 「뒤집힘」을 표시하거나 지운다 */
  flip(at: string, flipped: boolean): RoomState {
    const log = this.readLog(), e = log.find((x) => x.at === at)
    if (!e) throw new WorkbenchError(404, t('그 토론 기록이 없습니다', 'No such debate record'))
    e.flipped = flipped
    writeAtomic(this.logFile(), `${JSON.stringify(log, null, 2)}\n`)
    return this.roomState()
  }

  /** 지금 답하는 방 사람이 있는가 (시험) */
  get busy(): boolean { return this.asking.size > 0 || [...this.chats.values()].some((x) => x.rid === CENTRAL_RID && LIVE.has(x.state)) }
}
