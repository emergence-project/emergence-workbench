/** 에이전트 대화: 차례 하나를 돌리는 run (agentChats.ts 머리 설명 참고) */
import { splitActions } from './nextActions.js'
import { restorableDelete } from './restorableDelete.js'
import { heavyShown, toldOf, heavyChanged } from './heavyFacts.js'
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import type { AskQuestion, ChatItem, ImageIn } from '@rw/core/contract/agentChats'
import { ASK_TOOL, closedMessage, questionsOf, toolAnswers } from './agentQuestions.js'
import { writeRun, codeWrite } from './agentWriteCopies.js'
export { answerQuestions } from './agentQuestions.js'
import { boxedClone } from './appBox.js'
import { appEnv } from './appWorktree.js'
import { protectedNote, readProtectedList } from './protectedList.js'
import { andAuto, LIBRARY_RID, autoOf, currentTool, envOf } from '@rw/core'
import { projectTools } from './agentCache.js'
import { t } from './i18n.js'
import { accountEnv, accountNameOf, defaultClaudeDir } from './claudeAccounts.js'
import type { RunInput, ToolDecision, Turn } from './agentRun.js'
import { Inbox } from './agentInbox.js'
import { askBase, askMetaOf, matchOf } from './agentAskRestore.js'
import { ownOutputs } from './agentOwnOutput.js'
import { foldersAt, WallError, walls, type Wall } from './envFolders.js'
import { codexEdited, codexSession } from './agentChatsFolders.js'
import { AgentChatsJoin } from './agentChatsJoin.js'
import { APP_MERGE, describeStep, FILE_WRITE_TOOLS, judge, MCP, pathOf, PLAN_TOOL, posix, str, type PolicyCtx } from './agentPolicy.js'
import { GhLimited } from './ghRest.js'
import { RISK_KEY } from './highRisk.js'
import { allowClose, closeFacts, PR_CLOSE, PR_CLOSE_KEY, type CloseFacts } from './prClose.js'
import { allowComment, commentFacts, PR_COMMENT, PR_COMMENT_KEY, type CommentFacts } from './prComment.js'
import { isRepoHooks, unreadShape, weighCard } from './critical.js'
import { appBriefFor, briefFor } from './agentPrompts.js'
import { needsTitle, TITLE_BRIEF } from './agentChatTitle.js'
import { keepOn, lowerMode, pickPerm } from './agentTrustNarrow.js'
import { boxedCommand, boxedResult, trimBoxed } from './agentBoxedLog.js'
import { editOf, commandEdits, fileEditOf, noteConcept, todosOf } from './agentItems.js'
import { applyJob, askOnJob, endJobs } from './agentJobs.js'
import { type Answer, CLOSING, keptPlan, LIVE, MAX_TEXT, RENEW, type Session, type Stored, keyOf, now, STALE_MS } from './agentChatsBase.js'
import { changeOf, COUNTED, type Keep, KEEP_STEADY_MS } from './agentKeep.js'
import { dropKeeper, type Stuck, sweepKeepers } from './agentKeeper.js'
import { SELF_TURN } from './agentOriginAsks.js'
import { limitLeft } from './agentMockupAsk.js'
import { COMMAND_TOOLS } from './agentInterrupted.js'
import { apiLimitNotice } from './agentApiLimit.js'
import { anchorOf } from './agentAnchor.js'
import { compactWindowOfChat } from './agentCompact.js'
import { dropOlderBreakdowns } from './agentContextUsage.js'
import { sandboxReady } from './agentIsolation.js'
import type { GuideKind } from './agentGuide.js'

/** 차례 하나 돌리기와 끝난 뒤 처리 (agentChats.ts에서 나눔) */
export abstract class AgentChatsRun extends AgentChatsJoin {
  /** 새 버전으로 연 에이전트가 벽 때문에 닫혔다: 같은 세션을 새로 연다 (agentChatsResume.ts) */
  protected abstract resumeCut(): number
  /** 앱이 켜진 뒤의 이어 가기(resumeRestarted)가 지나갔다 */
  protected resumed = false

  /**
   * 앱이 꺼진 사이에도 돈 대화에 다시 붙는다 (명세 162). 서버가 뜬 바로 뒤, 저절로 이어 가기(resumeRestarted)보다 먼저 한 번 부른다.
   * 어느 대화도 가리키지 않는 백그라운드 실행기는 먼저 치운다: 같은 세션을 새로 열기 전에 옛 에이전트가 꺼져 있게
   */
  reattach(): number {
    const root = this.deps.keeper?.root
    if (!root) return 0
    const ids = this.kept.splice(0).filter((id) => this.chats.get(id)?.keep && !this.sessions.has(id) && this.chats.get(id)!.state !== 'queued') // 그사이 새로 연 대화는 옛 에이전트에 붙지 않는다
    sweepKeepers(root, new Set([...this.chats.values()].flatMap((c) => c.keep?.id ?? [])))
    for (const id of ids) {
      const c = this.chats.get(id)!, keep = c.keep!
      keep.tries = (keep.tries ?? 0) + 1
      this.write(c)
      void this.run(c, '', undefined, keep).catch((e: unknown) => console.error(`[chat] ${id}: could not reattach`, e))
    }
    return ids.length
  }

  /**
   * 에이전트를 열어 첫 지시를 넘기고, 닫힐 때까지 여러 차례를 받는다. 차례가 끝나면(result) 쉬는 상태로 두고 열어 둔다:
   * 다음 지시는 send가 inbox로 바로 넘기고, 뒤에서 돌던 명령이 끝나 에이전트가 스스로 이어 가면 다시 일하는 중이 된다.
   * again = 새로 열지 않고 백그라운드 실행기 아래에서 돌던 에이전트에 다시 붙는다: 설정 · 계정 · 권한은 연 때의 것이고, 차례는 돌던 그대로다
   */
  protected async run(c: Stored, prompt: string, images?: ImageIn[], again?: Keep): Promise<void> {
    if (!again) delete c.stoppedBy
    this.startedAt.set(c.id, Date.now())
    const abort = new AbortController()
    this.aborts.set(c.id, abort)
    const inbox = new Inbox<Turn>()
    // 에이전트를 여는 때에만 계정을 정한다 (claudeAccounts.ts accountOf): 도는 차례의 계정은 바뀌지 않는다
    if (!again) this.fitAccount(c)
    // 시작 권한도 여는 때에만 맞춘다 (설정이 좁아졌으면 낮춤, agentTrustNarrow.ts). 낮췄다는 안내는 이 차례의 첫 말 앞에
    if (!again) this.fitTrust(c)
    const session: Session = again ? { inbox, key: again.key, last: Date.now(), ...(again.given && { given: again.given }), ...(again.said && { said: again.said }) } : { inbox, key: keyOf(c), last: Date.now(), given: [prompt] }
    if (!again) prompt = this.takeTrustNote(c, prompt)
    this.sessions.set(c.id, session)
    abort.signal.addEventListener('abort', () => this.close(session), { once: true })
    if (again) this.joinStart(session, abort)
    if (!again) { c.state = 'running'; c.planOk = false; delete c.joinFrom; this.joinLine(c, false); if (c.keep && this.deps.keeper) dropKeeper(this.deps.keeper.root, c.keep.id); delete c.keep }
    c.live = true
    if (!again) this.touch(c)
    let ended: 'idle' | 'stopped' | 'error' = 'idle'
    // 피드백 대화의 한 차례 한도 (설정 › 에이전트): 넘으면 멈춘다
    const minutes = c.feedback ? this.deps.settings?.().minutes : undefined
    let overtime = false
    let limit: NodeJS.Timeout | undefined
    // 사용자의 시안 카드를 기다린 시간은 한도에 세지 않는다 (11/30: 멈추면 카드가 닫히고, 답한 직후에 멈추면 진행을 잃는다, limitLeft)
    let since = Date.now()
    const arm = (ms: number) => {
      if (limit) clearTimeout(limit)
      limit = setTimeout(() => {
        const left = limitLeft(c.items, since, Date.now(), minutes! * 60_000)
        if (left === 'wait') arm(minutes! * 60_000)
        else if (left > 0) arm(left)
        else { overtime = true; abort.abort() }
      }, ms)
    }
    const turnStart = () => {
      if (limit) clearTimeout(limit)
      limit = undefined
      since = Date.now()
      if (minutes) arm(minutes * 60_000)
    }
    if (!again) turnStart()
    else since = again.since
    /** 다시 붙은 뒤에 한도를 이어 센다 */
    const limitAgain = () => {
      if (!minutes || !LIVE.has(c.state)) return
      const left = limitLeft(c.items, since, Date.now(), minutes * 60_000)
      arm(left === 'wait' ? minutes * 60_000 : Math.max(left, 1))
    }
    // 앱 고치기 대화: 이번 차례에 고치기 도구로 바꾼 파일 (명령으로 바꾼 파일과 가르려고)
    let touched = new Set<string>(again?.touched)
    /** 결과를 기다리는 도구 호출의 단계 줄 (호출 id → 줄): 결과가 오면 done을 적는다. 다시 켜질 때 끊긴 명령을 가린다 (agentInterrupted.ts) */
    const running = new Map<string, Extract<ChatItem, { kind: 'step' }>>()
    /** 그 가운데 명령과 결과를 남길 호출 (agentBoxedLog.ts) */
    const logged = new Set<string>()
    // 다시 붙음: 결과를 기다리던 호출은 단계 줄에서 되찾는다. 앞 차례에서 끊겨 끝남이 없는 줄은 이 에이전트의 것이 아니다
    for (const it of c.items) if (it.kind === 'step' && it.call && again?.calls?.includes(it.call)) running.set(it.call, it)
    /** 벽이 달라진 대화 (renew): 도는 명령과 계산이 끝나면 닫는다. 쉬는 대화도 같다 */
    let cutAsk = false // 허락을 기다리는 호출이 있는 채 끊었다
    const held = new Set<string>() // 벽이 달라진 뒤 허락을 물어 답 없이 붙들어 둔 호출
    let behind = false // 꺼진 사이의 사건을 다 받지 않았다: 그사이 시작한 명령을 아직 모른다
    const renewIfQuiet = () => {
      if (!session.renew || behind || session.left || abort.signal.aborted || (c.tasks ?? 0)) return
      // 도구는 부른 차례로 돈다: 허락을 기다리는 호출과 그 뒤의 명령은 아직 돌지 않는다 (뒤의 것이 함께 돈다면 읽기만 하는 명령이다)
      for (const x of running.values()) {
        if (x.sub) continue
        // Claude가 아닌 에이전트는 함께 부른 도구를 나란히 돌린다: 뒤의 명령도 본다
        if (held.has(x.call!) || this.shownCard(c, x.call)) { if (this.otherRunner(c.agent)) continue; break }
        if (COMMAND_TOOLS.has(x.tool)) return
      }
      // 계획 카드와 하위 에이전트의 물음은 위에서 보지 않으므로 따로 센다
      cutAsk = held.size > 0 || c.items.some((x) => x.kind === 'ask' && !x.answer && !x.mockup)
      if (LIVE.has(c.state)) abort.abort(RENEW)
      else this.close(session)
    }
    let attached = false, rested = false, ready = false // ready = 실행기가 입력을 받을 수 있다
    /** 새로 열려고 끊는 사이에 차례가 이미 끝났으면 멈춘 것이 아니다 */
    const halted = () => (abort.signal.reason === RENEW && !LIVE.has(c.state) ? 'idle' : 'stopped')
    try {
      const app = this.workOf(c)
      let p: { repo: string; title: string; appRoot?: string }
      if (app && again) p = { repo: this.cwdOf(c), title: app.profile?.name ?? 'Emergence Workbench' } // 도는 에이전트의 작업 폴더는 건드리지 않는다
      else if (app) {
        const w = await app.prepare(c.id)
        if (c.worktree !== w.dir || c.branch !== w.branch) { c.worktree = w.dir; c.branch = w.branch; this.touch(c) }
        p = { repo: w.dir, title: app.profile?.name ?? 'Emergence Workbench' }
        // 처음 연 대화: 첫 지시의 되돌릴 자리에 작업 폴더를 찍어 둔다
        if (app.snapshot && !c.snap) {
          c.snap = await app.snapshot(w.dir).catch(() => undefined)
          if (c.snap) for (const v of Object.values(c.points ?? {})) v.snap ??= c.snap
        }
      } else p = this.deps.project(c.rid)
      // 앱 고치기 대화는 작업 폴더만, 피드백을 맡았으면 피드백 폴더(그림)와 개인 저장소의 공개용 자리(personalReadable)도 묻지 않고 읽는다
      const readable = [...(app ? this.feedbackPlaces(c) : this.deps.readable().filter((d) => d !== p.repo)), ...this.uploadsOf(c)]
      const mode = c.mode
      // 실행기가 OS 격리를 걸었다고 알릴 때까지는 격리 밖으로 본다 (Codex · Gemini 실행기는 알리지 않는다)
      let sandboxed = false, sandboxUp = false, wall: Wall | undefined, shut: readonly string[] | undefined
      if (this.deps.scanFolders) await this.deps.scanFolders()
      const asked = this.foldersOf(c), folders = asked && { ...asked, ...foldersAt(asked, p.repo) }, net = c.agent === 'codex' ? this.openNetOf(c) : undefined
      const reads = folders && (c.agent ?? 'claude-code') === 'claude-code' && walls(p.repo, !!app) ? { folders: this.wallText(c, folders) } : {}
      // write · mode는 연 때의 값과 대화의 지금 값 가운데 좁은 쪽 (12/1 재검토: 차례 사이에 설정을 좁혀 대화 값을 낮췄는데 SDK가 가져간 지시로 같은 세션이 이어 가도
      // 옛 값으로 돌지 않게. 넓히는 것은 다음 세션부터). auto도 대화의 한 벌(write · mode · auto)과 연 때 mode의 한 벌 가운데 좁은 쪽 (agentTrustNarrow.ts).
      // 「웹 보기」만은 대화의 지금 값이다 (12/27 사용자 결정): 도는 차례에 「자동」으로 바꾸면 바로 묻지 않고, 좁히면 전처럼 바로 묻는다
      let opened = again ? { write: again.write, mode: again.mode } : { write: c.write, mode }
      const ctx: PolicyCtx = { rid: c.rid, get write() { return opened.write === 'read' || c.write === 'read' ? 'read' : 'notes' }, get mode() { return lowerMode(opened.mode, c.mode) }, set mode(v) { opened = { ...opened, mode: v } }, planOk: !!again && !!c.planOk, scope: c.scope, repo: p.repo, ...(p.appRoot && { appRoot: p.appRoot }), /* 벽이 서면 환경의 폴더만 (명세 138) */ get readable() { return wall && folders ? [...folders.read, ...folders.write] : readable }, wall: () => wall, shut: () => shut, net: () => this.deps.env?.net(envOf(c.rid)), ownSite: (h) => !!c.own?.sites.includes(h), restorable: (cmd) => restorableDelete(cmd, p.repo, app && !app.profile?.id ? readProtectedList() : undefined), sandboxed: () => sandboxed, sandboxUp: () => sandboxUp, claimedBy: (f, r) => this.claimedBy(c.id, f, r ?? c.rid), auto: () => ({ ...andAuto(autoOf(c), autoOf({ write: c.write, mode: opened.mode, ...(c.auto && { auto: c.auto }) })), web: autoOf(c).web }), always: (k) => !!c.alwaysKeys?.some((a) => a.key === k), ...(app && !app.profile?.id && { protectedPaths: () => readProtectedList(), /* 격리가 걸린 대화에만: 아니면 셸이 이 권한을 스스로 켤 수 있다 */ lent: () => (sandboxed && sandboxUp ? this.deps.lent?.() ?? [] : []) }) }
      // 제 도구 출력(계정 폴더의 projects/…/<세션>/tool-results)은 비밀로 보지 않는다 (12/2, agentOwnOutput.ts). Claude 대화만, 세션을 안 뒤
      ctx.own = ownOutputs(() => (c.agent === 'claude-code' && c.sessionId ? { configDir: accountEnv(this.deps.accounts, c).CLAUDE_CONFIG_DIR || defaultClaudeDir(), session: c.sessionId } : undefined))
      const claim = (file?: string, hold = false) => {
        if (!file) return
        for (const list of hold ? [c.claims] : [c.claims, c.changed, ...(c.branchFiles ? [c.branchFiles] : [])]) if (!list.includes(file)) list.push(file)
      }
      const holds = (tool: string) => !app && codeWrite(c.rid, tool)
      const edited = (tool: string, input: Record<string, unknown>, at?: string) => {
        if (app && (FILE_WRITE_TOOLS as readonly string[]).includes(tool)) {
          const file = at ?? posix(path.relative(p.repo, path.resolve(p.repo, pathOf(input)))) // 잡은 이름과 같게 (다시 켠 뒤 changed 를 이 줄에서 되찾는다)
          const e = fileEditOf(tool, input)
          // 앞뒤 글을 모르는 고침(Codex의 패치 등)은 차례 끝의 git diff로 보인다
          if (e.added || e.removed) { touched.add(file); this.push(c, { kind: 'edit', at: now(), file, ...e }) }
          return
        }
        noteConcept(c, tool, input)
        if (tool !== `${MCP}note_edit`) return
        this.push(c, { kind: 'edit', at: now(), file: str(input.file), ...editOf(input) })
      }
      const others = [...this.chats.values()].filter((o) => o.id !== c.id && o.rid === c.rid && LIVE.has(o.state))
      const off = () => abort.signal.aborted || session.stopping || this.closing // 멈추거나 닫는 중: 허락도 카드도 내지 않는다
      const canUseTool = async (called: string, input: Record<string, unknown>, from?: { job?: string; call?: string }): Promise<ToolDecision> => {
        const tool = currentTool(called) // 옛 도구 이름도 지금 이름으로 판정하고 적는다 (12/27)
        if (off()) return { allow: false, message: 'The turn was stopped.' }
        // 옛 벽의 에이전트에는 새 허락을 주지 않는다: 곧 닫히고, 새로 연 에이전트가 다시 묻는다
        // 도는 명령의 네트워크 물음은 붙들지 않고 거절한다: 답이 없으면 그 명령이 끝나지 않는다
        if (session.renew && tool === 'SandboxNetworkAccess') return { allow: false, message: 'The app is reopening this conversation after an update. No new site is allowed until then.' }
        if (session.renew) { held.add(from?.call ?? ''); session.renew(); return new Promise(() => {}) }
        // 질문 카드 (12/13 피드백 12/10 09:52 「(가)」): AskUserQuestion은 무엇을 바꾸지 않고 사용자에게 묻기만 하므로 허락 판정 대신 질문 카드로 묻고, 고른 답을 도구 입력의 answers로 돌려준다
        const questions = tool === ASK_TOOL ? questionsOf(input) : undefined
        if (questions) return askQuestions(questions, input, from)
        // 고위험 PR의 합치기 (12/1, highRisk.ts): 판정 바로 앞에 PR이 바꾼 파일을 읽어 둔다. 파일 목록만 읽지 못하면 고위험처럼 사용자에게 묻고,
        // PR의 끝 커밋도 읽지 못하면(gh 오류) 허락할 커밋이 없으니 카드 없이 돌려보낸다 (합치지 않는다, 잠시 뒤 다시 부르게)
        let risk: ReturnType<NonNullable<PolicyCtx['mergeRisk']>>
        if (app?.risk && tool === `${MCP}${APP_MERGE}` && c.worktree && c.branch) {
          try { risk = await app.risk(c.worktree, c.branch); if (risk) risk = { ...risk, clear: await this.specMerge(c, risk) } } catch (e) {
            // 호출 한도(REST도 참)면 그 까닭과 풀리는 때를 알린다 (12/28 피드백: 까닭이 없어 에이전트가 되풀이해 불렀다)
            const limit = e instanceof GhLimited ? e.message : undefined
            this.push(c, { kind: 'blocked', at: now(), tool: APP_MERGE, reason: limit ? t(`PR을 읽지 못해 합치지 않았습니다. ${limit}`, `Could not read the pull request, so nothing was merged. ${limit}`) : t('PR을 읽지 못해 합치지 않았습니다 (잠시 뒤 다시)', 'Could not read the pull request, so nothing was merged (try again in a moment)'),...(from?.job && { sub: true }), ...(from?.call && { call: from.call }) })
            if (limit) return { allow: false, message: `Nothing was merged: the app could not read this pull request, so it cannot tell whether it touches a high-risk area. ${limit}. Do not call app_merge again before that.` }
            return { allow: false, message: 'The app could not read this pull request from GitHub (gh failed), so it cannot tell whether it touches a high-risk area. Nothing was merged. Wait a moment and call app_merge again; if it keeps failing, tell the user.' }
          }
          if (off()) return { allow: false, message: 'The turn was stopped.' } // PR을 읽는 동안 멈췄다
        }
        // PR 닫기 (prClose.ts): 카드에 보일 PR을 판정 앞에 읽는다. 앱 저장소의 PR만이라 다른 앱을 고치는 대화는 읽을 곳을 주지 않는다. 닫을 수 없으면 카드 없이 까닭을 돌려준다. PR 댓글(prComment.ts)도 같다
        let closing: CloseFacts | undefined, saying: CommentFacts | undefined
        const says = tool === `${MCP}${PR_COMMENT}`
        if ((says || tool === `${MCP}${PR_CLOSE}`) && (c.rid === CENTRAL_RID || app)) {
          try {
            if (says) saying = await commentFacts(c, c.scope.app ? undefined : this.commentPrs, input)
            else closing = await closeFacts(c, c.scope.app ? undefined : this.closePrs, input)
          } catch (e) {
            const reason = e instanceof Error ? e.message : String(e)
            this.push(c, { kind: 'blocked', at: now(), tool: says ? PR_COMMENT : PR_CLOSE, reason, ...(from?.job && { sub: true }), ...(from?.call && { call: from.call }) })
            return { allow: false, message: `Nothing was ${says ? 'posted' : 'closed'}: ${reason}` }
          }
          if (off()) return { allow: false, message: 'The turn was stopped.' }
        }
        ctx.mergeRisk = () => risk; ctx.prClose = () => closing; ctx.prComment = () => saying; ctx.outside = () => !!c.outside?.by
        const v = judge(ctx, tool, input)
        const match = matchOf(tool, input)
        let shown = this.shownCard(c, from?.call) // 다시 붙기 전에 이 호출로 띄운 카드 (명세 162)
        // 그 카드가 보인 것과 지금 묻는 것이 다르면(합칠 PR의 끝 커밋이 바뀜 등) 옛 카드의 답을 쓰지 않는다: 닫고 새 카드로 묻는다
        if (shown && v.kind === 'ask') {
          const was = c.askMeta?.[shown.id]
          if (was?.match !== match || was.key !== v.key) {
            shown.answer = 'deny'; shown.expired = true
            if (was) { const { [shown.id]: _, ...rest } = c.askMeta ?? {}; c.askMeta = rest }
            shown = undefined
          }
        }
        const risky = v.kind === 'ask' && v.key.startsWith(RISK_KEY), closes = v.kind === 'ask' && (v.key.startsWith(PR_CLOSE_KEY) || v.key.startsWith(PR_COMMENT_KEY) || isRepoHooks(tool))
        // 새 카드를 띄우면 앞 카드의 허락은 버린다: 이 카드에서 거절하면 허락이 남지 않는다. 다시 켜기 전의 허락도 이 호출에는 쓰지 않고 버린다 (12/1 독립 검토)
        if (risky) { delete c.riskOk; delete c.noCard }
        if ((risky || closes) && c.preAllowed?.match === match) delete c.preAllowed
        if (shown && v.kind !== 'ask') { shown.answer = v.kind; shown.expired = true; this.runAfterAnswer(c); this.touch(c) } // 새 버전의 판정은 묻지 않는다
        if (v.kind === 'allow') {
          if (risk) { c.riskOk = risk.head; c.noCard = true } if (v.claim) { claim(v.claim, holds(tool)); edited(tool, input, v.claim) } else noteConcept(c, tool, input)
          return { allow: true, ...(v.note && { note: v.note }) }
        }
        if (v.kind === 'deny') {
          this.push(c, { kind: 'blocked', at: now(), tool: tool.replace(MCP, ''), reason: v.reason, ...(from?.job && { sub: true }), ...(from?.call && { call: from.call }) })
          return { allow: false, message: v.message }
        }
        // 허락한 일: 잡기 · 고친 파일. 우회는 돌릴 때마다 대화에 남긴다 (언제 · 어느 대화 · 무슨 명령)
        const ran = (how: 'once' | 'always') => { claim(v.claim, holds(tool)); edited(tool, input, v.claim); if (v.bypass !== undefined) this.push(c, { kind: 'bypass', at: now(), command: v.bypass, how }) }
        // 되돌릴 수 없는 일이면 사용자가 문장을 쳐서 허락한다 (12/9 할 일 31, critical.ts heavyOf): 묻는 판정은 그대로이고 카드에 대상만 붙인다. 옛 「늘」로도 지나가지 않는다
        const weight = weighCard({ tool: tool.replace(MCP, ''), summary: v.summary, does: v.does, plan: v.plan, cmd: typeof input.command === 'string' ? input.command : undefined, unread: v.key.startsWith('unread:') })
        const { heavy } = weight
        // 읽지 못한 곳이 있는 실행도 옛 「늘」로 지나가지 않는다: 문장 대신 한 번 누르는 카드가 되었을 뿐이다 (명세 132)
        // 「늘」이 없는 일(once)도 마찬가지다. 보호 경로만 PR을 합칠 때까지 이어지고, 목록을 읽지 못한 때(untilMerge 없음)는 다시 묻는다 (12/27)
        const keeps = !v.once || !!v.untilMerge
        // 허락한 뒤 에이전트에게 건넬 말은 물을 때의 보호 목록으로 정한다
        const told = protectedNote(ctx, v.key), toldKept = protectedNote(ctx, v.key, true)
        const noteOf = (kept: boolean) => [(kept ? toldKept : told).note, v.note].filter(Boolean).join('\n') // 다른 대화와 겹친 파일이면 그 말도 (명세 134)
        if (!heavy && !weight.unread && keeps && c.alwaysKeys?.some((a) => a.key === v.key)) {
          ran('always')
          // 다시 켠 뒤 답한 허락은 카드가 끝난 자리에서 알리지 못했다: 그 열쇠로 처음 통과하는 호출에, 내용이나 차례가 달라도 한 번 알린다
          const untold = c.alwaysKeys.find((a) => a.key === v.key && a.untold)
          if (untold) { delete untold.untold; this.touch(c) }
          if (v.untilMerge && c.preAllowed?.match === match) delete c.preAllowed
          const note = untold ? noteOf(true) : v.note
          return { allow: true, ...(note && { note }) }
        }
        // 앱이 다시 켜지기 전에 물은 카드에 사용자가 허락한 호출: 글자까지 같은 것 하나만 묻지 않고 (11/28). 판정이 막는 일(deny)은 여기 오지 않는다
        const note = noteOf(false)
        // 고위험 PR의 합치기는 그 커밋의 카드에 한 답만 쓴다: 다시 켜기 전의 허락으로 넘기지 않고 다시 묻는다
        // 보호 경로도 보호 경로 카드에 한 답만 쓴다 (다시 켜는 사이 목록에 든 파일은 다시 묻는다)
        if (c.preAllowed?.match === match && v.plan === undefined && !risky && !closes && (!heavy || c.preAllowed.typed) && (!told.note || c.preAllowed.key === v.key)) {
          delete c.preAllowed
          ran('once'); this.touch(c)
          return { allow: true, ...(note && { note }) }
        }
        const id = shown?.id ?? crypto.randomBytes(6).toString('hex')
        // 다시 켜져도 카드를 남기려고 물을 때의 상태를 적어 둔다 (agentAskRestore.ts)
        const base = shown ? c.askMeta?.[id]?.base : await askBase(p.repo, c.ci).catch(() => undefined)
        if (off()) return { allow: false, message: 'The turn was stopped.' } // 상태를 적는 동안 멈췄다 (차례가 이미 끝났을 수 있다)
        c.askMeta = { ...c.askMeta, [id]: askMetaOf(match, v, input, base) }
        const answer = new Promise<Answer>((resolve) => {
          this.asks.set(id, resolve)
          abort.signal.addEventListener('abort', () => resolve({ answer: 'deny' }), { once: true })
        })
        c.state = 'waiting'
        // 하위 에이전트가 물은 허락: 작업 현황의 그 백그라운드 줄이 「허락 기다림」과 「답하기」를 보인다
        if (from?.job) c.jobs = askOnJob(c.jobs, from.job, id)
        if (shown) this.touch(c)
        else this.push(c, { kind: 'ask', at: now(), id, tool: tool.replace(MCP, ''), summary: v.summary, ...(v.plan !== undefined && { plan: v.plan }), ...(v.does && { does: v.does }), ...(v.once && { once: true }), ...(v.untilMerge && { untilMerge: true as const }), ...(v.critical && { critical: v.critical }), ...unreadShape(v, weight), ...(from?.job && { sub: true }), ...(from?.call && { call: from.call }), ...toldOf(tool, input), ...(heavy && { heavy, ...heavyShown(tool, input, ctx.repo) }) })
        if (v.plan !== undefined) this.replacePlans(c) // 다시 켠 뒤 남은 옛 계획 카드는 이 카드가 대신한다
        const got = await answer
        this.asks.delete(id)
        // 앱이 닫히는 중: 카드를 거절로 닫지 않고 남긴다. 다시 켜진 뒤 같은 카드를 띄우고, 답하면 같은 세션으로 이어 간다
        if (this.closing) return { allow: false, message: 'The app is restarting. Wait for the user.' }
        if (c.askMeta?.[id]) { const { [id]: _, ...rest } = c.askMeta; c.askMeta = Object.keys(rest).length ? rest : undefined }
        const it = c.items.find((x) => x.kind === 'ask' && x.id === id)
        // 버튼 한 번으로 허락한 삭제 카드: 그사이 지울 것이 달라졌으면 하지 않고, 다시 돌려 새 카드로 묻게 한다 (12/25 검토 6)
        const stale = got.answer === 'allow' && it?.kind === 'ask' && !!it.targets?.length && !it.typed && heavyChanged(it.targets, input, ctx.repo)
        const a = stale ? 'deny' : got.answer
        if (it && it.kind === 'ask' && !it.answer) { it.answer = a; if (abort.signal.aborted) it.expired = true }
        if (stale && it?.kind === 'ask') { it.answer = 'deny'; it.note = t('지울 것이 카드를 띄운 뒤 바뀌어 하지 않았습니다', 'What to delete changed after the card was shown, so it did not run') }
        // 계획 카드의 「늘」은 이 차례만 (계획마다 다시 본다)
        // 「늘」: 토글이 있는 일은 그 토글을 켜고(편집은 편집 자동 수락으로), 실행은 프로그램마다, 보호 경로는 파일마다 기억한다. 삭제 · 외부는 「늘」이 없다
        const kept = a === 'always' && v.plan === undefined && keeps && !weight.unread
        if (kept) {
          if (v.turnOn) keepOn(c, [v.turnOn]) // 그 대화에서 사용자가 켠 것 (설정을 좁혀도 낮추지 않는다)
          if (v.turnOn === 'edit') { ctx.mode = 'edit'; c.mode = 'edit' }
          else if (v.turnOn) c.auto = { ...autoOf({ write: c.write, mode: ctx.mode, ...(c.auto && { auto: c.auto }) }), web: autoOf(c).web, [v.turnOn]: true }
          else c.alwaysKeys = [...(c.alwaysKeys ?? []), { key: v.key, label: v.label }]
        }
        this.runAfterAnswer(c)
        if (a !== 'deny') {
          if (v.plan !== undefined) {
            ctx.planOk = true
            c.planOk = true
            // 승인하며 고른 맡기는 정도로 이어 간다 (수동 = 노트도 하나씩 묻기, 고치기 바로)
            if (got.mode) { ctx.mode = got.mode; pickPerm(c, { mode: got.mode }) } // 승인 때 고른 단계는 그 대화에서 직접 고른 것 (설정을 좁혀도 따라가지 않음)
          }
          ran(a === 'always' ? 'always' : 'once')
          // 고위험 PR: 사용자가 허락한 그 끝 커밋만 합친다 (appWorktree.ts merge의 관문이 이 값을 본다). 중앙의 답은 크리티컬이라 여기 오지 않지만 한 번 더 가린다
          if (risky && risk && !(it?.kind === 'ask' && it.by === 'central')) c.riskOk = risk.head
          if (closes && closing && !(it?.kind === 'ask' && it.by === 'central')) allowClose(c, closing) // 카드에 보인 PR과 커밋만 닫는다 (prClose.ts closeNow)
          if (closes && saying && !(it?.kind === 'ask' && it.by === 'central')) allowComment(c, saying) // 카드에 보인 PR과 글만 올린다 (prComment.ts commentNow)
        }
        this.touch(c)
        // 중앙이 대신 답했으면(by = central, 답하기 전에 붙는다) 사용자의 말로 넘기지 않는다 (11/30)
        const who = it?.kind === 'ask' && it.by === 'central' ? 'The central conversation' : 'The user'
        const said = got.note ? ` ${who} said: ${got.note}` : ''
        if (stale) return { allow: false, message: 'The files to delete changed after the user saw the card, so nothing was deleted. Run the same command again so the user sees the new list.' }
        if (a === 'deny' && v.plan !== undefined) return { allow: false, message: `${who} did not approve this plan.${said || ' Ask what to change.'} Revise the plan and call ExitPlanMode again. Change nothing yet.` }
        return a === 'deny' ? { allow: false, message: got.note ? `${who} declined this and said what to do instead: ${got.note}` : `${who} declined this. Do not try it again in another way; continue without it or ask the user.` } : { allow: true, ...(note && { note: noteOf(kept) }) }
      }
      const askQuestions = async (questions: AskQuestion[], input: Record<string, unknown>, from?: { job?: string; call?: string }): Promise<ToolDecision> => {
        const shown = this.shownCard(c, from?.call)
        const id = shown?.id ?? crypto.randomBytes(6).toString('hex')
        const answer = new Promise<Answer>((resolve) => {
          this.asks.set(id, resolve)
          abort.signal.addEventListener('abort', () => resolve({ answer: 'deny' }), { once: true })
        })
        c.state = 'waiting'
        if (from?.job) c.jobs = askOnJob(c.jobs, from.job, id)
        if (shown) this.touch(c)
        else this.push(c, { kind: 'ask', at: now(), id, tool: ASK_TOOL, summary: questions[0]!.question, questions, ...(from?.job && { sub: true }), ...(from?.call && { call: from.call }) })
        const got = await answer
        this.asks.delete(id)
        if (this.closing) return { allow: false, message: 'The app is restarting. Ask again in words after it is back.' }
        const it = c.items.find((x) => x.kind === 'ask' && x.id === id)
        if (it && it.kind === 'ask' && !it.answer) { it.answer = got.answer; if (abort.signal.aborted) it.expired = true }
        this.runAfterAnswer(c); this.touch(c)
        if (got.answer === 'deny' || !got.answers) return { allow: false, message: closedMessage(got.note) }
        return { allow: true, input: { ...input, answers: toolAnswers(questions, got.answers) } }
      }
      const env = { ...(app && appEnv(c.id, (c.agent ?? 'claude-code') === 'claude-code' ? c.worktree : undefined)), ...accountEnv(this.deps.accounts, c) }
      // 받는 지침 (12/4 D1, agentGuide.ts): 다른 앱(profile)을 고치는 대화는 그 앱의 규칙을 따르므로 넣지 않는다. 언어는 설정 › 대화 언어
      const guideOf = (kind: GuideKind, repo?: string) => ({ ...(this.deps.guide && !app?.profile?.id && { guide: this.deps.guide({ kind, agent: c.agent, ...(repo && { repo }) }) }), ...(this.deps.lang && { lang: this.deps.lang() }), ...(c.parent && (kind === 'central' || kind === 'project' || kind === 'library') && this.deps.report && { report: this.deps.report() }) })
      // 중앙이 연 하위 대화는 시작할 때 서버 주소 · 작업 폴더 · 계정을 안다 (11/30 피드백 「하위 대화」)
      const guide = app ? guideOf(c.feedback ? 'feedback' : 'app') : guideOf(c.rid === CENTRAL_RID || c.rid === DEBATE_RID ? 'central' : c.rid === LIBRARY_RID ? 'library' : 'project', p.repo)
      const box = this.deps.keeper
      // 백그라운드 실행기 (명세 162): 모든 에이전트. 스위치를 꺼도 이미 도는 것에는 붙고, 차례를 마치면 닫는다
      const keeper: RunInput['keeper'] = box && (again || box.on()) ? {
        root: box.root, guide: JSON.stringify(guide),
        ...(again && { attach: { id: again.id, from: again.n, ...(again.part && { part: again.part }), jobs: (c.jobs ?? []).filter((j) => j.state === 'running'), ...(again.state && { state: again.state }) } }),
        save: () => this.write(c), ...(again && { waiting: (on: boolean, stuck?: Stuck) => this.joinWait(c, again, on, stuck) }),
        opened: (k, shape, state, from = 0) => {
          attached = true
          delete session.joining
          if (!again) c.keep = { id: k.id, n: from, key: session.key, write: opened.write, mode: opened.mode, at: now(), shape, since, touched: [] }
          session.keeper = {
            leave: () => { session.left = true; if (c.keep) delete c.keep.tries; this.write(c); k.detach(!!box.quits?.()) },
            now: () => ({ since, touched: [...touched], calls: [...running.keys()], state: state(), ...(session.given && { given: session.given }), ...(session.said && { said: session.said }) }),
            ack: (n) => k.ack(n), rest: () => k.restBase(),
          }
          if (!again) { this.write(c); return }
          // 붙기를 기다린 시간은 한도에 세지 않는다: 계산은 시간 한도로 끊지 않는다 (명세 162), 세면 붙자마자 끊긴다
          if (again.waitFrom !== undefined) { since += Date.now() - again.waitFrom; delete again.waitFrom }
          this.joinDone(c)
          setTimeout(() => { if (c.keep === again && !session.left) { delete again.tries; this.write(c) } }, KEEP_STEADY_MS).unref()
          const change = changeOf(again.shape, shape, Date.parse(again.at))
          if (change === 'now') { session.renew = renewIfQuiet; behind = !!k.caught; if (behind) void k.caught!.then(() => { behind = false; renewIfQuiet() }); else renewIfQuiet() } else if (change || !box.on() || k.old) session.stale = true
          limitAgain()
          if (!abort.signal.aborted && !LIVE.has(c.state)) this.idleLater(c, session, session.stale && this.settled(c) ? STALE_MS : undefined)
          if (ready) this.joinDeliver(c, session)
        },
      } : undefined
      const place = c.parent ? { cwd: p.repo, server: this.deps.server?.(), account: accountNameOf(this.deps.accounts, c), shotsPort: env.SHOTS_PORT, computer: os.hostname().replace(/\.local$/i, '') } : undefined
      const input: RunInput = {
        prompt, ...(keeper && { keeper }),
        ...(images?.length && { images }),
        mode,
        model: c.model,
        effort: c.effort,
        // 자동 압축 기준은 대화 종류별 % (12/2): 중앙 대화 · 그 밖의 대화, 모델 창에 곱한다 (agentCompact.ts)
        compactWindow: compactWindowOfChat(this.deps.settings?.().limits, c.rid === CENTRAL_RID, c.items),
        sessionId: c.sessionId,
        cwd: p.repo,
        ...(c.rid !== CENTRAL_RID && c.rid !== DEBATE_RID && { skillsRepo: p.repo }),
        extraDirs: app ? [] : this.deps.extraDirs(), ...(folders && { folders, lent: folders.lent }), ...(net && { net, noAsk: !!c.asked, lastBox: c.box }),
        brief: (app
          ? appBriefFor({ branch: c.branch ?? '', boxed: !!c.worktree && boxedClone(c.worktree) && (c.agent ?? 'claude-code') === 'claude-code', write: c.write, mode, ...(app.profile?.id && { other: app.profile }), feedback: !!c.feedback, agent: c.agent, parent: !!c.parent, place, ...(c.screen && { screen: true }), ...reads, ...guide })
          : briefFor({ rid: c.rid, title: p.title, scope: c.scope, write: c.write, mode, others: others.map((o) => ({ title: o.title, claims: o.claims })), agent: c.agent, parent: !!c.parent, place, boxed: sandboxReady().ready, ...(c.asked && { asked: c.asked.kind }), ...projectTools(p.repo, [...c.items.flatMap((it) => (it.kind === 'user' ? [it.text] : [])), prompt].join('\n')) /* 앞서 한 말도: 이어 열 때 Lean · 파이썬 줄이 빠졌다고 알리지 않게 */, ...reads, ...guide }))
          + (needsTitle(c) ? `\n${TITLE_BRIEF}` : ''), // 첫 줄 제목이면 첫 답 끝에 한 번 짓기 (12/2, agentChatTitle.ts)
        write: c.write,
        ...(app ? { appChat: c.id } : c.rid === CENTRAL_RID && { central: true }), ...(c.rid !== CENTRAL_RID && { chat: c.id }), env,
        // 자동 요약 뒤 과제 · 결정을 다시 붙인다 (12/1 피드백 「하위 대화」). 중앙은 오래 이어 가는 대화라 첫 지시가 과제가 아니어서 뺀다
        ...(c.rid !== CENTRAL_RID && { anchor: () => anchorOf(c.items) }), ...writeRun(c, p.repo, this.deps.dir, canUseTool, !!app),
        onSandbox: (on, up, w, no) => { sandboxed = on; sandboxUp = !!up; wall = w; shut = no; if (net) codexSession(session, net, on, w); if (w && asked && folders) { session.folders = asked; this.wallNotes(c, p.repo, folders) } },
        onBlocked: (program, place) => this.deps.env?.blocked(envOf(c.rid), program, place),
        signal: abort.signal,
        inbox,
        ...(c.sessionId && c.resumeAt && { resumeAt: c.resumeAt }),
        control: (x) => { session.interrupt = x.interrupt; session.unread = x.unread; session.later = x.later; session.stopTask = x.stopTask; ready = true; if (again && attached) this.joinDeliver(c, session) },
      }
      for await (const e of this.runnerFor(c)(input)) {
        if (session.left) break // 앱이 닫힌다: 여기부터는 다시 켜진 앱이 받는다
        session.last = Date.now()
        // 이 사건과 함께 적히게 먼저 옮긴다. 차례 끝은 아래에서 다 기다린 뒤에: 그 전에 꺼지면 다시 받아야 차례가 끝난다
        if (c.keep && e.type !== 'result') { if (e.n !== undefined) { c.keep.n = e.n; delete c.keep.part } else if (COUNTED.has(e.type)) c.keep.part = (c.keep.part ?? 0) + 1 }
        if (e.type === 'session') { this.sessionOpened(c, e, sandboxed && sandboxUp); if (!again && !rested) { rested = true; session.keeper?.rest() } continue } // 연 때의 한 번만: 차례마다 오는 말이라, 뒤에서 도는 계산까지 쉬는 것으로 적힌다
        if (e.type === 'mark') { c.lastMark = e.uuid; continue }
        if (e.type === 'notice') { this.push(c, { kind: 'notice', at: now(), text: e.text.slice(0, MAX_TEXT), ...(e.warn && { warn: true }) }); continue } // 답변도 차례도 아니다: 쉬는 대화를 도는 중으로 바꾸지 않는다
        // 도구 결과: 차례를 새로 열지 않는다 (차례가 끝난 뒤 오는 뒤의 결과도). 끊긴 뒤 다시 켜지면 done이 없는 명령만 「결과 모름」이다
        if (e.type === 'toolDone') { const s = running.get(e.id); if (s) { running.delete(e.id); s.done = true; if (logged.delete(e.id)) { Object.assign(s, boxedResult(e)); trimBoxed(c.items) } this.write(c); session.renew?.() } continue }
        if (e.type === 'delta') { this.drafting(c, e.text); continue }
        if (e.type === 'tasks') { if ((c.tasks ?? 0) !== e.count) { c.tasks = e.count || undefined; this.touch(c); if (session.stale && this.settled(c)) this.idleLater(c, session, STALE_MS); session.renew?.() } continue }
        if (e.type === 'job') { const jobs = applyJob(c.jobs, e.id, e.patch, now()); if (jobs !== c.jobs) { c.jobs = jobs; this.touch(c) } continue }
        if (e.type === 'status') { if (!!c.compacting !== e.compacting) { c.compacting = e.compacting || undefined; this.touch(c) } continue }
        // 끊는 사이 옛 에이전트가 「허락을 받지 못함」으로 차례를 마치는 말: 새로 연 에이전트가 그 일을 다시 묻게 버린다
        if (cutAsk && abort.signal.reason === RENEW) continue
        // 쉬던 에이전트가 스스로 이어 감 (뒤에서 돌던 명령이 끝남 등) 또는 쉬는 동안 받은 지시
        if (!LIVE.has(c.state)) {
          c.state = 'running'; delete c.stoppedBy
          if (!session.given?.length) session.given = [SELF_TURN]
          if (session.idle) { clearTimeout(session.idle); session.idle = undefined }
          turnStart()
          this.touch(c)
        }
        if (e.type === 'compact') {
          c.compacting = undefined
          this.push(c, { kind: 'compact', at: now(), auto: e.auto, before: e.before, ...(e.after !== undefined && { after: e.after }) })
          continue
        }
        if (e.type === 'text') {
          const answer = e.sub ? { text: e.text, sub: true } : splitActions(e.text, this.deps.settings?.().nextActions !== false)
          const text = answer.text.slice(0, MAX_TEXT) || ('questions' in answer && answer.questions ? t('아래 질문에 답해 주세요.', 'Please answer the questions below.') : '')
          if (!e.sub) { this.undraft(c); if (text.trim()) session.said = text }
          if (text.trim()) this.push(c, { kind: 'text', at: now(), ...answer, text })
          continue
        }
        if (e.type === 'think') { if (e.text.trim()) this.push(c, { kind: 'think', at: now(), text: e.text.trim().slice(0, MAX_TEXT) }); continue }
        if (e.type === 'tool') {
          if (e.tool === 'TodoWrite') { this.setTodos(c, todosOf(e.input)); continue }
          if (e.tool === PLAN_TOOL || e.tool === 'EnterPlanMode') continue
          const s = describeStep(ctx, e.tool, e.input)
          const step: Extract<ChatItem, { kind: 'step' }> = { kind: 'step', at: now(), ...s, tool: s.tool.replace(MCP, ''), ...(e.sub && { sub: true }), ...(e.id && { done: false, call: e.id }) }
          if (e.id) running.set(e.id, step)
          // 격리에 든 대화의 명령은 전체 글과 결과를 남긴다 (명세 134)
          if (app && e.id && e.tool === 'Bash' && sandboxed && sandboxUp) { logged.add(e.id); Object.assign(step, boxedCommand(step.summary, str(e.input.command))) } else if (net && !app && sandboxed && sandboxUp) claim(codexEdited(p.repo, e.tool, e.input))
          this.push(c, step)
          continue
        }
        if (e.type === 'result') {
          this.undraft(c)
          delete c.preAllowed // 다시 켠 뒤 허락한 호출은 이어 간 그 차례에서만
          if (limit) clearTimeout(limit)
          limit = undefined
          if (app && c.write !== 'read') await commandEdits(c, app, p.repo, touched)
          // 다음 지시의 되돌릴 자리
          if (app?.snapshot) c.snap = await app.snapshot(p.repo).catch(() => c.snap)
          touched = new Set()
          if (session.left) break
          if (e.n !== undefined && c.keep) { c.keep.n = e.n; delete c.keep.part }
          this.push(c, { kind: 'result', at: now(), ok: e.ok, ...(e.cost !== undefined && { cost: e.cost }), ...(e.spent !== undefined && { spent: e.spent }), ...(e.seconds !== undefined && { seconds: e.seconds }), ...(e.tokens && { tokens: e.tokens }), ...(e.context && { context: e.context }), ...(e.breakdown && { breakdown: e.breakdown }) })
          if (e.breakdown) dropOlderBreakdowns(c.items)
          // 멈춤으로 끊긴 차례: 오류가 아니다. 에이전트는 열어 두어 다음 지시가 맥락을 이어 간다
          if (session.stopping) { session.stopping = false; this.turnEnd(c, session, 'stopped'); continue }
          if (!e.ok && e.error) this.push(c, { kind: 'error', at: now(), text: e.error.slice(0, MAX_TEXT) })
          // 실패한 차례는 에이전트를 닫는다 (이어 하기 · 다음 지시는 새로 열어 같은 세션을 잇는다)
          if (!e.ok) { ended = 'error'; this.close(session); continue }
          this.turnEnd(c, session)
        }
      }
      if (abort.signal.aborted) ended = halted()
    } catch (e) {
      if (abort.signal.aborted || (again && !attached)) ended = halted()
      else {
        ended = 'error'
        const msg = e instanceof Error ? e.message : String(e)
        c.items.push({ kind: 'error', at: now(), text: (apiLimitNotice(msg) ?? msg).slice(0, MAX_TEXT), ...(!(e instanceof WallError) && { crash: true }) }) // 프로세스가 비정상으로 끝남: 중앙이 알린다 (agentCrash.ts)
      }
    } finally {
      if (limit) clearTimeout(limit)
      if (session.left || (again && !attached && abort.signal.reason === CLOSING)) {
        this.close(session); this.aborts.delete(c.id); this.sessions.delete(c.id)
        return // 대화는 도는 그대로 파일에 남는다
      }
      if (again && !attached) {
        this.joinLine(c, false)
        dropKeeper(this.deps.keeper!.root, again.id)
        // 붙기 전에 멈췄으면(사용자 · 중앙) 아래에서 여느 멈춤처럼 마친다: 저절로 이어 가지 않게
        if (!abort.signal.aborted || abort.signal.reason === RENEW) { this.reopen(c, session); return }
        delete c.joinFrom
        if (again.state?.stamped) session.unread ??= () => again.state!.sent.map((x) => x.turn).filter((x) => x.prompt)
      }
      if (abort.signal.reason === RENEW && LIVE.has(c.state) && c.state !== 'queued') { this.orderly.add(c.id); this.reopen(c, session); return }
      delete c.keep
      if (overtime) c.items.push({ kind: 'error', at: now(), text: t(`한 차례 한도 ${minutes}분을 넘어 멈췄습니다. 이어서 지시하면 다시 시작합니다`, `Stopped after the ${minutes}-minute limit. Send a message to continue`) })
      this.aborts.delete(c.id)
      this.close(session)
      if (this.sessions.get(c.id) === session) this.sessions.delete(c.id)
      // 앱이 닫히며 끊은 차례는 다시 켜질 때 이어 가므로 두고, 그 밖에는 읽은 기록 글을 마무리한다 (잘 끝난 차례는 turnEnd가 이미 했다)
      if (abort.signal.reason !== CLOSING || session.stopping) this.settleOrigin(c, session, ended)
      // 에이전트가 읽지 못하고 닫힌 지시(실행기가 가져갔지만 읽지 않은 것 · inbox에 남은 것)는 다음에 연 에이전트가 먼저 읽는다
      const left = [...(session.unread?.() ?? []), ...inbox.drain()]
      if (left.length) {
        c.pending = [...left, ...(c.pending ?? [])]
        // 화면에는 「다음에 보냄」으로 (마지막에 보낸 것들이다)
        let n = left.length
        for (let i = c.items.length - 1; i >= 0 && n > 0; i--) {
          const it = c.items[i]!
          if (it.kind === 'user' && !it.queued) { it.queued = true; n-- }
        }
      }
      delete c.live
      delete c.tasks
      delete c.compacting
      c.jobs = endJobs(c.jobs, now()) // 에이전트 프로세스와 함께 백그라운드 일도 끝났다
      this.undraft(c)
      // 앱이 닫히는 중이면 답 없는 카드를 남긴다 (다시 켜진 뒤 keepAsks가 띄운다). 아니면 닫고 적어 둔 것도 지운다.
      // 시안 카드는 남긴다 (11/30): 사용자가 나중에 답하면 그 답이 새 말로 간다 (agentMockupAsk.ts). 사용자가 멈춘 카드는 이미 닫혔다.
      // 다시 켠 뒤 남은 계획 카드도 남긴다 (11/30 keptPlan): 이 차례가 그 카드와 상관없는 말(중앙의 「이어서」 등)로 열렸어도 사용자가 답한다
      if (!this.closing) {
        const plans = new Set<string>()
        for (const it of c.items) if (it.kind === 'ask' && !it.answer && !it.mockup) {
          if (keptPlan(c.items, it)) { plans.add(it.id); continue }
          it.answer = 'deny'; it.expired = true; this.asks.delete(it.id)
        }
        const kept = Object.entries(c.askMeta ?? {}).filter(([id, m]) => m.mockup || plans.has(id))
        if (kept.length) c.askMeta = Object.fromEntries(kept)
        else delete c.askMeta
      }
      delete c.preAllowed // 다시 켠 뒤 허락한 호출은 이어 간 그 차례에서만 (result 없이 끝나도)
      const was: string = c.state // 사용자가 멈춘 대화는 닫힌 뒤에 깨우지 않는다
      this.end(c, session, abort.signal, ended)
      if (was !== 'stopped' && ended === 'idle') this.afterClose(c, session)
    }
  }

  /** 에이전트를 잃었거나 닫은 도는 대화를 앱이 다시 켜졌을 때처럼 같은 세션으로 새로 연다. 읽히지 않은 지시는 「다음에 보냄」으로 */
  private reopen(c: Stored, session: Session): void {
    const left = [...(session.unread?.() ?? (c.keep?.state?.stamped ? c.keep.state.sent.map((x) => x.turn) : [])), ...session.inbox.drain()].filter((x) => x.prompt)
    this.close(session)
    this.aborts.delete(c.id); this.sessions.delete(c.id)
    this.undraft(c)
    if (left.length) c.pending = [...left, ...(c.pending ?? [])]
    this.settleRestarted(c)
    this.touch(c)
    // 쉬던 대화: 저절로 이어 갈 차례는 없지만, 붙기를 기다리며 보낸 말은 새로 연 에이전트가 읽는다
    if (c.state === 'idle' && c.pending?.length && !c.archived && !this.closing) { this.finish(c, 'idle'); return }
    if (this.resumed) this.resumeCut() // 앱이 막 켜졌으면 곧 올 resumeRestarted가 앞일(넘기던 대화 되돌리기 등)을 마친 뒤 함께 이어 간다
  }
  /** 이 호출로 띄워 아직 답하지 않은 카드: 앱이 다시 켜진 뒤 같은 물음이 다시 오면 새로 띄우지 않고 그 카드에 잇는다 */
  private shownCard(c: Stored, call: string | undefined): Extract<ChatItem, { kind: 'ask' }> | undefined {
    return call ? c.items.find((it): it is Extract<ChatItem, { kind: 'ask' }> => it.kind === 'ask' && it.call === call && !it.answer) : undefined
  }
}
