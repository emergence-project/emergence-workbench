/**
 * 에이전트 대화 (프로젝트 관리 1단계, 2026-10-21 사용자 결정): 앱이 맥의 에이전트를 띄워 프로젝트 하나 · 일 하나의 대화를 돌린다.
 *
 * - 대화마다 범위(프로젝트 · 주제 · 노트)와 고치기 단계(읽기만 · 노트 고치기)가 있다. 범위 밖은 읽을 수 있지만(대화에 「범위 밖」으로 보임)
 *   고치지 못하고, 노트는 앱 MCP(edit_note)로만 고친다(수정 검토가 걸린다). 파일을 바로 쓰는 도구는 막는다.
 * - 고치는 동안 그 파일을 「잡은 파일」로 적어, 다른 대화가 같은 파일을 고치지 못하게 한다. 차례가 끝나면 푼다.
 * - 셸 명령 · 웹 · 모르는 도구는 허락 카드로 묻는다(사용자 차례). 「이 대화에서 늘」은 같은 명령에만.
 * - 동시에 도는 대화는 limit개(맥 메모리, 10/14)까지이고 넘치면 줄을 선다.
 * - 앱 고치기 대화(범위 app, 2단계 10/21, 10/22 사용자 결정 "권한 넓히기"): 앱 저장소의 따로 둔 작업 폴더(appWorktree.ts)에서
 *   파일을 고치고 명령(시험 · 형식 검사 · 화면 그림)도 돌린다. 올리기 · PR · 합치기와 앱 서비스는 앱이 맡는다(app_submit · app_checks).
 *   대화마다 자기 브랜치 · PR이라 다른 PR이 열려 있어도 올린다. 연구 프로젝트는 읽기만 한다.
 * 대화 기록은 앱 설정 폴더 agent-chats/<id>.json. 계약은 @rw/core/contract/agentChats.
 */
import fs from 'node:fs'
import path from 'node:path'
import { APP_RID, startModel } from '@rw/core/contract/agentChats'
import type { AppChecks, AppSubmitBody, AppSubmitted, AskAnswer, Attach, Chat, ChatItem, ChatMode, ChatRow, ChatSettings, ImageIn, NewChatBody, WorkState } from '@rw/core/contract/agentChats'
import { newPrRound, notStarted, type AppWork } from './appWorktree.js'
export { appEnv } from './appWorktree.js'
import { autoCustom, autoOf, convKindOf } from '@rw/core'
import { startOf } from './agentStartTrust.js'
import { AUTO_CELLS, keepOn } from './agentTrustNarrow.js'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { nothingChanged, sinceText } from './agentAskRestore.js'
import { interruptedPrompt } from './agentInterrupted.js'
import { HERE, t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { accountEnv, knownAccount, startAccount, switchAccount } from './claudeAccounts.js'
export type { AgentRunner, OneShot, RunEvent, RunInput, ToolDecision, Turn } from './agentRun.js'
import type { AgentRunner } from './agentRun.js'
export { Inbox } from './agentInbox.js'
export * from './agentPolicy.js'
import { clip, withAlso } from './agentPolicy.js'
export * from './agentPrompts.js'
import { CC_COMMAND, promptFor, promptOf, recordDraftPrompt, sidePrompt } from './agentPrompts.js'
import { nudgedLast } from './agentCentralDigest.js'
import { answerMockup, cancelMockupDelivery, closeMockups, deliverAfterCommand, mockupAnswersIn, takeMockupAnswers, undeliverDropped } from './agentMockupAsk.js'
import { relayPrompt, relayTag } from './agentRelay.js'
export { editOf, fileEditOf, partsOfPatch, todosOf } from './agentItems.js'
import { packFile } from './agentTidy.js'
export { handedAt, IDLE_MS, INTERRUPT_MS, LIVE, lastTouched, TASKS_MS, rowOf, type AgentChatsDeps, type Stored } from './agentChatsBase.js'
import { CHECK_EVERY_MS, INTERRUPT_MS, LIVE, MAX_TEXT, type SendBody, type Session, type Stored, keyOf, now, rowOf, userItem, wireOf } from './agentChatsBase.js'
import { AgentChatsRun } from './agentChatsRun.js'

/** 앱이 직접 받는 명령: 뒤에 아무 말도 없는 /usage */
const USAGE_COMMAND = /^\/usage$/

export class AgentChats extends AgentChatsRun {
  list(rid?: string): ChatRow[] {
    const at = new Map(this.queue.map((q, i) => [q.id, i + 1])) // 줄 선 차례 (목록의 「대기 n번째」)
    return [...this.chats.values()].filter((c) => !rid || c.rid === rid).sort((a, b) => b.updated.localeCompare(a.updated)).map((c) => ({ ...rowOf(c), ...(c.state === 'queued' && at.has(c.id) && { queue: at.get(c.id) }) }))
  }
  get(id: string): Chat {
    return wireOf(this.must(id))
  }


  /** 앱 밖에서 이어 보기 (11/30 「이 대화」 기본정보의 Finder · 터미널 단추): 작업 폴더, Claude Code 세션, 그 계정의 환경 변수. 이 컴퓨터의 대화만 */
  outsideOf(id: string): { dir: string; session?: string; agent: string; running: boolean; env: Record<string, string> } {
    const c = this.must(id)
    // 따로 둔 작업 폴더를 치웠으면 저장소 · 설정 폴더로 대신하지 않는다: 엉뚱한 폴더를 열고 그 세션도 찾지 못한다 (11/30 검토). 빈 값이면 라우트가 404
    const dir = c.worktree && !fs.existsSync(c.worktree) ? '' : this.cwdOf(c)
    return { dir, ...(c.sessionId && { session: c.sessionId }), agent: c.agent, running: c.state === 'running', env: accountEnv(this.deps.accounts, c) }
  }

  work(): WorkState {
    return { chats: [...this.chats.values()].filter((c) => LIVE.has(c.state)).map((c) => ({ id: c.id, rid: c.rid, title: c.title, state: c.state, scope: c.scope, claims: c.claims })) }
  }

  /**
   * 다시 시작이 기다릴 대화 (11/28): running = 차례가 도는 대화, background = 차례는 끝났지만 뒤에서 명령(계산 등)이 도는 대화.
   * 허락 · 계획 카드를 기다리는 대화는 세지 않는다: 다시 켜도 카드가 남고 답하면 이어 간다 (agentAskRestore.ts)
   */
  restartHolds(): { running: number; background: number } {
    let running = 0, background = 0
    for (const c of this.chats.values()) {
      // 뒤에서 명령이 도는 대화는 차례가 돌든 아니든 계산 쪽으로 센다 (11/29 검토): 차례로만 세면 상한 뒤 다시 시작해 그 계산이 끊긴다
      if (c.live && (c.tasks ?? 0) > 0) background++
      else if (c.state === 'running') running++
    }
    return { running, background }
  }

  create(b: NewChatBody, link: { feedback?: string; bundle?: string[]; record?: { target: string; id: string }; parent?: string; urgent?: boolean; typed?: boolean; screen?: boolean } = {}, prompt?: string): Chat {
    const app = b.rid === APP_RID
    if (app && !this.deps.app) throw new WorkbenchError(404, t(`${HERE.ko}에는 앱 저장소가 없어 앱 고치기 대화를 열 수 없습니다`, `No app repository on ${HERE.en}, so app conversations are not available`))
    const other = app ? b.scope?.app : undefined
    if (other && !this.deps.apps?.[other]) throw new WorkbenchError(404, t(`${HERE.ko}에는 그 앱(${other})의 저장소가 없습니다`, `The ${other} repository is not on ${HERE.en}`))
    const cap = other ? this.deps.apps?.[other]?.profile?.maxChats : undefined
    const open = cap ? [...this.chats.values()].filter((o) => o.scope.app === other && !o.archived && !o.merged && (LIVE.has(o.state) || !!o.pr)) : []
    if (cap && open.length >= cap) throw new WorkbenchError(409, t(`${other} 대화는 한 번에 ${cap}개까지입니다 (CI 러너가 하나): ${open.map((o) => `「${o.title}」`).join(' · ')}가 끝나거나 보관한 뒤 여세요`, `At most ${cap} ${other} conversations at once (one CI runner): wait for ${open.map((o) => `"${o.title}"`).join(', ')} to finish or archive one`))
    if (!app && b.scope?.kind === 'app') throw new WorkbenchError(400, t('앱 범위는 앱 고치기 대화에만 씁니다', 'The app scope is only for app conversations'))
    if (!app) this.deps.project(b.rid) // 등록하지 않은 프로젝트면 404
    const scope = withAlso(app ? { kind: 'app', ...(other && { app: other }) } : b.scope ?? { kind: 'project' }, b.rid, (r) => this.deps.project(r)) // 함께 고칠 프로젝트는 등록한 것만 (없으면 404)
    if ((scope.kind === 'topic' || scope.kind === 'note') && !scope.target) throw new WorkbenchError(400, t('주제 · 노트 범위에는 대상이 필요합니다', 'A topic or note scope needs a target'))
    if (scope.target && (scope.target.includes('..') || path.isAbsolute(scope.target))) throw new WorkbenchError(400, t('범위 대상이 맞지 않음', 'Invalid scope target'))
    const at = now()
    // 시작 권한 · 모델 · 노력: 직접 고른 것 > 설정 › 대화 종류별 설정 > 코드 기본 (12/1, agentStartTrust.ts)
    const st = startOf(b, convKindOf({ rid: b.rid, ...link }), this.deps.settings?.(), this.claudeModels && this.effortsFor)
    const c: Stored = {
      id: this.newChatId(new Date(at)),
      rid: b.rid,
      title: (b.title || b.text.split('\n')[0]!).trim().slice(0, 60), ...(!b.title && { titleBy: 'line' as const }), // 첫 줄 제목 (agentChatTitle.ts)
      agent: b.agent ?? 'claude-code',
      scope,
      write: st.write ?? 'notes',
      state: 'idle',
      // 계획은 Claude만 (계획 카드 = ExitPlanMode). Codex · Gemini는 수동으로
      mode: st.mode === 'plan' && b.agent && b.agent !== 'claude-code' ? 'ask' : st.mode ?? 'edit',
      model: st.model,
      effort: st.effort,
      modeBy: st.modeBy,
      modelBy: st.modelBy,
      claims: [],
      changed: [],
      todos: [],
      created: at,
      updated: at,
      items: [],
      ...(link.feedback && { feedback: link.feedback }), ...(link.bundle && link.bundle.length > 1 && { bundle: [...link.bundle] }),
      ...(link.record && { record: { ...link.record } }), ...(link.screen && { screen: true }), ...(link.parent && { parent: link.parent }), ...(link.urgent && { urgent: true }),
    }
    // 자동 허용(읽기 · 실행 · 웹)은 권한 이름의 기본값과 다를 때만 적어 둔다 (12/1 전에는 만들 때 받은 값을 버렸다)
    if (st.auto && autoCustom({ write: c.write, mode: c.mode, auto: st.auto })) c.auto = { ...st.auto }
    startAccount(c, b.account, this.deps.accounts)
    this.chats.set(c.id, c)
    // 중앙이 연 하위 대화의 첫 지시는 중앙의 말이다 (11/30 「중앙이 전함」, agentRelay.ts). 피드백 대화의 첫 지시는 앱이 쓴 피드백 안내라 빼고
    this.start(c, link.parent && !link.feedback ? { ...b, relayed: true } : link.typed ? { ...b, typed: true } : b, prompt)
    return wireOf(c)
  }

  /**
   * 이어서 지시. 에이전트가 열려 있으면 바로 넘긴다: 일하는 중이면 그 차례에 섞어 읽고(Claude Code처럼), 쉬는 중이면 새 차례를 연다.
   * 줄 서 있거나 설정을 바꿔 다시 열어야 하면 다음 차례에 읽는다(줄 선 지시)
   */
  /** prompt = 에이전트에게 넘길 글이 보일 글과 다를 때 (기록 대화: 보이는 것은 기록 글, 넘기는 것은 지침까지) */
  send(id: string, m: SendBody, prompt?: string): Chat {
    // /usage는 앱이 직접 받는다 (11/30): Claude Code가 낸 결과는 대화에 보이지 않아(local_command_output) 에이전트에게 보내지 않는다
    if (prompt === undefined && USAGE_COMMAND.test(m.text.trim()) && this.deps.accounts?.claude) return this.usage(id)
    const c = this.must(id), s = this.sessions.get(id)
    // 쉬던 대화의 새 차례: 계정 규칙을 다시 맞춘다 (대화 종류별 계정이 그사이 바뀌었으면 아래 keyOf가 달라져 에이전트를 다시 연다, 12/1)
    if (this.settled(c)) { this.fitAccount(c); this.fitTrust(c) } // 시작 권한도 같은 때 (좁아졌으면 낮춤: write · mode가 바뀌면 keyOf가 달라져 다시 연다)
    // 가지 않은 시안 카드의 답(멈춤으로 거둔 것 등)은 이 지시와 함께 꼭 한 번 (열어 둔 에이전트로 가는 길도, agentMockupAsk.ts). 명령은 앞에 붙이지 않고 따로 새 말로
    const base = promptFor(c, m, prompt), command = CC_COMMAND.test(base.trim()), left = command ? [] : takeMockupAnswers(c)
    if (command) { deliverAfterCommand(c, this.mockupOps()); delete m.images } // 명령은 그림 없이 글 그대로
    const p = { prompt: left.length ? [...left, base].join('\n\n') : base, ...(m.images?.length && { images: m.images }), ...(m.typed && { typed: m.typed }) }
    // 다시 시작을 기다리는 중 (11/29 결정 12): 쉬던 에이전트에 넘기면 새 차례가 시작되어 기다림이 늘어난다. 에이전트를 닫아 이 지시를 줄 선 차례로
    // 저장한다 (아래 「닫히면 이 지시로 다시 연다」 길 → begin이 줄을 세움). 줄 세우지 않는 말(중앙 · 입력란, holdsBack)과
    // 뒤에서 명령이 도는 대화(닫으면 그 계산이 끊긴다)는 평소처럼 넘긴다
    const held = !!s && !LIVE.has(c.state) && this.holdsBack(c, !!m.typed) && !(c.live && (c.tasks ?? 0) > 0)
    if (s && !held && !(command && LIVE.has(c.state)) && s.key === keyOf(c) && !(c.pending ?? []).length && this.pushNoted(c, s, p)) {
      if (s.idle) { clearTimeout(s.idle); s.idle = undefined }
      s.last = Date.now()
      // 쉬던 에이전트에 보낸 지시는 새 차례를 연다: 되돌릴 자리 (일하는 중에 섞여 읽힌 지시는 아니다)
      // 일하는 중이면 그 차례에 섞여 읽히는 지시(mid): 차례를 열지 않는다 (다시 켜질 때 끊긴 명령을 찾는 길이 이 줄을 건너뛴다, agentInterrupted.ts)
      c.items.push(LIVE.has(c.state) ? userItem(m, false, undefined, true) : userItem(m, false, this.point(c)))
      if (!LIVE.has(c.state)) c.state = 'running'
      this.touch(c)
      return wireOf(c)
    }
    if (s && !LIVE.has(c.state)) {
      // 쉬는 에이전트를 설정이 바뀌어 닫는다: 닫히면(finish) 이 지시로 다시 연다
      c.pending = [...(c.pending ?? []), p]
      c.items.push(userItem(m, false, this.point(c)))
      c.state = 'running'
      this.touch(c)
      this.close(s)
      return wireOf(c)
    }
    if (LIVE.has(c.state)) {
      c.pending = [...(c.pending ?? []), p]
      this.push(c, userItem(m, true))
      // 다시 시작 기다림에 줄 선 대화에 입력란에서 보냈다 (12/1): 자리가 있으면 줄 선 차례와 이 말을 함께 바로 시작한다 (finish → begin)
      const at = m.typed && this.deps.holding?.() === true && (this.unlimited(c) || this.canStart(false)) ? this.queue.findIndex((q) => q.id === c.id) : -1
      const [q] = at >= 0 ? this.queue.splice(at, 1) : []
      if (q) { c.pending.unshift({ prompt: q.prompt, ...(q.images && { images: q.images }) }); delete c.turn; this.finish(c, 'idle') }
      return wireOf(c)
    }
    this.start(c, m, p.prompt)
    return wireOf(c)
  }

  /** 중앙의 말을 하위 대화에 (chat_send, 11/30 agentRelay.ts): 「[중앙이 전함]」을 붙여 넘기고 그 줄에 표시한다 */
  relay(id: string, text: string): Chat {
    return this.send(id, { text, relayed: true }, relayPrompt(promptOf(text, undefined, { files: this.must(id).rid === APP_RID })))
  }

  /** 앱이 다시 켜질 때 돌던 대화를 같은 세션으로 이어 간다 (그 사이 사용자가 손댄 대화는 그대로). 이어 간 대화 수 */
  resumeRestarted(): number {
    let n = 0
    for (const id of this.restarted.splice(0)) {
      const c = this.chats.get(id)
      const cuts = this.cut.get(id) ?? []
      this.cut.delete(id)
      if (!c || c.state !== 'stopped' || c.archived) continue
      c.restarts = (c.restarts ?? 0) + 1
      // 멈춘 차례의 마지막 지시를 함께 넘긴다 (세션을 잃었어도 무엇을 하던 중인지 안다). 줄 선 지시로 남았으면 그것을 읽으니 붙이지 않는다.
      // 앱이 보낸 말(보고 부탁 · 앞서 이어 간 말)은 지시가 아니라 건너뛴다. 멈춘 차례가 보고 부탁 차례였으면 보고만 쓰라고 덧붙인다 (11/30)
      const nudged = nudgedLast(c.items)
      const u = (c.pending ?? []).length ? undefined : [...c.items].reverse().find((it) => it.kind === 'user' && !it.nudge && !it.resumed), q = u?.kind === 'user' && u.text.trim() ? `\n> ${relayTag(u)}${u.text.slice(0, 2000).replace(/\n/g, '\n> ')}` : ''
      const text = t('앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.', 'The app restarted. Please continue where you stopped.')
      // 끊긴 명령이 있으면: 결과를 모르니 먼저 상태를 보고, 바꾸는 명령은 그냥 다시 돌리지 않게 (agentInterrupted.ts)
      const cut = interruptedPrompt(cuts)
      const ask = nudged ? t('\n\n멈춘 차례는 앱이 보고(「## 보고」 절)만 부탁한 차례였습니다. 일을 다시 하지 말고 보고만 써 주세요.', '\n\nThe stopped turn was the app asking only for your report (the "## 보고" section). Do not redo the work; write only the report.') : ''
      try {
        this.send(id, { text }, (q ? text + t(`\n\n멈춘 차례의 마지막 지시:${q}`, `\n\nThe last instruction of the stopped turn:${q}`) : text) + ask + cut)
        // 이어 간 말 표시: 보고 부탁 차례를 이은 것도 부탁한 차례로 센다 (nudgedLast가 건너뛴다)
        const r = [...c.items].reverse().find((it) => it.kind === 'user')
        if (r?.kind === 'user') { r.resumed = true; this.write(c) }
        n++
      } catch { /* 이어 가지 못하면 멈춤 그대로 (사용자가 이어서 지시한다) */ }
    }
    this.drain()
    return n
  }

  /** 오류 · 멈춤 · 앱 재시작 뒤 이어 하기 (같은 세션에 "이어서" 한 마디, 기다리던 지시가 있으면 그것과 함께) */
  resume(id: string, typed = false): Chat { // typed = 화면에서 누름 (holdsBack)
    const c = this.must(id)
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('이미 일하는 중입니다', 'It is already working'))
    return this.send(id, { text: t('이어서 해 주세요.', 'Please continue.'), ...(typed && { typed: true as const }) })
  }

  /** 읽기만 · 모드 · 모델 · 생각 깊이 · 계정 (다음 차례부터) */
  settings(id: string, s: ChatSettings): Chat {
    const c = this.must(id)
    if (s.write) c.write = s.write
    if (s.mode) c.mode = s.mode === 'plan' && c.agent !== 'claude-code' ? 'ask' : s.mode
    // 대화에서 바꾼 것은 직접 고른 것 (12/1, 다음 PR의 「좁힐 때 따라가기」가 이것으로 가른다)
    if (s.write || s.mode) c.modeBy = 'pick'
    if (s.model || s.effort) c.modelBy = 'pick'
    // 토글만 바꾸면 권한은 종류를 따르는 채로 두되, 켠 칸은 그 대화에서 사용자가 켠 것 (설정을 좁혀도 낮추지 않는다, agentTrustNarrow.ts)
    if (s.auto && !s.write && !s.mode) keepOn(c, AUTO_CELLS.filter((k) => s.auto![k] && !autoOf(c)[k]))
    // 토글: 같이 보내면 그 값, 권한 이름만 바꾸면 그 이름의 기본값으로. 기본값과 같으면 두지 않는다
    if (s.auto) c.auto = s.auto
    else if (s.write || s.mode) delete c.auto
    if (c.auto && !autoCustom(c)) delete c.auto
    if (s.model) c.model = startModel(c.agent, s.model)
    if (s.effort) c.effort = s.effort
    if (s.account) switchAccount(c, s.account, this.deps.accounts)
    this.touch(c)
    return wireOf(c)
  }

  /** 늘 허락한 것 하나 빼기 */
  forget(id: string, label: string): Chat {
    const c = this.must(id)
    c.alwaysKeys = (c.alwaysKeys ?? []).filter((a) => a.label !== label)
    this.touch(c)
    return wireOf(c)
  }

  /** 허락 · 계획 · 시안 카드에 답하기. 거절에는 할 말(note), 계획 승인에는 이어 갈 맡기는 정도(mode), 시안 진행에는 고른 안(choice)을 붙일 수 있다 */
  answer(id: string, ask: string, a: AskAnswer, more: { note?: string; mode?: ChatMode; choice?: number } = {}): Chat {
    const c = this.must(id)
    const it = c.items.find((x): x is Extract<ChatItem, { kind: 'ask' }> => x.kind === 'ask' && x.id === ask)
    if (it?.mockup) return answerMockup(c, it, a, more, this.mockupOps())
    // 계획 카드는 하나만 답한다: 답하기 전에 더 앞의 열린 계획 카드를 닫는다. 이 카드가 옛것이면 이 카드가 닫혀 아래에서 409
    if (it?.plan !== undefined) this.replacePlans(c)
    const resolve = this.asks.get(ask)
    if (it && !it.answer && !resolve && it.restored) return this.answerRestored(c, it, a, more)
    if (!it || it.answer || !resolve) throw new WorkbenchError(409, t('이미 답했거나 없는 허락 요청입니다', 'This request was already answered or does not exist'))
    if (more.mode === 'plan') throw new WorkbenchError(400, t('계획을 승인하면 묻기 · 편집 자동 가운데 하나로 이어 갑니다', 'After approving a plan, continue with Ask or Auto edit'))
    it.answer = a
    if (a === 'deny' && more.note) it.note = clip(more.note, 2000)
    if (a !== 'deny' && it.plan !== undefined && more.mode) it.mode = more.mode
    this.asks.delete(ask)
    resolve({ answer: a, ...(a === 'deny' && more.note && { note: more.note }), ...(a !== 'deny' && more.mode && { mode: more.mode }) })
    return wireOf(c)
  }

  /** 시안 카드의 답을 보내는 데 쓰는 것 (agentMockupAsk.ts) */
  protected mockupOps() {
    return { touch: (x: Stored) => this.touch(x), send: (i: string, m: SendBody, p: string) => this.send(i, m, p), wire: wireOf, alive: (x: Stored) => !this.closing && this.chats.get(x.id) === x }
  }

  /**
   * 앱이 다시 켜지기 전에 물은 카드에 답하기 (11/28): 기다리던 호출은 앱과 함께 끝났으므로, 같은 세션을 이어 답과 그 사이 바뀐 것을 알린다.
   * 허락이면 글자까지 같은 호출 하나만 다음 차례에서 묻지 않고 통과시킨다(preAllowed). 다른 호출이면 새 카드로 다시 묻는다
   */
  private answerRestored(c: Stored, it: Extract<ChatItem, { kind: 'ask' }>, a: AskAnswer, more: { note?: string; mode?: ChatMode }): Chat {
    if (more.mode === 'plan') throw new WorkbenchError(400, t('계획을 승인하면 묻기 · 편집 자동 가운데 하나로 이어 갑니다', 'After approving a plan, continue with Ask or Auto edit'))
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('대화가 이미 다시 일하고 있습니다. 새 카드에 답해 주세요', 'The conversation is working again. Answer the new card'))
    const meta = c.askMeta?.[it.id]
    // 이어 가지 못하면(send가 던지면) 카드와 설정을 답하기 전으로 되돌린다
    const was = { answer: it.answer, note: it.note, mode: it.mode, askMeta: c.askMeta, alwaysKeys: c.alwaysKeys, auto: c.auto, chatMode: c.mode, modeBy: c.modeBy, narrowTo: c.narrowTo, preAllowed: c.preAllowed }
    const undo = () => { it.answer = was.answer; it.note = was.note; it.mode = was.mode; c.askMeta = was.askMeta; c.alwaysKeys = was.alwaysKeys; c.auto = was.auto; c.mode = was.chatMode; c.modeBy = was.modeBy; c.narrowTo = was.narrowTo; c.preAllowed = was.preAllowed }
    if (c.askMeta) { const { [it.id]: _, ...rest } = c.askMeta; c.askMeta = Object.keys(rest).length ? rest : undefined }
    const plan = it.plan !== undefined
    // 바뀐 것이 있으면 「늘」은 받지 않고 한 번으로 (카드도 그때 「늘」을 숨긴다)
    const answer: AskAnswer = a === 'always' && (it.once || plan || !it.since || !nothingChanged(it.since)) ? 'allow' : a
    it.answer = answer
    if (answer === 'deny' && more.note) it.note = clip(more.note, 2000)
    if (answer !== 'deny' && plan && more.mode) it.mode = more.mode
    if (answer === 'always' && meta) {
      if (meta.turnOn) keepOn(c, [meta.turnOn])
      if (meta.turnOn === 'edit') c.mode = 'edit'
      else if (meta.turnOn) c.auto = { ...autoOf({ write: c.write, mode: c.mode, ...(c.auto && { auto: c.auto }) }), [meta.turnOn]: true }
      else c.alwaysKeys = [...(c.alwaysKeys ?? []), { key: meta.key, label: meta.label }]
    }
    const what = plan ? 'your plan' : `this call: ${it.tool} · ${it.summary}`
    const who = !plan && it.by === 'central' ? 'The central conversation (not the user)' : 'The user' // 계획 카드는 사용자만 답한다 (11/30)
    const changed = sinceText(it.since)
    let prompt: string
    if (answer === 'deny') {
      prompt = `The app restarted while you were waiting for the user's answer about ${what}. ${who} declined${more.note ? ` and said: ${more.note}` : '.'} ${plan ? 'Revise the plan and ask again. Change nothing yet.' : 'Do not try it again in another way; continue without it or ask the user.'}\n\n${changed}`
    } else if (plan) {
      if (more.mode) { c.mode = more.mode; c.modeBy = 'pick' } // 승인 때 고른 단계는 직접 고른 것
      else if (c.mode === 'plan') c.mode = 'ask'
      prompt = `The app restarted while your plan was waiting for approval. ${who} has now approved the plan; carry it out.\n\n${changed}\nCheck these changes first and adjust if they affect the plan.`
    } else {
      if (meta) c.preAllowed = { match: meta.match, key: meta.key }
      prompt = `The app restarted while you were waiting for permission for ${what}. ${who} has now allowed it.\n\n${changed}\nFirst check that the call is still right given these changes. If it is, make exactly the same call again (same tool, same input); it will run once without asking. If something else is right now, do that instead; a different call asks the user again.`
    }
    const text = answer === 'deny' ? t('앱이 다시 켜지기 전에 물은 것을 거절했습니다', 'Declined what it asked before the app restarted') : t('앱이 다시 켜지기 전에 물은 것에 답했습니다. 이어 갑니다', 'Answered what it asked before the app restarted. Continuing')
    try { return this.send(c.id, { text }, prompt) } catch (e) { undo(); this.touch(c); throw e }
  }

  /** 도는 동안 보내 기다리는 지시 하나 빼기 (고쳐 쓰려면 빼고 다시 보낸다) */
  unqueue(id: string, index: number): { chat: Chat; images?: ImageIn[] } {
    const c = this.must(id)
    const pending = c.pending ?? []
    if (index >= pending.length) throw new WorkbenchError(409, t('이미 읽었거나 없는 지시입니다', 'This message was already read or does not exist'))
    const [gone] = pending.splice(index, 1)
    undeliverDropped(c, gone?.prompt) // 뺀 지시에 실려 있던 시안 카드의 답은 다시 가지 않은 것으로
    let n = -1
    const at = c.items.findIndex((it) => it.kind === 'user' && it.queued && ++n === index)
    if (at >= 0) c.items.splice(at, 1)
    this.touch(c)
    return { chat: wireOf(c), ...(gone?.images?.length && { images: gone.images }) }
  }

  /**
   * 앱이 보낸 지시 하나(prompt를 담은 것)가 에이전트에게 읽혔는가 (12/9 #928 맡을 시간). waiting = 아직 읽지 않음: 다음 차례를 기다림 ·
   * 자리를 기다리는 차례에 실림 · 일하는 중에 넘겼지만 에이전트가 아직 읽지 않음. taken = 읽음. removed = 대화는 있는데 그 줄(line = 줄의 시각)이 없다
   * (사용자가 「다음에 보냄」에서 빼거나 되돌림). missing = 대화가 없다
   */
  messageState(id: string, prompt: string, line: string): 'waiting' | 'taken' | 'removed' | 'missing' {
    const c = this.chats.get(id)
    if (!c) return 'missing'
    const s = this.sessions.get(id)
    const holds = (p: { prompt: string }) => p.prompt.includes(prompt)
    if ((c.pending ?? []).some(holds) || (c.state === 'queued' && c.turn && holds(c.turn))) return 'waiting'
    if (s && (s.inbox.peek().some(holds) || (s.unread?.() ?? []).some(holds))) return 'waiting'
    return c.items.some((it) => it.kind === 'user' && it.at === line) ? 'taken' : 'removed'
  }

  /**
   * 아직 읽지 않은 지시 하나를 거둔다 (12/9 #928). 다음 차례를 기다리는 지시나 자리를 기다리는 차례에서 그 지시만 뺀다: 함께 실린 다른 지시는 남는다.
   * 거두면 그 줄(line = 줄의 시각)을 지우고 note를 앱 글로 남긴다. 일하는 중에 넘겨 에이전트가 가져간 지시는 거두지 못한다. 거뒀는가를 돌려준다
   */
  withdraw(id: string, prompt: string, line: string, note: string): boolean {
    const c = this.chats.get(id)
    if (!c) return false
    // 그 지시를 잘라낸 나머지: 빈 줄은 자른 자리에서만 줄인다 (다른 지시 안의 빈 줄은 그대로)
    const cut = (full: string): string => {
      const i = full.indexOf(prompt)
      const head = full.slice(0, i).replace(/\s+$/, ''), tail = full.slice(i + prompt.length).replace(/^\s+/, '')
      return head && tail ? `${head}\n\n${tail}` : head || tail
    }
    // 나머지가 앱이 함께 실은 것(아직 가지 않았던 시안 카드의 답 · 이어 온 대화의 맥락 carry)뿐이면 지시째 빼고 그것들을 되돌린다:
    // 답은 가지 않은 것으로(다음 지시와 함께 간다), 맥락은 c.carry로. 줄 없는 지시가 남지 않게
    const onlyCarried = (full: string, rest: string, others: boolean): boolean => {
      if (others) return false
      let core = rest
      for (const a of mockupAnswersIn(c, full)) core = core.replace(a, '')
      core = core.trim()
      const k = c as Stored & { carry?: string } // 다른 컴퓨터에서 이어 온 대화만 carry를 가진다 (agentShare.ts, promptFor)
      if (core) k.carry = k.carry ? `${core}\n\n${k.carry}` : core
      undeliverDropped(c, full)
      return true
    }
    const pending = c.pending ?? []
    const pi = pending.findIndex((p) => p.prompt.includes(prompt))
    if (pi >= 0) {
      // 줄 선 지시 하나는 보낸 말 하나다: 나머지는 늘 앱이 함께 실은 것
      const p = pending[pi]!, rest = cut(p.prompt)
      if (!rest || onlyCarried(p.prompt, rest, false)) pending.splice(pi, 1)
    } else if (c.state === 'queued' && c.turn?.prompt.includes(prompt)) {
      const qi = this.queue.findIndex((q) => q.id === id), full = c.turn.prompt, rest = cut(full)
      // 이 차례에 함께 실린 다른 말(끝에 이어진 사용자 줄 가운데 이 의견이 아닌 것)이 있으면 그것만 남긴다
      const tail: ChatItem[] = []
      for (let i = c.items.length - 1; i >= 0 && c.items[i]!.kind === 'user'; i--) tail.push(c.items[i]!)
      const others = tail.some((it) => it.kind === 'user' && it.at !== line && !it.queued)
      if (rest && !onlyCarried(full, rest, others)) { c.turn.prompt = rest; if (qi >= 0) this.queue[qi]!.prompt = rest }
      else {
        if (qi >= 0) this.queue.splice(qi, 1)
        if (!rest) undeliverDropped(c, full)
        delete c.turn
        this.dropLine(c, line, note)
        this.finish(c, 'idle') // 다음 차례를 기다리던 다른 지시가 있으면 이어서 읽는다
        return true
      }
    } else return false
    this.dropLine(c, line, note)
    this.touch(c)
    return true
  }


  /** 거둔 지시의 줄을 지우고 그 자리에 앱 글을 남긴다 */
  private dropLine(c: Stored, line: string, note: string): void {
    const at = c.items.findIndex((it) => it.kind === 'user' && it.at === line)
    if (at >= 0) c.items.splice(at, 1)
    c.items.push({ kind: 'text', at: now(), text: note })
  }

  /**
   * 되돌리기 (Claude Code의 rewind): 내 지시 하나와 그 뒤 대화를 지우고, 다음 지시는 그 앞까지의 맥락으로 이어 간다.
   * 앱 고치기 대화는 작업 폴더의 파일도 그때로 되돌린다(그 뒤에 커밋했으면 하지 않는다). 노트 고침은 수정 검토에 그대로 남는다.
   * 지운 지시의 글을 돌려준다 (입력란에서 고쳐 다시 보내게)
   */
  async rewind(id: string, point: string): Promise<{ chat: Chat; text: string; attach?: Attach[]; files?: number }> {
    const c = this.must(id)
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('일하는 중에는 되돌릴 수 없습니다. 먼저 멈춰 주세요', 'Stop the conversation before rewinding'))
    const at = c.items.findIndex((it) => it.kind === 'user' && it.point === point)
    const pt = c.points?.[point]
    const it = c.items[at]
    if (!pt || !it || it.kind !== 'user') throw new WorkbenchError(409, t('여기로는 되돌릴 수 없습니다', 'Cannot rewind to this message'))
    const app = this.workOf(c)
    let files: number | undefined
    if (app?.restore && c.worktree && pt.snap && fs.existsSync(c.worktree)) files = await app.restore(c.worktree, pt.snap) // 치운 작업 폴더(11/25)면 대화만 되돌린다
    const s = this.sessions.get(id)
    if (s) this.close(s)
    c.items.splice(at)
    const left = new Set(c.items.flatMap((x) => (x.kind === 'user' && x.point ? [x.point] : [])))
    c.points = Object.fromEntries(Object.entries(c.points ?? {}).filter(([k]) => left.has(k)))
    c.pending = []
    c.claims = []
    c.changed = [...new Set(c.items.flatMap((x) => (x.kind === 'edit' ? [x.file] : [])))]
    c.sessionId = pt.session
    c.resumeAt = pt.session ? pt.resumeAt : undefined
    c.lastMark = c.resumeAt
    if (pt.snap) c.snap = pt.snap
    if (files !== undefined && app?.diff && c.worktree) {
      const now = await app.diff(c.worktree).catch(() => undefined)
      if (now) c.diffSeen = Object.fromEntries(now.map((f) => [f.file, `${f.added}/${f.removed}`]))
    }
    if (c.state === 'error' || c.state === 'stopped') c.state = 'idle'
    this.touch(c)
    return { chat: wireOf(c), text: it.text, ...(it.attach?.length && { attach: it.attach.map((a) => ({ ...a })) }), ...(files !== undefined && { files }) }
  }

  /** 제목 바꾸기 (10/28 피드백 21:19). 처음 제목은 첫 말에서 정해지고, 사용자가 바꾼 제목은 에이전트가 덮지 않는다 (12/2) */
  rename(id: string, title: string): Chat {
    const c = this.must(id)
    const next = title.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!next) throw new WorkbenchError(400, t('제목이 비었습니다', 'The title is empty'))
    c.title = next; c.titleBy = 'user'
    this.touch(c)
    return wireOf(c)
  }

  /** 보관함에 넣기 · 꺼내기 (지우지 않고 목록에서만 숨긴다) */
  archive(id: string, archived: boolean): Chat {
    const c = this.must(id)
    if (archived && LIVE.has(c.state)) throw new WorkbenchError(409, t('도는 대화는 보관할 수 없습니다. 먼저 멈춰 주세요', 'Stop the conversation before archiving it'))
    c.archived = archived
    if (archived) cancelMockupDelivery(c) // 보관한 대화에 시안 카드의 답을 새 말로 보내 차례를 열지 않는다
    const s = this.sessions.get(id)
    if (archived && s) this.close(s)
    this.touch(c)
    return wireOf(c)
  }

  stop(id: string): Chat {
    const c = this.must(id)
    // 멈추면 열린 시안 카드도 닫는다 (쉬는 대화의 카드도: 답하지 않고 치우는 길). 기다리던 새 말 보내기는 거두고, 간 적 없는 답은 다음 차례가 읽는다
    cancelMockupDelivery(c)
    if (closeMockups(c)) this.touch(c)
    const qi = this.queue.findIndex((q) => q.id === id)
    if (qi >= 0) {
      this.queue.splice(qi, 1)
      undeliverDropped(c, c.turn?.prompt) // 버린 차례에 실린 시안 카드의 답은 다시 가지 않은 것으로
      delete c.turn
      this.finish(c, 'stopped')
    }
    // 열어 둔 에이전트는 하던 차례만 끊고 맥락은 그대로 둔다 (다음 지시를 처음부터 다시 읽지 않게)
    const s = this.sessions.get(id)
    if (s?.interrupt && LIVE.has(c.state) && !(c.pending ?? []).length) {
      void this.interrupt(c, s)
      return wireOf(c)
    }
    this.aborts.get(id)?.abort()
    return wireOf(c)
  }

  /** 백그라운드 일 하나만 멈춘다 (작업 현황의 ×): 대화 차례와 다른 일은 그대로. 끝나면 SDK가 그 일을 stopped로 알린다 */
  async stopJob(id: string, job: string): Promise<Chat> {
    const c = this.must(id)
    const j = c.jobs?.find((x) => x.id === job)
    if (!j) throw new WorkbenchError(404, t('그런 백그라운드 일이 없습니다', 'No such background job'))
    const s = this.sessions.get(id)
    if (j.state !== 'running' || !s?.stopTask) throw new WorkbenchError(409, t('이 일은 지금 멈출 수 없습니다', 'This job cannot be stopped now'))
    await s.stopTask(job)
    return wireOf(c)
  }

  private async interrupt(c: Stored, s: Session): Promise<void> {
    if (s.stopping) return
    s.stopping = true
    for (const it of c.items) if (it.kind === 'ask' && !it.answer) { it.answer = 'deny'; it.expired = true; this.asks.get(it.id)?.({ answer: 'deny' }) }
    const abort = this.aborts.get(c.id)
    const late = setTimeout(() => { if (s.stopping) abort?.abort() }, INTERRUPT_MS)
    late.unref?.()
    // 못 끊었거나 끊어도 넘긴 지시가 남아 이어 돌면 에이전트를 닫는다
    const ok = await s.interrupt!().catch(() => false)
    if (!ok) { clearTimeout(late); abort?.abort() }
  }

  remove(id: string): void {
    const c = this.must(id)
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('도는 대화는 지울 수 없습니다. 먼저 멈춰 주세요', 'Stop the conversation before deleting it'))
    this.aborts.get(id)?.abort()
    cancelMockupDelivery(c)
    this.chats.delete(id)
    for (const f of [this.fileOf(id), packFile(this.deps.dir, id)]) fs.rmSync(f, { force: true })
    const w = this.workOf(c)
    if (c.worktree && w) void w.dispose(c.worktree, c.branch).catch(() => undefined)
  }

  /** 기록에 이어진 대화 (보관한 것도 찾는다: 한 기록에 대화 하나) */
  recordChat(rid: string, target: string, id: string): ChatRow | undefined {
    const c = this.findRecord(rid, target, id)
    return c && rowOf(c)
  }

  /** 기록을 완료하면 그 대화를 보관함으로 (도는 중이면 두고, 다시 열어 이어 쓰면 forRecord가 꺼낸다) */
  archiveRecord(rid: string, target: string, id: string): void {
    const c = this.findRecord(rid, target, id)
    if (!c || c.archived || LIVE.has(c.state)) return
    this.archive(c.id, true)
  }

  private findRecord(rid: string, target: string, id: string): Stored | undefined {
    return [...this.chats.values()].find((c) => c.rid === rid && c.record?.target === target && c.record.id === id)
  }

  /**
   * 기록의 질문 · 지시를 그 기록의 대화에 넘긴다 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ). 처음이면 대화를 열고(질문은 읽기만, 지시는 노트 고치기 → 수정 검토),
   * 있으면 사용자가 기록에 이어 쓴 글을 그 대화에 보낸다. count = 지금 기록의 글 수: 이미 넘긴 글이면 아무것도 하지 않는다(null).
   * 차례가 잘 끝나면 마지막 답을 deps.recordAnswer가 기록에 적는다. 멈추면 적지 않고 맥락은 그대로 둔다.
   */
  forRecord(rid: string, record: { target: string; id: string }, o: { kind: '질문' | '지시'; title: string; shown: string; first: string; reply?: { shown: string; prompt: string }; count: number; agent?: NewChatBody['agent'] }): Chat | null {
    const c = this.findRecord(rid, record.target, record.id)
    if (c && c.recordSent === o.count) return null
    if (!c) {
      // 대화에는 기록 글만 보이고, 에이전트는 지침까지 받는다
      const made = this.create({ rid, text: o.shown, title: o.title, write: o.kind === '질문' ? 'read' : 'notes', ...(o.agent && { agent: o.agent }) }, { record }, o.first)
      const s = this.must(made.id)
      s.recordSent = o.count
      s.recordTurn = true
      this.write(s)
      return wireOf(s)
    }
    if (c.archived) { c.archived = false }
    c.recordSent = o.count
    c.recordTurn = true
    return o.reply ? this.send(c.id, { text: o.reply.shown }, o.reply.prompt) : this.send(c.id, { text: o.shown }, o.first)
  }

  /** 앱 고치기 대화: 바뀐 것을 커밋해 올리고 PR을 연다 (에이전트의 app_submit. 허락 판정은 judge가 이미 했다) */
  async appSubmit(id: string, b: AppSubmitBody): Promise<AppSubmitted> {
    const { c, w } = this.appOf(id)
    const pr = await w.submit(c.worktree!, c.branch!, { title: b.title, body: b.body })
    c.pr = { number: pr.number, url: pr.url }; c.ci = 'pending'; newPrRound(c)
    this.touch(c)
    return pr
  }

  /**
   * 앱 고치기 대화: 그 PR의 CI (에이전트의 app_checks). wait분(최대 10) 동안 끝날 때까지 기다릴 수 있다:
   * 에이전트가 sleep으로 기다리거나 되풀이해 묻느라 차례를 쓰지 않게 (10/22). 대화를 멈추면 그때까지의 결과를 돌려준다
   */
  async appChecks(id: string, wait = 0, every = CHECK_EVERY_MS): Promise<AppChecks> {
    const { c, w } = this.appOf(id)
    const until = Date.now() + Math.min(Math.max(wait, 0), w.profile?.ciWaitMin ?? 10) * 60_000
    for (;;) {
      const r = await w.checks(c.worktree!, c.branch!)
      if (r.done || Date.now() + every > until || !this.aborts.has(id)) return wait && !r.done ? notStarted(r, w.profile?.selfHosted) : r
      await new Promise((ok) => setTimeout(ok, every))
    }
  }

  private appOf(id: string): { c: Stored; w: AppWork } {
    const c = this.must(id)
    const w = this.workOf(c)
    if (!w) throw new WorkbenchError(400, t('앱 고치기 대화가 아닙니다', 'Not an app conversation'))
    if (!c.worktree || !c.branch) throw new WorkbenchError(409, t('작업 폴더를 아직 만들지 않았습니다', 'The work folder is not ready yet'))
    return { c, w }
  }

  /** 테스트 · 끄기: 도는 차례를 모두 멈춘다 */
  stopAll(): void {
    this.closing = true
    this.queue.length = 0
    for (const a of this.aborts.values()) a.abort()
  }

  /**
   * 곁 질문 (Claude Code의 /btw): 에이전트를 멈추거나 그 맥락에 넣지 않고, 작은 모델이 이 대화의 짧은 요약만 보고 답한다.
   * 긴 대화에서 "이건 뭐야?" 한 줄에 앞 내용 전체를 다시 읽지 않게 (10/22)
   */
  side(id: string, q: string): Chat {
    const c = this.must(id)
    const ask = this.deps.runner.side
    if (!ask) throw new WorkbenchError(404, t(`${HERE.ko}에서는 곁 질문을 쓸 수 없습니다`, `Side questions are not available on ${HERE.en}`))
    const it: Extract<ChatItem, { kind: 'side' }> = { kind: 'side', at: now(), q: clip(q, 4000) }
    this.push(c, it)
    void ask({ prompt: sidePrompt(c, q), cwd: this.cwdOf(c) })
      .then((a) => { it.answer = clip(a.trim() || t('(답이 비었습니다)', '(empty answer)'), MAX_TEXT) })
      .catch((e: Error) => { it.error = clip(e.message, 500) })
      .finally(() => this.touch(c))
    return wireOf(c)
  }

  /**
   * /usage (11/30 사용자 승인 시안): Claude 계정마다 5시간 · 주간 사용량을 읽어 이 대화에 카드로 남긴다.
   * 에이전트에게 보내지 않아 일하는 중에도 바로 보이고 차례 · 토큰을 쓰지 않는다
   */
  usage(id: string): Chat {
    const c = this.must(id)
    const book = this.deps.accounts?.claude
    if (!book) throw new WorkbenchError(404, t(`${HERE.ko}에서는 계정 사용량을 볼 수 없습니다`, `Account usage is not available on ${HERE.en}`))
    const it: Extract<ChatItem, { kind: 'usage' }> = { kind: 'usage', at: now() }
    this.push(c, it)
    void book.usage(this.deps.runner.usage, c.agent === 'claude-code' ? c.account ?? DEFAULT_ACCOUNT : '')
      .then((rows) => { it.rows = rows })
      .catch((e: Error) => { it.error = clip(e.message, 500) })
      .finally(() => this.touch(c))
    return wireOf(c)
  }

  /** 계정마다 사용량 묻기 (설정 › 에이전트 › 에이전트 계정과 기기관리의 목록이 비었거나 오래된 한도를 채울 때, routes/claudeAccounts.ts) */
  usageReader(): AgentRunner['usage'] { return this.deps.runner.usage }
  /** 새 대화에서 고른 계정이 이 컴퓨터에 있나 */
  hasAccount(agent: string, id: string | undefined): boolean { return knownAccount(this.deps.accounts, agent, id) }

  /** 「기록으로 남기기」: 작은 모델이 대화를 읽고 기록 초안을 쓴다 (대화의 맥락에는 들지 않는다) */
  async recordDraft(id: string, place: string): Promise<{ text: string }> {
    const c = this.must(id)
    const ask = this.deps.runner.side
    if (!ask) throw new WorkbenchError(404, t(`${HERE.ko}에서는 기록 초안을 쓸 수 없습니다`, `Record drafts are not available on ${HERE.en}`))
    if (!c.items.some((it) => it.kind === 'text' && !it.sub)) throw new WorkbenchError(400, t('아직 에이전트의 답이 없어 남길 것이 없습니다', 'Nothing to keep yet: the agent has not answered'))
    const text = (await ask({ prompt: recordDraftPrompt(c, place), cwd: this.cwdOf(c) })).trim()
    if (!text) throw new WorkbenchError(502, t('초안이 비었습니다. 다시 눌러 주세요', 'The draft came back empty. Try again'))
    return { text: clip(text, 4000) }
  }

}