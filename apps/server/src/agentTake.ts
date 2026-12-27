/**
 * 명세를 맡은 대화 열기와, 누가 어느 명세를 맡았는지 (명세 133 PR 4). 작업 폴더와 초안 PR은 appTake.ts가 연다.
 * - 맡은 이는 열린 PR에서 계산한다. PR의 브랜치가 앱 안 대화의 것이면 그 대화, 아니면 「앱 밖」이다.
 * - 같은 명세의 같은 단위에 열린 PR이 있으면 새로 맡기지 않고 그 대화를 준다. 단위가 다르면 함께 맡는다.
 * - 대화는 PR이 열린 뒤에만 만든다: 실패하면 대화도 PR도 남지 않는다.
 * - 어디서 시작하든(NewChatBody source) 첫 말에 출처를 붙이고 첫 작업(작업 설명)의 링크를 앱이 채운다.
 */
import path from 'node:path'
import { APP_RID, type Chat, type NewChatBody } from '@rw/core/contract/agentChats'
import { STALLED_DAYS, type SpecClaim, type SpecClaims, type SpecHolder, type SpecTakeBody, type SpecTaken } from '@rw/core/contract/appSpecs'
import { sameSpec, SPEC_PATH, type SpecLink, type WorkLinks } from '@rw/core/contract/agentWork'
import { LIVE, now, type Stored } from './agentChatsBase.js'
import { promptOf } from './agentPrompts.js'
import { otherMachineChats } from './agentShare.js'
import { seededNote } from './agentWork.js'
import { WorkChats } from './agentWorkChats.js'
import { SOURCE_HEAD } from './agentWorkText.js'
import type { OpenPr } from './appTake.js'
import type { Keeper } from './stalledWork.js'
import { HERE, t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 열린 PR을 GitHub에 다시 묻기까지. 실패도 그만큼 쉰다 */
const CLAIMS_MS = 60_000
/** 방금 맡은 것은 GitHub의 목록에 아직 없을 수 있다: 이만큼은 이 서버가 기억한다 */
const TOOK_MS = 120_000
/** 명세 줄이 없는 PR이 명세를 이보다 많이 고쳤으면 어느 하나를 맡은 것이 아니다 */
const MANY_SPECS = 3

type CreateLink = Parameters<WorkChats['create']>[1]
const nameOf = (l: SpecLink): string => `${l.spec}${l.unit ? ` · ${l.unit}` : ''}`

/** 초안 PR의 제목: 「<명세 제목> (명세 133 PR 4)」. 에이전트가 app_submit에 적은 제목으로 바뀐다 */
export function claimTitle(l: SpecLink, text: string): string {
  const head = /^#\s+(.+)$/m.exec(text)?.[1]?.replace(/^\d+\s+/, '').trim() ?? path.posix.basename(l.spec, '.md'), no = /\/(\d+)-[^/]*$/.exec(l.spec)?.[1]
  return `${head.length > 70 ? `${head.slice(0, 69)}…` : head} (명세${no ? ` ${no}` : ''}${l.unit ? ` ${l.unit}` : ''})`
}

export abstract class TakeChats extends WorkChats {
  /** 새 대화. 시작한 곳(source)이 있으면 첫 말에 붙이고 첫 작업의 링크를 채운다 */
  override create(b: NewChatBody, link: CreateLink = {}, prompt?: string): Chat {
    const { source, ...rest } = b
    if (!source) return super.create(rest, link, prompt)
    const what = [source.spec && `file ${source.spec}`, source.todo && `to-do "${source.todo}"`, source.feedback && `feedback ${source.feedback}`].filter(Boolean).join(', ')
    const title = source.todo ?? b.title ?? b.text.split('\n')[0]!
    return this.createFrom(rest, link, source, title, [`This work started from: ${what}. Read it first.`], prompt)
  }

  /** 출처를 붙여 연다. 화면에는 사용자의 말만 보이고, 출처는 작업 설명의 링크로 보인다 */
  private createFrom(b: NewChatBody, link: CreateLink, links: WorkLinks, title: string, notes: string[], prompt?: string): Chat {
    const text = [prompt ?? promptOf(b.text, b.attach, { files: b.rid === APP_RID }), '', SOURCE_HEAD, ...notes, 'The app already put this in your work list as item w1, with this message: update w1, do not add another item for it.'].join('\n')
    const made = super.create(b, link, text), c = this.must(made.id)
    const w = seededNote(c, title, links, { dir: this.cwdOf(c) }, now())
    if (!w) return made
    c.work = w
    this.touch(c)
    return this.get(c.id)
  }

  private prs: OpenPr[] = []
  private prsAt: number | null = null
  private prsTried = -Infinity
  private prsError: string | null = null
  private prsBusy?: Promise<void>
  /** 열린 PR을 읽는다. 읽지 못하면 앞서 읽은 것을 그대로 두고 까닭을 적는다 */
  private async readPrs(): Promise<void> {
    this.prsTried = Date.now()
    try { this.prs = await this.deps.app!.openPrs!(); this.prsAt = Date.now(); this.prsError = null } catch (e) {
      const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
      this.prsError = (typeof err === 'string' && err.trim() ? err : e instanceof Error ? e.message : String(e)).trim().split('\n')[0]!.slice(0, 200)
    }
  }

  /** 그 브랜치에서 일하는 이 컴퓨터의 앱 고치기 대화 (보관한 것도: 열면 이어서 한다) */
  private ownerOf(branch: string): Stored | undefined {
    return [...this.chats.values()].filter((c) => c.rid === APP_RID && !c.scope.app && !c.merged && c.branch === branch).sort((a, b) => b.updated.localeCompare(a.updated))[0]
  }
  /** 그 브랜치를 가진 대화와, 그것이 보관됐는지 (stalledWork.ts): 이 컴퓨터의 것이 먼저다 */
  protected keeperOf(branch: string): Keeper | undefined {
    const c = this.ownerOf(branch)
    if (c && !c.archived) return { id: c.id, title: c.title, closed: false, chat: c }
    const far = otherMachineChats(this.shareDir).filter((x) => x.row.rid === APP_RID && !x.row.scope.app && !x.row.merged && x.row.branch === branch)
    const f = far.find((x) => !x.archived) ?? far[0]
    if (f && (!c || !f.archived)) return { id: f.row.id, title: f.row.title, closed: f.archived, away: { machine: f.machine, updated: f.row.updated, asks: !!f.row.asks } }
    return c && { id: c.id, title: c.title, closed: true, chat: c }
  }
  private holderOf(branch: string): SpecHolder {
    const c = this.ownerOf(branch)
    if (c) return { kind: 'chat', id: c.id, title: c.title, state: c.state, live: LIVE.has(c.state) }
    const f = otherMachineChats(this.shareDir).find((x) => x.row.rid === APP_RID && !x.row.scope.app && !x.row.merged && x.row.branch === branch)
    return f ? { kind: 'chat', id: f.row.id, title: f.row.title, state: f.row.state, live: false, machine: f.machine } : { kind: 'outside' }
  }

  private stalled(p: OpenPr, h: SpecHolder): boolean { return !(h.kind === 'chat' && h.live) && Date.now() - Date.parse(p.updated) >= STALLED_DAYS * 86_400_000 }
  private claimsOf(p: OpenPr): SpecClaim[] {
    const holder = this.holderOf(p.branch)
    const specs = [...new Set(p.files.filter((f) => SPEC_PATH.test(f)))]
    const links: SpecLink[] = p.link ? [p.link] : specs.length <= MANY_SPECS ? specs.map((spec) => ({ spec })) : []
    return links.map((l) => ({
      ...l, by: p.link ? 'line' as const : 'files' as const, pr: p.number, url: p.url, title: p.title, branch: p.branch, draft: p.draft, empty: !p.files.length, updated: p.updated,
      stalled: this.stalled(p, holder), holder,
    }))
  }

  private async freshPrs(): Promise<void> {
    if (!this.prsBusy && Date.now() - this.prsTried >= CLAIMS_MS) this.prsBusy = this.readPrs().finally(() => { this.prsBusy = undefined })
    await this.prsBusy
  }
  /** 지금 열린 PR들. 읽지 못했으면 undefined (앞서 읽은 옛 목록으로 판단하지 않게) */
  protected async openPrList(): Promise<OpenPr[] | undefined> {
    if (!this.deps.app?.openPrs) return undefined
    await this.freshPrs()
    return this.prsError === null ? this.prs : undefined
  }

  /** 열린 PR이 맡은 명세들. GitHub에는 1분에 한 번만 묻고, 대화의 이름과 상태는 늘 지금 것이다 */
  async specClaims(): Promise<SpecClaims> {
    if (!this.deps.app?.openPrs) return { claims: [], at: null, error: null }
    await this.freshPrs()
    return { claims: this.prs.flatMap((p) => this.claimsOf(p)), at: this.prsAt === null ? null : new Date(this.prsAt).toISOString(), error: this.prsError }
  }

  /** 맡기는 한 번에 하나씩: 같은 단위를 두 번 누르면 둘째는 첫째가 연 대화를 받는다 */
  private taking: Promise<unknown> = Promise.resolve()
  private took = new Map<string, { id: string; at: number }>()
  takeSpec(b: SpecTakeBody): Promise<SpecTaken> {
    const run = this.taking.then(() => this.takeNow(b))
    this.taking = run.catch(() => undefined)
    return run
  }

  private async takeNow(b: SpecTakeBody): Promise<SpecTaken> {
    const app = this.deps.app
    if (!app?.open || !app.openPrs) throw new WorkbenchError(404, t(`${HERE.ko}에는 앱 저장소가 없어 명세를 맡을 수 없습니다`, `No app repository on ${HERE.en}, so a spec cannot be taken here`))
    if (!this.hasAccount(b.agent ?? 'claude-code', b.account)) throw new WorkbenchError(404, t(`고른 계정이 ${HERE.ko}에 없습니다. 계정 목록을 다시 열어 고르세요.`, `The picked account is not on ${HERE.en}. Reopen the account list and pick again.`))
    const { spec, branch, text, unit: named, ...settings } = b
    // 명세의 조각 id(「2a」)만 온 것은 PR의 `명세:` 줄과 같은 꼴(「PR 2a」)로 맞춘다: 꼴이 다르면 같은 조각에 PR이 둘 생긴다 (entrustPick.ts PR)
    const unit = named && /^\d/.test(named) ? `PR ${named}` : named
    const open = (id: string): SpecTaken => ({ chat: this.get(id), opened: false })
    let link: SpecLink = { spec, ...(unit && { unit }) }
    if (branch) { const mine = this.ownerOf(branch); if (mine) return open(mine.id) }
    // 누가 맡았는지 모르는 채로 열지 않는다: 같은 단위에 PR이 둘 생긴다
    await this.readPrs()
    if (this.prsError) throw new WorkbenchError(503, t(`GitHub의 열린 PR을 읽지 못해 맡지 않았습니다. 잠시 뒤 다시 누르세요: ${this.prsError}`, `The open pull requests on GitHub could not be read, so the spec was not taken. Try again in a moment: ${this.prsError}`))
    const here = branch ? this.prs.find((p) => p.branch === branch) : undefined
    if (branch) {
      const who = this.holderOf(branch)
      if (who.kind === 'chat' && here && !this.stalled(here, who)) throw new WorkbenchError(409, t(`다른 컴퓨터(${who.machine})의 대화 「${who.title}」가 이 브랜치에서 일하고 있어 이어받지 않았습니다`, `The conversation "${who.title}" on another computer (${who.machine}) is working on this branch, so it was not taken over`))
      if (who.kind === 'outside' && here && !this.stalled(here, who)) throw new WorkbenchError(409, t(`PR #${here.number}에서 앱 밖의 에이전트가 일하고 있어 이어받지 않았습니다. ${STALLED_DAYS}일 멈춘 뒤에 이어받을 수 있습니다`, `An agent outside the app is working on PR #${here.number}, so it was not taken over. It can be taken over after ${STALLED_DAYS} days without a change`))
      if (here?.link && (!sameSpec(here.link.spec, spec) || (unit && here.link.unit && here.link.unit !== unit))) throw new WorkbenchError(409, t(`PR #${here.number}은 다른 단위를 맡았습니다: ${nameOf(here.link)}`, `PR #${here.number} is for another unit: ${nameOf(here.link)}`))
      link = here?.link ?? link
    }
    const key = `${link.spec.replace('/archive/', '/')}\n${link.unit ?? ''}`, just = this.took.get(key), again = just && this.chats.get(just.id)
    if (again && !again.merged && Date.now() - just.at < TOOK_MS) return open(again.id)
    const same = this.prs.find((p) => p !== here && p.link && sameSpec(p.link.spec, link.spec) && p.link.unit === link.unit)
    if (same) {
      const mine = this.ownerOf(same.branch)
      if (mine) return open(mine.id)
      throw new WorkbenchError(409, t(`이미 PR #${same.number}이 맡고 있습니다: ${nameOf(link)}. 멈춘 일이면 그 PR을 이어받으세요`, `PR #${same.number} already has it: ${nameOf(link)}. If that work stopped, take over that pull request`))
    }
    const id = this.newChatId(), first = text ?? (branch ? t(`이 명세를 이어받아 주세요: ${nameOf(link)}`, `Please take over this spec: ${nameOf(link)}`) : t(`이 명세를 맡아 주세요: ${nameOf(link)}`, `Please take this spec: ${nameOf(link)}`))
    let title = ''
    const chat = await app.open(id, { ...(branch && { branch }), claim: { link, title: (s) => (title = claimTitle(link, s)), body: '작업을 시작하며 앱이 연 초안입니다.\n\n남은 일: 모두' } }, async (at) => {
      title ||= here?.title ?? nameOf(link)
      const diffSeen = Object.fromEntries((branch && app.diff ? await app.diff(at.dir) : []).map((f) => [f.file, `${f.added}/${f.removed}`]))
      const notes = [
        `You took this spec: ${nameOf(link)}. Read the whole file first. One pull request is one unit: do only this unit here.`,
        at.pr && branch ? `You continue another agent's work on branch ${at.branch} and its pull request #${at.pr.number}. Before changing anything read that pull request (its body says what is left), \`git log origin/main..HEAD\` and the [x] lines of the spec.`
          : `The app opened the draft pull request #${at.pr?.number} with an empty commit, so other agents see that this unit is taken.`,
        `${this.submitNote} Before you stop, submit what you changed, write what is left in the pull request body and mark [x] with its evidence in the spec: another agent continues from this branch.`,
      ]
      return this.createFrom({ rid: APP_RID, text: first, title: title.slice(0, 120), ...settings }, { typed: true, opened: { id, dir: at.dir, branch: at.branch, ...(at.pr && { pr: at.pr }), diffSeen } }, { spec: link.spec, ...(at.pr && { pr: at.pr.number }) }, title, notes)
    })
    const c = this.chats.get(id)
    if (c) { c.taken = true; this.write(c) }
    this.took.set(key, { id, at: Date.now() })
    this.prsTried = -Infinity // 다음 화면은 새 PR을 본다
    return { chat, opened: true }
  }

  /** app_submit · app_merge가 맡은 PR에서 하는 일 (에이전트가 읽는다) */
  private readonly submitNote = 'app_submit replaces the title and body of this pull request with the ones you pass (pass the whole body each time; the app keeps the 명세: line), and app_merge takes it out of draft. For the next unit, write the line `명세: <path> · <unit>` in the new pull request body, with the unit named as in the spec (`PR 4`, not `조각 4`).'
}
