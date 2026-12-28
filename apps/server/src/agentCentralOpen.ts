/**
 * 중앙이 하위 대화를 여는 일 (agentCentral.ts에서 나눔): 남은 메모리로 자리를 보고 기다리게 두기 · 기다리던 앱 고치기 열기 · 열기,
 * 그리고 맡길 피드백 목록. 열기 전에 겹침을 보는 판정은 centralOpen.ts, 기다리는 순서 바꾸기는 agentHeld.ts에 있다.
 */
import { agentTurnReasons, agentTurns, userTurn } from '@rw/core'
import { APP_RID, CENTRAL_RID, type CentralFeedback, type CentralHeldOrder, type CentralPriorityBody, type CentralKid, type CentralOpenBody, type CentralOpened, type QueueWhy } from '@rw/core/contract/agentChats'
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import type { HelpResult } from '@rw/core/contract/agentTalk'
import type { OpenPick } from '@rw/core/contract/openPick'
import { boardOf, type BoardMore } from './agentBoard.js'
import type { TalkAsk } from './talkLedger.js'
import type { OpenForBody } from './centralHelp.js'
import { mergedLines, type MergedPr } from './centralOpen.js'
import { LIVE, handedAt, lastTouched, type Stored } from './agentChats.js'
import { listAllFeedback } from './feedback.js'
import { keysOf } from './feedbackGroups.js'
import { claimSince, isLiveClaim, readClaims } from './feedbackClaims.js'
import { CentralBaseChats } from './agentCentralBase.js'
import { appRoom, APP_LIVE_MIN, FRESH_MS, memLine, queueLine, readMemory, roomRule, type Mem, type Room } from './appMemory.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { oneLine } from './agentCentralDigest.js'
import type { UserFeedback } from './centralFresh.js'
import { moveHeld } from './agentHeld.js'
import { kidOf } from './agentKid.js'
import { startOf } from './agentStartTrust.js'
import { checkPick, pickOf, type Picked, type PickHost } from './openPick.js'

export abstract class CentralOpenChats extends CentralBaseChats {
  /** 이 컴퓨터의 여유(메모리 · CPU) 읽기 (시험은 값을 넣는다) */
  memory: () => Promise<Mem> = readMemory
  /** 이 컴퓨터에서 대화를 맡길 수 있는 에이전트 (길이 정한다, routes/agentChats.ts) */
  agentsHere: PickHost['agents'] = () => []
  /** chat_open에 적은 에이전트 · 모델 · 노력을 확인한다 (openPick.ts). kind = 열 대화의 종류: 모델을 비우면 그 종류의 설정이 정한다 */
  openPick(b: OpenPick, rid: string, kind: 'sub' | 'project'): Promise<Picked> {
    return checkPick(b, { agents: () => this.agentsHere(), models: (a) => this.models(a), startModel: () => startOf({ rid, text: '' }, kind, this.deps.settings?.()).model })
  }
  private opening?: Promise<void>
  /** 중앙에 보낸 요청의 확인 · 결과 한 줄 (agentTalk.ts가 채운다) */
  protected checkRequest(_from: string): void { /* agentTalk.ts */ }
  protected helped(_from: string, _what: HelpResult, _kid?: { id: string; title: string }, _note?: string): boolean { return false }

  private fbCache?: { at: number; items: UserFeedback[] }
  /** 사용자가 답할 피드백 (확인 필요 가운데 물음이 남은 것). 대화가 바뀔 때마다 불리므로 10초 모아 읽는다 */
  protected userFeedback(): UserFeedback[] {
    const fb = this.deps.feedback
    if (!fb || (this.fbCache && Date.now() - this.fbCache.at < 10_000)) return this.fbCache?.items ?? []
    let items: UserFeedback[] = []
    try {
      items = listAllFeedback(fb.dir).filter((e) => userTurn(e) === 'answer')
        .map((e) => ({ key: e.key, target: e.target, text: oneLine(e.text, 120), at: new Date(lastTouched(e)).toISOString() }))
        .sort((a, b) => a.at.localeCompare(b.at))
    } catch { /* 피드백 폴더를 못 읽으면 줄 없이 */ }
    this.fbCache = { at: Date.now(), items }
    return items
  }

  private fbTexts?: { at: number; texts: ReadonlyMap<string, string> }
  /** 피드백 키마다 본문 (작업 현황의 요청 요약). 화면이 대화가 바뀔 때마다 부르므로 10초 모아 읽는다 */
  private feedbackTexts(): ReadonlyMap<string, string> {
    const fb = this.deps.feedback
    if (!fb) return new Map()
    if (this.fbTexts && Date.now() - this.fbTexts.at < 10_000) return this.fbTexts.texts
    let texts: ReadonlyMap<string, string> = new Map()
    try { texts = new Map(listAllFeedback(fb.dir).map((e) => [e.key, e.text])) } catch { /* 피드백 폴더를 못 읽으면 맡긴 글의 첫 줄로 */ }
    this.fbTexts = { at: Date.now(), texts }
    return texts
  }
  /** 답을 기다리는 부탁 (agentTalk.ts가 채운다) */
  protected waitingAsks(): readonly TalkAsk[] { return [] }
  /** 맡기는 작업이 그 대화의 작업 목록에 있는가 (없으면 거절) · 연 대화를 그 작업에 잇기 (agentWorkChats.ts가 채운다) */
  protected checkWork(_c: Stored, _work: string): void { /* agentWorkChats.ts */ }
  protected linkWork(_c: Stored, _work: string, _kid: { id: string; title: string }): void { /* agentWorkChats.ts */ }

  protected boardMore(): BoardMore { return { why: this.waitWhy(), asks: this.waitingAsks() } }
  /** 화면의 작업 현황에 쓰는 대화의 줄 (agentBoard.ts, 12/23 명세 127). 다른 컴퓨터의 대화는 줄이 없다. 중앙이 읽는 kidsOf와 따로 둔다 */
  board(id: string): ChatBoard {
    const c = this.chats.get(id)
    if (c) return boardOf(c, this.chats.values(), this.feedbackTexts(), this.boardMore())
    this.getAny(id) // 없는 대화면 404
    return { kids: [] }
  }

  /** 중앙 대화와 그것이 급히 연 앱 고치기는 줄을 서지 않고 동시에 도는 수에도 들지 않는다 (11/19 "중앙대화는 메모리 부족과 관계없이 작업을 할 수 있어야") */
  protected override unlimited(c: Stored): boolean {
    return c.rid === CENTRAL_RID || !!c.urgent
  }

  /** 메모리로 세는 앱 고치기 (급한 것은 따로 하나) */
  private appLive(): Stored[] {
    return [...this.chats.values()].filter((k) => k.rid === APP_RID && LIVE.has(k.state) && !k.urgent)
  }

  /** 앱 고치기를 하나 더 열 수 있는지 (남은 메모리와 CPU, appMemory.ts). 메모리를 못 읽으면 최소 개수만 */
  private async room(): Promise<{ ok: boolean; why?: QueueWhy; live: Stored[]; mem?: Mem }> {
    const live = this.appLive()
    const fresh = live.filter((k) => Date.now() - new Date(k.created).getTime() < FRESH_MS).length
    const mem = await this.memory().catch(() => undefined)
    const r: Room = mem ? appRoom(live.length, fresh, mem) : live.length < APP_LIVE_MIN ? { ok: true } : { ok: false, why: 'memory' }
    return { ...r, live, ...(mem && { mem }) }
  }

  /** 기다리게 둔 까닭 한 줄 (몇 개가 일하는지 · 남은 메모리 · CPU 사용 · 무엇이 모자란지) */
  private roomWhy(r: { why?: QueueWhy; live: Stored[]; mem?: Mem }): string {
    const now = r.mem ? memLine(r.live.length, r.mem) : t(`앱 고치기 ${r.live.length}개 일함 · 메모리를 읽지 못함`, `${r.live.length} app conversations working · memory unknown`)
    return r.why ? `${now} · ${queueLine(r.why)}` : now
  }

  /** 여유가 돌아오거나 앱 고치기가 끝나면 기다리던 일을 차례로 열고, 연 것을 중앙 대화에 적는다 (겹쳐 부르면 앞의 것을 기다린다) */
  protected openHeld(): Promise<void> {
    return (this.opening ??= this.openHeldNow().finally(() => { this.opening = undefined }))
  }

  private async openHeldNow(): Promise<void> {
    const c = this.central()
    while (c?.held?.length) {
      // 합친 PR은 열릴 때 다시 읽는다 (기다리는 사이 합친 것도 알리게). 자리를 본 뒤에는 기다리지 않고 바로 연다
      const next = c.held[0]!, merged = await this.mergedFor(next)
      const r = await this.room()
      if (!r.ok) break
      if (c.held[0] !== next) continue // 읽는 사이 순서가 바뀌었다 (chat_priority)
      const b = c.held.shift()!
      try {
        const kid = this.create({ rid: APP_RID, text: b.task, title: b.title, ...pickOf(b), ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id }, this.firstPrompt(b, merged))
        c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: 기다리던 「${b.title}」을 열었습니다 (${kid.id}, ${this.roomWhy(r)})`, `Automatic: opened the held "${b.title}" (${kid.id}, ${this.roomWhy(r)})`) })
        if (b.work) this.linkWork(c, b.work, kid)
        if (b.request) this.helped(b.request, 'taken', kid)
      } catch { /* 열지 못하면 버리지 않고 다음 차례에 */ c.held.unshift(b); break }
      this.touch(c)
    }
  }

  /** 중앙이 하위 대화를 연다 (chat_open). 남은 메모리가 모자라면 기다리게 두고(held) 그 순서를 돌려준다 */
  async openOrHold(body: OpenForBody): Promise<CentralOpened> {
    let b = body
    if (b.request) this.checkRequest(b.request)
    const c = this.central()
    if (c && b.work) this.checkWork(c, b.work)
    if (b.agent || b.model || b.effort) {
      if (b.role === 'feedback') throw new WorkbenchError(400, t('피드백을 맡길 때는 에이전트 · 모델 · 노력을 정할 수 없습니다. 앞서 맡은 대화에 이어 보낼 수 있기 때문입니다. 세 칸을 빼고 여세요', 'Agent, model and effort cannot be set for role feedback: the item may go to the conversation that handled it before. Open it without them'))
      b = { ...b, ...await this.openPick(b, b.role === 'app' ? APP_RID : b.project ?? '', 'sub') } // 자리를 기다리게 두기 전에 확인한다
    }
    const merged = await this.mergedFor(b), told = merged.length ? { merged: mergedLines(merged) } : {}
    this.checkOpen(b, merged) // 열기 전 겹침 (centralOpen.ts, 11/30): 열린 대화와 겹치면 409로 중앙이 먼저 묻는다. 합친 PR은 알리기만 한다 (told)
    if (c && b.role === 'app' && !b.urgent) {
      const r = await this.room()
      if (!r.ok) {
        c.held = [...(c.held ?? []), { ...b, at: new Date().toISOString() }]
        const why = this.roomWhy(r)
        c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: 「${b.title}」을 기다리게 두었습니다 (${c.held.length}번째, ${why}). ${roomRule()}`, `Automatic: "${b.title}" is held (#${c.held.length}, ${why}). It ${roomRule()}`) })
        this.touch(c)
        if (b.request) this.helped(b.request, 'held')
        return { held: c.held.length, ...told }
      }
    }
    const kid = await this.openKid(b, merged)
    if (c && b.work) this.linkWork(c, b.work, kid)
    if (b.request) this.helped(b.request, 'taken', kid)
    return { kid, ...told }
  }
  /** 기다리는 앱 고치기의 여는 순서를 바꾼다 (chat_priority, agentHeld.ts) */ priority(b: CentralPriorityBody): CentralHeldOrder { const c = this.central(), r = moveHeld(c, b); if (c) this.touch(c); return r }

  /** 하위 대화를 바로 연다. 앱 고치기에 남은 메모리가 모자라면 409 (기다리게 두기는 openOrHold). merged = 첫 지시에 알릴 합친 PR (openOrHold가 읽은 것) */
  async openKid(b: CentralOpenBody, merged: MergedPr[] = []): Promise<CentralKid> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    if (b.role === 'app' && b.urgent) {
      // 앱 버그 · 앱이 멈춘 때만: 메모리 · 줄과 상관없이 바로 연다. 한 번에 하나
      const busy = [...this.chats.values()].find((k) => k.urgent && LIVE.has(k.state))
      if (busy) throw new WorkbenchError(409, t(`급한 앱 고치기는 한 번에 하나입니다 (「${busy.title}」 ${busy.id}). 그 대화에 이어 보내세요`, `Only one urgent app conversation at a time ("${busy.title}" ${busy.id}). Send to it with chat_send`))
      return kidOf(this.must(this.create({ rid: APP_RID, text: b.task, title: b.title, ...pickOf(b), ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id, urgent: true }, this.firstPrompt(b, merged)).id))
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
      return kidOf(this.must(this.create({ rid: APP_RID, text: b.task, title: b.title, ...pickOf(b), ...(b.app && { scope: { kind: 'app', app: b.app } }) }, { parent: c.id }, this.firstPrompt(b, merged)).id))
    }
    if (b.role === 'project') {
      if (!b.project) throw new WorkbenchError(400, t('프로젝트 작성에는 project(프로젝트 id)가 필요합니다', 'role project needs project (a project id from project_list)'))
      if (b.project === APP_RID || b.project === CENTRAL_RID) throw new WorkbenchError(400, t('연구 프로젝트 id가 아닙니다', 'Not a research project id'))
      return kidOf(this.must(this.create({ rid: b.project, text: b.task, title: b.title, scope: { kind: 'project' }, write: 'notes', ...pickOf(b) }, { parent: c.id }).id))
    }
    // 피드백: 다른 컴퓨터 · 클라우드 루틴이 이번 차례에 맡았으면 열지 않고, 맡기를 적어 올린 뒤에 연다.
    // 피드백 하나에 대화 하나 (12/2 사용자 결정, 11/19의 묶기를 없앰): 여러 키(feedbacks, 옛 중앙)는 받지 않고 하나씩 열게 한다
    if ((b.feedbacks?.length ?? 0) > 1) throw new WorkbenchError(400, t('피드백 하나에 대화 하나입니다. feedbacks 대신 feedback에 키 하나를 주고 항목마다 chat_open을 부르세요', 'One conversation per feedback item: pass one key in feedback and call chat_open once per item, not feedbacks'))
    const keys = b.feedback ? [b.feedback] : b.feedbacks?.length ? b.feedbacks : []
    if (!keys.length) throw new WorkbenchError(400, t('피드백 처리에는 feedback(피드백 키)이 필요합니다', 'role feedback needs feedback (a key)'))
    const fb = this.deps.feedback, claims = fb?.claims
    for (const e of fb && claims ? listAllFeedback(fb.dir).filter((x) => keys.includes(x.key)) : []) {
      const since = claimSince(e)
      if (claims?.taken(e.key, since) || !(await claims?.claim(e.key, since).catch(() => false))) throw new WorkbenchError(409, t(`다른 컴퓨터나 클라우드 루틴이 이 피드백(${e.key})을 맡았습니다`, `Another computer or the cloud routine has claimed this feedback (${e.key})`))
    }
    const kid = this.handOff(keys[0]!, c.id)
    if (b.task.trim()) this.relay(kid.id, b.task) // 중앙의 말이 더 있으면 이어 보낸다 (피드백 안내는 handOff가 만든다)
    return kidOf(this.must(kid.id))
  }

  /** 상태 줄에 붙이는 피드백 수 (11/16 사용자 "피드백 처리는 항상 하위 대화가, 중앙은 쌓이면 사용자 요청에 따라 연다"). 맡을 것이 없으면 빈 글 */
  protected feedbackLine(): string {
    let n = 0
    try { n = this.feedbackTurns().items.filter((i) => !i.taken && !i.chat).length } catch { /* 피드백 폴더를 못 읽으면 줄 없이 */ }
    return n ? `\n[Feedback waiting for the agent: ${n}. Open feedback sub-conversations only if the user asks]` : ''
  }

  /** 에이전트 차례인 피드백 (feedback_list): 중앙이 「새 피드백 처리해 줘」에 어느 항목을 맡길지 고른다 */
  feedbackTurns(): CentralFeedback {
    const fb = this.deps.feedback
    if (!fb) return { items: [] }
    const claims = readClaims(fb.dir) // by = 지금 맡고 있는 이름: 앱 밖 에이전트가 자기 맡음을 알아보게 (12/1)
    const rows = listAllFeedback(fb.dir).filter((e) => agentTurns(e).length).map((e) => {
      const since = lastTouched(e), claim = claims[e.key], by = isLiveClaim(claim, claimSince(e)) ? claim.machine : undefined
      const chat = [...this.chats.values()].find((c) => keysOf(c).includes(e.key) && handedAt(c) >= since)
      return { e, row: { key: e.key, ...(e.kind && { kind: e.kind }), target: e.target, text: e.text.replace(/\s+/g, ' ').trim().slice(0, 300), reasons: agentTurnReasons(e), taken: !!fb.claims?.taken(e.key, claimSince(e)), ...(by && { by }), ...(chat && { chat: chat.id }) } }
    })
    // 묶음 번호(group)는 12/2부터 적지 않는다: 피드백 하나에 대화 하나
    return { items: rows.map((r) => r.row) }
  }
}
