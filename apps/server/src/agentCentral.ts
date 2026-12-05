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
import { agentTurnReasons, agentTurns, userTurn } from '@rw/core'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { APP_RID, CENTRAL_RID, type CentralAnswerBody, type CentralFeedback, type CentralHeldOrder, type CentralMemo, type CentralPriorityBody, type CentralKid, type CentralOpenBody, type CentralOpened, type CentralState, type CentralFreshDraft, type CentralHelped, type Chat, type CentralMessageBody, type ChatMessageBody } from '@rw/core/contract/agentChats'
import { LIVE, handedAt, lastTouched, promptOf, rowOf, type AgentChatsDeps, type Stored } from './agentChats.js'
import { CC_COMMAND, endSummaryPrompt } from './agentPrompts.js'
import { due, memoBlock, pack, readMemo, TIDY_SUMMARIES, writeMemo, type CentralMemoDeps } from './agentTidy.js'
import { listAllFeedback } from './feedback.js'
import { keysOf } from './feedbackGroups.js'
import { isLiveClaim, readClaims } from './feedbackClaims.js'
import { CentralBaseChats } from './agentCentralBase.js'
import { appRoom, APP_LIVE_CAP, APP_LIVE_MIN, FRESH_MS, memLine, readMemory, roomRule, type Mem, type Room } from './appMemory.js'
import { riskFilesLine, unreadOnly, type MergeRisk } from './highRisk.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { AUTO_SEND_MAX, centralBrief } from './centralBrief.js'
import { sandboxReady } from './agentIsolation.js'
export { AUTO_SEND_MAX, CENTRAL_BRIEF, CRITICAL, type Critical } from './centralBrief.js'
import { digestOf, kidSig, oneLine } from './agentCentralDigest.js'
import { lastCrash } from './agentCrash.js'
import { moveHeld } from './agentHeld.js'
import { criticalOf, kidOf, waitingCard, type Ask } from './agentKid.js'
import { loudWakes, wakeTextOf, type Wake, type WakeState } from './agentCentralWake.js'
import { compactions, freshDraft } from './centralFresh.js'
import { helpStatus } from './centralHelp.js'
import { kidTurnEnded } from './agentKidReport.js' // 차례 끝: 보고가 없으면 깨우기 전에 한 번 다시 부탁 (11/30)
export { criticalOf, kidOf } from './agentKid.js'

/** 아직 세션이 없는 중앙에 /compact · /context */
const NOTHING_YET = () => t('중앙 대화에 아직 앞 내용이 없습니다. 먼저 말을 보내세요', 'Central has no earlier turns yet. Send a message first')

export class CentralChats extends CentralBaseChats {
  /** 하위 대화가 바뀐 뒤 중앙을 깨우기까지 모으는 시간 (시험은 줄인다) */
  wakeMs = 10_000
  /** 남은 메모리 읽기 (시험은 값을 넣는다) */
  memory: () => Promise<Mem> = readMemory
  private opening?: Promise<void>
  // 부모 생성자가 touch를 부를 수 있어 필드 초기값 대신 처음 쓸 때 만든다
  private wakeState?: WakeState
  /** 중앙 세션에 마지막으로 넘긴 메모 (바뀌면 다음 말에 다시 붙인다) */
  private memoSent = new Map<string, string>()
  constructor(deps: AgentChatsDeps, private readonly memoDeps?: CentralMemoDeps) { super(deps, memoDeps?.decisions) }
  /** 중앙에게 붙이는 메모와 의도 장부 (agentCentralReview.ts) */
  private memoText(): string { return [this.memo().text, this.ledger()].filter(Boolean).join('\n\n') }

  private w(): WakeState {
    return (this.wakeState ??= { prev: new Map(), events: new Map(), seen: new Set(), auto: false, sends: new Map(), digested: new Map() })
  }

  centralState(): CentralState {
    const c = this.central()
    const apps = this.otherApps, more = apps.length ? { apps } : {}
    if (!c) return { kids: [], app: this.app, ...more }
    const kids = this.kidsOf(c.id), held = (c.held ?? []).map((b) => ({ title: b.title, ...(b.at && { at: b.at }) }))
    // 사용자가 답할 피드백. 하위 대화가 맡은 것은 그 줄이 대신한다
    const owned = new Set(kids.filter((k) => !k.archived).flatMap((k) => [...(k.feedback ? [k.feedback] : []), ...(k.bundle ?? [])]))
    const feedback = this.userFeedback().filter((f) => !owned.has(f.key))
    const crashed = this.crashedOthers(c.id)
    return { id: c.id, kids, app: this.app, ...more, ...(held.length && { held }), ...(feedback.length && { feedback }), ...(crashed.length && { crashed }) }
  }

  private fbCache?: { at: number; items: NonNullable<CentralState['feedback']> }
  /** 사용자가 답할 피드백 (확인 필요 가운데 물음이 남은 것). 대화가 바뀔 때마다 불리므로 10초 모아 읽는다 */
  private userFeedback(): NonNullable<CentralState['feedback']> {
    const fb = this.deps.feedback
    if (!fb || (this.fbCache && Date.now() - this.fbCache.at < 10_000)) return this.fbCache?.items ?? []
    let items: NonNullable<CentralState['feedback']> = []
    try {
      items = listAllFeedback(fb.dir).filter((e) => userTurn(e) === 'answer')
        .map((e) => ({ key: e.key, target: e.target, text: oneLine(e.text, 120), at: new Date(lastTouched(e)).toISOString() }))
        .sort((a, b) => a.at.localeCompare(b.at))
    } catch { /* 피드백 폴더를 못 읽으면 줄 없이 */ }
    this.fbCache = { at: Date.now(), items }
    return items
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
    for (const c of [...this.chats.values()]) if (due(c, now)) { c.archived = true; this.write(c); this.deps.notify(rowOf(c)) }
    let n = 0
    const budget = { summaries: TIDY_SUMMARIES }
    for (const c of [...this.chats.values()]) if (await this.tidyOne(c, budget)) n++
    return n
  }

  /** 보관함에 넣으면 바로 요약 · 압축한다 (사용자가 넣든, 중앙이 닫든, 저절로든). 중앙은 보관하지 않는다 (agentCentralBase.ts) */
  override archive(id: string, archived: boolean): Chat {
    const out = super.archive(id, archived), c = this.chats.get(id)
    if (archived && c) void this.tidyOne(c, { summaries: 1 }).catch(() => undefined)
    return out
  }

  private tidying = new Set<string>()
  /** 보관한 대화 하나: 요약이 없으면 쓰고(budget 안에서), 원문을 압축한다. 압축했으면 true */
  private async tidyOne(c: Stored, budget: { summaries: number }): Promise<boolean> {
    if (!c.archived || c.packed || !c.items.length || LIVE.has(c.state) || this.tidying.has(c.id)) return false
    this.tidying.add(c.id)
    try {
      const ask = this.deps.runner.side
      if (!c.summary && ask && budget.summaries > 0 && c.items.some((it) => it.kind === 'text' && !it.sub)) {
        budget.summaries--
        try { const s = (await ask({ prompt: endSummaryPrompt(c), cwd: this.deps.dir })).trim(); if (s) c.summary = s.slice(0, 2000) } catch { /* 요약 없이 압축만 */ }
      }
      // 요약을 기다리는 동안 꺼냈거나 지웠거나 다시 일하면 두지 않는다
      if (!c.archived || LIVE.has(c.state) || this.chats.get(c.id) !== c) return false
      const packed = pack(this.deps.dir, c)
      this.write(c)
      this.deps.notify(rowOf(c))
      return packed
    } finally { this.tidying.delete(c.id) }
  }

  /** 중앙에게 보낼 하위 대화 요약. 지난번에 넘긴 것과 같은 대화는 한 줄로. 세션이 새로 열리면(앱을 다시 켬 등) 모두 자세히 */
  private digest(c: Stored): string {
    const kids = this.kidsOf(c.id), all = this.w().digested, seen = c.sessionId ? all.get(c.id) : undefined
    all.set(c.id, new Map(kids.filter((k) => !k.archived).map((k) => [k.id, kidSig(k)])))
    return `${digestOf(kids, c.held?.length, seen)}${this.feedbackLine()}${this.reviewLine()}`
  }

  /** 사용자가 중앙에게 말한다: 중앙이 없으면 연다 (읽기만, 모델 · 노력은 입력란에서 고른 것 > 대화 종류별 설정의 중앙 줄). 붙인 것 · 지금 화면 한 줄도 함께 */
  talk(body: string | CentralMessageBody): Chat {
    const { start, ...m } = typeof body === 'string' ? { text: body } : body
    const c = this.central()
    if (c) return this.send(c.id, m)
    if (CC_COMMAND.test(m.text.trim())) throw new WorkbenchError(409, NOTHING_YET())
    return this.get(this.openCentral(m, start, promptOf(m.text, m.attach, { files: true })).id)
  }

  /** 중앙을 연다 (talk · 중앙이 없을 때의 help). 12/1 전에 보관한 옛 중앙에 남은 하위 대화 · 기다리는 앱 고치기는 첫 요약에 싣고 새 중앙으로 옮긴다 */
  private openCentral(m: ChatMessageBody, start: CentralMessageBody['start'], tail: string): Stored {
    const olds = this.orphans()
    const digest = `${digestOf(olds.flatMap((o) => this.kidsOf(o.id)), olds.reduce((n, o) => n + (o.held?.length ?? 0), 0))}${this.feedbackLine()}${this.reviewLine()}`
    const made = this.create({ rid: CENTRAL_RID, ...m, title: t('중앙', 'Central'), scope: { kind: 'all' }, write: 'read', mode: 'edit', ...(start?.model && { model: start.model }), ...(start?.effort && { effort: start.effort }), ...(start?.account && { account: start.account }) }, {}, `${centralBrief(sandboxReady().ready, this.groupRoom())}${memoBlock(this.memoText())}\n\n${digest}\n\n${tail}`)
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
      ...(last?.kind === 'text' && { last: last.text }), started: c.created, compacted: compactions(c.items).count }) }
  }

  /**
   * 중앙 새로 시작 (11/30 사용자 결정): 고친 요약을 첫 말로 같은 모델의 새 중앙을 열고(계정은 옛 중앙에서 직접 골랐을 때만 잇고, 아니면 대화 종류별 계정, 12/1), 옛 중앙의 하위 대화와 자리를 기다리는 앱 고치기를
   * 새 중앙으로 옮긴 뒤 옛 중앙은 보관한다(지우지 않음. 에이전트 목록의 보관함에서 다시 연다). 화면이 본 중앙(from)이 아니면 · 일하는 중이면 409
   */
  freshStart(from: string, text: string): Chat {
    const old = this.central()
    if (!old || old.id !== from) throw new WorkbenchError(409, t('중앙 대화가 그사이 바뀌었습니다. 창을 닫고 다시 여세요', 'Central changed meanwhile. Close and reopen the dialog'))
    if (LIVE.has(old.state) || this.centralBusy()) throw new WorkbenchError(409, t('중앙이 일하는 중이거나 답을 기다립니다. 멈추거나 차례가 끝난 뒤 새로 시작하세요', 'Central is working or waiting for an answer. Stop it or wait for the turn to end'))
    const made = this.create({ rid: CENTRAL_RID, text, title: t('중앙', 'Central'), scope: { kind: 'all' }, write: 'read', mode: 'edit', ...(old.modelBy === 'pick' && { model: old.model, effort: old.effort }), ...(old.accountBy === 'pick' && { account: old.account ?? DEFAULT_ACCOUNT }) },
      {}, `${centralBrief(sandboxReady().ready, this.groupRoom())}${memoBlock(this.memoText())}\n\n${digestOf(this.kidsOf(old.id), old.held?.length)}${this.feedbackLine()}${this.reviewLine()}\n\n${promptOf(text)}`)
    this.memoSent.set(made.id, this.memoText())
    const c = this.must(made.id)
    // 옮기다 실패하면 하위 대화 · 앱 고치기 자리를 옛 중앙으로 되돌리고 새 중앙은 물러난 것으로 보관한다(지우지 않음): 옛 중앙이 그대로 중앙이라 다시 해 볼 수 있다 (11/30 검토)
    const moved: Stored[] = []
    const held = old.held
    try {
      this.adopt(old, c, moved)
      this.archive(old.id, true)
      // 남은 깨우기는 새 중앙의 파일로 옮긴다 (12/5)
      if (old.wakes) { old.wakes = undefined; this.write(old) }
      this.saveWakes()
    } catch (e) {
      for (const k of moved) { k.parent = old.id; try { this.write(k); this.deps.notify(rowOf(k)) } catch { /* 다음 저장에서 */ } }
      old.held = held; old.retired = undefined; c.held = undefined; c.retired = old.id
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
    if (c.rid === CENTRAL_RID && prompt === undefined) return this.sendingWakes(() => {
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
      return super.send(id, m, `${head ? `${head}\n\n` : ''}${this.digest(c)}\n\n${woke ? `${woke.en}\n\n` : ''}${room ? `${room}\n\n` : ''}${woke || room ? '[The user writes:]\n' : ''}${promptOf(m.text, m.attach, { files: true })}`)
    })
    return super.send(id, m, prompt)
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
    if (was === undefined || was === c.state) return
    const central = this.central()
    if (!central) return
    const ended = LIVE.has(was) && !LIVE.has(c.state)
    if (c.id === central.id) {
      if (ended && loudWakes(w)) this.wakeLater()
      return
    }
    if (c.rid === APP_RID && ended && central.held?.length) queueMicrotask(() => void this.openHeld())
    // 비정상 종료 (11/20): 하위 대화가 아니어도 알린다. 사용자가 멈춘 것은 stopped라 오지 않는다
    const crash = ended && c.state === 'error' && !c.archived ? lastCrash(c.items) : undefined
    if (crash) this.note(c.id, { kind: 'crash' }, `crash:${c.id}:${crash.at}`)
    // 피드백 대화는 사용자가 보지 않아 허락 카드에 답할 이가 없다 (11/23 "앞으로 허락 묻지 말고 너가 해"): 허락 기다림만 중앙에 알린다
    const mine = c.parent === central.id
    if ((!mine && !c.feedback) || c.archived) return
    const a = waitingCard(c) // 시안 카드가 열려 있으면 차례가 끝나도 「시안 기다림」으로 깨우고 보고를 부탁하지 않는다
    // 계획 승인 · 크리티컬 허락은 사용자만 답해 중앙이 할 일이 없다 (12/1 피드백): 깨우지 않고 다음 깨우기에 함께 싣는다
    if (a) this.note(c.id, { kind: 'ask', ...(!a.mockup && (a.plan !== undefined || criticalOf(a, c)) && { quiet: true }) }, `ask:${a.id}`)
    else if (ended && mine) kidTurnEnded(c, { note: () => this.note(c.id, { kind: 'end' }, `end:${c.id}:${(c.trimmed ?? 0) + c.items.length}`), send: (m, p) => this.send(c.id, m, p), unread: () => !!this.sessions.get(c.id)?.inbox.size,
      save: () => { this.write(c); this.deps.notify(rowOf(c)) }, open: () => !this.closing && this.chats.get(c.id) === c })
  }

  /** 깨울 까닭 하나를 적는다 (같은 것은 한 번만. 중재 요청은 쌓는다) */
  private note(id: string, e: Wake, sig: string): void {
    const w = this.w()
    if (w.seen.has(sig)) return
    w.seen.add(sig)
    w.events.set(id, [...(w.events.get(id) ?? []).filter((x) => x.kind === 'help' || x.kind !== e.kind), e])
    this.saveWakes()
    if (!e.quiet) this.wakeLater()
  }

  /** 아직 보내지 않은 깨우기를 중앙 대화 파일에 적는다 (12/5). 중앙이 없으면 중앙을 열 때(openOnHelp) 적는다 */
  private saveWakes(): void {
    const c = this.central()
    if (!c) return
    const events = this.w().events
    const next = events.size ? Object.fromEntries([...events].map(([id, evs]) => [id, evs.map((e) => ({ ...e }))])) : undefined
    if (JSON.stringify(next) === JSON.stringify(c.wakes)) return
    c.wakes = next
    this.write(c)
  }

  /** 깨우기를 쓴 글을 보내다 실패하면 꺼낸 깨우기를 되돌린다: 다음 깨우기 · 사용자의 말에 다시 실린다 */
  private sendingWakes<T>(go: () => T): T {
    const w = this.w(), before = new Map([...w.events].map(([id, evs]) => [id, [...evs]]))
    try { return go() } catch (e) { w.events = before; throw e } finally { this.saveWakes() }
  }

  /** 앱이 다시 켜진 뒤: 파일에 남은 깨우기를 되살리고, 혼자 깨울 것이 있으면 중앙을 깨운다 (중앙이 일하는 중이면 그 차례가 끝난 뒤에) */
  private restoreWakes(): void {
    const c = this.central()
    if (!c?.wakes) return
    const w = this.w()
    for (const [id, evs] of Object.entries(c.wakes)) {
      const k = this.chats.get(id)
      if (!k || k.archived || !Array.isArray(evs)) continue
      const now = w.events.get(id) ?? []
      w.events.set(id, [...evs.filter((e) => !now.some((x) => x.kind === e.kind && x.kind !== 'help')), ...now])
    }
    this.saveWakes()
    if (loudWakes(w)) this.wakeLater()
  }

  /** 앱이 다시 켜질 때 (routes/agentChats.ts): 남은 깨우기를 먼저 되살린다 */
  override resumeRestarted(): number {
    this.restoreWakes()
    return super.resumeRestarted()
  }

  /**
   * 대화가 중앙에게 중재를 청한다 (central_help, 11/19): 고칠 수 없는 다른 프로젝트 · 개념노트의 일이나 앱 버그. 그 대화가 일하는 중이어도 바로 알린다.
   * 중앙이 없으면(한 번도 열지 않음 · 옛 중앙을 보관함) 거절하지 않고 새 중앙을 열어 그 요청을 첫 말로 넘긴다 (12/1 사용자 결정 (가)).
   * 답에는 받은 중앙의 상태를 싣는다 (12/1 (나), centralHelp.ts)
   */
  help(id: string, text: string): CentralHelped {
    const k = this.must(id)
    if (k.rid === CENTRAL_RID) throw new WorkbenchError(400, t('중앙 대화 자신은 중재를 청하지 않습니다', 'The central conversation does not ask itself'))
    const w = this.w()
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

  /** 깊은 검토가 끝났다 (agentCentralReview.ts): 확인된 것 · 보류로 거절한 합치기 · 실패만 중앙을 깨운다 */
  protected override reviewed(c: Stored, found: string[], error?: string): void {
    this.note(c.id, { kind: 'review', text: found.join('\n'), ...(error && { log: error }) }, `review:${c.id}:${this.w().seen.size}`)
  }

  /** 고위험 PR을 앱이 저절로 합치지 않았다 (agentFeedbackTick.ts, 12/1): 중앙이 독립 검토와 브리핑을 시작하게 깨운다 */
  protected override riskHeld(c: Stored, risk: MergeRisk): void {
    // log = 걸린 파일 없이 목록만 읽지 못함 (다른 글로 알린다, agentCentralWake.ts)
    const unread = unreadOnly(risk)
    this.note(c.id, { kind: 'risk', text: `#${risk.number}${unread ? '' : `: ${riskFilesLine(risk)}`}`, ...(unread && { log: 'unread' }) }, `risk:${c.id}:${unread ? 'unread:' : ''}${risk.head}`)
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
    if (!c || this.closing || LIVE.has(c.state) || !loudWakes(this.w())) return false // closing: stopAll 뒤 늦게 멈춘 대화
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
        if (!live && !k.merged && k.pr && k.worktree && k.branch && app.prMerged) {
          const m = await app.prMerged(k.worktree, k.branch, k.pr.number)
          if (m) { k.merged = m.sha || 'merged'; this.touch(k) }
        }
        if (k.merged) { if (!live) this.note(k.id, { kind: 'merged' }, `merged:${k.id}`); continue }
        if (!k.pr || !k.worktree || !k.branch) continue
        const ck = await app.checks(k.worktree, k.branch)
        const ci = !ck.done ? 'pending' : ck.ok ? 'passed' : 'failed'
        if (ci !== k.ci) { k.ci = ci; this.touch(k) }
        // 피드백 대화의 CI는 tickFeedback이 그 대화에 바로 다시 보낸다. 일하는 중이면 끝난 뒤에 본다
        if (k.feedback || live || ci !== 'failed') continue
        const sig = ck.checks.map((x) => `${x.name}:${x.state}:${x.link ?? ''}`).join('|')
        if (sig === k.ciSeen) continue
        k.ciSeen = sig
        this.touch(k)
        this.note(k.id, { kind: 'ci', ...(ck.log && { log: ck.log }) }, `ci:${k.id}:${sig}`)
      } catch { /* gh · git 오류는 다음 차례에 다시 본다 */ }
    }
  }

  /** 중앙 대화와 그것이 급히 연 앱 고치기는 줄을 서지 않고 동시에 도는 수에도 들지 않는다 (11/19 "중앙대화는 메모리 부족과 관계없이 작업을 할 수 있어야") */
  protected override unlimited(c: Stored): boolean {
    return c.rid === CENTRAL_RID || !!c.urgent
  }

  /** 메모리로 세는 앱 고치기 (급한 것은 따로 하나) */
  private appLive(): Stored[] {
    return [...this.chats.values()].filter((k) => k.rid === APP_RID && LIVE.has(k.state) && !k.urgent)
  }

  /** 앱 고치기를 하나 더 열 수 있는지 (남은 메모리, appMemory.ts). 메모리를 못 읽으면 최소 개수만 */
  private async room(): Promise<{ ok: boolean; why?: 'cap' | 'memory'; live: Stored[]; mem?: Mem }> {
    const live = this.appLive()
    const fresh = live.filter((k) => Date.now() - new Date(k.created).getTime() < FRESH_MS).length
    const mem = await this.memory().catch(() => undefined)
    const r: Room = mem ? appRoom(live.length, fresh, mem) : live.length < APP_LIVE_MIN ? { ok: true } : { ok: false, why: 'memory' }
    return { ...r, live, ...(mem && { mem }) }
  }

  /** 기다리게 둔 까닭 한 줄 (몇 개가 일하는지 · 남은 메모리) */
  private roomWhy(r: { why?: 'cap' | 'memory'; live: Stored[]; mem?: Mem }): string {
    const now = r.mem ? memLine(r.live.length, r.mem) : t(`앱 고치기 ${r.live.length}개 일함 · 메모리를 읽지 못함`, `${r.live.length} app conversations working · memory unknown`)
    return r.why === 'cap' ? `${now} · ${t(`상한 ${APP_LIVE_CAP}개`, `cap ${APP_LIVE_CAP}`)}` : now
  }

  /** 메모리가 풀리거나 앱 고치기가 끝나면 기다리던 일을 차례로 열고, 연 것을 중앙 대화에 적는다 (겹쳐 부르면 앞의 것을 기다린다) */
  private openHeld(): Promise<void> {
    return (this.opening ??= this.openHeldNow().finally(() => { this.opening = undefined }))
  }

  private async openHeldNow(): Promise<void> {
    const c = this.central()
    while (c?.held?.length) {
      const r = await this.room()
      if (!r.ok) break
      const b = c.held.shift()!
      try {
        const kid = this.create({ rid: APP_RID, text: b.task, title: b.title, ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id }, this.firstPrompt(b))
        c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: 기다리던 「${b.title}」을 열었습니다 (${kid.id}, ${this.roomWhy(r)})`, `Automatic: opened the held "${b.title}" (${kid.id}, ${this.roomWhy(r)})`) })
      } catch { /* 열지 못하면 버리지 않고 다음 차례에 */ c.held.unshift(b); break }
      this.touch(c)
    }
  }

  /** 중앙이 하위 대화를 연다 (chat_open). 남은 메모리가 모자라면 기다리게 두고(held) 그 순서를 돌려준다 */
  async openOrHold(b: CentralOpenBody): Promise<CentralOpened> {
    await this.checkOpen(b) // 열기 전 겹침 (centralOpen.ts, 11/30): 겹치면 409로 중앙이 먼저 묻는다
    const c = this.central()
    if (c && b.role === 'app' && !b.urgent) {
      const r = await this.room()
      if (!r.ok) {
        c.held = [...(c.held ?? []), { ...b, at: new Date().toISOString() }]
        const why = this.roomWhy(r)
        c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: 「${b.title}」을 기다리게 두었습니다 (${c.held.length}번째, ${why}). ${roomRule()}`, `Automatic: "${b.title}" is held (#${c.held.length}, ${why}). It ${roomRule()}`) })
        this.touch(c)
        return { held: c.held.length }
      }
    }
    return { kid: await this.openKid(b) }
  }
  /** 기다리는 앱 고치기의 여는 순서를 바꾼다 (chat_priority, agentHeld.ts) */ priority(b: CentralPriorityBody): CentralHeldOrder { const c = this.central(), r = moveHeld(c, b); if (c) this.touch(c); return r }

  /** 하위 대화를 바로 연다. 앱 고치기에 남은 메모리가 모자라면 409 (기다리게 두기는 openOrHold) */
  async openKid(b: CentralOpenBody): Promise<CentralKid> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    if (b.role === 'app' && b.urgent) {
      // 앱 버그 · 앱이 멈춘 때만: 메모리 · 줄과 상관없이 바로 연다. 한 번에 하나
      const busy = [...this.chats.values()].find((k) => k.urgent && LIVE.has(k.state))
      if (busy) throw new WorkbenchError(409, t(`급한 앱 고치기는 한 번에 하나입니다 (「${busy.title}」 ${busy.id}). 그 대화에 이어 보내세요`, `Only one urgent app conversation at a time ("${busy.title}" ${busy.id}). Send to it with chat_send`))
      return kidOf(this.must(this.create({ rid: APP_RID, text: b.task, title: b.title, ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id, urgent: true }, this.firstPrompt(b)).id))
    }
    if (b.role === 'app') {
      const r = await this.room()
      if (!r.ok) {
        const names = r.live.map((k) => `「${k.title}」 ${k.id}`).join(', ')
        throw new WorkbenchError(409, t(
          `지금은 앱 고치기를 더 열지 않습니다 (${this.roomWhy(r)}: ${names}). 끝나기를 기다리거나 그 대화에 이어 보내세요`,
          `No room for another app conversation (${this.roomWhy(r)}: ${names}). Wait for one to finish or send to it with chat_send`,
        ))
      }
      return kidOf(this.must(this.create({ rid: APP_RID, text: b.task, title: b.title, ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id }, this.firstPrompt(b)).id))
    }
    if (b.role === 'project') {
      if (!b.project) throw new WorkbenchError(400, t('프로젝트 작성에는 project(프로젝트 id)가 필요합니다', 'role project needs project (a project id from list_projects)'))
      if (b.project === APP_RID || b.project === CENTRAL_RID) throw new WorkbenchError(400, t('연구 프로젝트 id가 아닙니다', 'Not a research project id'))
      return kidOf(this.must(this.create({ rid: b.project, text: b.task, title: b.title, scope: { kind: 'project' }, write: 'notes' }, { parent: c.id }).id))
    }
    // 피드백: 다른 컴퓨터 · 클라우드 루틴이 이번 차례에 맡았으면 열지 않고, 맡기를 적어 올린 뒤에 연다.
    // 피드백 하나에 대화 하나 (12/2 사용자 결정, 11/19의 묶기를 없앰): 여러 키(feedbacks, 옛 중앙)는 받지 않고 하나씩 열게 한다
    if ((b.feedbacks?.length ?? 0) > 1) throw new WorkbenchError(400, t('피드백 하나에 대화 하나입니다. feedbacks 대신 feedback에 키 하나를 주고 항목마다 chat_open을 부르세요', 'One conversation per feedback item: pass one key in feedback and call chat_open once per item, not feedbacks'))
    const keys = b.feedback ? [b.feedback] : b.feedbacks?.length ? b.feedbacks : []
    if (!keys.length) throw new WorkbenchError(400, t('피드백 처리에는 feedback(피드백 키)이 필요합니다', 'role feedback needs feedback (a key)'))
    const fb = this.deps.feedback, claims = fb?.claims
    for (const e of fb && claims ? listAllFeedback(fb.dir).filter((x) => keys.includes(x.key)) : []) {
      const since = lastTouched(e)
      if (claims?.taken(e.key, since) || !(await claims?.claim(e.key, since).catch(() => false))) throw new WorkbenchError(409, t(`다른 컴퓨터나 클라우드 루틴이 이 피드백(${e.key})을 맡았습니다`, `Another computer or the cloud routine has claimed this feedback (${e.key})`))
    }
    const kid = this.handOff(keys[0]!, c.id)
    if (b.task.trim()) this.relay(kid.id, b.task) // 중앙의 말이 더 있으면 이어 보낸다 (피드백 안내는 handOff가 만든다)
    return kidOf(this.must(kid.id))
  }

  /** 상태 줄에 붙이는 피드백 수 (11/16 사용자 "피드백 처리는 항상 하위 대화가, 중앙은 쌓이면 사용자 요청에 따라 연다"). 맡을 것이 없으면 빈 글 */
  private feedbackLine(): string {
    let n = 0
    try { n = this.feedbackTurns().items.filter((i) => !i.taken && !i.chat).length } catch { /* 피드백 폴더를 못 읽으면 줄 없이 */ }
    return n ? `\n[Feedback waiting for the agent: ${n}. Open feedback sub-conversations only if the user asks]` : ''
  }

  /** 에이전트 차례인 피드백 (feedback_turns): 중앙이 「새 피드백 처리해 줘」에 어느 항목을 맡길지 고른다 */
  feedbackTurns(): CentralFeedback {
    const fb = this.deps.feedback
    if (!fb) return { items: [] }
    const claims = readClaims(fb.dir) // by = 이번 차례에 맡은 이름: 앱 밖 에이전트가 자기 맡음을 알아보게 (12/1)
    const rows = listAllFeedback(fb.dir).filter((e) => agentTurns(e).length).map((e) => {
      const since = lastTouched(e), claim = claims[e.key], by = isLiveClaim(claim, since) ? claim.machine : undefined
      const chat = [...this.chats.values()].find((c) => keysOf(c).includes(e.key) && handedAt(c) >= since)
      return { e, row: { key: e.key, ...(e.kind && { kind: e.kind }), target: e.target, text: e.text.replace(/\s+/g, ' ').trim().slice(0, 300), reasons: agentTurnReasons(e), taken: !!fb.claims?.taken(e.key, since), ...(by && { by }), ...(chat && { chat: chat.id }) } }
    })
    // 묶음 번호(group)는 12/2부터 적지 않는다: 피드백 하나에 대화 하나
    return { items: rows.map((r) => r.row) }
  }

  /** 중앙이 하위 대화에 이어 보낸다 (chat_send). 저절로 깨어난 차례에는 사용자가 다시 말할 때까지 AUTO_SEND_MAX번까지 */
  sendKid(id: string, text: string): CentralKid {
    const k = this.kidOfCentral(id), w = this.w()
    if (w.auto) {
      const n = (w.sends.get(id) ?? 0) + 1
      if (n > AUTO_SEND_MAX) throw new WorkbenchError(409, t(`사용자 없이 이 하위 대화에 이미 ${AUTO_SEND_MAX}번 보냈습니다. 더 보내지 말고 「지금 확인할 것」으로 사용자에게 물어보세요`, `Already sent ${AUTO_SEND_MAX} automatic messages to this sub-conversation. Do not send more; ask the user with "지금 확인할 것"`))
      w.sends.set(id, n)
    }
    this.relay(k.id, text)
    return kidOf(this.must(id))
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
    if (a.plan !== undefined || a.mockup) throw new WorkbenchError(409, t(`${a.mockup ? '시안' : '계획'} 카드는 사용자만 답합니다. 「지금 확인할 것」으로 사용자에게 알리세요`, `Only the user answers a ${a.mockup ? 'mockup' : 'plan'} card. Tell the user with "지금 확인할 것"`))
    const crit = criticalOf(a, k)
    if (crit) throw new WorkbenchError(409, t(`크리티컬한 허락(${crit.ko})이라 사용자에게 남깁니다. 「지금 확인할 것」으로 알리세요`, `Critical (${crit.en}): leave it to the user and tell them with "지금 확인할 것"`))
    a.by = 'central' // 답하기 전에: 에이전트에게 가는 글이 사용자 대신 중앙의 말로 적힌다
    try { this.answer(k.id, a.id, b.answer, { ...(b.answer === 'deny' && b.note && { note: b.note }) }) } catch (e) { delete a.by; throw e }
    this.touch(k)
    // 중앙 대화에도 무엇에 어떻게 답했는지 기록으로 남긴다
    const c = this.central()!
    const what = a.summary.slice(0, 120)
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
    this.archive(id, true)
    this.w().events.delete(id)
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
  }
}
