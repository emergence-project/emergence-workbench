/**
 * 에이전트 대화 (프로젝트 관리 1단계, 2026-10-21 사용자 결정): 앱이 맥의 에이전트를 띄워 프로젝트 하나 · 일 하나의 대화를 돌린다.
 *
 * - 대화마다 범위(프로젝트 · 주제 · 노트)와 고치기 단계(읽기만 · 노트 고치기)가 있다. 범위 밖은 읽을 수 있지만(대화에 「범위 밖」으로 보임)
 *   고치지 못하고, 노트는 앱 MCP(note_edit)로만 고친다(수정 검토가 걸린다). 파일을 바로 쓰는 도구는 막는다.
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
import type { AskAnswer, Attach, Chat, ChatItem, ChatMode, ChatRow, ChatSettings, ImageIn, NewChatBody, OpenedBy, Todo } from '@rw/core/contract/agentChats'
export { appEnv } from './appWorktree.js'
import { autoCustom, autoOf, convKindOf, heavySentence, heavyTyped } from '@rw/core'
import { startOf, withProjectStart } from './agentStartTrust.js'
import { AUTO_CELLS, keepOn, pickPerm } from './agentTrustNarrow.js'
import { expirePermissionCards } from './agentChatCards.js'
import { nothingChanged, restoredPrompt } from './agentAskRestore.js'
import { noteToolsOff } from './agentNoteTools.js'
import { HERE, t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { startAccount, switchAccount } from './claudeAccounts.js'
export type { AgentRunner, OneShot, RunEvent, RunInput, ToolDecision, Turn } from './agentRun.js'
export { Inbox } from './agentInbox.js'
export * from './agentPolicy.js'
import { clip, withAlso } from './agentPolicy.js'
export * from './agentPrompts.js'
import { CC_COMMAND, promptFor, promptOf } from './agentPrompts.js'
import { answerMockup, cancelMockupDelivery, closeMockups, deliverAfterCommand, takeMockupAnswers, undeliverDropped } from './agentMockupAsk.js'
import { relayPrompt } from './agentRelay.js'
import { turnFromOf } from './agentKidTurn.js'
import { changedAfterRewind } from './agentItems.js'
export { editOf, fileEditOf, partsOfPatch, todosOf } from './agentItems.js'
import { olderFile } from './agentChatOlder.js'
import { noteGone } from './chatBackup.js'
import { packFile } from './agentTidy.js'
export { handedAt, IDLE_MS, INTERRUPT_MS, LIVE, lastTouched, rowOf, type AgentChatsDeps, type Stored } from './agentChatsBase.js'
export { inList } from './agentChatsList.js'
import { CLOSING, INTERRUPT_MS, LIVE, type SendBody, type Session, type Stored, keyOf, now, rowOf, userItem, wireOf } from './agentChatsBase.js'
import { answerQuestions } from './agentChatsRun.js'
import { refreshBranchFiles } from './branchFiles.js'
import type { Wrote } from './recordOrigin.js'
import { AgentChatsResume } from './agentChatsResume.js'
import { seenWhole } from './prComment.js'

/** 앱이 직접 받는 명령: 뒤에 아무 말도 없는 /usage */
const USAGE_COMMAND = /^\/usage$/
type AnswerMore = { note?: string; mode?: ChatMode; typed?: string | undefined; seen?: string | undefined; pressed?: true } // typed: 무거운 카드에 친 문장, seen: 댓글 카드가 보인 글 (prComment.ts), pressed: 화면에서 누름
/** 여는 길이 따로 적지 않았을 때, 길의 표시로 아는 연 쪽 (12/28). 댓글 · 검산 · 검토 · 옮기기는 사용자만 연다. 모르면 적지 않는다 */
const openerOf = (l: { typed?: boolean; screen?: boolean; screenBy?: 'user'; comment?: unknown; asked?: unknown; converts?: unknown }): OpenedBy | undefined =>
  l.typed || l.screenBy || l.comment || l.asked || l.converts ? { kind: 'user' } : l.screen ? { kind: 'app' } : undefined

export class AgentChats extends AgentChatsResume {
  create(b: NewChatBody, link: { feedback?: string; bundle?: string[]; record?: { target: string; id: string }; parent?: string; urgent?: boolean; typed?: boolean; screen?: boolean; screenBy?: 'user'; /** 처음 연 것 (12/28). null = 모른다 */ openedBy?: OpenedBy | null; hold?: boolean; comment?: SendBody['comment']; asked?: import('./agentAsked.js').Asked; /** 먼저 정한 id (runCheck.ts) */ id?: string; converts?: string[]; /** 명세를 맡으며 먼저 연 작업 폴더와 PR (agentTake.ts) */ opened?: { id: string; dir: string; branch: string; pr?: { number: number; url: string }; diffSeen: Record<string, string> } } = {}, prompt?: string): Chat {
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
    // 프로젝트에 정해 둔 시작 값 (명세 171). hold = 앱이 만드는 주 대화라 에이전트도 프로젝트의 것으로
    b = withProjectStart(b, convKindOf({ rid: b.rid, ...link }), app ? undefined : this.deps.chatStart?.(b.rid), { own: !!link.hold, settings: this.deps.settings?.() })
    // 시작 권한 · 모델 · 노력: 직접 고른 것 > 설정 › 대화 기본 설정 > 코드 기본 (12/1, agentStartTrust.ts)
    const st = startOf(b, convKindOf({ rid: b.rid, ...link }), this.deps.settings?.(), this.claudeModels && this.effortsFor)
    const openedBy = link.openedBy !== undefined ? link.openedBy : openerOf(link)
    const c: Stored = {
      id: link.opened?.id ?? link.id ?? this.newChatId(new Date(at)),
      rid: b.rid,
      title: (b.title || b.text.split('\n')[0] || b.attach?.[0]?.label || t('첨부', 'Attachment')).trim().slice(0, 60), ...((!b.title || link.feedback) && { titleBy: 'line' as const }), // 첫 줄 · 피드백 원문 제목 (agentChatTitle.ts)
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
      ...(link.record && { record: { ...link.record } }), ...(link.comment && { comment: true }), ...(link.screen && { screen: true }), ...(link.screenBy && { screenBy: link.screenBy }), ...(link.asked && { asked: link.asked }), ...(link.converts && { converts: [...link.converts] }), ...(link.parent && { parent: link.parent }), ...(openedBy && { openedBy }), ...(link.urgent && { urgent: true }),
      ...(link.opened && { worktree: link.opened.dir, branch: link.opened.branch, ...(link.opened.pr && { pr: link.opened.pr }), diffSeen: link.opened.diffSeen }),
    }
    // 자동 허용(읽기 · 실행 · 웹)은 권한 이름의 기본값과 다를 때만 적어 둔다 (12/1 전에는 만들 때 받은 값을 버렸다)
    if (st.auto && autoCustom({ write: c.write, mode: c.mode, auto: st.auto })) c.auto = { ...st.auto }
    startAccount(c, b.account, this.deps.accounts)
    // 올린 파일을 이 대화의 것으로 (chatUploads.ts). 파일이 없으면 대화를 만들지 않는다
    if (this.deps.uploads) ({ m: b, prompt } = this.deps.uploads.take(c.id, this.withPictures(c, b, true), prompt))
    this.chats.set(c.id, c)
    // 중앙이 연 하위 대화의 첫 지시는 중앙의 말이다 (11/30 「중앙이 전함」, agentRelay.ts). 피드백 대화의 첫 지시는 앱이 쓴 피드백 안내라 빼고
    if (!link.hold) this.start(c, link.parent && !link.feedback ? { ...b, relayed: true } : link.comment ? { ...b, comment: link.comment } : link.record ? { ...b, record: true } : link.typed ? { ...b, typed: true } : b, prompt) // hold: 만들어만 둔다 (주 대화)
    return wireOf(c)
  }

  /** 보내는 말에 든 앱 그림의 경로를 그 대화가 읽는 경로로 (feedbackWaitChats.ts가 채운다). first = 대화의 첫 지시 */
  protected withPictures<T extends { text: string; attach?: Attach[] }>(_c: Stored, m: T, _first = false): T { return m }

  /**
   * 이어서 지시. 에이전트가 열려 있으면 바로 넘긴다: 일하는 중이면 그 차례에 섞어 읽고(Claude Code처럼), 쉬는 중이면 새 차례를 연다.
   * 줄 서 있거나 설정을 바꿔 다시 열어야 하면 다음 차례에 읽는다(줄 선 지시)
   */
  /** prompt = 에이전트에게 넘길 글이 보일 글과 다를 때 (기록 대화: 보이는 것은 기록 글, 넘기는 것은 지침까지) */
  send(id: string, m: SendBody, prompt?: string): Chat {
    // /usage는 앱이 직접 받는다 (11/30): Claude Code가 낸 결과는 대화에 보이지 않아(local_command_output) 에이전트에게 보내지 않는다
    if (prompt === undefined && USAGE_COMMAND.test(m.text.trim()) && this.deps.accounts?.claude) return this.usage(id)
    const c = this.must(id), s = this.sessions.get(id)
    if (this.deps.uploads) ({ m, prompt } = this.deps.uploads.take(id, this.withPictures(c, m), prompt))
    // 하위 대화의 차례를 누가 시작했나 (12/28): 앱 · 중앙 · 사용자의 말이 모두 지나는 여기서만 적는다
    if (c.parent) c.turnFrom = turnFromOf(c, m, !!s?.inbox.size || !!s?.unread?.().length)
    // 앱이 꺼져 답을 적지 못하고 끝난 기록 글: 새 차례의 다른 답이 달리지 않게 까닭을 적고 지운다 (agentOriginAsks.ts)
    if (!LIVE.has(c.state)) this.settleOrigin(c, s, 'lost')
    // 보관한 대화에 보내면 보관에서 꺼낸다: 꺼내지 않으면 답을 기다려도 「내 차례」 · 알림에 보이지 않는다 (12/22)
    if (c.archived) c.archived = false
    // 쉬던 대화의 새 차례: 계정 규칙을 다시 맞춘다 (설정의 계정이 그사이 바뀌었으면 아래 keyOf가 달라져 에이전트를 다시 연다, 12/1)
    if (this.settled(c) && !s?.joining) { this.fitAccount(c); this.fitTrust(c) } // 시작 권한도 같은 때 (좁아졌으면 낮춤: write · mode가 바뀌면 keyOf가 달라져 다시 연다)
    // 가지 않은 시안 카드의 답(멈춤으로 거둔 것 등)은 이 지시와 함께 꼭 한 번 (열어 둔 에이전트로 가는 길도, agentMockupAsk.ts). 명령은 앞에 붙이지 않고 따로 새 말로
    const base = promptFor(c, m, prompt), command = CC_COMMAND.test(base.trim()), left = command ? [] : takeMockupAnswers(c)
    if (command) { deliverAfterCommand(c, this.mockupOps()); delete m.images } // 명령은 그림 없이 글 그대로
    const p = { prompt: left.length ? [...left, base].join('\n\n') : base, ...(m.images?.length && { images: m.images }), ...(m.typed && { typed: m.typed }), ...(m.ask && { apart: true as const }) }
    if (m.ask) c.originAsks = [...(c.originAsks ?? []), { ...m.ask, prompt: p.prompt }]
    if (s?.joining) { // 다시 붙는 중: 파일에 적어 두었다가 붙은 뒤에 넘긴다 (agentChatsJoin.ts)
      c.pending = [...(c.pending ?? []), p]
      this.push(c, userItem(m, true))
      return wireOf(c)
    }
    // 다시 시작을 기다리는 중 (11/29 결정 12): 쉬던 에이전트에 넘기면 새 차례가 시작되어 기다림이 늘어난다. 에이전트를 닫아 이 지시를 줄 선 차례로
    // 저장한다 (아래 「닫히면 이 지시로 다시 연다」 길 → begin이 줄을 세움). 줄 세우지 않는 말(중앙 · 입력란, holdsBack)과
    // 뒤에서 명령이 도는 대화(닫으면 그 계산이 끊긴다)는 평소처럼 넘긴다
    const held = !!s && !LIVE.has(c.state) && this.holdsBack(c, !!m.typed) && !(c.live && (c.tasks ?? 0) > 0)
    // 댓글(comment)과 기록에 단 글(ask)은 명령처럼 도는 차례에 섞지 않는다 (12/28): 그 차례의 답이 그 글의 것이고, 아직 읽지 않은 댓글은 거둘 수 있게
    if (s && !held && !s.renew && !((command || m.comment || m.ask || s.later?.(p)) && LIVE.has(c.state)) && s.key === keyOf(c) && this.sameFolders(c, s) && !(c.pending ?? []).length && this.pushNoted(c, s, p)) {
      if (s.idle) { clearTimeout(s.idle); s.idle = undefined }
      s.last = Date.now()
      // 쉬던 에이전트에 보낸 지시는 새 차례를 연다: 되돌릴 자리 (일하는 중에 섞여 읽힌 지시는 아니다)
      // 일하는 중이면 그 차례에 섞여 읽히는 지시(mid): 차례를 열지 않는다 (다시 켜질 때 끊긴 명령을 찾는 길이 이 줄을 건너뛴다, agentInterrupted.ts)
      c.items.push(LIVE.has(c.state) ? userItem(m, false, undefined, true) : userItem(m, false, this.point(c)))
      if (!LIVE.has(c.state)) { c.state = 'running'; delete c.stoppedBy }
      this.touch(c)
      return wireOf(c)
    }
    if (s?.renew && !LIVE.has(c.state) && this.jobsRun(c)) { // 옛 벽의 계산이 도는 중 (명세 162): 끝나면 닫고 새 에이전트가 읽는다
      c.pending = [...(c.pending ?? []), p]
      this.push(c, userItem(m, true))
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
      if (q) { c.pending.unshift({ prompt: q.prompt, ...(q.images && { images: q.images }), ...(c.originAsks?.some((a) => a.prompt === q.prompt) && { apart: true as const }) }); delete c.turn; this.finish(c, 'idle') }
      return wireOf(c)
    }
    this.start(c, m, p.prompt)
    return wireOf(c)
  }

  /** 중앙의 말을 다른 대화에 (chat_send, 11/30 agentRelay.ts): 「[중앙이 전함]」을 붙여 넘기고 그 줄에 표시한다. kid = 중앙이 연 하위 대화 */
  relay(id: string, text: string, kid = true): Chat {
    return this.send(id, { text, relayed: true }, relayPrompt(promptOf(text, undefined, { files: this.must(id).rid === APP_RID }), kid))
  }

  /** 읽기만 · 모드 · 모델 · 생각 깊이 · 계정 (다음 차례부터) */
  settings(id: string, s: ChatSettings): Chat {
    const c = this.must(id)
    if (s.model || s.effort) c.modelBy = 'pick'
    // 토글만 바꾸면 권한은 종류를 따르는 채로 두되, 켠 칸은 그 대화에서 사용자가 켠 것 (설정을 좁혀도 낮추지 않는다, agentTrustNarrow.ts)
    if (s.auto && !s.write && !s.mode) keepOn(c, AUTO_CELLS.filter((k) => s.auto![k] && !autoOf(c)[k]))
    pickPerm(c, { ...s, ...(s.mode === 'plan' && c.agent !== 'claude-code' && { mode: 'ask' as const }) })
    if (s.model) c.model = startModel(c.agent, s.model)
    if (s.effort) c.effort = s.effort
    if (s.account) switchAccount(c, s.account, this.deps.accounts)
    this.narrowedNote(c, s.write === 'read')
    this.touch(c)
    return wireOf(c)
  }

  /** 이 대화에서 뺄 노트 쓰기 도구. 모르는 대화는 모두 뺀다 (routes/agentChats.ts mcpFor) */
  noteToolsOff(id: string): { notesOff: boolean; conceptsOff: boolean } {
    const c = this.chats.get(id)
    return c ? noteToolsOff(c) : { notesOff: true, conceptsOff: true }
  }

  /** 늘 허락한 것 하나 빼기 */
  forget(id: string, label: string): Chat {
    const c = this.must(id)
    c.alwaysKeys = (c.alwaysKeys ?? []).filter((a) => a.label !== label)
    this.dropOwn(c, label)
    this.touch(c)
    return wireOf(c)
  }

  /** 허락 · 계획 · 시안 카드에 답하기. 거절에는 할 말(note), 계획 승인에는 이어 갈 맡기는 정도(mode), 시안 진행에는 고른 안(choice)을 붙일 수 있다 */
  answer(id: string, ask: string, a0: AskAnswer, more: AnswerMore & { choice?: number; answers?: Record<string, string> } = {}): Chat {
    const c = this.must(id)
    const it = c.items.find((x): x is Extract<ChatItem, { kind: 'ask' }> => x.kind === 'ask' && x.id === ask)
    if (it?.mockup) return answerMockup(c, it, a0, more, this.mockupOps())
    if (it?.questions) { answerQuestions(it, a0, more, this.asks); return wireOf(c) }
    if (it && !it.answer && a0 !== 'deny') seenWhole(it, more.seen)
    // 무거운 카드 (12/9 할 일 31): 허락은 카드의 문장을 친 때만, 「늘」 없이 한 번. 친 문장은 카드의 허락 줄에 남긴다
    // 앱이 지울 것을 다 읽어 「삭제」 상자로 보인 카드(targets, 서버가 정함)는 「n개 삭제」 버튼 한 번으로 허락한다 (12/25 사용자 결정). 이때도 「늘」은 없다
    const typed = it?.heavy && !it.answer && a0 !== 'deny' ? heavyTyped(it.heavy, more.typed) : undefined
    const shown = !!it?.heavy && !!it.targets?.length && a0 === 'allow'
    if (it?.heavy && !it.answer && a0 !== 'deny' && !typed && !shown) throw new WorkbenchError(400, t(`되돌릴 수 없는 일이라 「${heavySentence(it.heavy, 'ko')}」를 그대로 쳐야 허락됩니다`, `This cannot be undone: type "${heavySentence(it.heavy, 'en')}" exactly to allow it`))
    const a: AskAnswer = typed || shown ? 'allow' : a0
    // 계획 카드는 하나만 답한다: 답하기 전에 더 앞의 열린 계획 카드를 닫는다. 이 카드가 옛것이면 이 카드가 닫혀 아래에서 409
    if (it?.plan !== undefined) this.replacePlans(c)
    const resolve = this.asks.get(ask)
    if (it && !it.answer && !resolve && it.restored) return this.answerRestored(c, it, a, { ...more, typed })
    if (it && !it.answer && !resolve && this.sessions.get(id)?.joining) throw new WorkbenchError(409, t('에이전트에 다시 잇는 중입니다. 이어진 뒤 다시 눌러 주세요', 'Reconnecting to the agent. Press again once it is connected'))
    if (!it || it.answer || !resolve) throw new WorkbenchError(409, t('이미 답했거나 없는 허락 요청입니다', 'This request was already answered or does not exist'))
    if (more.mode === 'plan') throw new WorkbenchError(400, t('계획을 승인하면 자동 · 편집 자동 · 묻기 가운데 하나로 이어 갑니다', 'After approving a plan, continue with Auto, Auto edit or Ask'))
    it.answer = a; it.answeredAt = now()
    if (typed) it.typed = typed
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
  private answerRestored(c: Stored, it: Extract<ChatItem, { kind: 'ask' }>, a: AskAnswer, more: AnswerMore): Chat {
    if (more.mode === 'plan') throw new WorkbenchError(400, t('계획을 승인하면 자동 · 편집 자동 · 묻기 가운데 하나로 이어 갑니다', 'After approving a plan, continue with Auto, Auto edit or Ask'))
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('대화가 이미 다시 일하고 있습니다. 새 카드에 답해 주세요', 'The conversation is working again. Answer the new card'))
    const meta = c.askMeta?.[it.id]
    // 이어 가지 못하면(send가 던지면) 카드와 설정을 답하기 전으로 되돌린다
    const was = { answer: it.answer, note: it.note, mode: it.mode, typed: it.typed, askMeta: c.askMeta, alwaysKeys: c.alwaysKeys, auto: c.auto, chatMode: c.mode, modeBy: c.modeBy, narrowTo: c.narrowTo, preAllowed: c.preAllowed }
    let reopen = () => {}
    const undo = () => { reopen(); it.answer = was.answer; it.note = was.note; it.mode = was.mode; it.typed = was.typed; c.askMeta = was.askMeta; c.alwaysKeys = was.alwaysKeys; c.auto = was.auto; c.mode = was.chatMode; c.modeBy = was.modeBy; c.narrowTo = was.narrowTo; c.preAllowed = was.preAllowed }
    if (c.askMeta) { const { [it.id]: _, ...rest } = c.askMeta; c.askMeta = Object.keys(rest).length ? rest : undefined }
    const plan = it.plan !== undefined
    // 바뀐 것이 있으면 「늘」은 받지 않고 한 번으로 (카드도 그때 「늘」을 숨긴다)
    const answer: AskAnswer = a === 'always' && ((it.once && !it.untilMerge) || plan || !it.since || !nothingChanged(it.since)) ? 'allow' : a
    it.answer = answer
    if (answer !== 'deny' && more.typed) it.typed = more.typed
    if (answer === 'deny' && more.note) it.note = clip(more.note, 2000)
    if (answer !== 'deny' && plan && more.mode) it.mode = more.mode
    if (answer === 'always' && meta) {
      if (meta.turnOn) keepOn(c, [meta.turnOn])
      if (meta.turnOn === 'edit') c.mode = 'edit'
      else if (meta.turnOn) c.auto = { ...autoOf({ write: c.write, mode: c.mode, ...(c.auto && { auto: c.auto }) }), [meta.turnOn]: true }
      else c.alwaysKeys = [...(c.alwaysKeys ?? []), { key: meta.key, label: meta.label, ...(it.untilMerge && { untold: true as const }) }]
    }
    if (answer !== 'deny' && plan) {
      if (more.mode) pickPerm(c, { mode: more.mode }) // 승인 때 고른 단계는 직접 고른 것
      else if (c.mode === 'plan') c.mode = 'ask'
    } else if (answer !== 'deny' && meta) c.preAllowed = { match: meta.match, key: meta.key, ...(it.heavy && more.typed && { typed: true as const }) } // 무거운 카드는 친 문장이 있어야 (12/9). 버튼으로 허락한 삭제 카드는 다시 켠 뒤 새 카드로 다시 묻는다(그사이 지울 것이 바뀌었을 수 있다, 12/25 검토 6)
    reopen = expirePermissionCards(c) // 이어 간 뒤 다른 옛 허락 카드에 답하면 끝난 일을 다시 시킨다 (12/22)
    const prompt = restoredPrompt(it, answer, more.note)
    const text = answer === 'deny' ? t('앱이 다시 켜지기 전에 물은 것을 거절했습니다', 'Declined what it asked before the app restarted') : t('앱이 다시 켜지기 전에 물은 것에 답했습니다. 이어 갑니다', 'Answered what it asked before the app restarted. Continuing')
    // 화면에서 누른 답(pressed)은 업데이트 기다림에 줄 서지 않는다(holdsBack, #940). 중앙의 chat_answer는 줄 선다
    try { return this.send(c.id, { text, app: true, ...(more.pressed && { typed: true as const }) }, prompt) } catch (e) { undo(); this.touch(c); throw e }
  }

  /** 도는 동안 보내 기다리는 지시 하나 빼기 (고쳐 쓰려면 빼고 다시 보낸다) */
  unqueue(id: string, seen: number, at?: string): { chat: Chat; images?: ImageIn[] } {
    const c = this.must(id)
    const pending = c.pending ?? []
    const waits = c.items.filter((it) => it.kind === 'user' && it.queued)
    // 같은 때 보낸 지시가 둘이면 본 순번의 것
    const index = at === undefined || waits[seen]?.at === at ? seen : waits.findIndex((it) => it.at === at)
    if (index < 0 || index >= pending.length) throw new WorkbenchError(409, t('이미 읽었거나 없는 지시입니다', 'This message was already read or does not exist'))
    const [gone] = pending.splice(index, 1)
    undeliverDropped(c, gone?.prompt) // 뺀 지시에 실려 있던 시안 카드의 답은 다시 가지 않은 것으로
    const row = c.items.indexOf(waits[index]!)
    if (row >= 0) c.items.splice(row, 1)
    this.settleOrigin(c, this.sessions.get(id), 'removed')
    this.touch(c)
    return { chat: wireOf(c), ...(gone?.images?.length && { images: gone.images }) }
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
    this.settleOrigin(c, s, 'removed')
    c.claims = []
    // 할 일도 그때의 것으로 (12/22): 남은 대화의 마지막 할 일, 없으면 비움
    c.todos = c.items.reduce<Todo[]>((last, x) => (x.kind === 'todos' ? x.todos : last), [])
    c.changed = changedAfterRewind(c)
    c.sessionId = pt.session
    c.resumeAt = pt.session ? pt.resumeAt : undefined
    c.lastMark = c.resumeAt
    if (pt.snap) c.snap = pt.snap
    if (files !== undefined && app?.diff && c.worktree) {
      const now = await app.diff(c.worktree).catch(() => undefined)
      if (now) c.diffSeen = Object.fromEntries(now.map((f) => [f.file, `${f.added}/${f.removed}`]))
      await refreshBranchFiles(c)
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

  stop(id: string, by?: 'user'): Chat {
    const c = this.must(id); if (LIVE.has(c.state)) c.stoppedBy = by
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
    } else this.aborts.get(id)?.abort()
    // 차례가 마무리되기 전에 앱이 꺼져도 사용자가 멈춘 것으로 남게 바로 적는다
    if (c.stoppedBy) this.write(c)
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
    delete c.pending; this.settleOrigin(c, undefined, 'lost') // 읽지 못한 기록 글
    this.chats.delete(id)
    noteGone(this.deps.dir, id)
    for (const f of [this.fileOf(id), packFile(this.deps.dir, id), olderFile(this.deps.dir, id)]) fs.rmSync(f, { force: true })
    this.deps.uploads?.remove(id)
    const w = this.workOf(c)
    if (c.worktree && w) void w.dispose(c.worktree, c.branch).catch((e: Error) => console.warn(`지운 대화의 작업 폴더를 치우지 못함: ${c.worktree}`, e.message))
  }

  /** 사용자가 「지금 검수」로 연 검수 대화인가 (plugins/proposals: 저절로 여는 검수의 하루 수에 세지 않는다). 표시가 없는 옛 대화는 아니다 */
  screenedByUser(id: string): boolean { return this.chats.get(id)?.screenBy === 'user' }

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
    c.recordSent = o.count
    c.recordTurn = true
    return o.reply ? this.send(c.id, { text: o.reply.shown, record: true }, o.reply.prompt) : this.send(c.id, { text: o.shown, record: true }, o.first)
  }

  /** 이 대화가 쓴 기록에 사용자가 단 글을 이 대화에 보낸다 (recordOrigin.ts). 그 글을 읽은 차례가 끝나면 답이 그 기록에 달린다. seen = 그 기록에 이미 있는 에이전트 답의 수 */
  fromRecord(id: string, ask: { rid: string; target: string; id: string; seen: number }, m: { shown: string; prompt: string }): Chat {
    return this.send(id, { text: m.shown, ask }, m.prompt)
  }

  /** 이 대화의 record_add가 기록을 썼다 (routes/agentChats.ts mcpFor만 부른다. HTTP로는 부를 수 없다) */
  noteWrote(id: string, rec: Wrote): void {
    const c = this.chats.get(id)
    if (c) { c.wrote = [...(c.wrote ?? []), rec]; this.write(c) }
  }
  /** 이 대화가 그 기록을 썼고, 글이 쓴 때 그대로인가 */
  wroteRecord(id: string, rec: Wrote): boolean {
    return !!this.chats.get(id)?.wrote?.some((w) => w.rid === rec.rid && w.target === rec.target && w.id === rec.id && w.hash === rec.hash)
  }

  /** 테스트 · 끄기: 도는 차례를 모두 멈춘다 */
  stopAll(): void {
    this.closing = true
    this.saveUnsaved() // 저장하지 못한 대화는 닫기 전에 한 번 더
    this.queue.length = 0
    // 에이전트가 닫히기 전에 서버가 먼저 꺼질 수 있다: 스스로 닫는다는 것을 기다리지 않고 파일에 적는다. 안 적으면 다시 켤 때 이어 간 횟수에 센다 (12/27)
    for (const [id, a] of this.aborts) {
      const c = this.chats.get(id)
      const s = this.sessions.get(id)
      if (c?.keep && s?.keeper && !s.stopping) s.keeper.leave() // 에이전트는 계속 돈다 (명세 162)
      else if (c?.keep && s?.joining) { delete c.keep.tries; this.write(c) } // 아직 붙지 못했다: 다음에 켜진 앱이 붙는다
      else if (c && LIVE.has(c.state) && !s?.stopping) { c.atClose = c.state === 'waiting' ? 'waiting' : 'running'; this.write(c) }
      a.abort(CLOSING)
    }
  }
}
