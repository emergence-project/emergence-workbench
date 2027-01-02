/**
 * 중앙 대화 (11/16 사용자 결정 "중앙 에이전트", 시안 https://claude.ai/artifact/9x2Bud4dVQyYkS6RhdnbAG §1–§5).
 *
 * - 맥에 하나인 Opus 대화(rid CENTRAL_RID). 읽기만 하고, 짧은 질문은 직접 답한다. 고치거나 돌리는 일은 하위 대화를 열어 맡긴다
 *   (앱 고치기 · 프로젝트 작성 · 피드백 처리). 고치기 · 명령 · 기록 쓰기는 agentPolicy.ts의 judgeCentral이 막는다.
 * - 하위 대화는 보통 대화와 같다(같은 권한 · 작업 폴더 · 잡기). 다른 점은 parent(중앙 대화 id)뿐이고, 하위 대화는 다시 대화를 열지 못한다.
 * - 중앙은 하위 대화의 원문을 읽지 않는다: 사용자가 중앙에게 말할 때마다 하위 대화의 상태와 마지막 글 한 줄(digest)을 앞에 붙인다 (토큰 아끼기).
 * - 앱 고치기 대화를 더 열지는 남은 메모리로 정한다 (appMemory.ts, 11/19. 처음에는 동시에 2개, 시안 §9 ③). 피드백은 열기 전에 맡기(handoff.yaml)를 적어 올려
 *   클라우드 루틴 · 다른 맥과 같은 항목을 함께 처리하지 않는다 (11/8에 있었던 일).
 * - 저절로 깨우기 (11/18): 하위 대화가 차례를 끝내거나 · 계획 승인 · 허락을 기다리거나 · CI가 실패하거나 · PR이 합쳐지면 앱이 중앙을 깨운다.
 *   10초 모아 한 차례로, 중앙이 일하는 중이면 그 차례가 끝난 뒤에, 그 사이 사용자가 말하면 그 말 앞에 붙인다.
 *   중앙은 일상 일(CI 고치기 · 닫기 · 크리티컬하지 않은 허락)은 스스로 하고, CRITICAL만 사용자에게 「지금 확인할 것」으로 남긴다.
 *   아직 보내지 않은 깨우기는 중앙 대화 파일(wakes)에 두어, 앱이 다시 켜지면 되살려 보낸다 (12/5: 전에는 사라져 중재 요청을 잃었다).
 */
import { codeSpan } from '@rw/core'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { tourPrompt } from './tour.js'
import { AgentId, type AgentKind, APP_RID, CENTRAL_RID, type CentralAnswerBody, type CentralMemo, type CentralKid, type CentralState, type CentralFreshDraft, type CentralHelped, type Chat, type CentralMessageBody, type ChatMessageBody } from '@rw/core/contract/agentChats'
import type { RequestCloseBody, RequestClosed } from '@rw/core/contract/agentTalk'
import { LIVE, promptOf, rowOf, type AgentChatsDeps, type Stored } from './agentChats.js'
import { CC_COMMAND, endSummaryPrompt, withActions } from './agentPrompts.js'
import { due, memoBlock, pack, readMemo, TIDY_SUMMARIES, writeMemo, type CentralMemoDeps } from './agentTidy.js'
import { TalkChats } from './agentTalk.js'
import { closeAccountCards, now } from './agentChatsBase.js'
import { pendingWait } from './agentJobs.js'
import { lastError, loginError } from './agentLastError.js'
import type { AccountKey } from './nextAccounts.js'
import { riskFilesLine, unreadOnly, type MergeRisk } from './highRisk.js'
import { t } from './i18n.js'
import { prLanded } from './protectedList.js'
import { WorkbenchError } from './workbench.js'
import { AUTO_SEND_MAX, centralBrief } from './centralBrief.js'
import { sandboxReady } from './agentIsolation.js'
export { AUTO_SEND_MAX, CENTRAL_BRIEF, CRITICAL, type Critical } from './centralBrief.js'
import { digestOf, kidReport, kidSig } from './agentCentralDigest.js'
import { RECHECK_MS } from './agentCi.js'
import { lastCrash } from './agentCrash.js'
import { noteFailedTurn } from './agentFailedTurn.js'
import { noteCrash } from './appHistory.js'
import { clip } from './agentPolicy.js'
import { answerHead, type ReviewDoubt } from './agentCentralReview.js'
import { unseenNames } from './specMerge.js'
import { criticalOf, kidOf, waitingCard, type Ask } from './agentKid.js'
import { keepWakes, LEFT_STOPPED, loudWakes, restoreWakes, reviewsOf, wakeTextOf, wakesOf, stacks, type Wake, type WakeState } from './agentCentralWake.js'
import { findStalled, passedSig, STALLED_KEY, stalledText } from './stalledWork.js'
import { compactions, freshDraft } from './centralFresh.js'
import { helpStatus } from './centralHelp.js'
import { kidTurnEnded, REPORT_WAIT_MS, ReportLater } from './agentKidReport.js' // 차례 끝: 보고가 없으면 깨우기 전에 한 번 다시 부탁 (11/30)
import { quietEnd } from './agentKidTurn.js'
export { criticalOf, kidOf } from './agentKid.js'

/** 아직 세션이 없는 중앙에 /compact · /context */
const NOTHING_YET = () => t('중앙 대화에 아직 앞 내용이 없습니다. 먼저 말을 보내세요', 'Central has no earlier turns yet. Send a message first')

export class CentralChats extends TalkChats {
  /** 하위 대화가 바뀐 뒤 중앙을 깨우기까지 모으는 시간 (시험은 줄인다) */
  wakeMs = 10_000
  // 부모 생성자가 touch를 부를 수 있어 필드 초기값 대신 처음 쓸 때 만든다
  private wakeState?: WakeState
  /** 중앙 세션에 마지막으로 넘긴 메모 (바뀌면 다음 말에 다시 붙인다) */
  private memoSent = new Map<string, string>()
  constructor(deps: AgentChatsDeps, private readonly memoDeps?: CentralMemoDeps) { super(deps, memoDeps?.decisions) }
  /** 중앙에게 붙이는 메모와 의도 장부 (agentCentralReview.ts) */
  private memoText(): string { return [this.memo().text, this.ledger()].filter(Boolean).join('\n\n') }

  protected w(): WakeState {
    return (this.wakeState ??= { prev: new Map(), events: new Map(), seen: new Set(), auto: false, sends: new Map(), digested: new Map() })
  }

  centralState(): CentralState {
    const c = this.central()
    const apps = this.otherApps, more = apps.length ? { apps } : {}
    if (!c) return { kids: [], app: this.app, ...more }
    const kids = this.kidsOf(c.id), held = (c.held ?? []).map((b) => ({ title: b.title, ...(b.at && { at: b.at }) }))
    return { id: c.id, kids, app: this.app, ...more, ...(held.length && { held }) }
  }

  /** 중앙 메모 (설정 › 에이전트, memo_write) */
  memo(): CentralMemo { return readMemo(this.memoDeps) }

  /** 중앙 메모를 통째로 바꾼다 (사용자가 설정에서, 또는 중앙이 memo_write로) */
  setMemo(text: string): CentralMemo {
    if (!this.memoDeps) throw new WorkbenchError(404, t('여기서는 중앙 메모를 쓸 수 없습니다', 'The central memo is not available here'))
    if (!writeMemo(this.memoDeps, text)) throw new WorkbenchError(400, t('중앙 메모가 너무 깁니다', 'The central memo is too long'))
    return this.memo()
  }

  /** 오래된 대화 정리 (agentTidy.ts, 시안 §6): 끝나고 7일 손대지 않은 대화를 보관하고, 요약(작은 모델)을 남긴 뒤 원문을 압축한다. 압축한 대화 수 */
  async tidy(now = Date.now()): Promise<number> {
    for (const c of [...this.chats.values()]) if (due(c, now) && !c.main) { c.archived = true; this.write(c); this.deps.notify(rowOf(c)) } // 주 대화는 두고 (12/15)
    let n = 0
    const budget = { summaries: TIDY_SUMMARIES }
    for (const c of [...this.chats.values()]) if (await this.tidyOne(c, budget)) n++
    return n
  }

  /** 보관함에 넣으면 바로 요약 · 압축한다 (사용자가 넣든, 중앙이 닫든, 저절로든). 중앙은 보관하지 않는다 (agentCentralBase.ts) */
  override archive(id: string, archived: boolean): Chat {
    const out = super.archive(id, archived), c = this.chats.get(id)
    if (archived && c) {
      // To the conversation that asked for this work: a result when Central closed it, its pull request was merged, or the app archived it as done (closeDone).
      // "Archived without a result" is only for an unmerged conversation that someone put away
      const done = this.closingKid === id || !!c.merged || !!c.closed
      // Read the report before tidyOne packs the items
      const result = done ? c.summary || kidReport(c.items) : undefined
      void this.tidyOne(c, { summaries: 1 }).catch(() => undefined)
      for (const from of this.ledgerOf().endJobs(id)) this.helped(from, done ? 'done' : 'archived', c, result)
    }
    return out
  }
  /** closeKid가 지금 닫는 하위 대화 */
  private closingKid?: string

  /** 중앙의 차례가 끝남: 읽고도 맡기거나 답하지 않은 요청마다 「읽음」 한 줄을 한 번 (12/23 진행). 아직 전하지 않았거나 읽지 않은 말에 실린 요청은 다음에 */
  private requestsRead(central: Stored): void {
    const s = this.sessions.get(central.id)
    if (s?.inbox.size || s?.unread?.().length || central.pending?.length) return
    for (const from of this.ledgerOf().openHelps()) if (!this.w().events.get(from)?.some((e) => e.kind === 'help')) this.helped(from, 'read')
  }

  private tidying = new Set<string>()
  /** 보관한 대화 하나: 요약이 없으면 쓰고(budget 안에서), 원문을 압축한다. 압축했으면 true */
  private async tidyOne(c: Stored, budget: { summaries: number }): Promise<boolean> {
    // 확정이 도는 카드(올리는 중 · 검사 기다림)가 있으면 압축하지 않는다: 압축하면 그 일이 말없이 끊긴다. 끝난 뒤 매시간 정리가 압축한다 (명세 131)
    if (!c.archived || c.packed || !c.items.length || LIVE.has(c.state) || this.confirmBusy(c) || this.tidying.has(c.id)) return false
    this.tidying.add(c.id)
    try {
      const ask = this.deps.runner.side
      if (!c.summary && ask && budget.summaries > 0 && c.items.some((it) => it.kind === 'text' && !it.sub)) {
        budget.summaries--; const lang = this.deps.lang?.() // 요약도 화면 언어로
        try { const s = (await ask({ prompt: endSummaryPrompt(c, lang), cwd: this.deps.dir })).trim(); if (s) c.summary = s.slice(0, 2000) } catch { /* 압축만 */ }
      }
      // 요약을 기다리는 동안 꺼냈거나 지웠거나 다시 일하거나 확정을 시작했으면 두지 않는다
      if (!c.archived || LIVE.has(c.state) || this.confirmBusy(c) || this.chats.get(c.id) !== c) return false
      const packed = pack(this.deps.dir, c)
      if (packed) c.packedConfirm = false // 도는 카드가 없을 때만 여기에 온다
      this.write(c)
      this.deps.notify(rowOf(c))
      return packed
    } finally { this.tidying.delete(c.id) }
  }

  /** 중앙에게 보낼 하위 대화 요약. 지난번에 넘긴 것과 같은 대화는 한 줄로. 세션이 새로 열리면(앱을 다시 켬 등) 모두 자세히 */
  protected digest(c: Stored): string {
    const kids = this.kidsOf(c.id), all = this.w().digested, seen = c.sessionId ? all.get(c.id) : undefined
    all.set(c.id, new Map(kids.filter((k) => !k.archived).map((k) => [k.id, kidSig(k)])))
    return `${digestOf(kids, c.held?.length, seen)}${this.feedbackLine()}${this.reviewLine()}`
  }

  /** 사용자가 중앙에게 말한다: 중앙이 없으면 연다 (읽기만, 모델 · 노력은 입력란에서 고른 것 > 대화 기본 설정). 붙인 것 · 지금 화면 한 줄도 함께 */
  talk(body: string | CentralMessageBody): Chat {
    const { start, tour, ...m } = typeof body === 'string' ? { text: body } : body
    const c = this.central()
    if (tour?.id && tour.id !== c?.id) throw new WorkbenchError(409, t('중앙 대화가 바뀌었습니다.', 'Central changed.'))
    const tail = () => promptOf(m.text, m.attach, { files: true })
    if (tour) {
      const prompt = withActions(tourPrompt(tour, tail()), this.deps.settings?.().nextActions !== false, true)
      if (c) return this.send(c.id, m, prompt)
      return this.get(this.openCentral(m, start, prompt).id)
    }
    const typed = { ...m, typed: true as const }
    if (c) return this.send(c.id, typed)
    if (CC_COMMAND.test(m.text.trim())) throw new WorkbenchError(409, NOTHING_YET())
    return this.get(this.openCentral(m, start, withActions(tail(), this.deps.settings?.().nextActions !== false)).id)
  }

  /** 화면에는 text가 보이고 중앙은 task를 읽는다 (시작하기 뒤의 안내, centralStart.ts). 요약 · 안내 · 메모는 사용자의 말과 같이 붙는다. 중앙이 없으면 연다 */
  talkTask(text: string, task: string): Chat {
    const c = this.central()
    return c ? this.sayCentral(c, { text }, task) : this.get(this.openCentral({ text }, undefined, task).id)
  }

  /** 중앙을 연다 (talk · 중앙이 없을 때의 help). 12/1 전에 보관한 옛 중앙에 남은 하위 대화 · 기다리는 앱 고치기는 첫 요약에 싣고 새 중앙으로 옮긴다 */
  protected openCentral(m: ChatMessageBody, start: CentralMessageBody['start'], tail: string): Stored {
    // 화면이 보인 에이전트, 없으면 새 대화의 기본 에이전트 (명세 85)
    const agent = start?.agent ?? this.deps.settings?.().agent
    const olds = this.orphans()
    const digest = `${digestOf(olds.flatMap((o) => this.kidsOf(o.id)), olds.reduce((n, o) => n + (o.held?.length ?? 0), 0))}${this.feedbackLine()}${this.reviewLine()}`
    const made = this.create({ rid: CENTRAL_RID, ...m, ...(agent && { agent }), title: t('중앙', 'Central'), scope: { kind: 'all' }, write: 'read', mode: 'edit', ...(start?.model && { model: start.model }), ...(start?.effort && { effort: start.effort }), ...(start?.account && { account: start.account }) }, {}, `${centralBrief(sandboxReady().ready, this.groupRoom())}${memoBlock(this.memoText())}\n\n${digest}\n\n${tail}`)
    this.memoSent.set(made.id, this.memoText())
    const c = this.must(made.id)
    this.adoptOrphans(c)
    return c
  }

  /** 중앙 새로 시작의 요약 초안 (11/30): 앱이 가진 자료로 모은다(centralFresh.ts). 사용자가 창에서 고쳐 freshStart로 보낸다 */
  freshDraft(): CentralFreshDraft {
    const c = this.central()
    if (!c) throw new WorkbenchError(404, t('중앙 대화가 아직 없습니다', 'There is no central conversation yet'))
    const last = [...c.items].reverse().find((i) => i.kind === 'text' && !i.sub)
    return { id: c.id, text: freshDraft({ kids: this.kidsOf(c.id), decisions: this.decisions().items, feedback: this.userFeedback(), held: (c.held ?? []).map((h) => h.title),
      ...(last?.kind === 'text' && { last: last.text }), started: c.created, compacted: compactions(c).count }) }
  }

  /**
   * 중앙 새로 시작 (11/30 사용자 결정): 고친 요약을 첫 말로 같은 모델의 새 중앙을 열고(계정은 옛 중앙에서 직접 골랐을 때만 잇고, 아니면 설정의 계정, 12/1), 옛 중앙의 하위 대화와 자리를 기다리는 앱 고치기를
   * 새 중앙으로 옮긴 뒤 옛 중앙은 보관한다(지우지 않음. 에이전트 목록의 보관함에서 다시 연다). 화면이 본 중앙(from)이 아니면 · 일하는 중이면 409
   */
  freshStart(from: string, text: string): Chat {
    const old = this.central()
    if (!old || old.id !== from) throw new WorkbenchError(409, t('중앙 대화가 그사이 바뀌었습니다. 창을 닫고 다시 여세요', 'Central changed meanwhile. Close and reopen the dialog'))
    if (LIVE.has(old.state) || this.centralBusy()) throw new WorkbenchError(409, t('중앙이 일하는 중이거나 답을 기다립니다. 멈추거나 차례가 끝난 뒤 새로 시작하세요', 'Central is working or waiting for an answer. Stop it or wait for the turn to end'))
    const made = this.create({ rid: CENTRAL_RID, agent: AgentId.parse(old.agent), text, title: t('중앙', 'Central'), scope: { kind: 'all' }, write: 'read', mode: 'edit', ...(old.modelBy === 'pick' && { model: old.model, effort: old.effort }), ...(old.accountBy === 'pick' && { account: old.account ?? DEFAULT_ACCOUNT }) },
      {}, `${centralBrief(sandboxReady().ready, this.groupRoom())}${memoBlock(this.memoText())}\n\n${digestOf(this.kidsOf(old.id), old.held?.length)}${this.feedbackLine()}${this.reviewLine()}\n\n${promptOf(text)}`)
    this.memoSent.set(made.id, this.memoText())
    const c = this.must(made.id)
    // 옮기다 실패하면 하위 대화 · 앱 고치기 자리를 옛 중앙으로 되돌리고 새 중앙은 물러난 것으로 보관한다(지우지 않음): 옛 중앙이 그대로 중앙이라 다시 해 볼 수 있다 (11/30 검토)
    const moved: Stored[] = []
    const held = old.held, items = old.items
    try {
      this.adopt(old, c, moved)
      closeAccountCards(old) // 보관하면 원문을 압축하므로 그 앞에서
      this.archive(old.id, true)
      c.stallSeen = old.stallSeen // 이미 알린 멈춘 일은 새 중앙에 다시 알리지 않는다
      if (old.wakes) { old.wakes = undefined; this.write(old) } // 남은 깨우기는 새 중앙의 파일로 (12/5)
      this.saveWakes()
    } catch (e) {
      for (const k of moved) { k.parent = old.id; try { this.write(k); this.deps.notify(rowOf(k)) } catch { /* 다음 저장에서 */ } }
      old.held = held; if (!old.packed) old.items = items; old.retired = undefined; c.held = undefined; c.retired = old.id
      try { this.write(old); this.archive(c.id, true) } catch { /* 이미 실패한 길 */ }
      throw e
    }
    return this.get(c.id)
  }

  /**
   * 중앙 대화에 보내는 말에는 하위 대화 요약을 앞에 붙인다 (화면의 입력란에서 보내도).
   * 사용자의 말이면 아직 보내지 않은 깨우기를 그 앞에 붙여 함께 보내고, 저절로 보낸 횟수를 처음부터 센다
   */
  override send(id: string, m: ChatMessageBody, prompt?: string): Chat {
    const c = this.must(id)
    if (c.rid === CENTRAL_RID && c.retired) throw new WorkbenchError(409, t('옛 중앙 대화는 읽기만 합니다. 지금 중앙에 말하세요', 'An earlier Central is read-only. Talk to the current Central'))
    // Claude Code 명령(/compact · /context, 「지금 압축」)은 그대로 넘긴다 (12/2 피드백 19:24): 요약 · 안내를 앞에 붙이면 명령이 아니게 되어
    // 에이전트에게 글로 갔다. 깨우기 · 요약은 다음 말에 그대로 붙는다
    if (c.rid === CENTRAL_RID && prompt === undefined && CC_COMMAND.test(m.text.trim())) {
      if (!c.sessionId) throw new WorkbenchError(409, NOTHING_YET())
      return super.send(id, m)
    }
    if (c.rid === CENTRAL_RID && prompt === undefined) return this.sayCentral(c, m, promptOf(m.text, m.attach, { files: true }))
    return super.send(id, m, prompt)
  }
  /** 사용자의 말을 중앙에 보낸다: 하위 대화 요약 · 안내 · 메모 · 깨우기를 앞에 붙인다. tail = 에이전트가 읽을 사용자의 말 */
  private sayCentral(c: Stored, m: ChatMessageBody, tail: string): Chat {
    const id = c.id
    return this.sendingWakes(() => {
      const w = this.w()
      const woke = this.wakeText()
      if (!w.events.size && w.timer) { clearTimeout(w.timer); w.timer = undefined }
      w.auto = false
      w.sends.clear()
      // 앱이 다시 켜져 세션이 없으면 안내도 다시. 메모는 세션을 새로 열 때와 메모가 바뀐 뒤에만 붙인다 (토큰 아끼기)
      const memo = this.memoText(), brief = c.sessionId ? '' : centralBrief(sandboxReady().ready, this.groupRoom())
      const head = `${brief}${!brief && this.memoSent.get(id) === memo ? '' : memoBlock(memo, !!brief)}`
      this.memoSent.set(id, memo)
      const room = this.roomNote(c)
      return super.send(id, m, `${head ? `${head}\n\n` : ''}${this.digest(c)}\n\n${woke ? `${woke.en}\n\n` : ''}${room ? `${room}\n\n` : ''}${woke || room ? '[The user writes:]\n' : ''}${tail}`)
    })
  }

  /** 중앙 방 (agentRoom.ts): 방장이 아직 못 본 방 사람의 답 · 방 소식. 없으면 빈 글 */
  protected roomNote(_c: Stored): string { return '' }
  /** 단체방 · 토론(실험)이 켜져 있는가 (12/2 새 설치에서 처음에 꺼 둠). 꺼져 있으면 안내 · 방 사람 · /토론이 없다 */
  groupRoom(): boolean { return this.deps.groupRoom?.() ?? true }

  /** 상태가 바뀔 때마다: 중앙의 하위 대화가 끝나거나 기다리면 깨우기를 적고, 앱 고치기 자리가 나면 기다리던 일을 연다 */
  protected override touch(c: Stored): void {
    super.touch(c)
    const w = this.w()
    const was = w.prev.get(c.id)
    w.prev.set(c.id, c.state)
    if (c.reportLater && !this.closing) this.reports().changed(c) // 앱이 닫히는 중이면 파일에 남긴다 (resumeRestarted)
    if (was === undefined || was === c.state) return
    const ended = LIVE.has(was) && !LIVE.has(c.state)
    const broke = ended && c.state === 'error' && !c.archived, crash = broke ? lastCrash(c.items) : undefined
    // 앱 이력에는 중앙이 없어도, 중앙 자신의 것도 적는다
    if (crash) noteCrash(crash.text, c.id)
    else if (broke) { const why = lastError(c.items); if (why) noteFailedTurn(why, c.id) }
    const central = this.central()
    if (!central) return
    if (c.id === central.id) {
      if (ended && c.state === 'idle') this.requestsRead(c) // 실패 · 멈춤은 읽었다고 하지 않는다
      if (ended && loudWakes(w)) this.wakeLater()
      return
    }
    if (c.rid === APP_RID && ended && central.held?.length) queueMicrotask(() => void this.openHeld())
    // 비정상 종료 (11/20): 하위 대화가 아니어도 알린다. 사용자가 멈춘 것은 stopped라 오지 않는다
    if (crash) this.note(c.id, { kind: 'crash' }, `crash:${c.id}:${crash.at}`)
    // 피드백 대화는 사용자가 보지 않아 허락 카드에 답할 이가 없다 (11/23 "앞으로 허락 묻지 말고 너가 해"): 허락 기다림만 중앙에 알린다
    const mine = c.parent === central.id
    if ((!mine && !c.feedback) || c.archived) return
    const a = waitingCard(c) // 시안 카드가 열려 있으면 차례가 끝나도 「시안 기다림」으로 깨우고 보고를 부탁하지 않는다
    // 계획 승인 · 질문(12/27 피드백) · 크리티컬 허락은 사용자만 답해 중앙이 할 일이 없다 (12/1 피드백): 깨우지 않고 다음 깨우기에 함께 싣는다
    if (a) this.note(c.id, { kind: 'ask', ...(!a.mockup && (a.questions || a.plan !== undefined || criticalOf(a, c)) && { quiet: true }) }, `ask:${a.id}`)
    else if (ended && mine) this.kidEnded(c)
  }

  /** 하위 대화의 차례가 끝남: 보고를 부탁하거나 중앙을 깨운다 (agentKidReport.ts) */
  private kidEnded(c: Stored): void {
    kidTurnEnded(c, {
      // 보고 부탁은 부탁한 차례를 시작한 쪽을 따른다 (12/28, agentKidTurn.ts)
      note: () => this.noteEnd(c), send: (m, p) => { const from = c.turnFrom; this.send(c.id, m, p); c.turnFrom = from },
      // 읽지 않은 지시: inbox에 남은 것과, 실행기가 가져갔지만 에이전트가 아직 읽지 않은 것 (12/26 피드백)
      unread: () => { const s = this.sessions.get(c.id); return !!s?.inbox.size || !!s?.unread?.().length },
      ...(c.rid !== APP_RID && { report: () => this.deps.report?.() }), later: () => { c.reportLater = true; this.write(c) },
      save: () => { this.write(c); this.deps.notify(rowOf(c)) }, open: () => !this.closing && this.chats.get(c.id) === c,
    })
  }
  /** 사용자가 직접 시작한 차례의 끝은 조용히 싣는다 (12/28, agentKidTurn.ts). 아직 보내지 않은 깨우는 끝이 있으면 그것을 조용한 것으로 바꾸지 않는다 */
  private noteEnd(c: Stored, quiet = quietEnd(c)): void {
    const loud = this.w().events.get(c.id)?.some((e) => e.kind === 'end' && !e.quiet)
    this.note(c.id, { kind: 'end', ...(quiet && !loud && { quiet }) }, `end:${c.id}:${(c.trimmed ?? 0) + c.items.length}`)
  }
  /** 하위 에이전트가 끝난 뒤 이어 가기를 기다리는 시간 (시험은 줄인다) */
  reportWaitMs = REPORT_WAIT_MS
  // wakeState처럼 처음 쓸 때 만든다
  private reports_?: ReportLater
  private reports(): ReportLater {
    return (this.reports_ ??= new ReportLater({
      wait: () => this.reportWaitMs, last: (id) => this.sessions.get(id)?.last, save: (c) => this.write(c), note: (c) => this.noteEnd(c),
      go: (c) => { if (this.chats.get(c.id) === c && c.parent === this.central()?.id) this.kidEnded(c) },
    }))
  }

  /** 깨울 까닭 하나를 적는다 (같은 것은 한 번만. 중재 요청 · 멈춘 일은 쌓는다) */
  private note(id: string, e: Wake, sig: string): void {
    const w = this.w()
    if (w.seen.has(sig)) return
    w.seen.add(sig)
    w.events.set(id, [...(w.events.get(id) ?? []).filter((x) => stacks(x) || x.kind !== e.kind), e])
    this.saveWakes()
    if (!e.quiet) this.wakeLater()
  }

  /** 아직 보내지 않은 깨우기를 중앙 대화 파일에 적는다 (12/5, agentCentralWake.ts). 중앙이 없으면 중앙을 열 때(openOnHelp) 적는다 */
  private saveWakes(): void { const c = this.central(), next = c && wakesOf(this.w().events); if (c && JSON.stringify(next) !== JSON.stringify(c.wakes)) { c.wakes = next; this.write(c) } }
  /** 깨우기를 쓴 글을 보내다 실패하면 꺼낸 깨우기를 되돌린다: 다음 깨우기 · 사용자의 말에 다시 실린다 */
  private sendingWakes<T>(go: () => T): T { const undo = keepWakes(this.w()); try { return go() } catch (e) { undo(); throw e } finally { this.saveWakes() } }
  /** 앱이 다시 켜질 때 (routes/agentChats.ts): 파일에 남은 깨우기를 되살리고, 혼자 깨울 것이 있으면 중앙을 깨운다 (일하는 중이면 그 차례가 끝난 뒤에) */
  override resumeRestarted(): number {
    const c = this.central(), w = this.w()
    if (c?.wakes) { restoreWakes(w, c.wakes, (id) => { const k = this.chats.get(id); return !!k && !k.archived }); this.saveWakes(); if (loudWakes(w)) this.wakeLater() }
    // 하위 에이전트를 기다리던 하위 대화: 그 하위 에이전트는 앱과 함께 끝났다. 보고만 부탁하면 일이 끊기므로 중앙이 보고 이어 가게 한다 (12/26)
    for (const k of this.chats.values()) if (k.reportLater) { delete k.reportLater; this.write(k); if (!k.archived && k.parent === c?.id) this.noteEnd(k, false) }
    const n = super.resumeRestarted()
    // 저절로 이어 가지 못한 하위 대화 · 피드백 대화: 아무도 보지 않으면 멈춘 채로 있으니 중앙에 알린다 (12/28 피드백 「대화 목록」)
    for (const id of this.leftStopped.splice(0)) {
      const k = this.chats.get(id)
      if (c && k && k.id !== c.id && k.state === 'stopped' && !k.archived && (k.parent === c.id || k.feedback)) this.note(id, { kind: 'end', text: LEFT_STOPPED }, `left:${id}:${(k.trimmed ?? 0) + k.items.length}`)
    }
    return n
  }

  /**
   * 대화가 중앙에게 중재를 청한다 (central_help, 11/19): 고칠 수 없는 다른 프로젝트 · 개념노트의 일이나 앱 버그. 그 대화가 일하는 중이어도 바로 알린다.
   * 중앙이 없으면(한 번도 열지 않음 · 옛 중앙을 보관함) 거절하지 않고 새 중앙을 열어 그 요청을 첫 말로 넘긴다 (12/1 사용자 결정 (가)).
   * 답에는 받은 중앙의 상태를 싣는다 (12/1 (나), centralHelp.ts)
   */
  help(id: string, text: string): CentralHelped {
    const k = this.must(id)
    if (k.rid === CENTRAL_RID) throw new WorkbenchError(400, t('중앙 대화 자신은 중재를 청하지 않습니다', 'The central conversation does not ask itself'))
    const w = this.w(), l = this.ledgerOf(), open = l.help(id)
    // 대화마다 미처리 요청은 하나 (명세 111 C6): 같은 요청은 합치고, 다른 요청은 중앙이 답하거나 사용자가 그 대화에 말한 뒤에
    const again = !!open && !open.done && !!this.central()
    if (again && open.text.trim() !== text.trim()) throw new WorkbenchError(409, t('이 대화가 중앙에 보낸 요청이 아직 처리되지 않았습니다', 'An earlier request of this conversation to central is still open. Central answers it, or the user does, before another one is accepted'))
    if (again) return helpStatus(this.central()!, { opened: false, mine: k.parent === this.central()!.id, restart: !!this.deps.holding?.(), together: 0 })
    l.setHelp(id, text)
    l.save()
    this.note(id, { kind: 'help', text }, `help:${id}:${w.seen.size}:${text}`)
    const together = [...w.events].filter(([x, evs]) => x !== id && evs.some((e) => !e.quiet)).length
    const now = this.central()
    const c = now ?? this.openOnHelp(k, text)
    return helpStatus(c, { opened: !now, mine: k.parent === c.id, restart: !!this.deps.holding?.(), together: now ? together : 0 })
  }

  /** 중앙이 없을 때의 중재 요청: 「중앙 열기」(openCentral)로 열고, 모아 둔 깨우기를 첫 말(자동 알림)로 싣는다. 요청한 대화가 옛 중앙의 하위 대화였으면 그 중앙의 것으로 글을 만든다(옮긴 뒤 새 중앙의 하위 대화) */
  private openOnHelp(k: Stored, text: string): Stored {
    const was = this.orphans().find((o) => o.id === k.parent)
    const woke = wakeTextOf(this.w(), this.chats, was) ?? { ko: `${t('자동 알림', 'Automatic')} · 「${k.title}」 ${t('중재 요청', 'asks to mediate')}`, en: `[Automatic wake-up from the app, not written by the user.]\n- ${k.id} · "${k.title}" asks you to mediate: ${text}` }
    const c = this.openCentral({ text: woke.ko }, undefined, woke.en)
    const first = c.items.find((it) => it.kind === 'user')
    if (first?.kind === 'user') first.auto = true
    this.w().auto = true
    this.saveWakes()
    this.touch(c)
    return c
  }

  /** 깊은 검토가 끝났다 (agentCentralReview.ts): 확인된 것 · 깨끗하다고 볼 수 없는 것 · 보류로 거절한 합치기 · 실패만 중앙을 깨운다 */
  protected override reviewed(c: Stored, found: string[], error?: string, unseen: readonly string[] = [], doubt?: ReviewDoubt): void {
    if (this.takesReview(c, found, error, unseen, doubt)) return // 맡긴 명세의 조각 (agentEntrust.ts)
    this.note(c.id, { kind: 'review', text: found.join('\n'), ...(error && { log: error }), ...(unseen.length && { unseen: unseenNames(unseen) }),
      ...(doubt?.unread.length && { unread: doubt.unread.map(answerHead).join('\n  ') }), ...(doubt?.dropped.length && { dropped: doubt.dropped.join('\n') }) },`review:${c.id}:${this.w().seen.size}`)
  }

  /** 고위험 PR을 앱이 저절로 합치지 않았다 (agentFeedbackTick.ts, 12/1): 중앙이 독립 검토와 브리핑을 시작하게 깨운다 */
  protected override riskHeld(c: Stored, risk: MergeRisk): void {
    // log = 걸린 파일 없이 목록만 읽지 못함 (다른 글로 알린다, agentCentralWake.ts)
    const unread = unreadOnly(risk)
    this.note(c.id, { kind: 'risk', text: `#${risk.number}${unread ? '' : `: ${riskFilesLine(risk)}`}`, head: risk.head, ...(unread && { log: 'unread' }) }, `risk:${c.id}:${unread ? 'unread:' : ''}${risk.head}`)
    if (!unread) this.stallTold(c)
  }
  /** 저절로 합치기가 잇달아 실패했다 (mergeStuck.ts, 12/27): 같은 PR의 같은 까닭은 부르는 쪽이 한 번만 부른다 */
  protected override mergeFailed(c: Stored, why: string, refused: boolean): void { this.stallTold(c); this.note(c.id, { kind: 'stuck', text: why, ...(refused && { log: 'refused' }) }, `stuck:${c.id}:${c.pr?.number}:${why}`) }

  protected override centralKey(): AccountKey | undefined {
    const c = this.central()
    return c ? this.accountKey(c) : { kind: 'claude', id: this.deps.accounts?.claude?.forRole('central') ?? DEFAULT_ACCOUNT }
  }
  protected override centralBroke(asked: boolean): boolean {
    const c = this.central(), error = c?.state === 'error' ? lastError(c.items) : undefined
    return error !== undefined && (asked || loginError(error))
  }
  /** 한도에 걸린 대화를 다른 계정으로 옮길 수 있다 (명세 137, agentNextChats.ts): 중앙이 chat_move로 옮긴다. 중앙이 없으면 연다 */
  protected override askMove(c: Stored, to: readonly (AccountKey & { upTo: number })[], _at: number): void {
    const text = to.map((a) => `${a.id} · ${this.next_.name(a)} · ${this.next_.used(a) ?? '?'}% used, up to ${a.upTo}%`).join('\n')
    this.note(c.id, { kind: 'move', text }, `move:${c.id}:${now()}`)
    if (!this.central()) this.openOnHelp(c, text)
  }

  private wakeLater(): void {
    const w = this.w()
    if (w.timer) clearTimeout(w.timer)
    w.timer = setTimeout(() => { w.timer = undefined; this.flushWakes() }, this.wakeMs)
    w.timer.unref?.()
  }

  /** 모아 둔 깨우기를 중앙에게 보낸다. 중앙이 일하는 중이면 그 차례가 끝난 뒤에 (touch가 다시 부른다). 보냈으면 true */
  flushWakes(): boolean {
    const c = this.central()
    if (!c || this.closing || LIVE.has(c.state) || pendingWait(c) || !loudWakes(this.w())) return false // 중앙이 한도를 기다리면 이어 간 차례가 끝난 뒤에. closing: stopAll 뒤 늦게 멈춘 대화
    const brief = c.sessionId ? '' : `${centralBrief(sandboxReady().ready, this.groupRoom())}\n\n`
    const woke = this.sendingWakes(() => {
      const woke = this.wakeText()
      if (woke) super.send(c.id, { text: woke.ko }, `${brief}${this.digest(c)}\n\n${woke.en}`)
      return woke
    })
    if (!woke) return false
    for (let i = c.items.length - 1; i >= 0; i--) {
      const it = c.items[i]!
      if (it.kind === 'user' && it.text === woke.ko) { it.auto = true; break }
    }
    this.touch(c)
    this.w().auto = true
    return true
  }

  /** 모아 둔 깨우기의 화면 글(한국어 한 줄)과 중앙에게 줄 글. 다시 일하는 하위 대화는 끝날 때 다시 알리려고 남긴다 */
  private wakeText(): { ko: string; en: string } | undefined {
    return wakeTextOf(this.w(), this.chats, this.central())
  }

  /** 1분마다: 하위 대화 PR의 합침 · CI를 본다(바뀌면 작업 현황 줄이 바로 바뀌고, 실패 · 합침은 깨운다). 메모리가 풀렸으면 기다리던 앱 고치기를 연다 */
  async tickCentral(): Promise<void> {
    const c = this.central()
    if (!this.deps.app || !c) return; await this.openHeld()
    for (const k of [...this.chats.values()].filter((x) => x.parent === c.id && !x.archived)) {
      try {
        const app = this.workOf(k); if (!app) continue
        const live = LIVE.has(k.state)
        // 일하는 중에도 합쳤는지는 본다 (12/25 피드백 「파일 잠금」: 합친 뒤 고친 파일을 계속 잡았다). 중앙에 알리는 것은 차례가 끝난 뒤에
        if (!k.merged && k.pr && k.worktree && k.branch && app.prMerged) {
          // CI 줄을 거둔 PR(합치지 않고 닫음)은 다시 열어 합칠 때만 바뀐다: 드물게 묻는다
          if (!k.ci) { if (Date.now() - (this.ciAsked.get(k.id) ?? 0) < RECHECK_MS) continue; this.ciAsked.set(k.id, Date.now()) }
          const m = await app.prMerged(k.worktree, k.branch, k.pr.number)
          if (m) { prLanded(k, m.sha); this.touch(k) }
        }
        if (k.merged) { if (!live) this.note(k.id, { kind: 'merged' }, `merged:${k.id}`); continue }
        if (!k.ci || !k.pr || !k.worktree || !k.branch) continue
        const ck = await this.followCi(k, app)
        // 피드백 대화의 CI는 tickFeedback이 그 대화에 바로 다시 보낸다. 일하는 중이면 끝난 뒤에 본다. 적지 않은 결과(열린 PR 없음)로는 알리지 않는다
        if (k.feedback || live || k.ci !== 'failed' || !ck.done) continue
        const sig = ck.checks.map((x) => `${x.name}:${x.state}:${x.link ?? ''}`).join('|')
        if (sig === k.ciSeen) continue
        k.ciSeen = sig
        this.touch(k)
        this.note(k.id, { kind: 'ci', ...(ck.log && { log: ck.log }) }, `ci:${k.id}:${sig}`)
      } catch { /* gh · git 오류는 다음 차례에 다시 본다 */ }
    }
  }

  /** 합치지 못하는 까닭(고위험 · 합치기 실패)을 중앙이 이미 들었다: 이번에 올린 것을 「통과했는데 합쳐지지 않음」으로 또 알리지 않는다 */
  private stallTold(c: Stored): void {
    const central = this.central(), sig = passedSig(c)
    if (central && !central.stallSeen?.includes(sig)) { central.stallSeen = [...(central.stallSeen ?? []), sig]; this.write(central) }
  }

  /** 10분마다 (12/28 피드백): 아무도 움직이지 않는 PR을 찾아 중앙에 한 번 알린다 (stalledWork.ts). 중앙이 없거나 GitHub을 읽지 못하면 다음에 본다 */
  async tickStalled(): Promise<void> {
    if (!this.central()) return
    const prs = await this.openPrList(), c = this.central()
    if (!prs || !c || this.closing) return
    const at = Date.now(), had = c.stallSeen ?? []
    const { found, seen } = findStalled(prs, had, { now: at, keeperOf: (b) => this.keeperOf(b), waits: (k) => !!this.held(k.id) || this.mergeWaitsUser(k), elsewhere: !!this.deps.feedback?.elsewhere?.() })
    if (seen.join('\n') !== had.join('\n')) { c.stallSeen = seen.length ? seen : undefined; this.write(c) }
    if (!found.length) return
    const { ko, en } = stalledText(found, at)
    this.note(STALLED_KEY, { kind: 'stalled', log: ko, text: en }, `stalled:${at}:${found.map((s) => s.sig).join('|')}`)
  }

  /** 중앙이 다른 대화에 말을 보낸다 (chat_send, 12/26부터 중앙이 열지 않은 대화에도). 저절로 깨어난 차례에는 사용자가 다시 말할 때까지 대화마다 AUTO_SEND_MAX번까지 */
  sendKid(id: string, text: string, request?: string): CentralKid {
    if (request) this.checkRequest(request)
    const k = this.sendable(id), w = this.w()
    if (w.auto) {
      const n = (w.sends.get(id) ?? 0) + 1
      if (n > AUTO_SEND_MAX) throw new WorkbenchError(409, t(`사용자 없이 이 대화에 이미 ${AUTO_SEND_MAX}번 보냈습니다. 더 보내지 말고 「지금 확인할 것」으로 사용자에게 물어보세요`, `Already sent ${AUTO_SEND_MAX} automatic messages to this conversation. Do not send more; ask the user with "지금 확인할 것"`))
      w.sends.set(id, n)
    }
    this.relay(k.id, text, k.parent === this.central()?.id)
    this.ledgerOf().helpDone(id)
    this.ledgerOf().save()
    if (request && request !== id) this.helped(request, 'taken', k)
    return kidOf(this.must(id))
  }

  /** 중앙이 하위 대화 없이 요청을 닫는다 (request_close): 스스로 끝냈거나 맡지 않음. 요청한 대화에 한 줄, 깨우지 않는다 */
  closeRequest(b: RequestCloseBody): RequestClosed {
    this.checkRequest(b.id)
    this.ledgerOf().dropJob(b.id)
    return { title: this.chats.get(b.id)?.title ?? b.id, left: this.helped(b.id, b.result, undefined, b.text) }
  }

  /**
   * 중앙이 하위 대화의 허락 카드에 답한다 (chat_answer, 11/18 사용자 "허락이 크리티컬한 것이 아니면 자동이면 좋을 것 같아").
   * 크리티컬한 것(CRITICAL)과 계획 · 시안 카드(11/30 사용자 결정 「사용자만」)는 409로 사용자에게 남긴다. 답한 카드에는 by = central이 붙는다.
   * 피드백 대화(중앙이 열지 않았어도)의 카드에도 답한다 (11/23 사용자 "앞으로 허락 묻지 말고 너가 해")
   */
  answerKid(b: CentralAnswerBody): CentralKid {
    const k = this.answerable(b.id)
    const a = k.items.find((x): x is Ask => x.kind === 'ask' && x.id === b.ask)
    if (!a || a.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 허락 요청입니다', 'This request was already answered or does not exist'))
    if (a.plan !== undefined || a.mockup || a.questions) throw new WorkbenchError(409, t(`${a.mockup ? '시안' : a.questions ? '질문' : '계획'} 카드는 사용자만 답합니다. 「지금 확인할 것」으로 사용자에게 알리세요`, `Only the user answers a ${a.mockup ? 'mockup' : a.questions ? 'question' : 'plan'} card. Tell the user with "지금 확인할 것"`))
    const crit = criticalOf(a, k)
    if (crit) throw new WorkbenchError(409, t(`크리티컬한 허락(${crit.ko})이라 사용자에게 남깁니다. 「지금 확인할 것」으로 알리세요`, `Critical (${crit.en}): leave it to the user and tell them with "지금 확인할 것"`))
    a.by = 'central' // 답하기 전에: 에이전트에게 가는 글이 사용자 대신 중앙의 말로 적힌다
    try { this.answer(k.id, a.id, b.answer, { ...(b.answer === 'deny' && b.note && { note: b.note }) }) } catch (e) { delete a.by; throw e }
    this.touch(k)
    // 중앙 대화에도 무엇에 어떻게 답했는지 기록으로 남긴다
    const c = this.central()!
    // 명령은 원문 그대로 코드로: 글로 두면 $…$가 수식으로, 대화 번호가 링크로 바뀌어 무엇을 허락했는지 읽을 수 없다 (12/27 피드백 01:44)
    const what = codeSpan(clip(a.summary, 120))
    const yes = b.answer === 'allow'
    c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: 「${k.title}」의 ${what} → ${yes ? '허락' : '거절'}`, `Automatic: ${yes ? 'allowed' : 'declined'} ${what} in "${k.title}"`) })
    this.touch(c)
    return kidOf(this.must(k.id))
  }

  /** 중앙이 하위 대화를 닫는다 (chat_close): 결과 요약을 남기고 보관한다. 일하는 중이면 닫지 않는다 */
  closeKid(id: string, summary: string): CentralKid {
    const k = this.kidOfCentral(id)
    if (LIVE.has(k.state)) throw new WorkbenchError(409, t('아직 일하는 중이라 닫지 않습니다. 끝나기를 기다리세요', 'Still working; wait until it finishes before closing'))
    k.summary = summary.trim().slice(0, 2000)
    this.touch(k)
    this.closingKid = id
    try { this.archive(id, true) } finally { this.closingKid = undefined }
    const w = this.w(), left = reviewsOf(w.events.get(id)) // 아직 보지 못한 깊은 검토의 결과는 닫아도 알린다 (12/28)
    if (left.length) w.events.set(id, left); else w.events.delete(id)
    this.saveWakes()
    return kidOf(this.must(id))
  }

  /** 이 앱을 고치는 앱 고치기 대화의 작업 사본 폴더 (버전 알림 routes/appVersion.ts). 다른 앱을 고치거나 아직 폴더가 없으면 undefined */
  appWorkDir(id: string): string | undefined {
    const c = this.chats.get(id)
    return c && this.workOf(c) && !c.scope.app ? c.worktree : undefined
  }

  override stopAll(): void {
    super.stopAll()
    const w = this.w()
    if (w.timer) clearTimeout(w.timer)
    w.timer = undefined
    this.reports().stop()
  }
}
