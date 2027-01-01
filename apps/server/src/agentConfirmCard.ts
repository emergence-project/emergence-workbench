/**
 * 확정 카드 「확정할까요?」 (명세 95, 12/23 사용자 승인): 프로젝트 대화의 confirm_ask는 카드만 연다. 사용자가 화면에서 답하면 앱이 올리기 · PR · 합치기를 한다(repoConfirm.ts).
 * - only: 'push'로 물으면 「브랜치만 올릴까요?」 카드다 (12/31 피드백): 답은 올리기 · 하지 않기 · 할 말뿐이고 PR과 합치기가 없다. 두 카드의 답은 섞이지 않는다.
 * - 저장소는 그 대화의 프로젝트, 받는 브랜치는 GitHub의 기본 브랜치다. 카드 하나는 브랜치 하나이고, 같은 브랜치로 다시 물으면 답하지 않은 옛 카드를 거둔다.
 * - 공개 저장소는 사용자가 친 문장을 서버가 다시 견준다. 공개인지 읽지 못하면 공개로 본다.
 * - 끝나거나 멈춘 결과는 대화를 한 번 깨워 전한다. 일하는 중 · 답을 기다림 · 사용자가 멈춤이면 풀린 뒤에. 그 전에 대화가 말을 받으면 그 말 앞에 붙는다. 「하지 않기」는 깨우지 않는다.
 * - 도는 중에 앱이 다시 켜지면 같은 카드로 이어 간다.
 * - 확정이 도는 카드가 있는 대화는 보관해도 원문을 압축하지 않는다(agentCentral.ts tidyOne이 confirmBusy를 본다). 압축하면 줄이 비어 일이 말없이 끊긴다 (명세 131).
 *   이 수정 전에 그렇게 멈춘 카드는 켤 때 풀어서 잇는다.
 *   보관한 대화는 결과 알림을 받지 않는다: 결과는 카드에 남고, 꺼낸 뒤 앱이 다음에 결과를 전할 때 대화에도 전한다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from '@rw/core/contract/agentChats'
import { confirmOpens, confirmRuns,confirmStarts, confirmTarget,type ConfirmAnswerBody, type ConfirmAskBody, type ConfirmAsked, type ConfirmCard } from '@rw/core/contract/agentConfirm'
import { heavyTyped, LIBRARY_RID } from '@rw/core'
import { AlarmChats } from './agentAlarm.js'
import { LIVE, now, waitCard, wireOf, type SendBody, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { CC_COMMAND, promptOf } from './agentPrompts.js'
import { packFile } from './agentTidy.js'
import { machineName } from './backup.js'
import { t } from './i18n.js'
import { inspectBranch, realIO, runConfirm, type ConfirmIO } from './repoConfirm.js'
import { WorkbenchError } from './workbench.js'

/** 전하지 못한 결과를 다시 보는 간격 */
const LOOK_MS = 30_000
/** 이보다 오래된 임시 저장소는 쓰지 않는 것이다 (올리기의 시간 한도보다 길게) */
const LEFT_MS = 60 * 60_000
const cardsOf = (c: Stored): ConfirmCard[] => c.packed ? [] : c.items.filter((x): x is ConfirmCard => x.kind === 'confirm')
/** 끝난 결과인데 아직 대화에 전하지 않은 카드 */
const untold = (c: Stored) => cardsOf(c).filter((x) => !x.told && (x.answer === 'drop' || confirmStarts(x.answer) && !confirmRuns(x)))
/** 압축해 둔 원문에 도는 확정 카드가 있는가. 읽지 못하면 undefined (적지 않고 다음에 켤 때 다시 본다). 압축 파일은 읽기만 한다 */
function packedRuns(dir: string, id: string): boolean | undefined {
  try {
    const items: unknown = JSON.parse(zlib.gunzipSync(fs.readFileSync(packFile(dir, id))).toString('utf8'))
    if (!Array.isArray(items)) return undefined
    return items.some((x: unknown) => typeof x === 'object' && x !== null && 'kind' in x && x.kind === 'confirm' && 'state' in x && (x.state === 'pushing' || x.state === 'checks'))
  } catch { return undefined }
}

/** 에이전트에게 전하는 결과 */
export function confirmNote(it: ConfirmCard): string {
  const head = `Confirm card ${it.id} (${it.only ? `push only, ${it.branch}` : `${it.branch} → ${it.base}`} in ${it.repo.slug})`, pr = it.pr ? ` Pull request: ${it.pr.url}` : ''
  if (it.answer === 'drop') return `${head}: the user chose not to do it. Nothing was pushed. Do not offer it again unless the user asks.`
  if (it.state === 'merged') return `${head}: the user confirmed it and the app merged it with a merge commit.${pr}`
  if (it.state === 'pr') return `${head}: the user chose the pull request only. The app pushed the branch and the pull request is open, not merged.${pr}`
  if (it.state === 'pushed') return `${head}: the user allowed it and the app pushed commit ${it.head} to the branch of the same name on GitHub. It opened no pull request and merged nothing.${confirmOpens(it).length ? ` Open pull requests of this branch that now have these commits too: ${confirmOpens(it).map((n) => `#${n}`).join(', ')}.` : ''}`
  if (it.only) return `${head}: stopped; the push is not confirmed. Reason: ${it.why ?? 'unknown'}. The app opened no pull request and merged nothing. Do not give the user terminal commands for it. Fix what this conversation can fix on the branch, commit, and call confirm_ask again with only "push"; otherwise tell the user the reason.`
  return `${head}: stopped; the app did not merge it. Reason: ${it.why ?? 'unknown'}.${pr || ' No pull request was opened.'} If the reason says that it was merged outside the app, tell the user and do not ask again. Do not give the user terminal commands for it. Fix what this conversation can fix on the branch, commit, and call confirm_ask again; otherwise tell the user the reason.`
}
/** 화면의 자동 알림 한 줄 */
const lineFor = (it: ConfirmCard) => `${it.only ? it.branch : `${it.branch} → ${it.base}`} · ${it.state === 'pushed' ? t('브랜치 올림', 'Branch pushed') : it.state === 'merged' ? t('확정함', 'Merged') : it.state === 'pr' ? t('PR까지 올림', 'Pull request opened') : t(`멈춤: ${it.why ?? ''}`, `Stopped: ${it.why ?? ''}`)}`

export abstract class ConfirmChats extends AlarmChats {
  /** 시험은 가짜 GitHub으로 바꾼다 */
  confirmIO: ConfirmIO = realIO
  private confirmRunning?: Set<string>
  private confirmTimer?: ReturnType<typeof setTimeout>
  private get confirmTmp(): string { return path.join(this.deps.dir, 'confirm-tmp') }

  /** confirm_ask: 카드를 연다. 아무것도 올리지 않는다 */
  async confirmAsk(id: string, b: ConfirmAskBody): Promise<ConfirmAsked> {
    const c = this.must(id)
    if ([APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(c.rid) || c.asked || c.machine) throw new WorkbenchError(403, t('프로젝트 대화만 확정을 물을 수 있습니다', 'Only a conversation of a research project on this computer can ask for a confirm'))
    if (c.write === 'read') throw new WorkbenchError(403, t('읽기만 하는 대화라 확정을 물을 수 없습니다', 'This conversation is read-only, so it cannot ask for a confirm'))
    const seen = await inspectBranch(this.confirmIO, this.deps.project(c.rid).repo, this.confirmTmp, b)
    const at = this.must(id) // 읽는 사이에 지워졌으면 여기서 404
    if (cardsOf(at).some((x) => x.branch === seen.branch && confirmRuns(x))) throw new WorkbenchError(409, t(`${seen.branch}는 지금 확정하는 중입니다`, `No card: the app is still working on ${seen.branch}. Its result comes to this conversation`))
    const open = cardsOf(at).filter((x) => !x.answer), old = open.filter((x) => x.branch === seen.branch)
    if (open.length - old.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`답하지 않은 확정 카드가 ${open.length}개 있습니다`, `${open.length} confirm cards still wait for the user. Do not open more`))
    for (const x of old) { x.answer = 'withdrawn'; x.answeredAt = now() }
    const card: ConfirmCard = { kind: 'confirm', at: now(), id: crypto.randomBytes(6).toString('hex'), machine: machineName(), ...seen }
    at.items.push(card)
    this.touch(at)
    return { card: card.id, repo: card.repo.slug, branch: card.branch, base: card.base, public: card.repo.public, loose: card.loose?.n ?? 0, replaced: old.length > 0 }
  }

  /** 사용자가 카드에 답한다 (화면의 길만, routes/agentCentral.ts). 확정 · PR까지만 · 올리기는 여기서 시작하고 바로 돌아온다 */
  confirmAnswer(id: string, b: ConfirmAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 확정 카드입니다', 'This confirm card was already answered or does not exist'))
    if (confirmStarts(b.answer)) {
      // 옛 화면이 새 카드에 「확정」을 보내도 합치지 않는다
      if ((b.answer === 'push') !== (it.only === 'push')) throw new WorkbenchError(400, t('이 카드에 없는 답입니다', 'This card does not have that answer'))
      const typed = it.repo.public ? heavyTyped(confirmTarget(it.repo.slug), b.typed) : undefined
      if (it.repo.public && !typed) throw new WorkbenchError(400, t('공개 저장소입니다. 카드의 문장을 그대로 써야 합니다', 'This repository is public: type the sentence on the card exactly'))
      if (typed) it.typed = typed
      it.state = 'pushing'
    }
    if (b.answer === 'say' && !b.note) throw new WorkbenchError(400, t('할 말이 필요함', 'A note is required'))
    it.answer = b.answer
    it.answeredAt = now()
    if (b.answer === 'say' && b.note) {
      it.note = b.note
      const say: SendBody = { text: b.note, typed: true }
      try { return this.send(id, say, `[The user answered confirm card ${it.id} (${it.branch}) with a note instead of confirming. Nothing was pushed.]\n\n${promptOf(b.note)}`) } catch (e) { delete it.answer; delete it.answeredAt; delete it.note; throw e }
    }
    this.touch(c)
    if (it.state) this.startConfirm(c, it)
    return wireOf(c)
  }

  private startConfirm(c: Stored, it: ConfirmCard): void {
    const on = (this.confirmRunning ??= new Set())
    if (on.has(it.id)) return
    on.add(it.id)
    // 카드는 객체가 아니라 id로 찾는다: 원문을 압축했다 풀면 줄이 새 객체가 된다. 그때는 도는 일이 고친 값을 지금 줄에 옮겨 적는다
    const card = () => this.closing || this.chats.get(c.id) !== c ? undefined : cardsOf(c).find((x) => x.id === it.id)
    const alive = () => !!card()
    const save = () => { const at = card(); if (!at) return; if (at !== it) Object.assign(at, it); this.touch(c) }
    let repo: string
    try { repo = this.deps.project(c.rid).repo } catch { it.state = 'stopped'; it.why = t('프로젝트를 찾지 못함', 'The project was not found'); on.delete(it.id); this.touch(c); this.tellConfirms(); return }
    void runConfirm(this.confirmIO, repo, this.confirmTmp, it, { save, alive })
      .finally(() => { on.delete(it.id); this.tellConfirms() })
  }

  /** 끝난 결과를 대화에 한 번 전한다. 지금 깨우지 못하는 대화는 조금 뒤 다시 본다 */
  tellConfirms(): void {
    if (this.confirmTimer) clearTimeout(this.confirmTimer)
    this.confirmTimer = undefined
    if (this.closing) return
    let left = false
    for (const c of [...this.chats.values()]) {
      if (c.archived || c.machine || c.packed) continue
      const loud = untold(c).filter((x) => x.answer !== 'drop')
      if (!loud.length) continue
      if (LIVE.has(c.state) || waitCard(c) || this.stoppedByUser(c.id)) { left = true; continue }
      try {
        // 보내기(send)가 전하지 않은 결과를 앞에 붙이고 전했다고 적는다
        this.confirmSend(c, { text: t(`자동 알림 · 확정 카드 · ${loud.map(lineFor).join(' / ')}`, `Automatic · confirm card · ${loud.map(lineFor).join(' / ')}`) }, '')
        const it = [...c.items].reverse().find((x) => x.kind === 'user')
        if (it?.kind === 'user') { it.auto = true; delete it.point } // 되돌리기는 사용자 말에만
        this.touch(c)
      } catch { left = true }
    }
    if (!left) return
    this.confirmTimer = setTimeout(() => this.tellConfirms(), LOOK_MS)
    this.confirmTimer.unref?.()
  }

  private confirmSend(c: Stored, m: SendBody, prompt?: string): Chat {
    const notes = CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage' ? [] : untold(c)
    if (!notes.length) return super.send(c.id, m, prompt)
    for (const x of notes) x.told = true
    const head = `[Automatic message from the app, not from the user]\n${notes.map(confirmNote).join('\n')}`
    // 중앙 · 다른 대화가 전한 말에 「사용자가 씀」을 붙이지 않는다: 누가 한 말인지는 그 말의 머리가 밝힌다
    const next = prompt === undefined && !m.relayed ? '[The user writes:]' : '[End of the automatic message. The next message starts here:]'
    try { return super.send(c.id, m, prompt === '' ? head : `${head}\n\n${next}\n${prompt ?? promptOf(m.text, m.attach)}`) } catch (e) { for (const x of notes) delete x.told; throw e }
  }
  override send(id: string, m: SendBody, prompt?: string): Chat { return this.confirmSend(this.must(id), m, prompt) }

  /** 앱이 다시 켜졌다: 확정하던 일을 잇고, 전하지 못한 결과를 전한다 */
  override resumeRestarted(): number {
    const n = super.resumeRestarted()
    // 갑자기 꺼져 남은 앱의 임시 저장소. 지금 쓰는 것은 두고 오래된 것만 치운다
    for (const d of fs.existsSync(this.confirmTmp) ? fs.readdirSync(this.confirmTmp) : []) {
      const at = path.join(this.confirmTmp, d)
      if (d.startsWith('.confirm-') && Date.now() - (fs.statSync(at, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > LEFT_MS) fs.rmSync(at, { recursive: true, force: true })
    }
    for (const c of this.chats.values()) if (!c.machine) for (const it of cardsOf(c)) if (confirmRuns(it)) this.startConfirm(c, it)
    void this.resumePacked().catch(() => undefined)
    this.tellConfirms()
    return n
  }

  /** 확정한 일이 도는 카드가 있는 대화인가: 그런 대화의 원문은 압축하지 않는다 (agentCentral.ts tidyOne). 다른 컴퓨터의 사본에서는 일이 돌지 않는다 */
  protected confirmBusy(c: Stored): boolean { return !c.machine && cardsOf(c).some(confirmRuns) }

  /**
   * 압축된 대화에 도는 카드가 남았으면 풀어서 잇는다 (명세 131: 이 수정 전에는 확정 중에 보관하면 압축되어 카드가 「검사 기다림」에 멈췄다).
   * 켤 때마다 압축 파일을 모두 읽지 않게 대화 줄의 packedConfirm을 본다. 칸이 없는 옛 줄만 한 번 읽어 칸을 적는다.
   * 답한 지 오래된 카드도 잇는다: 사용자가 이미 고른 일이고, 카드에 적힌 끝 커밋일 때만 올린다 (명세 132)
   */
  private async resumePacked(): Promise<void> {
    for (const c of [...this.chats.values()]) {
      const still = () => !this.closing && !!c.packed && this.chats.get(c.id) === c
      if (c.machine || !still()) continue
      if (c.packedConfirm === undefined) {
        await new Promise<void>((r) => { setImmediate(r) }) // 압축 파일이 많아도 켜는 일을 붙잡지 않게 하나씩
        if (!still()) continue
        const runs = packedRuns(this.deps.dir, c.id)
        if (runs === undefined) continue
        c.packedConfirm = runs
        if (!runs) this.write(c)
      }
      if (!c.packedConfirm) continue
      const open = this.must(c.id) // 압축을 푼다. 일이 끝나면 매시간 정리가 다시 압축한다
      delete open.packedConfirm
      this.write(open)
      for (const it of cardsOf(open).filter(confirmRuns)) this.startConfirm(open, it)
    }
  }

  override stopAll(): void {
    if (this.confirmTimer) clearTimeout(this.confirmTimer)
    super.stopAll()
  }
}
