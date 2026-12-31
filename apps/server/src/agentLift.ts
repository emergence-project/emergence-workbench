/**
 * 하던 앱 고치기 대화를 클라우드로 올리기 (명세 167): 사용자가 대화의 ⋯에서 고른 대화만. 새 대화와 줄 선 대화를 맡기는 일은 agentCloud.ts가 한다.
 * - 차례: 하던 차례를 멈춤(stop) → 에이전트가 한 일과 남은 일을 정리함(write) → 앱이 코드와 함께 초안 PR로 올림(raise, appLift.ts) → 사용자의 Enter를 기다림.
 * - 정리하거나 올리지 못하면 올리지 않는다: 대화와 작업 폴더는 이 컴퓨터에 그대로 남고 까닭을 적는다.
 * - 올린 동안에는 대화에서 작업 폴더를 떼어 둔다(home): CI 따라가기 · 합치기 · 치우기가 클라우드가 고치는 브랜치를 건드리지 않게. 폴더는 지우지 않는다.
 * - 돌아오면 그 폴더가 클라우드의 커밋을 빨리 감기로 받고, 이 컴퓨터의 에이전트가 확인한 뒤에만 합친다.
 */
import { APP_RID, type Chat } from '@rw/core/contract/agentChats'
import type { CloudCardBody, CloudKind } from '@rw/core/contract/agentCloud'
import { LIVE, now, type SendBody, type Session, type Stored } from './agentChatsBase.js'
import { checkPrompt, CloudChats, cloudName } from './agentCloud.js'
import { privateIn, type CloudPr } from './cloudLink.js'
import { NEWS_HEAD, newsOf } from './cloudNews.js'
import { t } from './i18n.js'
import { refuseRawAsks } from './specAskGuard.js'
import { WorkbenchError } from './workbench.js'

/** step = 올리기 전의 어디인가, home = 떼어 둔 작업 폴더, cancel = 올리는 사이에 「이 컴퓨터에서 하기」를 눌렀다, from = 올린 끝 커밋, back = 클라우드의 결과를 받지 않고 돌아왔다: 다음 말에 한 번 알린다 */
export interface LiftRun { step?: 'stop' | 'write' | 'raise'; cancel?: true; home?: { worktree: string; branch: string }; from?: string; back?: true }

/** 에이전트가 닫히기를 기다리는 시간. 넘으면 끊는다 */
const CLOSE_MS = 15_000

const TIDY = [
  'The user is moving this conversation to a cloud agent. Stop working on the task now. Do not change files and do not run anything that changes files.',
  'The cloud agent cannot read this conversation. It gets only the code in your work folder, what the user typed, and what you write now. Attachments and pictures are not passed on: describe what matters in them.',
  'Answer with the handover only, in Korean, starting with this section. One short sentence per line. Always fill in the first two lines:',
  NEWS_HEAD,
  '- 한 일: what is finished',
  '- 다음: what to do next',
  '- 물어볼 것: a question only the user can decide, or 없음',
  '',
  '## 이어서 할 일',
  'Then, as short bullets: what is left, in order; decisions already made and why; what you tried that did not work; which checks passed or failed; what you did not check.',
  'This text goes into a public pull request. Do not write personal emails, names of people or research projects, folder paths of this computer, keys or host names.',
].join('\n')

export class LiftChats extends CloudChats {
  constructor(...a: ConstructorParameters<typeof CloudChats>) {
    super(...a)
    // 정리하거나 올리는 사이에 앱이 꺼졌다: 올리지 않은 것으로 둔다
    for (const c of this.chats.values()) if (c.cloud?.state === 'tidy') this.notLifted(c, t('앱이 다시 시작했습니다', 'The app restarted'))
  }

  override async cloudCard(id: string, b: CloudCardBody): Promise<Chat> {
    const c = this.must(id), lift = c.cloudRun?.lift
    if (b.answer === 'start' && (c.state !== 'queued' || c.worktree)) return this.lift(c, b.kind)
    if (b.answer === 'here' && c.cloud?.state === 'tidy') return this.stay(c)
    if (b.answer === 'here' && lift?.home && c.cloud?.state === 'enter') return this.goOnHere(c)
    if (b.answer === 'drop' && lift?.home) {
      const pr = c.pr
      await super.cloudCard(id, b)
      if (pr) c.pr = pr // 이 대화가 열어 둔 PR이다
      this.goHome(c, true)
      return this.get(id)
    }
    return super.cloudCard(id, b)
  }

  private lift(c: Stored, kind: CloudKind): Chat {
    if (c.rid !== APP_RID || c.scope.app || !c.worktree || !c.branch || c.cloud || c.feedback || c.parent || c.record || c.asked || c.screen || c.taken || c.entrust || c.debate || c.main || c.merged || c.handedTo || c.archived || !this.deps.app?.lift) throw new WorkbenchError(409, t('이 대화는 클라우드로 올릴 수 없습니다', 'This conversation cannot move to the cloud'))
    // 첨부는 보내지 않는다: 정리하는 글이 그 내용을 전한다
    this.mustSend(kind, this.taskOf(c), false)
    const live = LIVE.has(c.state)
    c.cloud = { kind, state: 'tidy', since: now() }
    c.cloudRun = { branch: c.branch, lift: { step: 'stop' } }
    // 아직 읽지 않은 말은 이 컴퓨터의 새 차례를 열지 않는다. 사용자가 쓴 글로 클라우드에 간다
    delete c.pending
    for (const it of c.items) if (it.kind === 'user' && it.queued) delete it.queued
    for (const j of c.jobs ?? []) if (j.state === 'running') void this.stopJob(c.id, j.id).catch(() => undefined) // 남은 것은 에이전트를 닫을 때 끊긴다
    this.touch(c)
    if (live) this.stop(c.id, 'user'); else this.step(c)
    return this.get(c.id)
  }

  protected override finish(c: Stored, state: 'idle' | 'stopped' | 'error'): void { super.finish(c, state); queueMicrotask(() => this.step(c)) }
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void { super.turnEnd(c, s, state); queueMicrotask(() => this.step(c)) }

  /** 정리하는 차례는 줄 서지 않는다: 자리가 모자라 올리는 것이고, 끝나면 자리가 난다 */
  protected override unlimited(c: Stored): boolean { return c.cloud?.state === 'tidy' || super.unlimited(c) }

  /** 차례가 끝날 때마다: 올리기의 다음 걸음 */
  private step(c: Stored): void {
    const lift = c.cloudRun?.lift
    if (c.cloud?.state !== 'tidy' || !lift || LIVE.has(c.state) || this.chats.get(c.id) !== c) return
    if (lift.step === 'stop') {
      lift.step = 'write'
      try {
        super.send(c.id, { text: t('클라우드로 올리기 전에 한 일과 남은 일을 정리합니다', 'Writing what is done and what is left before moving to the cloud'), app: true }, TIDY)
        // 앱의 부탁이다: 사용자가 쓴 글로 클라우드에 보내지 않는다
        const u = [...c.items].reverse().find((it) => it.kind === 'user')
        if (u?.kind === 'user') { u.auto = true; u.nudge = true; this.touch(c) }
      } catch (e) { this.notLifted(c, e instanceof Error ? e.message : String(e)) }
      return
    }
    if (lift.step !== 'write') return
    const at = c.items.map((it) => it.kind === 'user' && !!it.nudge).lastIndexOf(true)
    const text = c.items.slice(at + 1).flatMap((it) => (it.kind === 'text' && !it.sub ? [it.text] : [])).reverse().find((x) => x.includes(NEWS_HEAD))
    const body = text?.slice(text.indexOf(NEWS_HEAD)).trim() ?? '', { news } = newsOf(body)
    if (c.state !== 'idle' || !news.done || !news.next) return this.notLifted(c, t('에이전트가 한 일과 남은 일을 정리하지 못했습니다', 'The agent did not write what is done and what is left'))
    lift.step = 'raise'
    void this.raise(c, body, news).catch((e: unknown) => { if (this.lifting(c)) this.notLifted(c, e instanceof Error ? e.message : String(e)) })
  }

  /** 기다리는 사이에 없어지지 않았나 */
  private lifting(c: Stored): boolean { return this.chats.get(c.id) === c && c.cloud?.state === 'tidy' && c.cloudRun?.lift?.step === 'raise' }

  private async raise(c: Stored, body: string, news: ReturnType<typeof newsOf>['news']): Promise<void> {
    await this.closeAgent(c)
    if (!this.lifting(c)) return
    if (c.cloudRun?.lift?.cancel) { this.stayed(c); return }
    const worktree = c.worktree!, branch = c.branch!, kind = c.cloud!.kind, names = this.privateNames()
    if (this.specTalks) await refuseRawAsks(worktree, branch, this.specTalks)
    const pr = await this.deps.app!.lift!(worktree, branch, { title: c.title, body, found: (x) => privateIn(x, names) })
    if (this.chats.get(c.id) !== c) return
    c.pr = { number: pr.number, url: pr.url }
    // 올리는 사이에 「이 컴퓨터에서 하기」를 눌렀다: PR만 남고 대화는 여기 있다
    if (c.cloudRun?.lift?.cancel) { this.stayed(c); return }
    delete c.worktree; delete c.branch; delete c.ci; delete c.ciSince; delete c.ciFailed
    c.state = 'idle'
    this.sendOut(c, kind, { branch, lift: { home: { worktree, branch }, from: pr.head } }, pr.number)
    c.cloud!.news = news
    this.touch(c)
  }

  /** 열어 둔 에이전트와 뒤에서 도는 명령을 닫는다: 올리는 사이에 파일이 바뀌지 않게 */
  private async closeAgent(c: Stored): Promise<void> {
    const s = this.sessions.get(c.id)
    if (!s) return
    this.close(s)
    const gone = async (ms: number) => { for (const end = Date.now() + ms; this.sessions.get(c.id) === s && Date.now() < end;) await new Promise((r) => setTimeout(r, 50)); return this.sessions.get(c.id) !== s }
    if (await gone(c.tasks ? 1_000 : CLOSE_MS)) return
    this.aborts.get(c.id)?.abort()
    if (!(await gone(CLOSE_MS))) throw new WorkbenchError(409, t('이 컴퓨터의 에이전트가 닫히지 않았습니다', 'The agent on this computer did not close'))
  }

  /** 올리지 못했다: 대화는 이 컴퓨터에 그대로 */
  private notLifted(c: Stored, why: string): void {
    delete c.cloud
    delete c.cloudRun
    this.push(c, { kind: 'error', at: now(), text: t(`클라우드로 올리지 않았습니다. ${why.replace(/[.\s]+$/, '')}. 대화와 작업 폴더는 이 컴퓨터에 그대로 있습니다.`, `Not moved to the cloud. ${why.replace(/[.\s]+$/, '')}. The conversation and its work folder are still on this computer.`) })
  }

  /** 정리하는 중에 마음을 바꿨다 */
  private stay(c: Stored): Chat {
    // 커밋하고 올리는 사이에는 다른 차례가 폴더를 고치지 않게, 다 올린 뒤에 돌아온다
    if (c.cloudRun?.lift?.step === 'raise') { c.cloudRun.lift.cancel = true; this.write(c); return this.get(c.id) }
    if (LIVE.has(c.state)) this.stop(c.id, 'user')
    this.stayed(c)
    return this.get(c.id)
  }
  private stayed(c: Stored): void {
    delete c.cloud
    delete c.cloudRun
    this.push(c, { kind: 'text', at: now(), text: t('클라우드로 올리지 않습니다. 이어서 할 말을 쓰면 이 컴퓨터에서 계속합니다.', 'Not moving to the cloud. Write a message to continue on this computer.') })
  }

  override async rewind(...a: Parameters<CloudChats['rewind']>): ReturnType<CloudChats['rewind']> {
    const c = this.must(a[0])
    if (c.cloud?.state === 'tidy' || c.cloudRun?.lift?.home) throw new WorkbenchError(409, t('클라우드로 올린 대화는 되돌릴 수 없습니다. 먼저 이 컴퓨터로 가져오세요', 'A conversation in the cloud cannot be rewound. Bring it back to this computer first'))
    return super.rewind(...a)
  }

  /** 떼어 둔 작업 폴더를 대화에 다시 붙인다 */
  private goHome(c: Stored, tell = false): void {
    const lift = c.cloudRun?.lift
    if (!lift?.home) return
    Object.assign(c, lift.home)
    delete lift.home
    if (tell) lift.back = true
    this.touch(c)
  }

  /** Enter를 누르기 전에 「이 컴퓨터에서 하기」: 같은 대화가 같은 폴더에서 이어 한다 */
  private goOnHere(c: Stored): Chat {
    this.clouds?.clear(c.id)
    this.goHome(c)
    delete c.cloud
    delete c.cloudRun
    const text = t('클라우드로 올리지 않고 이 컴퓨터에서 이어서 해 주세요.', 'Please continue on this computer instead of the cloud.')
    return super.send(c.id, { text, typed: true }, [`The user changed their mind: the work stays here. Everything you had is committed and pushed to your branch, with the draft pull request #${c.pr?.number}. Go on with the task from where you stopped.`, '', text].join('\n'))
  }

  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.must(id), lift = c.cloudRun?.lift
    if (c.cloud?.state === 'tidy') throw new WorkbenchError(409, t('클라우드로 올리려고 정리하는 중입니다. 클라우드 대화가 열리면 이어서 말하거나, 「이 컴퓨터에서 하기」를 누르세요', 'Getting ready to move to the cloud. Continue once the cloud conversation is open, or press Run on this computer'))
    if (!lift?.back || prompt !== undefined) return super.send(id, m, prompt)
    const got = super.send(id, m, [
      `This work was moved to a cloud agent for a while, and the user chose not to use its result. Your work folder is as you left it. The cloud agent may have pushed commits to ${c.branch}: do not merge them in unless the user asks. If your push is refused because of them, tell the user.`,
      '', 'The message now:', m.text,
    ].join('\n'))
    delete lift.back
    this.write(c)
    return got
  }

  protected override async checkHere(c: Stored): Promise<Chat> {
    const app = this.deps.app, lift = c.cloudRun?.lift
    if (!lift?.home) return super.checkHere(c)
    if (c.cloud?.state !== 'ready' || !c.pr || !app?.takeBack || this.bringing.has(c.id)) throw new WorkbenchError(409, t('지금은 확인할 결과가 없습니다', 'There is no result to check now'))
    this.bringing.add(c.id)
    try {
      const at = await app.prepare(c.id) // 폴더가 없어졌으면 그 브랜치에서 다시 만든다
      await app.takeBack(at.dir, at.branch)
      const diffSeen = Object.fromEntries((app.diff ? await app.diff(at.dir) : []).map((f) => [f.file, `${f.added}/${f.removed}`]))
      if (this.chats.get(c.id) !== c) throw new WorkbenchError(409, t('대화가 없어졌습니다', 'The conversation is gone'))
      Object.assign(c, { worktree: at.dir, branch: at.branch, diffSeen })
      delete lift.home
      c.cloud.state = 'local'
    } finally { this.bringing.delete(c.id) }
    const text = t(`${cloudName(c.cloud.kind)}가 이어서 한 변경을 확인하고 합쳐 주세요.`, `Please check what ${cloudName(c.cloud.kind)} added and merge it.`)
    return super.send(c.id, { text, typed: true }, [checkPrompt(c, c.pr.number, this.taskOf(c)), '', `Commits up to ${lift.from?.slice(0, 10)} are your own earlier work. The commits after it come from the cloud.`].join('\n'))
  }

  protected override cameBack(c: Stored, pr: CloudPr, at: number): void {
    const lift = c.cloudRun?.lift
    // 우리가 올린 초안이 그대로다: 아직 Enter를 누르지 않았다
    if (lift?.home && c.cloud?.state === 'enter' && pr.head === lift.from && pr.state === 'OPEN') return
    super.cameBack(c, pr, at)
    if (c.cloud?.state === 'dropped' || c.cloud?.state === 'merged') this.goHome(c, c.cloud.state === 'dropped')
  }

  override remove(id: string): void {
    const c = this.must(id), home = c.cloudRun?.lift?.home
    if (c.cloud?.state === 'tidy') throw new WorkbenchError(409, t('클라우드로 올리는 중인 대화는 지울 수 없습니다', 'A conversation that is moving to the cloud cannot be deleted'))
    if (home) Object.assign(c, home) // 떼어 둔 작업 폴더도 함께 치운다
    super.remove(id)
  }
}
