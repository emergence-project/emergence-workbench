/** 에이전트 대화의 바탕: 저장 모양 · 상수 · 상태와 줄 (agentChats.ts 머리 설명 참고) */
import { wireItem } from './agentAskFull.js'
import { sinceOf } from './agentAskRestore.js'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { APP_RID, CENTRAL_RID, startModel } from '@rw/core/contract/agentChats'
import type { Chat, ChatItem, ChatMessageBody, ChatRow, ImageIn, ModelChoice, Todo } from '@rw/core/contract/agentChats'
import type { CommentMark } from '@rw/core/contract/commentMark'
import type { AppWork } from './appWorktree.js'
import { askMerged } from './appSharedFile.js'
import { branchFilesOf } from './branchFiles.js'
import { agentAsks, feedbackRests, hasPath, kindVia } from '@rw/core'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { otherRunnerOf } from './agentOthers.js'
import { FRESH_MS, type Room } from './appMemory.js'
import { DEFAULT_ACCOUNT, type AccountRole } from '@rw/core/contract/claudeAccounts'
import { accountOf, roleOf, syncAccount } from './claudeAccounts.js'
import type { AgentRunner } from './agentRun.js'
import { clip } from './agentPolicy.js'
import { promptFor, turnOf } from './agentPrompts.js'
import { appendOlder, compactsIn, olderFile, savedCompacts } from './agentChatOlder.js'
import { unpack } from './agentTidy.js'
import { lastTouched } from './feedbackClaims.js'
import { feedbackCloudTimezone } from './feedbackCloud.js'
import { waitingOf, feedbackCardWaiting, WAITING_MAX } from './chatWaiting.js'
import { endJobs, jobsWire } from './agentJobs.js'
import { checksOf } from './agentCi.js'
import { specHeld, toldAsks } from './agentWork.js'
import { interruptedCommands } from './agentInterrupted.js'
import { lastError, needsLogin } from './agentLastError.js'
import { relayPrompt } from './agentRelay.js'
import { openCards, keptPlan, expirePermissionCards, heavyRestored, type AskItem } from './agentChatCards.js'
import { askedRow, chatId, DRAFT_MS, IDLE_MS, LIVE, MAX_ITEMS, MAX_TEXT, now, RESTART_RESUMES, SAVE_RETRY_MS, TASKS_MS, type AgentChatsDeps, type Answer, type Session, type Stored } from './agentChatsStored.js'
import { type AskEnd, asksRow, type OriginAsk, settleAsks } from './agentOriginAsks.js'
import { keepOpening, noteOpening, requeueOpening, takeOpening } from './agentOpening.js'
import { readJsonKeepingCorrupt, writeAtomic } from './fsutil.js'
import type { Cleared, MergeRisk } from './highRisk.js'
export { openCards, keptPlan }
export * from './agentChatsStored.js'
export { lastTouched }

/** 앱 고치기 대화끼리 잡지 않는 이 앱의 공용 파일 (12/23): 화면 PR마다 고치고 대부분 git이 합친다. 겹치면 합치기 앞에서 main과 부딪힘으로 멈춘다 */
const SHARED_FILES = ['apps/web/src/uiNames.en.json', 'scripts/shots/screens.mjs']

/**
 * 그 작업 폴더에서 git이 무시하는 파일인가 (12/25 피드백 「파일 잠금」: mockups/shoot.mjs가 다른 대화와 이름이 같아 잠겼다).
 * 무시하는 파일은 PR에 들어가지 않아 합칠 때 부딪히지 않는다. 올린 파일(추적 중)은 무시 규칙에 맞아도 아니다(git check-ignore가 그렇게 답한다). 모르면 아니다
 */
export function gitIgnored(dir: string, file: string): boolean {
  try {
    execFileSync('git', ['check-ignore', '-q', '--', file], { cwd: dir, stdio: 'ignore', timeout: 5000 })
    return true
  } catch { return false }
}

/** 앱이 닫히며 끊은 신호의 까닭 (stopAll): 사용자의 멈춤 · 한도와 가른다 */
export const CLOSING = new DOMException('The app is closing', 'AbortError')

/** 대화 상태와 줄 · 차례 돌리기 (agentChats.ts에서 나눔). 차례 하나를 돌리는 run은 AgentChatsRun에 있다. */
export abstract class AgentChatsBase {
  protected readonly chats = new Map<string, Stored>()
  protected readonly aborts = new Map<string, AbortController>()
  protected readonly asks = new Map<string, (a: Answer) => void>()
  /** 줄 선 대화의 지시 (순서대로) */
  protected readonly queue: { id: string; prompt: string; images?: ImageIn[]; typed?: true }[] = []
  /** 열어 둔 에이전트 */
  protected readonly sessions = new Map<string, Session>()
  protected readonly draftTimers = new Map<string, NodeJS.Timeout>()
  /** 앱이 다시 켜질 때 돌고 있어 저절로 이어 갈 대화 (resumeRestarted) */
  protected readonly restarted: string[] = []
  /** 돌고 있었지만 저절로 이어 가지 못해 멈춤으로 남은 대화: 중앙에 알린다 (agentCentral.ts resumeRestarted) */
  protected readonly leftStopped: string[] = []
  /** 그 가운데 앱이 스스로 닫히며 끊은 대화: 이어 간 횟수(restarts)에 세지 않는다 (앱을 쓰러뜨린 대화가 아니다) */
  protected readonly orderly = new Set<string>()
  /** 그 가운데 명령이 끊긴 대화: 이어 가는 말에 붙일 끊긴 명령 (agentInterrupted.ts) */
  protected readonly cut = new Map<string, { tool: string; command: string }[]>()
  /** 앱이 닫히는 중 (stopAll): 기다리던 카드를 거절로 닫지 않고 남긴다 (다시 켜진 뒤 그대로 띄움, 11/28) */
  protected closing = false

  /** 새 대화 id: 이 컴퓨터 시간대의 날짜. 시간대가 UTC이고 TZ도 없으면 (클라우드) 앱이 cloud.yaml에 적은 시간대를 쓴다. 대화를 열기 전에 id가 필요한 곳도 부른다 (runCheck.ts) */
  newChatId(d = new Date()): string {
    const fb = this.deps.feedback?.dir
    const tz = fb && !process.env.TZ && d.getTimezoneOffset() === 0 ? feedbackCloudTimezone(fb) : undefined
    return chatId(d, tz)
  }

  constructor(protected readonly deps: AgentChatsDeps) {
    fs.mkdirSync(deps.dir, { recursive: true })
    for (const f of fs.readdirSync(deps.dir)) {
      if (!f.endsWith('.json')) continue
      const c = readJsonKeepingCorrupt<Stored>(path.join(deps.dir, f)); if (!c) continue // 반쪽으로 쓰인 파일은 옆으로 옮겨 둔다
      try {
        c.mode ??= 'edit'; c.model ??= 'default'; c.model = startModel(c.agent ?? 'claude-code', c.model); c.effort ??= 'medium'; c.changed ??= []; c.todos ??= []
        delete c.live
        delete c.tasks
        delete c.compacting
        delete c.draft
        delete c.unsaved
        const recount = c.olderFrom !== undefined && c.cutCompacts === undefined // 잘린 압축을 세기 전에 잘린 대화 (12/28 피드백 「요약 횟수」): 저장한 앞줄에서 한 번 세어 적는다
        if (recount) c.cutCompacts = savedCompacts(olderFile(deps.dir, c.id))
        c.jobs = endJobs(c.jobs, now()) // 앱이 다시 켜지면 돌던 백그라운드 일은 함께 끝났다
        for (const it of c.items) if ((it.kind === 'side' && it.answer === undefined || (it.kind === 'review' || it.kind === 'member') && it.text === undefined) && !it.error) it.error = t('앱이 다시 켜져 답하지 못했습니다', 'Not answered because the app restarted')
        // 줄 선 대화는 저장해 둔 차례로 다시 줄을 선다 (예전엔 "이어서"만 받아 사용자의 새 지시를 잃고 "이미 답했다"고 끝났다, 11/19)
        const was = LIVE.has(c.state) ? c.state : c.atClose // 앱이 다시 켜지면 돌던 차례는 이어지지 않는다 (atClose = 앱이 스스로 닫히며 끊은 차례)
        if (c.atClose) this.orderly.add(c.id) // 에이전트가 닫히기 전에 서버가 꺼졌으면 상태는 아직 도는 중이다 (stopAll)
        delete c.atClose
        const byUser = c.stoppedBy === 'user' // 사용자가 멈춘 뒤 마무리되기 전에 꺼졌다: 멈춤 그대로 둔다 (새 차례는 이 표시를 지우고 시작한다)
        const first = takeOpening(c) // 세션이 열리기 전에 끊긴 첫 차례의 지시 (agentOpening.ts)
        if (c.state === 'queued' && c.turn) this.queue.push({ id: c.id, ...c.turn })
        else if (was === 'running' && first && requeueOpening(c, first, this.orderly.has(c.id))) { this.queue.push({ id: c.id, ...first }); this.chats.set(c.id, c); this.write(c) }
        else if (was) {
          // 차례를 저장하기 전에 줄 선 대화: 마지막 지시를 다음에 함께 읽는다
          const u = was === 'queued' ? [...c.items].reverse().find((it) => it.kind === 'user') : undefined
          if (u?.kind === 'user') (c.pending ??= []).push({ prompt: u.relayed ? relayPrompt(u.text) : u.text }) // 중앙이 전한 말은 그 머리 그대로
          if (first) keepOpening(c, first)
          c.state = 'stopped'; c.claims = []
          // 일하던 대화만 저절로 이어 간다 (10/30). 사용자 답을 기다리던 대화는 깨우지 않는다 (11/19). 차례를 저장하기 전에 줄 선 대화는 세션이 없어도 그 지시로
          const again = !byUser && was !== 'waiting' && (!!c.sessionId || !!u || !!c.pending?.length) && !c.archived && (c.restarts ?? 0) < RESTART_RESUMES
          if (again) this.restarted.push(c.id)
          else if (!byUser && was !== 'waiting' && !c.archived) this.leftStopped.push(c.id)
          if (again || byUser) expirePermissionCards(c) // 저절로 이어 가면 옛 허락 카드는 닫는다 (12/7)
          // 물을 때 적어 둔 것이 있는 카드는 남기고(다시 켠 뒤 답하면 이어 감, 11/28), 없는 옛 카드만 거절로 닫는다. 도는 동안 보낸 지시는 그대로 두었다가 다음 지시와 함께 읽는다
          const kept = this.keepAsks(c)
          // 돌던 명령은 결과 없이 끊겼다: 명령마다 옅은 한 줄, 저절로 이어 가면 그 말에 안내를 붙인다 (agentInterrupted.ts).
          // 허락을 기다리던 대화도 본다: 나란히 부른 다른 명령이 돌고 있었을 수 있다 (기다리던 명령은 그 카드가 뺀다)
          const cut = was === 'running' || was === 'waiting' ? interruptedCommands(c.items) : []
          for (const x of cut) c.items.push({ kind: 'interrupted', at: now(), ...x })
          if (again && cut.length) this.cut.set(c.id, cut)
          c.items.push({ kind: 'error', at: now(), text: again
            ? t('앱이 다시 켜져 멈췄습니다. 같은 대화로 저절로 이어 갑니다', 'Stopped because the app restarted. Continuing the same conversation by itself')
            : kept ? t('앱이 다시 켜져 멈췄습니다. 위 카드에 답하면 같은 대화로 이어 갑니다', 'Stopped because the app restarted. Answer the card above to continue the same conversation')
              : t('앱이 다시 켜져 멈췄습니다. 이어서 지시하면 다시 시작합니다', 'Stopped because the app restarted. Send a message to continue') })
          this.chats.set(c.id, c) // 쓰기 전에 목록에: 쓰지 못해도 대화가 사라지지 않는다 (12/26)
          this.write(c)
        } else if (!c.archived && this.keepAsks(c)) { this.chats.set(c.id, c); this.write(c) } // 도는 차례 없이 닫힌 대화의 남은 카드
        reopenAccountCards(c, t('앱이 다시 켜져 계정을 바꾸지 않았습니다. 바꾸려면 다시 누르세요', 'Not changed: the app restarted. Press the button again to change the account'))
        this.chats.set(c.id, c)
        if (recount && c.cutCompacts !== undefined) this.write(c)
      } catch { /* 형식이 맞지 않는 대화는 건너뛴다 */ }
    }
  }

  get limit(): number { return this.deps.limit }

  protected otherRunner(agent: string | undefined): AgentRunner | undefined { return otherRunnerOf(this.deps, agent) }
  /** 고를 수 있는 모델 (실행기가 모르거나 못 물으면 빈 목록). agent = codex · gemini · 사용자가 더한 것 */
  async models(agent?: string): Promise<ModelChoice[]> {
    try { const got = (await (agent ? this.otherRunner(agent) : this.deps.runner)?.models?.()) ?? []; if (!agent && got.length) this.claudeModels = got; return got } catch { return [] }
  }
  /** 마지막으로 받은 Claude 모델 목록 (새 대화의 종류 노력을 그 모델에 맞출 때, agentStartTrust.ts fitKindEffort) */
  protected claudeModels?: ModelChoice[]
  protected effortsFor = (model: string) => (this.claudeModels ? this.claudeModels.find((x) => x.value === model)?.efforts ?? (this.claudeModels.some((x) => x.value === model) ? [] : undefined) : undefined)

  /** 고위험 PR을 카드 없이 합쳐도 되나. 검토를 하는 쪽(agentCentralReview.ts)이 답한다. 모르면 undefined: 묻는다 */
  protected specMerge(_c: Stored, _risk: MergeRisk): Promise<Cleared | undefined> { return Promise.resolve(undefined) }
  /** 앱 저장소의 PR을 읽고 닫는 곳 (prClose.ts, 길이 정한다). 없으면 pr_close는 닫지 않는다 */
  closePrs?: import('./prClose.js').ClosePrs

  /** 그 대화의 실행기 */
  protected runnerFor(c: Stored): AgentRunner { return this.otherRunner(c.agent) ?? this.deps.runner }

  /** 이 맥에서 앱 고치기 대화를 열 수 있는지 */
  get app(): boolean { return !!this.deps.app }
  /** 고를 수 있는 다른 앱 (새 대화 메뉴) */
  get otherApps(): { id: string; name: string }[] { return Object.entries(this.deps.apps ?? {}).map(([id, w]) => ({ id, name: w.profile?.name ?? id })) }
  /** 받는 지침을 프롬프트에 받는 대화인지 (12/4 D1, agentChatsRun.ts guideOf와 같은 조건, MCP rules가 사용자 원칙을 다시 줄지 정함) */
  guided(id: string): boolean { const c = this.chats.get(id); return !!c && !!this.deps.guide && !this.workOf(c)?.profile?.id }
  /** 그 대화가 고치는 앱의 작업 폴더와 PR (앱 고치기 대화가 아니거나 그 앱이 이 컴퓨터에 없으면 없음) */
  protected workOf(c: Pick<Stored, 'scope'> & { id?: string }): AppWork | undefined {
    if (c.scope.kind !== 'app') return undefined
    // 도는 사이 올릴 권한이 없어져도 연 세션은 그 작업 폴더의 대화로 남는다: 갑자기 다른 대화로 보면 폴더와 벽의 판정이 바뀐다 (명세 141)
    const from = c.id && this.sessions.has(c.id) ? this.deps.opened ?? this.deps : this.deps
    return c.scope.app ? from.apps?.[c.scope.app] : from.app
  }

  /** 피드백을 맡길 수 있는지 (피드백 화면의 「에이전트에게 맡기기」) */
  get handOffOk(): boolean { return !!this.deps.app && !!this.deps.feedback && this.deps.settings?.().feedback !== 'off' }

  /** 차례를 여는 지시의 되돌릴 자리를 적어 둔다 (그 앞 대화의 끝과 작업 폴더). 세션은 있는데 앞 메시지를 모르면(옛 대화) 없음 */
  protected point(c: Stored): string | undefined {
    if (c.sessionId && !c.lastMark) return undefined
    const id = crypto.randomBytes(4).toString('hex')
    c.points = { ...c.points, [id]: { ...(c.sessionId && { session: c.sessionId, resumeAt: c.lastMark }), ...(c.snap && { snap: c.snap }) } }
    return id
  }

  /** 열어 둔 에이전트를 닫는다 (하던 차례는 끝까지 한다) */
  protected close(s: Session): void {
    if (s.idle) clearTimeout(s.idle)
    s.idle = undefined
    s.inbox.close()
  }

  /** 쉬는 에이전트를 IDLE_MS 뒤에 닫는다. 뒤에서 명령이 돌면 끝날 때까지(최대 TASKS_MS) 열어 둔다 */
  protected idleLater(c: Stored, s: Session, wait = IDLE_MS): void {
    if (s.idle) clearTimeout(s.idle)
    s.idle = setTimeout(() => {
      s.idle = undefined
      if (LIVE.has(c.state)) return
      if ((c.tasks ?? 0) > 0 && Date.now() - s.last < TASKS_MS) return this.idleLater(c, s)
      this.close(s)
    }, wait)
    s.idle.unref?.()
  }

  /** 할 일 목록: 이번 차례의 할 일 줄을 그 자리에서 고친다 (없으면 더한다) */
  protected setTodos(c: Stored, todos: Todo[]): void {
    c.todos = todos
    let lastUser = -1
    c.items.forEach((it, i) => { if (it.kind === 'user' && !it.queued) lastUser = i })
    const at = c.items.findIndex((it, i) => i > lastUser && it.kind === 'todos')
    if (at >= 0) c.items[at] = { kind: 'todos', at: c.items[at]!.at, todos }
    else c.items.push({ kind: 'todos', at: now(), todos })
    this.touch(c)
  }

  protected must(id: string): Stored {
    const c = this.chats.get(id)
    if (!c) throw new WorkbenchError(404, t(`대화가 없음: ${id}`, `No such conversation: ${id}`))
    if (c.packed) unpack(this.deps.dir, c)
    return c
  }

  protected fileOf(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new WorkbenchError(400, t('대화 id가 맞지 않음', 'Invalid conversation id'))
    return path.join(this.deps.dir, `${id}.json`)
  }

  /**
   * 대화 파일에 쓴다. 쓰지 못하면(권한 오류 · 디스크 참) 던지지 않는다 (12/26 피드백 「대화 저장」: 도는 차례에서 던져 서버가 꺼졌다):
   * 대화는 메모리에 그대로 있고, 화면에 알리고(unsaved, wireOf), 쓸 수 있게 될 때까지 다시 쓴다.
   * strict = 저장되지 않으면 하던 일을 되돌려야 하는 곳 (agentHandOver.ts)
   */
  protected write(c: Stored, strict = false): void {
    if (c.items.length > MAX_ITEMS) {
      // 답 없는 피드백 · 프로젝트 제안 카드는 잘라 내지 않는다 (12/1 검토: 사용자가 답하기 전에 카드가 사라졌다). 카드는 대화마다 몇 개뿐이다(agentFeedbackCard.ts OPEN_CARDS_MAX)
      const cut = c.items.splice(0, c.items.length - MAX_ITEMS)
      const kept = cut.filter((it) => (it.kind === 'feedback' || it.kind === 'project' || it.kind === 'send' || it.kind === 'turns' || it.kind === 'confirm' || it.kind === 'info' || it.kind === 'topic' || it.kind === 'canon' || it.kind === 'newtask' || it.kind === 'env' || it.kind === 'account' || it.kind === 'guide' || it.kind === 'accept' || it.kind === 'propose') && !it.answer || it.kind === 'confirm' && !it.told && (it.answer === 'confirm' || it.answer === 'pr')) // 확정하는 중이거나 결과를 아직 전하지 않은 카드도
      const gone = cut.filter((it) => !kept.includes(it)), n = c.trimmed ?? 0
      // 잘린 줄은 옆 파일에 덧붙인다 (12/26, agentChatOlder.ts). 덧붙이지 못하면 자르지 않는다: 줄을 잃지 않고, 다음에 쓸 때 다시 한다
      let saved = true
      if (gone.length) try { appendOlder(olderFile(this.deps.dir, c.id), gone, n) } catch (e) {
        saved = false
        if (!this.olderFailed.has(c.id)) console.warn(`[chat] ${c.id}: could not save the older lines, will retry: ${e instanceof Error ? e.message : String(e)}`)
        this.olderFailed.add(c.id)
      }
      c.items.unshift(...(saved ? kept : cut))
      if (saved && gone.length) { c.olderFrom ??= n; c.trimmed = n + gone.length; c.cutCompacts = (c.cutCompacts ?? 0) + compactsIn(gone); this.olderFailed.delete(c.id) }
    }
    const file = this.fileOf(c.id), text = JSON.stringify({ ...c, draft: undefined, unsaved: undefined }, null, 1)
    try { writeAtomic(file, text) } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      if (!c.unsaved) console.warn(`[chat] ${c.id}: could not save, will retry: ${why}`)
      c.unsaved = { at: c.unsaved?.at ?? now(), why }
      this.retryLater()
      if (strict) throw e
      return
    }
    delete c.unsaved
  }

  /** 잘린 앞줄을 저장하지 못한 대화 (알림을 한 번만 남긴다) */
  private readonly olderFailed = new Set<string>()

  /** 저장하지 못한 대화를 다시 쓴다. 다 저장될 때까지 SAVE_RETRY_MS마다 */
  private saveTimer?: NodeJS.Timeout
  private retryLater(): void {
    if (this.closing) return
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = undefined
      if (!this.closing) this.saveUnsaved()
    }, SAVE_RETRY_MS).unref()
  }
  protected saveUnsaved(): void {
    for (const c of [...this.chats.values()]) {
      if (!c.unsaved) continue
      this.write(c)
      if (!c.unsaved) { console.warn(`[chat] ${c.id}: saved again`); this.deps.notify(rowOf(c)) }
    }
  }

  /** 쓰는 중인 글: 0.3초에 한 번만 화면에 보낸다 */
  protected drafting(c: Stored, more: string): void {
    c.draft = (c.draft ?? '') + more
    if (this.draftTimers.has(c.id)) return
    const timer = setTimeout(() => {
      this.draftTimers.delete(c.id)
      if (c.draft) this.deps.draft?.(c, c.draft.slice(-MAX_TEXT))
    }, DRAFT_MS)
    timer.unref?.()
    this.draftTimers.set(c.id, timer)
  }

  protected undraft(c: Stored): void {
    if (c.draft === undefined) return
    delete c.draft
    clearTimeout(this.draftTimers.get(c.id))
    this.draftTimers.delete(c.id)
  }

  /**
   * 앱이 다시 켜졌을 때 답 없는 카드: 물을 때 적어 둔 것(askMeta)이 있으면 남기고(restored) 그 사이 바뀐 것을 뒤에서 센다.
   * 없는 옛 카드는 예전처럼 거절로 닫는다. 남긴 카드가 하나라도 있으면 true
   */
  protected keepAsks(c: Stored): boolean {
    this.replacePlans(c) // 두 번 다시 켜져 계획 카드 둘이 남았어도 새것만 남긴다
    let kept = false
    for (const it of c.items) {
      if (it.kind !== 'ask' || it.answer) continue
      const meta = c.askMeta?.[it.id]
      if (!meta) { it.answer = 'deny'; it.expired = true; continue }
      kept = true; heavyRestored(it, meta) // 앞서 물은 카드도 되돌릴 수 없는 일이면 문장으로 (12/9)
      if (it.restored) continue
      it.restored = { at: now() }
      if (meta.mockup) continue
      // 앱 고치기 작업 폴더가 정리돼 없으면 다른 폴더와 견주지 않는다
      const cwd = c.worktree && !fs.existsSync(c.worktree) ? c.worktree : this.cwdOf(c)
      void sinceOf(cwd, meta.base, c.ci).then((s) => { if (!it.answer && this.chats.get(c.id) === c) { it.since = s; this.touch(c) } }, () => undefined)
    }
    return kept
  }

  /**
   * 계획 카드는 하나만 답할 수 있다 (11/30 검토): 더 뒤에 계획 카드가 있으면 그 앞의 답 없는 계획 카드를 「새 계획으로 바뀜」으로 닫는다.
   * 새 계획 카드를 물을 때 · 계획 카드에 답할 때 · 다시 켜질 때 부른다 (다시 켠 뒤 남은 옛 카드와 새 카드에 둘 다 답해 둘 다 적용되지 않게)
   */
  protected replacePlans(c: Stored): void {
    const plans = c.items.filter((x): x is AskItem => x.kind === 'ask' && x.plan !== undefined)
    for (const it of plans.slice(0, -1)) {
      if (it.answer) continue
      it.answer = 'deny'; it.expired = true; it.replaced = true
      this.asks.get(it.id)?.({ answer: 'deny' }); this.asks.delete(it.id)
      if (c.askMeta?.[it.id]) { const { [it.id]: _, ...rest } = c.askMeta; c.askMeta = Object.keys(rest).length ? rest : undefined }
    }
  }

  protected cwdOf(c: Stored): string {
    return (c.worktree && fs.existsSync(c.worktree) ? c.worktree : undefined) ?? (c.scope.kind === 'app' ? this.deps.dir : (() => { try { return this.deps.project(c.rid).repo } catch { return this.deps.dir } })())
  }

  /** 뒤에서 도는 명령도 없이 쉬는 대화인가 (계정을 다시 맞춰도 되는 때: 맞추면 열어 둔 에이전트를 다음 지시에 다시 연다) */
  protected settled(c: Stored): boolean { return !LIVE.has(c.state) && !(c.live && (c.tasks ?? 0) > 0) }
  /** 대화의 계정을 규칙에 맞춘다 (직접 고른 계정 → 대화 종류별 계정 → 이 컴퓨터, claudeAccounts.ts). true = 바뀜 */
  protected fitAccount(c: Stored): boolean { return syncAccount(c, this.deps.accounts) }
  /** 대화 종류별 계정 · 계정 목록이 바뀌었거나 앱을 켠 때: 쉬는 열린 대화를 맞춘다. 도는 대화 · 보관한 대화는 다음 차례를 열 때 (run) */
  syncAccounts(): void {
    for (const c of this.chats.values()) if (!c.archived && this.settled(c) && this.fitAccount(c)) { this.write(c); this.deps.notify(rowOf(c)) }
  }
  /** 대화 종류마다, 그 종류의 계정과 다른 계정을 직접 골라 도는 열린 대화 수 (설정 › 대화 종류별 계정의 줄) */
  pickedAccounts(kind: 'claude' | 'codex'): Partial<Record<AccountRole, number>> {
    const book = this.deps.accounts?.[kind], out: Partial<Record<AccountRole, number>> = {}
    if (!book) return out
    for (const c of this.chats.values()) {
      if (c.archived || c.agent !== (kind === 'claude' ? 'claude-code' : 'codex') || accountOf(this.deps.accounts, c)?.by !== 'pick') continue
      const role = roleOf(c)
      if ((c.account ?? DEFAULT_ACCOUNT) !== (book.forRole(role, kindVia(role, c)) ?? DEFAULT_ACCOUNT)) out[role] = (out[role] ?? 0) + 1
    }
    return out
  }

  protected touch(c: Stored): void {
    c.updated = now()
    this.write(c)
    this.deps.notify(rowOf(c))
  }

  protected push(c: Stored, it: ChatItem): void {
    c.items.push(it)
    this.touch(c)
  }

  /** 줄 · 동시에 도는 수와 상관없이 도는 대화 (중앙 대화와 그것이 급히 연 앱 고치기, agentCentral.ts) */
  protected unlimited(_c: Stored): boolean { return false }

  protected running(): number {
    return this.counted().length
  }

  protected counted(): Stored[] {
    return [...this.chats.values()].filter((c) => (c.state === 'running' || c.state === 'waiting') && !this.unlimited(c) && !feedbackRests(c))
  }

  /** 차례를 시작한 때 (막 시작한 대화는 아직 덜 쓴 것으로 보고 appMemory.ts의 PER_CHAT_GB · CHAT_CPUS를 미리 뺀다) */
  protected readonly startedAt = new Map<string, number>()

  /** 다시 시작 기다림에 줄 세우나 (12/1 「중앙 대화가 막힌다」): 중앙 · 급한 대화와 사용자가 입력란에서 보낸 말(typed)은 기다리는 동안에도 바로 시작한다.
   * 그 차례도 다시 시작이 기다리지만 기다림은 처음부터 20분까지다(restartHold.ts). 다시 시작을 건 뒤(closing)에는 모두 줄 선다 (곧 끊길 차례) */
  protected holdsBack(c: Stored, typed = false): boolean { const h = this.deps.holding?.(); return !!h && (h === 'closing' || !(typed || this.unlimited(c))) }

  /** 지금 일하는 수와 그 가운데 막 시작한 수 (여유를 볼 때, appMemory.ts chatRoom) */
  loadNow(): { live: number; fresh: number } {
    const live = this.counted()
    return { live: live.length, fresh: live.filter((c) => Date.now() - (this.startedAt.get(c.id) ?? 0) < FRESH_MS).length }
  }

  /** 하나 더 시작할 자리가 있나, 없으면 그 까닭 */
  protected roomNow(): Room {
    const { live, fresh } = this.loadNow()
    return this.deps.room ? this.deps.room(live, fresh) : live < this.deps.limit ? { ok: true } : { ok: false, why: 'limit' }
  }

  /** 하나 더 시작해도 되는가. hold = 다시 시작을 기다리는 동안에는 아니다 */
  protected canStart(hold = true): boolean {
    return !(hold && this.deps.holding?.()) && this.roomNow().ok
  }

  /** 줄 선 대화를 자리가 나는 만큼 시작한다 (여유가 돌아오면 routes/agentChats.ts가 몇 초마다 부른다). 시작한 수 */
  drain(): number {
    let n = 0, h = this.deps.holding?.()
    // 다시 시작을 걸어 줄 선 중앙 · 급한 대화는 자리와 상관없이, 기다리는 중에 사용자가 입력란에서 보낸 차례는 자리가 나는 만큼 시작한다
    if (h !== 'closing') for (const q of this.queue.filter((x) => { const c = this.chats.get(x.id); return !!c && (this.unlimited(c) || !!h && !!x.typed) })) {
      const c = this.chats.get(q.id)
      if (c && !this.unlimited(c) && !this.canStart(false)) continue
      this.queue.splice(this.queue.indexOf(q), 1)
      if (c) { this.launchQueued(c, q); n++ }
    }
    for (; this.queue.length && this.canStart(); n++) this.next()
    return n
  }

  protected start(c: Stored, m: SendBody, prompt?: string): void {
    // 멈추거나 실패해 읽지 못한 지시가 있으면 먼저 읽는다. 명령(/compact)은 홀로 한 차례라 그 뒤의 것은 다음 차례에 (turnOf)
    const pending = c.pending?.splice(0) ?? [], n = turnOf([...pending, { prompt: promptFor(c, m, prompt), images: m.images, typed: m.typed, ...(m.ask && { apart: true as const }) }])
    if (n.rest.length) c.pending = n.rest
    showQueued(c, n.rest.length - 1) // 이 지시의 줄은 바로 아래에서
    c.items.push(userItem(m, !!n.rest.length, pending.length || n.rest.length ? undefined : this.point(c)))
    this.begin(c, n.prompt, n.images, !!m.typed || n.typed)
  }

  protected begin(c: Stored, prompt: string, images?: ImageIn[], typed = false): void {
    expirePermissionCards(c) // 새 말로 차례를 열면 다시 켠 뒤 남은 옛 허락 카드는 닫는다: 일하는 동안에는 답을 받지 못해 허락이 버려진다 (12/23)
    // 다시 시작 기다림을 건너뛰는 차례(typed: 사용자가 입력란에서 보낸 지시)는 기다림에 줄 선 차례 뒤에 서지 않고 자리만 본다
    if (this.holdsBack(c, typed) || (!this.unlimited(c) && (this.deps.holding?.() ? !this.canStart(false) : this.queue.length || !this.canStart()))) {
      c.state = 'queued'
      c.turn = { prompt, ...(images?.length && { images }) }
      this.queue.push({ id: c.id, ...c.turn, ...(typed && { typed: true as const }) })
      this.touch(c)
      this.drain()
      return
    }
    this.launch(c, prompt, images)
  }

  /**
   * 줄 선 차례를 시작한다. 기다리는 동안 더 보낸 말도 이 차례에 함께 넘긴다 (12/28): 남겨 두면 대화가 도는데도 첫 차례가 끝날 때까지 「다음에 보냄」에 묶이고,
   * 도는 동안 보낸 말까지 그 뒤에 줄 선다. 제 차례의 답을 받아야 하는 것(명령 · 기록 글 · 「수정 검토」의 댓글)은 섞지 않는다
   */
  private launchQueued(c: Stored, q: { prompt: string; images?: ImageIn[] }): void {
    delete c.turn
    const pending = c.pending ?? [], said = c.items.flatMap((it) => (it.kind === 'user' ? [it] : []))
    const own = !!said.filter((it) => !it.queued).at(-1)?.comment || !!c.originAsks?.some((a) => q.prompt.includes(a.prompt))
    const note = said.filter((it) => it.queued).findIndex((it) => it.comment) // 줄 선 줄과 pending은 같은 순서다 (unqueue)
    const upTo = own ? 0 : note < 0 ? pending.length : note
    if (!upTo) { this.launch(c, q.prompt, q.images); return }
    const n = turnOf([q, ...pending.slice(0, upTo)])
    c.pending = [...n.rest, ...pending.slice(upTo)]
    showQueued(c, c.pending.length)
    this.launch(c, n.prompt, n.images)
  }

  /** 차례를 띄운다. run 안에서 잡지 못한 오류로 서버가 꺼지지 않게, 그 대화만 오류로 끝낸다 (12/26) */
  private launch(c: Stored, prompt: string, images?: ImageIn[]): void {
    noteOpening(c, prompt, images)
    const turn = this.run(c, prompt, images), mine = this.aborts.get(c.id)
    turn.catch((e: unknown) => {
      console.error(`[chat] ${c.id}: turn failed`, e)
      const latest = this.aborts.get(c.id)
      // 이미 끝났거나, 줄 섰거나, 다음 차례가 도는 중이면 그대로 둔다
      if (!LIVE.has(c.state) || (latest && latest !== mine) || this.queue.some((q) => q.id === c.id)) return
      const s = this.sessions.get(c.id)
      if (s) this.close(s)
      this.sessions.delete(c.id); this.aborts.delete(c.id)
      delete c.live
      c.items.push({ kind: 'error', at: now(), text: clip(e instanceof Error ? e.message : String(e), MAX_TEXT) })
      this.finish(c, 'error')
    }).catch((e: unknown) => console.error(`[chat] ${c.id}: could not close the failed turn`, e))
  }

  protected finish(c: Stored, state: 'idle' | 'stopped' | 'error'): void {
    c.state = state
    c.claims = []
    delete c.opening
    const pending = c.pending ?? []
    if (state !== 'idle') this.settleOrigin(c, undefined, state) // 줄 서다 멈췄거나 뜨지 못한 차례의 기록 글. 아직 기다리는 것은 남는다
    // 일하는 중에 받은 지시:차례가 잘 끝났으면 이어서 읽는다. 멈추거나 실패하면 "다음에 보냄"에 남아 다음 지시 · 이어 하기와 함께 읽는다
    if (state === 'idle' && pending.length) {
      const n = turnOf(pending) // 명령(/compact)은 홀로 한 차례: 남은 지시는 그 차례가 끝나면 다시 여기로
      c.pending = n.rest
      showQueued(c, n.rest.length)
      this.touch(c)
      this.begin(c, n.prompt, n.images, n.typed)
      return
    }
    this.touch(c)
    this.next()
  }

  /** 이 대화가 쓴 기록에 사용자가 단 글을 마무리한다: 읽은 차례의 답이나 답 없이 끝난 까닭 (agentOriginAsks.ts) */
  protected settleOrigin(c: Stored, s: Session | undefined, end: AskEnd): void { settleAsks(c, s, end, this.deps.originAnswer) }

  /** 카드 하나에 답이 왔다: 나란히 연 다른 카드가 아직 답을 기다리면 대화도 기다리는 채로 둔다 */
  protected runAfterAnswer(c: Stored): void {
    if (c.state === 'waiting' && !c.items.some((it) => it.kind === 'ask' && !it.answer && this.asks.has(it.id))) c.state = 'running'
  }

  /** 에이전트가 닫힌 뒤: 앱이 닫히며 끊은 것이면 돌던 차례는 다시 켤 때 이어 가게 적어 두고, 쉬던 대화는 쉬던 그대로 둔다 (멈춤은 사용자 · 한도의 것) */
  protected end(c: Stored, s: Session, signal: AbortSignal, ended: 'idle' | 'stopped' | 'error'): void {
    if (signal.reason !== CLOSING || s.stopping) { this.finish(c, ended); return }
    if (LIVE.has(c.state)) { c.atClose = c.state === 'waiting' ? 'waiting' : 'running'; c.state = 'stopped' }
    if (c.pending?.some((p) => p.prompt === c.opening?.prompt)) delete c.opening // 읽지 못한 첫 지시가 이미 「다음에 보냄」에 있다
    c.claims = []
    this.touch(c)
  }

  /** 자리가 비었으면 줄 선 대화 하나를 시작한다 (줄 선 대화를 멈춘 때처럼 자리가 비지 않았으면 시작하지 않는다) */
  protected next(): void {
    if (!this.canStart()) return
    const next = this.queue.shift()
    if (next) {
      const n = this.chats.get(next.id)
      if (n) this.launchQueued(n, next)
    }
  }

  /** 앱 고치기 대화끼리는 일하는 중이거나 PR이 아직 합쳐지지 않은 다른 대화가 고친 파일도 (합칠 때 부딪힘, 11/16 "중앙 에이전트" 2단계). 함께 고칠 프로젝트(scope.also)의 파일은 `프로젝트:파일`로 잡는다 (11/19) */
  protected claimedBy(self: string, file: string, rid = this.chats.get(self)?.rid): string | undefined {
    // 다른 앱을 고치는 앱 고치기 대화끼리는 같은 경로라도 다른 저장소다 (11/20)
    const me = this.chats.get(self), mine = me?.scope.app
    if (me?.rid === APP_RID && rid === APP_RID && !mine && hasPath(SHARED_FILES, file)) return undefined
    const by = [...this.chats.values()].find((o) => o.id !== self && (o.rid !== APP_RID || o.scope.app === mine) && (LIVE.has(o.state) && hasPath(o.claims, o.rid === rid ? file : `${rid}:${file}`) || o.rid === rid && o.rid === APP_RID && (LIVE.has(o.state) || !!o.pr) && !o.merged && !o.archived && hasPath(branchFilesOf(o), file)))
    // 앱 고치기 대화는 저마다 제 작업 폴더에서 고친다: 그 폴더에서 git이 무시하는 파일(mockups/ · shots/ …)은 PR에 들지 않아 잡지 않는다 (12/25). 잡힌 때만 git에 묻는다
    if (by && me?.rid === APP_RID && rid === APP_RID && me.worktree && fs.existsSync(me.worktree) && gitIgnored(me.worktree, file)) return undefined
    if (by && rid === APP_RID) askMerged(by, this.workOf(by), () => { if (this.chats.get(by.id) === by) this.touch(by) })
    return by?.title
  }

  protected abstract run(c: Stored, prompt: string, images?: ImageIn[]): Promise<void>
}

/** mid = 일하는 중에 보내 그 차례에 섞여 읽힌 지시 (agentInterrupted.ts가 건너뛴다) */
/** 지시 한 줄의 글: relayed = 중앙이 하위 대화에 보낸 말, typed = 사용자가 입력란에서 보낸 말 (holdsBack). 둘 다 서버(라우트)만 붙인다 (agentRelay.ts) */
/** app = 앱이 쓴 글 (이어 하기 버튼 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검): 작업 설명이 내 말로 세지 않는다 (agentWorkChats.ts). 서버 코드만 붙인다 */
/** ask = 이 대화가 쓴 기록에 사용자가 단 글 (agentOriginAsks.ts): 홀로 한 차례를 갖고, 그 차례의 답이 그 기록에 달린다 */
/** comment = 「수정 검토」의 댓글로 온 말 (12/28, noteComments.ts): 일하는 중이면 그 차례에 섞지 않고 다음 차례에 읽힌다 */
export type SendBody = ChatMessageBody & { relayed?: true; typed?: true; app?: true; ask?: Omit<OriginAsk, 'prompt'>; comment?: CommentMark; /** 기록 카드에서 쓴 말 (12/28): 답이 그 기록에도 달린다. ask는 스스로 이 표시를 갖는다 */ record?: true }
/** 「다음에 보냄」 표시를 뒤의 n개만 남긴다: 앞의 것은 이번 차례에 넘겼다. 빼기(unqueue)가 줄 선 지시를 이 표시의 순번으로 찾는다 */
export function showQueued(c: Stored, n: number): void {
  const waits = c.items.flatMap((it) => (it.kind === 'user' && it.queued ? [it] : []))
  for (const it of waits.slice(0, waits.length - Math.max(n, 0))) delete it.queued
}
export const userItem = (m: SendBody, queued?: boolean, point?: string, mid?: boolean): ChatItem => ({
  kind: 'user', at: now(), text: m.text, ...(point && { point }), ...(m.relayed && { relayed: true }),
  ...(m.attach?.length && { attach: m.attach.map((a) => ({ ...a, ...(a.text && { text: clip(a.text, 600) }) })) }),
  ...(m.images?.length && { images: m.images.length, ...(m.images.some((i) => i.name) && { imageNames: m.images.map((i) => i.name ?? '') }) }),
  ...(queued && { queued: true }),
  ...(mid && { mid: true }),
  ...(m.comment && { comment: m.comment }), ...((m.record || m.ask) && { record: true }),
})
/**
 * 기다리는 카드 (목록 rowOf와 중앙의 하위 대화 줄 kidOf가 함께 쓴다): 허락 · 계획 카드는 기다리는 중에,
 * 멈춘 대화에서는 다시 켠 뒤 남은 카드(11/28)를, 남은 계획 카드는 다른 차례가 끝난 뒤에도(11/30).
 * 시안 카드는 차례가 돌든 끝났든 에이전트가 닫혔든 사용자가 답할 때까지 (답은 새 말로 간다, agentMockupAsk.ts)
 */
export function waitCard(c: Stored): AskItem | undefined {
  const { other, mockup } = openCards(c.items)
  const shown = other && (c.state === 'waiting' || !c.archived && (c.state === 'stopped' || !LIVE.has(c.state) && keptPlan(c.items, other)))
  return shown ? other : c.archived ? undefined : mockup
}

export const rowOf = (c: Stored): ChatRow => {
  let added = 0
  let removed = 0
  let since: string | undefined
  for (const it of c.items) {
    if (it.kind === 'user' && !it.queued) since = it.at
    if (it.kind === 'edit') { added += it.added; removed += it.removed }
  }
  const card = waitCard(c), spec = specHeld(c)
  const shownWait: ChatRow['wait'] = card && (card.mockup ? 'mockup' : card.plan !== undefined ? 'plan' : 'ask')
  // 답하지 않은 피드백 카드(12/1, agentFeedbackCard.ts)도 사용자 차례다: 차례가 돌지 않는 대화(끝남 · 멈춤 · 오류)에서, 보관하기 전까지.
  // 새 wait 값을 만들지 않고 「에이전트가 묻고 끝냄」(asks)과 question 한 줄로 알린다: 옛 버전 기기가 모르는 값에 깨지지 않고, 멈춘 대화의 「이어 하기」도 그대로다
  const card2 = !shownWait && !c.archived && !LIVE.has(c.state) ? feedbackCardWaiting(c.items, c.rid) : undefined
  // 클라우드에서 도는 대화는 초안 PR에 적힌 물음만 본다 (agentCloud.ts): 앱이 대화에 적은 글의 물음표는 물음이 아니다
  const cloudAsk = c.cloud?.state === 'working' && !c.archived ? c.cloud.news?.ask : undefined
  const asks = c.cloud?.state === 'working' ? !!cloudAsk : !!card2 || (c.state === 'idle' && !c.tasks && !c.archived && toldAsks(c)) || (c.state === 'idle' && !c.tasks && agentAsks(c.items, c.prWait))
  const login = c.state === 'error' && !c.archived && !c.handedTo && needsLogin(lastError(c.items) ?? '')
  const waiting = cloudAsk ? { kind: 'question' as const, text: cloudAsk.slice(0, WAITING_MAX) } : card2 ??(shownWait || asks ? waitingOf(c.items, { wait: shownWait, asks }) : undefined)
  return {
    id: c.id, rid: c.rid, title: c.title, agent: c.agent, scope: c.scope, write: c.write, state: c.state,
    mode: c.mode, model: c.model, effort: c.effort, ...(c.account && { account: c.account }), ...(c.accountBy && { accountBy: c.accountBy }), ...(c.modeBy && { modeBy: c.modeBy }), ...(c.modelBy && { modelBy: c.modelBy }), ...(c.auto && { auto: { ...c.auto } }), claims: [...c.claims], changed: [...c.changed], ...(c.isolated !== undefined && { isolated: c.isolated }), ...(c.unboxed && { unboxed: c.unboxed }), added, removed,
    ...(shownWait && { wait: shownWait }), ...(waiting && { waiting }), archived: !!c.archived, ...(c.archiveLater && { archiveLater: true }), ...(c.main && { main: true, unopened: c.unopened }), ...(c.asked && { asked: askedRow(c.asked) }), ...(c.retired && c.rid !== CENTRAL_RID && { oldMain: true }), ...(c.branch && { branch: c.branch }), ...(c.pr && { pr: { ...c.pr } }), ...(spec && { spec }), ...(c.feedback && { feedback: c.feedback }), ...(c.handed && { handed: c.handed }), ...(c.handedTo && { handedTo: c.handedTo.id }), ...(c.bundle && { bundle: [...c.bundle] }), ...(c.record && { record: { ...c.record } }), ...(c.comment && { comment: true }), ...(c.screen && { screen: true }), ...(c.needsEdit && { needsEdit: true }), ...(c.originAsks && { originAsks: asksRow(c) }), ...(c.parent && { parent: c.parent }), ...(c.entrust ? { openedBy: { kind: 'app' as const, spec: c.entrust.spec } } : c.openedBy && { openedBy: { ...c.openedBy } }), ...(c.summary && { summary: c.summary }), ...(LIVE.has(c.state) && since && { since }), ...(c.merged && { merged: c.merged }), ...(c.shipped && { shipped: true }), ...(c.live && { live: true }), ...(c.tasks && { tasks: c.tasks }), ...(asks && { asks: true }), ...(login && { fix: 'login' as const }), ...(c.compacting && { compacting: true }), ...(c.draft && { draft: c.draft.slice(-MAX_TEXT) }), ...(c.debate && { debate: { ...structuredClone(c.debate), brought: undefined } }), ...(c.cloud && { cloud: structuredClone(c.cloud) }), created: c.created, updated: c.updated,
  }
}
/** 「이 대화만」 허락한 폴더 · 사이트를 「늘 허락한 것」에 보이는 이름 */
export const ownLabels = (c: Pick<Stored, 'own'>): { label: string; place: string }[] => [
  ...(c.own?.folders ?? []).map((f) => ({ place: f.path, label: `${f.access === 'read' ? t('폴더 읽기', 'Read folder') : t('폴더 읽기와 수정', 'Read and edit folder')} · ${f.path}` })),
  ...(c.own?.sites ?? []).map((s) => ({ place: s, label: t(`사이트 · ${s}`, `Site · ${s}`) })),
]
/** 물러나 읽기만 하는 대화의 답하지 않은 계정 카드와 검토 · 토론 제안 카드를 닫는다 (agentAccountCard.ts · agentProposeCard.ts): 꺼낼 수 없어 답할 길이 없다. 저장은 부르는 쪽이 */
export function closeAccountCards(c: Stored): void {
  c.items = c.items.map((it) => (it.kind === 'account' || it.kind === 'propose') && !it.answer ? { ...it, answer: 'withdrawn', answeredAt: now() } : it)
}
/** 차례가 끝나면 바꾸기로 한 계정 카드를 다시 연다 (앱이 다시 켜짐 · 보관): 한참 뒤의 차례 끝에 사용자 모르게 바뀌지 않게 한다 */
export function reopenAccountCards(c: Stored, why: string): void {
  if (!c.packed) for (const it of c.items) if (it.kind === 'account' && !it.answer && it.later) { delete it.later; it.fail = why }
}
export const wireOf = (c: Stored): Chat => {
  const jobs = jobsWire(c.jobs, c.items, !!c.live), checks = checksOf(c)
  // 저장하지 못하는 동안에만 보이는 줄: 대화 글에 넣지 않아 끊긴 명령 찾기 · 마지막 오류 읽기를 흐리지 않고, 저장되면 사라진다
  const unsaved: ChatItem[] = c.unsaved ? [{ kind: 'error', at: c.unsaved.at, text: t(`이 대화를 디스크에 저장하지 못했습니다. 대화는 이어지고, 앱이 저장을 다시 시도합니다. 저장되기 전에 앱이 꺼지면 그 뒤의 내용을 잃습니다 (${c.unsaved.why})`, `Could not save this conversation to disk. It goes on, and the app keeps trying to save it. If the app closes before that, what came after is lost (${c.unsaved.why})`) }] : []
  return { ...rowOf(c), ...(c.debate && { debate: structuredClone(c.debate) }), items: [...c.items.map((i) => wireItem(i, c.askMeta)), ...unsaved], always: [...(c.alwaysKeys ?? []).map((a) => a.label), ...ownLabels(c).map((x) => x.label)], todos: c.todos.map((x) => ({ ...x })), ...(c.trimmed && { trimmed: c.trimmed }), ...(c.cutCompacts && { cutCompacts: c.cutCompacts }),...(c.trimmed && c.olderFrom !== undefined && c.trimmed > c.olderFrom && { older: c.trimmed - c.olderFrom }), ...(jobs && { jobs }), ...(checks && { checks }) }
}

