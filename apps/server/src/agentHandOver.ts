/**
 * 다른 에이전트로 넘기기 (명세 137 PR 1, C13). 지금은 꺼져 있다: Codex의 격리를 확인하기 전에는 Claude 계정끼리만 넘긴다 (nextAccounts.ts o.codex). 앞서 넘긴 일은 Claude로 돌아온다. 언제 어느 계정으로 가는지는 agentNextChats.ts가 정하고, 여기서는 Claude와 Codex 사이에서 일을 옮긴다.
 * - 대화는 옮길 수 없어 새 대화가 잇는다. 앞에 이 일을 하던 그 에이전트의 대화가 있으면 그 대화로 돌아간다.
 * - 일(작업 폴더 · 브랜치 · PR · 명세나 피드백 · 작업 설명 · 확인 예약)은 늘 한 대화만 갖는다. 넘긴 대화는 놓고, 앱의 말도 다른 대화의 말도 받지 않는다.
 *   사용자가 넘긴 대화에 직접 말하면 일을 되찾는다. 이은 대화가 일하는 중이면 거절한다. 여러 번 넘겼으면 앞 대화들의 handedTo는 모두 지금 주인을 가리키고,
 *   낡은 것이 남아도 작업 폴더의 주인을 찾아 판단한다 (workOwner).
 * - 맡긴 일(entrusted)만 넘긴다. 권한은 앞 대화와 그 에이전트의 설정 가운데 좁은 쪽이고(앞 대화로 돌아갈 때는 그 대화의 권한까지 셋 가운데), 「늘 허락」과 고위험 PR의 허락은 옮기지 않는다.
 *   Codex는 자기 샌드박스(작업 폴더 쓰기)로 돌아, 폴더 안의 고치기와 명령은 앱의 판정을 거치지 않는다. 앱에 오는 것은 Codex가 스스로 묻는 것뿐이다 (agentKinds.ts).
 *   그래서 앞 대화와 Codex의 상한이 둘 다 「편집 자동」 이상일 때만 Codex로 넘긴다: 「묻기」를 넘기면 실제 권한이 넓어진다. 넘기지 못하는 이유는 이어 가기 줄에 보인다 (waitNote).
 * - 이은 대화의 앱이 연 차례가 한도 · 로그인이 아닌 오류로 멈추면 앞 에이전트에게 돌려준다 (giveBack). 진척 없이 되풀이한 수에 센다.
 * - 격리 안에서 쓴 적이 있는 작업 폴더(boxed)는 격리가 없는 Codex에 넘기지 않는다: 격리 안에서 쓴 파일이 밖에서 돌게 된다 (agentChatsRun.ts review의 Gemini와 같은 까닭). 격리를 끈 뒤에도 같다. 그때는 한도가 풀리기를 기다린다.
 * - Codex로 이은 대화는 카드에 답할 사람을 기다리지 않는다: 허락이 필요한 일은 거절로 닫고 적어 두었다가(left) Claude의 한도가 풀리면 Claude가 잇는다. 판정은 그대로다.
 * - Gemini는 넣지 않는다: 앱의 Gemini는 API 키로 돌고, 쓴 양을 읽는 길이 없다 (명세 137의 고침 줄).
 */
import fs from 'node:fs'
import path from 'node:path'
import { andAuto, autoOf, convKindOf, type ChatAutoValues } from '@rw/core'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem, type ChatMode } from '@rw/core/contract/agentChats'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { codexFolderPaid } from './agentAccounts.js'
import { wordsOf } from './agentAnchor.js'
import { LIVE, now, rowOf, wireOf, type SendBody, type Session, type Stored } from './agentChatsBase.js'
import { lineOf, pendingWait, putAlarm } from './agentJobs.js'
import { AGENT_NAME } from './agentKinds.js'
import { NextChats } from './agentNextChats.js'
import { promptOf } from './agentPrompts.js'
import type { AgentRunner, ToolDecision } from './agentRun.js'
import { startOf } from './agentStartTrust.js'
import { lowerMode } from './agentTrustNarrow.js'
import { specHeld } from './agentWork.js'
import { boxedClone } from './appBox.js'
import type { AppWork } from './appWorktree.js'
import { GO_FRESH_MS } from './agentLimits.js'
import { moveAccount } from './claudeAccounts.js'
import { t } from './i18n.js'
import { keyOfAccount, type AccountKey, type NextKind } from './nextAccounts.js'
import { endProtected } from './protectedList.js'
import { passMakers } from './reviewerModel.js'
import { WorkbenchError } from './workbench.js'

type HandAgent = 'claude-code' | 'codex'
const AGENT: Record<NextKind, HandAgent> = { claude: 'claude-code', codex: 'codex' }

/** 대화 파일에 두는 것 (agentChatsStored.ts Stored에 더함) */
export interface HandFields {
  /** 일을 넘겨받은 대화. 이 칸이 있으면 이 대화는 일을 갖지 않는다. folder = 넘긴 작업 폴더의 이름 */
  handedTo?: { id: string; agent: HandAgent; at: string; folder?: string }
  /** 일을 넘긴 대화 */
  handedFrom?: string
  /** 넘기는 중: 일은 옮겼고 첫 말은 아직 보내지 않았다 (이때 꺼지면 다시 켤 때 되돌리고 새로 넘긴다). from = 넘긴 대화의 handedFrom */
  handing?: { from?: string }
  /** 작업 폴더를 격리 안에서 쓴 적이 있다 (일과 함께 옮긴다) */
  boxed?: true
  /** 작업 폴더의 이름이 대화 id와 다르면 그 이름 (처음 맡은 대화의 id) */
  folder?: string
  /** 허락 카드에서 기다리지 않고 남긴다 */
  leaveCards?: true
  /** 남긴 일 (카드의 한 줄) */
  left?: string[]
  /** 이은 차례가 한도가 아닌 오류로 멈췄다: 앞 에이전트에게만 돌려준다 (agentNextChats.ts planWait) */
  giveBack?: true
  /** 넘겨받은 내용 (story). 첫 차례가 끝나기 전에 꺼지거나 멈추면 이어 가는 말에 다시 붙인다: 세션이 없을 수 있다 */
  handedStory?: string
  /** 앞 대화에서 사용자가 한 말의 원문: 맥락을 요약한 뒤와 다시 넘길 때 쓴다 */
  brought?: string
}

/** 작업 폴더 안의 고치기를 묻지 않는 권한 */
const AUTO_MODES: ReadonlySet<ChatMode> = new Set(['edit', 'auto'])
/** 일과 함께 옮기는 칸 */
const WORK = ['worktree', 'branch', 'pr', 'ci', 'ciSince', 'ciFailed', 'ciPassed', 'ciSeen', 'ciRetries', 'clashTold', 'merged', 'shipped', 'feedback', 'bundle', 'handed', 'taken', 'entrust', 'diffSeen', 'branchFiles', 'snap', 'work', 'stuck', 'boxed'] as const
const LEFT_MAX = 20
const FILES_MAX = 60
const LAST_MAX = 4000
/** 남긴 카드의 답을 실행기로 가는 길에서 알아보는 표시 (runnerFor가 에이전트에게 줄 말로 바꾼다) */
const LEFT_MARK = '[left-for-claude]'
const LEFT_SAID = 'This step needs the user\'s approval, and nobody answers now. The app left it for Claude, which continues this work when its usage limit resets. Nothing was run and nothing was refused. Do not try it in another way: go on with the rest and name this step under what is left.'

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)} …(cut)` : s)
const part = (head: string, body: string | undefined) => (body ? [`## ${head}\n${body}`] : [])
const list = (xs: readonly string[]) => xs.map((x) => `- ${x}`).join('\n')
const agentOf = (c: Stored): HandAgent => (c.agent === 'codex' ? 'codex' : 'claude-code')
/** 대화가 가진 작업 폴더의 이름 */
const folderOf = (c: Stored): string | undefined => c.folder ?? (c.worktree && path.basename(c.worktree))

export abstract class HandChats extends NextChats {
  protected override workOf(c: Pick<Stored, 'scope'> & { folder?: string }): AppWork | undefined {
    const w = super.workOf(c), folder = c.folder
    return w && folder ? { ...w, prepare: () => w.prepare(folder) } : w
  }

  /** 넘긴 대화의 새 권한: 축마다 앞 대화와 그 에이전트의 설정 가운데 좁은 쪽 */
  private permsFor(c: Stored, agent: HandAgent): { write: 'read' | 'notes'; mode: ChatMode; auto: ChatAutoValues } {
    const st = startOf({ rid: c.rid, text: '', agent }, convKindOf(c), this.deps.settings?.())
    const write = c.write === 'read' || st.write === 'read' ? 'read' : 'notes', own = st.mode === 'plan' && agent === 'codex' ? 'ask' : st.mode ?? 'edit'
    return { write, mode: lowerMode(c.mode, own), auto: andAuto(autoOf(c), autoOf({ write, mode: own, ...(st.auto && { auto: st.auto }) })) }
  }
  private canHand(c: Stored, kind: NextKind): boolean {
    if (!this.entrusted(c) || c.rid !== APP_RID || c.scope.app || !c.worktree || !c.branch || c.merged || c.mode === 'plan') return false
    if (kind === 'codex' && (!this.deps.others?.codex || c.boxed || boxedClone(c.worktree) || codexFolderPaid(c.worktree))) return false
    if (kind === 'claude' && !c.handedFrom && !this.next_.codex) return false
    const p = this.permsFor(c, AGENT[kind])
    return p.write !== 'read' && p.mode !== 'plan' && !(kind === 'codex' && this.narrow(c))
  }
  /** 권한이 좁아 Codex로 넘기지 않는 이유 */
  private narrow(c: Stored): string | undefined {
    if (AUTO_MODES.has(this.permsFor(c, 'codex').mode)) return undefined
    return AUTO_MODES.has(c.mode) ? t('설정의 「격리가 없는 대화의 권한」이 「편집 자동」보다 좁아 Codex로 넘기지 않음', 'not handed to Codex: "Permission without isolation" in Settings is narrower than "Auto edit"')
      : t('이 대화의 권한이 「편집 자동」보다 좁아 Codex로 넘기지 않음', 'not handed to Codex: this conversation\'s permission is narrower than "Auto edit"')
  }
  /** 남긴 일의 수, 또는 목록에 있는 다른 에이전트로 넘기지 못하는 이유 */
  protected override waitNote(c: Stored): string | undefined {
    if (c.leaveCards && c.left?.length) return t(`허락이 필요한 일 ${c.left.length}개를 남김`, `Left ${c.left.length} step${c.left.length > 1 ? 's' : ''} that need approval`)
    const cur = this.accountKey(c), others = this.next_.list().filter((a) => a.kind !== cur?.kind)
    if (!cur || !others.length || !this.entrusted(c)) return undefined
    if (cur.kind === 'claude' && this.narrow(c)) return this.narrow(c)
    const whys = others.map((a) => this.next_.why(a, GO_FRESH_MS)), name = AGENT_NAME[AGENT[others[0]!.kind]]
    return whys.every(Boolean) ? t(`${name}로 넘기지 않음: ${whys[0]}`, `not handed to ${name}: ${whys[0]}`) : undefined
  }

  protected override around(c: Stored): AccountKey[] {
    const before = c.handedFrom ? this.chats.get(c.handedFrom) : undefined, home = before && this.accountKey(before)
    return [...super.around(c), ...(home ? [home] : [])]
  }
  /** 같은 에이전트의 계정에 다른 에이전트의 계정을 사용자가 정한 차례대로 더한다. 앞 대화의 계정은 목록에 없어도 맨 뒤에 (돌아갈 곳). 남긴 일이 있거나 이은 차례가 오류로 멈췄으면 돌아갈 계정만 */
  protected override candidates(c: Stored): (AccountKey & { upTo: number })[] {
    const own = super.candidates(c), cur = this.accountKey(c)
    if (!cur || c.rid === CENTRAL_RID) return own // 중앙은 정한 계정이 먼저다 (agentNextChats.ts)
    const kind: NextKind = cur.kind === 'claude' ? 'codex' : 'claude', leaving = !!c.giveBack || !!c.leaveCards && !!c.left?.length
    const listed = this.next_.list(), at = (a: AccountKey) => { const i = listed.findIndex((x) => keyOfAccount(x) === keyOfAccount(a)); return i < 0 ? listed.length : i }
    const before = c.handedFrom ? this.chats.get(c.handedFrom) : undefined, home = before && this.accountKey(before)
    const more = !this.canHand(c, kind) ? [] : [...listed.filter((a) => a.kind === kind), ...(home?.kind === kind && at(home) === listed.length ? [{ ...home, upTo: this.upToOf(c, home) }] : [])].filter((a) => !this.next_.why(a, GO_FRESH_MS))
    const now = own.filter((a) => keyOfAccount(a) === keyOfAccount(cur))
    return leaving ? more : [...now, ...[...own.filter((a) => !now.includes(a)), ...more].sort((a, b) => at(a) - at(b))]
  }

  /** 다른 에이전트로 가려면 이 대화의 에이전트가 닫혀 있어야 한다. 열려 있으면 닫고, 닫히면 finish가 다시 온다 */
  protected override ready(c: Stored, to: AccountKey): boolean {
    if (to.kind === this.accountKey(c)?.kind) return true
    const s = this.sessions.get(c.id)
    if (!s) return true
    if (this.settled(c)) this.close(s)
    return false
  }
  protected override goOn(c: Stored, to: AccountKey): string { return to.kind === this.accountKey(c)?.kind ? super.goOn(c, to) : this.handOver(c, to) }

  /** 대화를 지금 모습으로 되돌리는 것 (넘기다 실패하면) */
  private undoOf(c: Stored): () => void {
    const was = { ...c, items: [...c.items] }
    return () => { for (const k of Object.keys(c)) Reflect.deleteProperty(c, k); Object.assign(c, was) }
  }

  /** id에게 일을 넘겼다고 적힌 앞 대화들. 나중에 넘긴 것부터 */
  private gaveTo(id: string): Stored[] { return [...this.chats.values()].filter((x) => x.handedTo?.id === id).sort((a, b) => b.handedTo!.at.localeCompare(a.handedTo!.at)) }
  /** id를 가리키던 앞 대화들이 새 주인을 가리키게 한다 */
  private repoint(id: string, to: Stored): void {
    for (const x of this.gaveTo(id)) if (x !== to) { x.handedTo = { ...x.handedTo!, id: to.id, agent: agentOf(to) }; this.write(x) }
  }
  /** 넘긴 대화의 일을 지금 가진 대화: 그 작업 폴더를 가진 대화, 없으면 handedTo를 끝까지 따라간 대화 */
  private workOwner(c: Stored): Stored | undefined {
    if (c.worktree) return undefined
    const name = c.handedTo?.folder, holder = name && [...this.chats.values()].find((x) => x !== c && !!x.worktree && !x.scope.app && x.rid === c.rid && folderOf(x) === name)
    if (holder) return holder
    const seen = new Set([c.id])
    let o = c.handedTo && this.chats.get(c.handedTo.id)
    while (o?.handedTo && !seen.has(o.id)) { seen.add(o.id); o = this.chats.get(o.handedTo.id) }
    return o && !seen.has(o.id) ? o : undefined
  }

  /** 일을 from에서 to로 옮긴다. 두 대화의 저장은 부르는 쪽이 한다 */
  private pass(from: Stored, to: Stored): void {
    const a: Partial<Stored> = from, b: Partial<Stored> = to
    const move = <K extends (typeof WORK)[number]>(k: K) => { if (a[k] === undefined) delete b[k]; else b[k] = a[k]; delete a[k] }
    const folder = folderOf(from)
    for (const k of WORK) move(k)
    delete from.folder
    if (folder && folder !== to.id) to.folder = folder; else delete to.folder
    passMakers(from, to)
    for (const c of [from, to]) { delete c.riskOk; delete c.noCard; delete c.closeOk; delete c.commentOk; endProtected(c) } // 사용자의 허락은 그 대화의 그 카드에만
    to.changed = [...new Set([...to.changed, ...from.changed])]
    const alarm = from.jobs?.find((j) => j.alarm && j.state === 'running')
    if (alarm) { from.jobs = from.jobs!.filter((j) => j !== alarm); to.jobs = putAlarm(to.jobs, alarm) }
    to.handedFrom = from.id; delete to.handedTo
    // 답하지 않은 폴더 · 사이트 카드와 계정 카드는 닫는다: 이은 대화가 필요하면 다시 청한다
    from.items = from.items.map((it) => (it.kind === 'env' || it.kind === 'account' || it.kind === 'propose') && !it.answer ? { ...it, answer: 'withdrawn', answeredAt: now() } : it)
    if (from.refused) to.refused = [...(to.refused ?? []), ...from.refused] // 거절한 폴더 · 사이트를 이은 대화가 다시 청하지 않게 (agentEnvAsk.ts)
    this.repoint(from.id, to)
    from.handedTo = { id: to.id, agent: agentOf(to), at: now(), ...(folder && { folder }) }; delete from.handedFrom
    for (const c of [from, to]) { delete c.leaveCards; delete c.left; delete c.wrap; delete c.giveBack; delete c.handedStory }
    from.items.push({ kind: 'talk', at: now(), id: `hand-${Date.now().toString(36)}-${from.items.length}`, to: { id: to.id, title: to.title }, what: 'open', text: to.title })
  }

  /** 일을 이을 새 대화. 말은 아직 보내지 않는다 */
  private heir(c: Stored, agent: HandAgent, account: string): Stored {
    const p = this.permsFor(c, agent)
    const made = super.create({ rid: c.rid, text: c.title, title: c.title, agent, write: p.write, mode: p.mode, auto: p.auto, scope: { ...c.scope } },
      { hold: true, openedBy: c.openedBy ?? null, ...(c.parent && { parent: c.parent }), ...(c.urgent && { urgent: true }), ...(c.feedback && { feedback: c.feedback }), ...(c.bundle && { bundle: c.bundle }) })
    const r = this.must(made.id)
    if (c.titleBy) r.titleBy = c.titleBy; else delete r.titleBy
    if (c.modeBy) r.modeBy = c.modeBy // 설정이 좁아지면 앞 대화처럼 따라 좁아진다
    if ((r.account ?? DEFAULT_ACCOUNT) !== account) moveAccount(r, account, this.deps.accounts, account) // 사용자가 고른 것이 아니다: 종류의 계정을 바꾸면 따라간다
    return r
  }

  private handOver(c: Stored, to: AccountKey): string {
    this.fitTrust(c)
    const agent = AGENT[to.kind], before = c.handedFrom ? this.chats.get(c.handedFrom) : undefined
    const back = before?.agent === agent && before.handedTo?.id === c.id && !before.archived && this.settled(before) ? this.must(before.id) : undefined
    const olds = this.gaveTo(c.id).filter((x) => x !== back), undo = [c, ...(back ? [back] : []), ...olds].map((x) => this.undoOf(x)), r = back ?? this.heir(c, agent, to.id)
    try {
      if (back && (back.account ?? DEFAULT_ACCOUNT) !== to.id) moveAccount(back, to.id, this.deps.accounts)
      if (back) {
        // 이은 대화에서 사용자가 권한을 낮췄을 수 있다: 돌아갈 때도 좁은 쪽. 「늘 허락」은 이은 대화에 없으므로 함께 지운다
        const p = this.permsFor(c, agent), auto = andAuto(autoOf(back), p.auto)
        if (p.write === 'read') back.write = 'read'
        back.mode = lowerMode(back.mode, p.mode); back.auto = auto; delete back.alwaysKeys; delete back.own
      }
      const own = wordsOf(c.items), words = back ? own : [c.brought, own].filter(Boolean).join('\n\n')
      const prompt = this.story(c, agent, words, !!back), images = c.pending?.flatMap((p) => p.images ?? []) ?? [], left = !!c.left?.length, broke = !!c.giveBack, name = AGENT_NAME[AGENT[this.accountKey(c)!.kind]]
      const from = c.handedFrom
      this.pass(c, r)
      if (words) r.brought = words; else delete r.brought
      r.handedStory = prompt
      if (agent === 'codex') r.leaveCards = true
      // 적는 차례: 받는 대화 → 넘긴 대화 → 첫 말. 사이에 꺼지면 handing을 보고 되돌린다 (resumeRestarted)
      r.handing = { ...(from && { from }) }
      // 둘 다 저장되어야 넘긴 것이다: 하나만 저장된 채 꺼지면 일을 가진 대화가 없거나 둘이 된다
      this.write(r, true)
      delete c.pending
      c.items = c.items.map((it) => { if (it.kind !== 'user' || !it.queued) return it; const { queued: _, ...rest } = it; return rest })
      c.state = 'idle'
      this.closeWait(c, 'done')
      this.write(c, true); this.touch(c)
      delete r.handing
      const text = broke ? t(`${name}가 오류로 멈춰 이 일을 돌려줬습니다. 같은 작업 폴더에서 이어서 해 주세요.`, `${name} stopped with an error and handed this back. Please continue in the same work folder.`)
        : left ? t(`${name}가 허락이 필요한 일을 남겼습니다. 같은 작업 폴더에서 이어서 해 주세요.`, `${name} left steps that need approval. Please continue in the same work folder.`)
        : t(`${name}가 사용량 한도에 닿아 이 일을 넘겼습니다. 같은 작업 폴더에서 이어서 해 주세요.`, `${name} reached its usage limit and handed this over. Please continue in the same work folder.`)
      super.send(r.id, { text, app: true, ...(images.length && { images }) }, prompt)
      this.markApp(r)
      if (c.originAsks) { this.settleOrigin(c, undefined, 'lost'); this.write(c) } // 이 대화가 읽지 못한 기록 글: 이은 대화의 답은 어느 글의 답인지 가릴 수 없다
      return r.id
    } catch (e) {
      for (const f of undo) f()
      for (const x of olds) this.write(x)
      if (back) this.write(back)
      else { this.chats.delete(r.id); fs.rmSync(this.fileOf(r.id), { force: true }); this.deps.notify(rowOf(r)) } // 화면의 목록에서도 사라지게
      this.touch(c)
      throw e
    }
  }

  /** 이을 에이전트에게 주는 글: 어디서 · 무엇을 · 어디까지 (에이전트가 읽는다) */
  private story(c: Stored, agent: HandAgent, words: string | undefined, back: boolean): string {
    const from = AGENT_NAME[AGENT[this.accountKey(c)!.kind]], spec = specHeld(c), pr = c.pr && `pull request #${c.pr.number}`
    const last = [...c.items].reverse().find((it) => it.kind === 'text' && !it.sub), unread = c.pending?.map((p) => clip(p.prompt, LAST_MAX)) ?? []
    return [
      `[Automatic message from the app, not from the user.] ${from} worked on this and${c.giveBack ? ' stopped with an error' : c.left?.length ? ' stopped because some steps need approval' : ' stopped at its usage limit'}. You continue the same work in the same folder, on branch ${c.branch}${pr ? ` and its ${pr}` : ''}. The other conversation has let go of it and will not touch it.${back ? ' You worked on this earlier in this conversation; the files have changed since.' : ''}`,
      `Before you change anything, run \`git status\`, \`git diff\` and \`git log origin/main..HEAD\`${pr ? `, and read ${pr}` : ''}. Uncommitted edits are half-finished work of ${from}: keep them and finish them. Do not start over and do not open another pull request.${this.cutOf(c)}`,
      ...(spec ? [`The spec is ${spec}. Read it first.`] : []), ...(c.feedback ? [`The feedback item is ${[c.feedback, ...(c.bundle ?? [])].filter((x, i, all) => all.indexOf(x) === i).join(', ')}.`] : []),
      ...part('What was asked (original words)', words),
      ...part(`Last words of ${from}`, last?.kind === 'text' ? clip(last.text.trim(), LAST_MAX) : undefined),
      ...part(`To-do list of ${from}`, list(c.todos.map((x) => `[${x.state}] ${x.text}`))),
      ...part('Files changed so far', list([...c.changed.slice(-FILES_MAX), ...(c.changed.length > FILES_MAX ? [`(${c.changed.length - FILES_MAX} older ones left out)`] : [])])),
      ...part(`Steps ${from} left because they need approval`, c.left?.length ? `${list(c.left)}\nDo the ones that are still needed. Your own permission rules decide about them.` : undefined),
      ...part('Messages not read yet', unread.join('\n\n')),
      ...(agent === 'codex' ? ['Nobody answers permission cards while you work. A step that needs approval is left for Claude: do not look for another way to do it, go on with the rest.'] : []),
      'When you finish or cannot go on, submit with app_submit and end your turn, in the user\'s language, with what is done, what is left and the next step.',
    ].join('\n\n')
  }

  /** 넘긴 대화에 온 말: 사용자가 직접 한 말이면 일을 되찾고, 그 밖의 말은 받지 않는다 (같은 일을 두 대화가 하지 않게) */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.must(id)
    if (!c.handedTo || (prompt === undefined && m.text.trim() === '/usage')) {
      const again = prompt === undefined && c.handedStory && !LIVE.has(c.state) && !m.text.startsWith('/') ? `${promptOf(m.text, m.attach, { files: true })}\n\n${c.handedStory}` : prompt
      const out = super.send(id, m, again)
      if (!m.typed || !c.leaveCards && !c.giveBack) return out
      delete c.giveBack; delete c.leaveCards; delete c.left // 사용자가 곁에 있다: 이제 카드로 묻는다
      this.touch(c)
      return wireOf(c)
    }
    const o = this.workOwner(c)
    if (!o) { delete c.handedTo; return super.send(id, m, prompt) }
    const who = AGENT_NAME[agentOf(o)]
    if (!m.typed || !this.settled(o)) throw new WorkbenchError(409, t(`이 일은 ${who} 대화 「${o.title}」가 이어서 하고 있습니다. 그 대화에 말하거나, 그 대화가 멈춘 뒤 다시 보내세요`, `The ${who} conversation "${o.title}" continues this work. Talk to that one, or send again after it stops`))
    const olds = this.gaveTo(o.id).filter((x) => x !== c), undo = [c, o, ...olds].map((x) => this.undoOf(x)), said = wordsOf(o.items)
    try {
      const s = this.sessions.get(o.id)
      if (s) this.close(s)
      this.closeWait(o, 'stopped')
      this.pass(o, c)
      if (said) c.brought = said
      this.write(c, true); this.write(o, true); this.touch(o)
      const note = `[From the app: ${who} continued this work in the same folder and has now handed it back to you. Files changed since your last turn. Run \`git status\` and \`git log origin/main..HEAD\` before you change anything.]${said ? `\n\nWhat the user said to ${who} meanwhile:\n${said}` : ''}`
      return super.send(id, m, `${note}\n\n[The user writes:]\n${prompt ?? promptOf(m.text, m.attach, { files: true })}`)
    } catch (e) { for (const f of undo) f(); for (const x of [c, ...olds]) this.write(x); this.touch(o); throw e }
  }

  /** 넘겨받은 첫 차례가 끝나기 전에 멈췄으면 넘겨받은 내용(브랜치 · PR · 지시)을 다시 붙인다 */
  protected override againPrompt(c: Stored, text: string, cut: string): string { return [super.againPrompt(c, text, cut), c.handedStory].filter(Boolean).join('\n\n') }

  /** 이은 대화를 지우면 일은 앞 대화로 돌아간다: 작업 폴더를 함께 버리지 않게 */
  override remove(id: string): void {
    const c = this.must(id), olds = this.gaveTo(id), from = olds.find((x) => x.id === c.handedFrom) ?? olds[0]
    if (from && this.workOwner(from) === c && !LIVE.has(c.state)) {
      this.pass(c, from)
      const before = this.gaveTo(from.id).find((x) => x !== c)
      if (before) from.handedFrom = before.id; else delete from.handedFrom
      this.touch(from)
    }
    super.remove(id)
  }

  /** 카드에 답할 사람을 기다리지 않는 대화: 카드를 거절로 닫아 남기고 이어서 일하게 한다. 시안 카드는 그대로 둔다 */
  protected override push(c: Stored, it: ChatItem): void {
    if (it.kind !== 'ask' || !c.leaveCards || it.mockup || it.answer) return super.push(c, it)
    it.answer = 'deny'; it.expired = true; it.left = true
    c.state = 'running'
    c.left = [...(c.left ?? []), `${it.tool}: ${lineOf(it.summary) ?? ''}`].slice(-LEFT_MAX)
    super.push(c, it)
    this.asks.get(it.id)?.({ answer: 'deny', note: LEFT_MARK })
  }

  /** 넘겨받은 대화의 실행기: 남긴 카드를 「사용자가 거절함」으로 전하지 않고, 맥락을 요약한 뒤에 앞 대화의 지시도 붙인다 */
  protected override runnerFor(c: Stored): AgentRunner {
    const run = super.runnerFor(c)
    return (input) => {
      this.markBoxed(c)
      return !c.handedFrom ? run(input) : run({
        ...input,
        ...(input.anchor && { anchor: () => [c.brought, input.anchor?.()].filter(Boolean).join('\n\n') || undefined }),
        canUseTool: async (...a): Promise<ToolDecision> => { const d = await input.canUseTool(...a); return !d.allow && d.message.includes(LEFT_MARK) ? { allow: false, message: LEFT_SAID } : d },
      })
    }
  }
  /** 작업 폴더가 격리에 들어 있으면 적어 둔다: 격리를 꺼도 Codex로 넘기지 않게 */
  private markBoxed(c: Stored): void { if (!c.boxed && c.worktree && boxedClone(c.worktree)) { c.boxed = true; this.write(c) } }

  /** 남긴 일이 있는 차례가 끝나면 앞 에이전트의 한도가 풀릴 때 돌려준다 */
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void {
    super.turnEnd(c, s, state)
    if (state === 'idle' && c.handedStory) { delete c.handedStory; this.touch(c) }
    if (c.state !== 'idle' || !c.leaveCards || !c.left?.length || c.tasks || c.wrap || c.pending?.length || s.inbox.size || pendingWait(c) || !this.candidates(c).length && !this.next_.stale(this.around(c))) return
    if (this.stuckNow(c)) { this.touch(c); return } // Claude와 Codex가 주고받기만 하는 것도 같은 수에 센다
    this.waitFor(c, Date.now())
    this.touch(c)
    queueMicrotask(() => this.tickLimits())
  }

  /** 넘기는 도중에 꺼졌다: 일을 앞 대화로 되돌리고 이어 가기를 다시 건다. 첫 말을 보내지 않은 새 대화는 지운다 */
  override resumeRestarted(): number {
    for (const c of this.chats.values()) this.markBoxed(c)
    for (const r of [...this.chats.values()]) {
      if (!r.handing) continue
      const before = r.handing.from, c = r.handedFrom ? this.chats.get(r.handedFrom) : undefined
      delete r.handing
      if (c) {
        if (c.worktree) {
          // 받는 대화만 적혔다: 넘긴 대화는 넘기기 전 그대로다
          const folder = folderOf(c)
          for (const k of WORK) Reflect.deleteProperty(r, k)
          delete r.folder; delete r.handedFrom
          this.repoint(r.id, c)
          r.handedTo = { id: c.id, agent: agentOf(c), at: now(), ...(folder && { folder }) }
        } else {
          this.pass(r, c)
          if (before && this.chats.has(before)) c.handedFrom = before; else delete c.handedFrom
        }
        this.setWait(c, Date.now())
        this.write(c)
      }
      if (c && !r.items.some((it) => it.kind === 'user')) { this.chats.delete(r.id); fs.rmSync(this.fileOf(r.id), { force: true }) } else this.write(r)
    }
    return super.resumeRestarted()
  }
}
