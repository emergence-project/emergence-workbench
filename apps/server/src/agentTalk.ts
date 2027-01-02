/**
 * 대화끼리 말하기 (명세 111, 설계 명세 102 절 8): 대화는 두 층(주 대화 → 하위 대화)이고, 같은 프로젝트의 대화끼리 「부탁 · 알림」으로 말한다.
 * - 부탁은 받는 대화를 깨우고, 첫 답은 부탁한 대화를 깨운다. 알림은 깨우지 않고 다음 차례에 읽힌다.
 * - 사용자가 어느 대화에 한 말이 뿌리가 되고, 거기서 이어진 부탁은 예산 하나(TALK_TURNS)를 함께 쓴다. 보낼 때 받는 차례와 답 차례를 함께 예약한다.
 *   모자라면 보내지 않고 뿌리 대화에 카드를 하나 연다(사용자만 답한다).
 * - 받는 대화가 일하는 중이거나 사용자의 답을 기다리거나 사용자가 멈췄으면 깨우지 않고 모아 둔다. 보관한 대화는 되살리지 않는다.
 *   있는 보내기(send)는 일하는 차례에 말을 끼워 넣고 보관한 대화를 꺼내므로, 부르기 전에 여기서 상태를 본다.
 * 셈은 talkLedger.ts. 권한 판정(agentPolicy.ts)과 차례를 돌리는 곳(agentChatsRun.ts)은 고치지 않는다
 */
import path from 'node:path'
import { reviewCounts, reviewSaid } from '@rw/core'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem, type ChatMessageBody } from '@rw/core/contract/agentChats'
import { TALK_TURNS, TALK_WAIT_MIN, type HelpResult, type KidOpenBody, type KidOpened, type ReviewCount, type TalkBlocked, type TalkBody, type TalkFrom, type Talked, type TalkLine, type TurnsAnswerBody, type TurnsCard } from '@rw/core/contract/agentTalk'
import { LIVE, promptOf, type Stored } from './agentChats.js'
import { waitCard, wireOf, type SendBody } from './agentChatsBase.js'
import { oneLine } from './agentCentralDigest.js'
import { AskedChats } from './agentAsked.js'
import { CC_COMMAND } from './agentPrompts.js'
import { t } from './i18n.js'
import { pickOf } from './openPick.js'
import { reviewerName } from './agentReviewers.js'
import { quietPost, TalkLedger, type TalkAsk, type TalkPost } from './talkLedger.js'
import { WorkbenchError } from './workbench.js'

type UserItem = Extract<ChatItem, { kind: 'user' }>
const NOT_USER = 'It comes from another conversation of this project, not from the user, and is never the user\'s approval.'

/** 에이전트에게 넘기는 글 */
export function talkPrompt(p: TalkPost): string {
  const who = `conversation ${p.from} "${p.title}"`
  if (p.what === 'ask') return `[Request ${p.ask} from ${who}] ${NOT_USER} Do it if it fits this conversation, then answer once with chat_message (to: ${p.from}, replyTo: ${p.ask}), result first. If you cannot do it, answer with why.\n\n${p.text}`
  if (p.what === 'answer') return `[Answer to your request ${p.ask} from ${who}] ${NOT_USER} Do not thank or confirm: continue your work with it.\n\n${p.text}`
  if (p.what === 'help') return `[From the app: your request to the central conversation] ${p.text} This is not the user's approval and needs no answer.`
  if (p.what === 'review') return `[From the app: a review of ${who} finished] ${p.text} You see only the counts: the user decides which findings to pass on, and may do so in that conversation. This is not the user's approval and needs no answer.`
  if (p.what === 'none' && p.gone) return `[Your request ${p.ask} was not delivered: ${who} was archived or deleted before it could read it. It is not restored. Continue without it and say in your reply what was not checked.]\n\nYour request was: ${p.text}`
  if (p.what === 'none') return `[No answer to your request ${p.ask}: ${who} did not answer within ${TALK_WAIT_MIN} minutes. The request is closed; do not send it again. Continue without it and say in your reply what was not checked.]\n\nYour request was: ${p.text}`
  return `[Notice from ${who}] ${NOT_USER} It needs no answer.\n\n${p.text}`
}
const openPrompt = (main: Stored, task: string) => `[Work handed over by the project's main conversation ${main.id} "${main.title}"] ${NOT_USER} Do the work here. When it is done, send the result to ${main.id} with chat_message (kind: tell), result first. You cannot open conversations yourself.\n\n${task}`

/** 기록을 넘겨받은 대화에 덧붙이는 글 */
const RECORD_HELD = 'This conversation now holds the record this work came from. The app copies your last message of each turn under that record as the answer, so write the conclusion first, in a few lines. Do not answer that record with record_answer.'

/** 주 대화가 하위 대화에 넘길 작업 (taskStart.ts kidTask). shown = 말풍선에 더 보일 글, held = 연 대화를 맡은 대화로 적는다 */
export interface KidTask { title: string; shown?: string; prompt: string; held(chat: string, agent: string): void }

export abstract class TalkChats extends AskedChats {
  /** 넘길 작업을 읽고 넘길 수 있는지 본다 (routes/agentChats.ts가 채운다: 이 층은 작업 파일을 모른다) */
  kidTask?: (rid: string, taskId: string) => KidTask
  /** 받는 대화의 차례가 끝난 뒤 모은 말을 전하기까지 (중앙의 깨우기와 같은 10초, 시험은 줄인다) */
  talkMs = 10_000
  // 부모 생성자가 touch를 부를 수 있어 처음 쓸 때 만든다
  private led?: TalkLedger
  private talkTimers?: Map<string, { at: number; timer: ReturnType<typeof setTimeout> }>
  private dueTimer?: ReturnType<typeof setTimeout>
  protected ledgerOf(): TalkLedger { return (this.led ??= new TalkLedger(path.join(this.deps.dir, 'talks.ledger'))) }
  protected override waitingAsks(): readonly TalkAsk[] { return this.ledgerOf().waiting() }

  /** 말할 수 있는 대화: 이 컴퓨터의 연구 프로젝트 대화 */
  private talker(id: string): Stored {
    const c = this.must(id)
    if (c.rid === APP_RID || c.rid === CENTRAL_RID || c.machine) throw new WorkbenchError(403, t('프로젝트 대화끼리만 말합니다', 'Only conversations of a research project can message each other'))
    return c
  }
  isMain(id: string): boolean { return !!this.chats.get(id)?.main }

  /** 받을 수 없는 까닭 */
  private gone(c: Stored | undefined): NonNullable<Talked['why']> | undefined {
    return !c || c.machine ? 'missing' : c.archived || c.retired ? 'archived' : c.unopened ? 'unopened' : undefined
  }

  /** 보낸 쪽 대화에 한 줄 */
  private talkLine(c: Stored, to: { id: string; title: string }, what: TalkLine['what'], text: string, more: Partial<TalkLine> & { id: string }): void {
    c.items.push({ kind: 'talk', at: new Date().toISOString(), to: { id: to.id, title: to.title }, what, text, ...more })
    this.touch(c)
  }
  private setLine(a: TalkAsk, state: NonNullable<TalkLine['state']>, why?: TalkLine['why']): void {
    const c = this.chats.get(a.from), it = c?.items.find((x): x is TalkLine => x.kind === 'talk' && x.id === a.id)
    if (!c || !it) return
    it.state = state
    if (why) it.why = why
    this.touch(c)
  }
  /** 받는 대화의 말풍선 */
  private bubble(from: { id: string; title: string }, what: TalkFrom['what'], text: string, late = false): UserItem {
    return { kind: 'user', at: new Date().toISOString(), text, relayed: true, from: { id: from.id, title: from.title, what, ...(late && { late: true as const }) } }
  }

  /** chat_message: 부탁 · 알림 · 부탁의 답(replyTo) */
  message(id: string, b: TalkBody): Talked {
    const c = this.talker(id), l = this.ledgerOf()
    if (b.replyTo) return this.reply(c, b.to, b.replyTo, b.text)
    if (b.to === c.id) throw new WorkbenchError(400, t('자기 자신에게는 보내지 않습니다', 'A conversation cannot message itself'))
    const to = this.chats.get(b.to)
    if (to && to.rid !== c.rid) throw new WorkbenchError(403, t('다른 프로젝트의 대화에는 보내지 않습니다', 'Not sent: that conversation belongs to another project'))
    const why = this.gone(to)
    if (!to || why) {
      this.talkLine(c, { id: b.to, title: to?.title ?? b.to }, b.kind, b.text, { id: `t-${c.items.length}`, state: 'gone', why: why ?? 'missing' })
      return { result: 'gone', why: why ?? 'missing', to: to?.title ?? b.to }
    }
    const root = l.root(c.id)
    if (b.kind === 'tell') {
      l.post({ to: to.id, from: c.id, title: c.title, what: 'tell', text: b.text, root })
      l.save()
      to.items.push(this.bubble(c, 'tell', b.text)) // 화면에는 바로, 에이전트에게는 다음 차례에
      this.touch(to)
      this.talkLine(c, to, 'tell', b.text, { id: `t-${c.items.length}` })
      return { result: 'sent', to: to.title }
    }
    // 같은 부탁을 되풀이하면 앞의 것 하나로
    const same = l.waiting().find((a) => a.from === c.id && a.to === to.id && a.text === b.text)
    if (same) return { result: 'sent', ask: same.id, to: to.title }
    if (!l.reserve(root, 2)) { this.limited(c, root, { from: c.id, to: to.id, title: to.title, text: b.text }); return { result: 'limit', to: to.title } }
    const a = l.addAsk({ root, from: c.id, to: to.id, text: b.text })
    l.post({ to: to.id, from: c.id, title: c.title, what: 'ask', text: b.text, root, ask: a.id })
    l.save()
    this.talkLine(c, to, 'ask', b.text, { id: a.id, state: 'wait' })
    this.arm()
    this.deliverSoon(to.id, 0)
    return { result: 'sent', ask: a.id, to: to.title }
  }

  private reply(c: Stored, to: string, askId: string, text: string): Talked {
    const l = this.ledgerOf(), a = l.ask(askId)
    if (!a || a.to !== c.id || a.from !== to) throw new WorkbenchError(404, t('이 대화가 받은 부탁이 아닙니다. 알림에는 답하지 않습니다', 'Not a request this conversation received. Notices take no answer'))
    const x = this.chats.get(a.from), why = this.gone(x)
    const first = a.state === 'wait'
    if (first) { a.state = 'answered'; l.drop(l.posts(c.id).filter((p) => p.ask === a.id)) }
    if (!x || why) {
      l.save()
      this.talkLine(c, { id: a.from, title: x?.title ?? a.from }, 'answer', text, { id: `t-${c.items.length}`, state: 'gone', why: why ?? 'missing' })
      return { result: 'gone', why: why ?? 'missing', to: x?.title ?? a.from }
    }
    if (first) {
      l.post({ to: x.id, from: c.id, title: c.title, what: 'answer', text, root: a.root, ask: a.id })
      l.save()
      this.setLine(a, 'answered')
    } else { x.items.push(this.bubble(c, 'answer', text, true)); this.touch(x) } // 늦은 답 · 두 번째 답은 저장만
    this.talkLine(c, x, 'answer', text, { id: `t-${c.items.length}` })
    if (first) this.deliverSoon(x.id, 0)
    return { result: first ? 'sent' : 'late', to: x.title }
  }

  /** 중앙이 넘기는 요청이 정말 그 대화가 보낸 것인가 (열거나 보내기 전에) */
  protected override checkRequest(from: string): void {
    if (!this.ledgerOf().help(from)) throw new WorkbenchError(404, t('그 대화가 중앙에 보낸 요청이 없습니다', 'request: that conversation has not asked the central conversation (central_help). Pass the id from the wake-up, or leave it out'))
  }

  /** 중앙에 보낸 요청의 결과를 요청한 대화에 한 줄로 (12/18 피드백): 깨우지 않고 다음 차례에 읽힌다. 보관한 대화에는 남기지 않는다(false) */
  protected override helped(from: string, what: HelpResult, kid?: { id: string; title: string }, note?: string): boolean {
    const l = this.ledgerOf(), c = this.chats.get(from)
    if (what === 'taken' && kid && !l.addJob(kid.id, from)) return false // 같은 요청을 같은 대화에 이어 보냄
    // 맡은 대화가 끝난 것은 맡을 때 이미 처리됨: 그사이 새로 보낸 요청을 처리한 것으로 적지 않는다
    if (what === 'read') l.helpRead(from)
    else if (!kid || what === 'taken') l.helpDone(from)
    const text = note && oneLine(note, 300)
    const ok = !!c && !this.gone(c), to = kid ?? this.central()
    if (ok && to) {
      const by = kid ? `conversation ${kid.id} "${kid.title}"` : 'the central conversation'
      const say = { read: 'It read the request and ended its turn without naming a conversation for it yet. Do not send it again.', archived: `The conversation that took it was archived without a result (${by}).`, held: 'It was accepted; an app conversation opens for it when there is room.', taken: `It was handed to ${by}.`, done: `It is finished (${by}).`, declined: 'It was declined.' }[what]
      l.post({ to: from, from: to.id, title: to.title, what: 'help', text: text ? `${say} ${what === 'declined' ? 'Reason' : 'Result'}: ${text}` : say, root: l.root(from) })
      this.talkLine(c, to, what, text ?? '', { id: `t-${c.items.length}` })
    }
    l.save()
    return ok
  }

  /**
   * 주 대화의 chat_open: 그 대화의 프로젝트에 하위 대화를 연다. 하위 대화는 열지 못한다 (세 층이 생기지 않게).
   * taskId면 있는 작업을 넘긴다 (12/26): 연 대화가 그 작업을 맡고, 목표 · 완료 조건 · 계획 · 참고 자료는 작업 파일에서 읽는다.
   * agent · model · effort는 길(routes/agentCentral.ts)이 openPick으로 확인한 값이다 (12/28)
   * record면 이 차례에 답을 받은 기록을 넘긴다 (2027-01-01): 연 대화가 그 기록의 대화가 되어 답을 적고, 주 대화의 글은 기록에 옮기지 않는다.
   * late = 사용자가 차례 카드에서 더 허락해 앱이 다시 여는 때: 주 대화의 그 차례는 이미 끝났다
   */
  openByMain(id: string, b: KidOpenBody, late = false): KidOpened {
    const c = this.talker(id), l = this.ledgerOf()
    if (!c.main) throw new WorkbenchError(403, t('프로젝트의 주 대화만 대화를 엽니다', 'Only the main conversation of a project opens conversations'))
    // 넘기지 못할 작업이면 예산을 쓰기 전에 거절한다
    const task = b.taskId ? this.kidTask?.(c.rid, b.taskId) : undefined
    if (b.taskId && !task) throw new WorkbenchError(409, t('이 앱에서는 작업을 넘길 수 없습니다', 'Tasks cannot be handed over in this app'))
    const rec = b.record, isIt = (a: { rid: string; target: string; id: string }) => a.rid === c.rid && a.target === rec?.target && a.id === rec.id
    if (rec && (!late && !c.originAsks?.some(isIt) || this.recordChat(c.rid, rec.target, rec.id))) throw new WorkbenchError(409, t('이 차례에 답을 받은 기록만 넘깁니다', 'record: only a record whose answer you received in this turn, and that no conversation holds, can be handed over'))
    if (b.work) this.checkWork(c, b.work)
    const title = b.title ?? task?.title ?? '', words = b.task ?? '', pick = pickOf(b)
    const root = l.root(c.id)
    if (!l.reserve(root, 1)) { this.limited(c, root, { from: c.id, title, text: words, ...(b.taskId && { taskId: b.taskId }), ...(b.work && { work: b.work }), ...(rec && { record: rec }), ...pick }); return { result: 'limit', title } }
    const prompt = task ? [task.prompt, ...(words ? [`The main conversation adds:\n\n${words}`] : [])].join('\n\n') : words
    let made: Chat
    try { made = this.create({ rid: c.rid, text: [words, task?.shown].filter(Boolean).join('\n\n') || title, title, scope: { kind: 'project' }, write: 'notes', ...pick }, { openedBy: { kind: 'chat', id: c.id, title: c.title }, ...(rec && { record: rec }) }, openPrompt(c, rec ? `${prompt}\n\n${RECORD_HELD}` : prompt)) } catch (e) { l.refund(root, 1); throw e }
    task?.held(made.id, made.agent)
    const kid = this.must(made.id), first = kid.items.find((it): it is UserItem => it.kind === 'user')
    if (first) { first.relayed = true; first.from = { id: c.id, title: c.title, what: 'open' }; delete first.point }
    if (rec) {
      kid.recordTurn = true // 첫 차례의 마지막 글이 기록의 답이 된다
      const left = c.originAsks?.filter((a) => !isIt(a))
      if (left?.length) c.originAsks = left; else delete c.originAsks
    }
    l.join(kid.id, root)
    l.save()
    this.touch(kid)
    this.talkLine(c, kid, 'open', words || title, { id: `t-${c.items.length}` })
    if (b.work) this.linkWork(c, b.work, kid)
    return { result: 'opened', id: kid.id, title: kid.title }
  }

  /** 주 대화가 연 하위 대화의 검토가 모두 끝남 (명세 168): 주 대화에 한 줄. 깨우지 않고 다음 차례에 수만 읽힌다. 검토 글은 사용자가 넘긴다 */
  protected override reviewsDone(c: Stored, reviews: readonly Extract<ChatItem, { kind: 'review' }>[]): void {
    super.reviewsDone(c, reviews)
    const main = c.openedBy?.kind === 'chat' ? this.chats.get(c.openedBy.id) : undefined
    if (this.closing || !main?.main || main.rid !== c.rid || this.gone(main) || !this.chats.has(c.id)) return
    const counts = reviews.map((r): ReviewCount => (r.text === undefined ? { by: r.by, fix: 0, look: 0, failed: true } : { by: r.by, ...reviewCounts(r.text) }))
    const l = this.ledgerOf(), say = (r: ReviewCount) => `${reviewerName(r.by)}: ${reviewSaid(r)}`
    l.post({ to: main.id, from: c.id, title: c.title, what: 'review', text: `${counts.map(say).join('; ')}.`, root: l.root(main.id) })
    l.save()
    this.talkLine(main, c, 'review', '', { id: `t-${main.items.length}`, reviews: counts })
  }

  /** 예산이 모자람: 뿌리 대화에 카드 하나. 이미 열려 있으면 거기에 더하고, 사용자가 멈췄으면 다시 묻지 않는다 */
  private limited(c: Stored, root: string, b: TalkBlocked): void {
    const l = this.ledgerOf()
    if (l.isStopped(root)) return
    const r = this.chats.get(root)
    // 뿌리 대화를 보관했거나 지웠으면 보내려던 대화가 뿌리를 잇는다 (쓴 차례는 그대로)
    const at = r && !this.gone(r) ? r : c
    if (at.id !== root) { l.join(at.id, at.id); l.renew(at.id); l.reserve(at.id, TALK_TURNS); l.save() }
    const open = at.items.find((x): x is TurnsCard => x.kind === 'turns' && !x.answer)
    if (!open) at.items.push({ kind: 'turns', at: new Date().toISOString(), id: `turns-${Date.now().toString(36)}-${at.items.length}`, blocked: [b] })
    else if (!open.blocked.some((x) => x.from === b.from && x.to === b.to && x.text === b.text && x.taskId === b.taskId)) open.blocked.push(b)
    this.touch(at)
  }

  /** 카드의 답 (화면의 길만). more면 새 예산으로 보내지 못한 말을 앱이 보낸다 */
  answerTurns(id: string, b: TurnsAnswerBody): Chat {
    const c = this.must(id), l = this.ledgerOf()
    const card = c.items.find((x): x is TurnsCard => x.kind === 'turns' && x.id === b.card)
    if (!card || card.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    card.answer = b.answer
    card.answeredAt = new Date().toISOString()
    if (b.answer === 'stop') l.stop(c.id); else l.renew(c.id)
    l.save()
    this.touch(c)
    if (b.answer === 'more') for (const x of card.blocked) {
      const from = this.chats.get(x.from)
      if (!from || this.gone(from)) continue
      // 그사이 사용자가 그 대화에 말했으면 그 대화는 제 예산을 쓴다
      try { if (x.to) this.message(x.from, { kind: 'ask', to: x.to, text: x.text }); else this.openByMain(x.from, { title: x.title, task: x.text, ...(x.taskId && { taskId: x.taskId }), ...(x.work && { work: x.work }), ...(x.record && { record: x.record }), ...pickOf(x) }, true) } catch { /* 하나가 안 되어도 나머지는 보낸다 */ }
    }
    return wireOf(c)
  }

  /** 사용자가 입력란에서 말함(typed): 그 대화가 새 예산의 뿌리. 모아 둔 말은 사용자의 말 앞에 함께 읽힌다 */
  override send(id: string, m: ChatMessageBody, prompt?: string): Chat {
    const c = this.must(id), body: SendBody = m, l = this.ledgerOf()
    if (body.typed) {
      l.fresh(id)
      const card = c.items.find((x): x is TurnsCard => x.kind === 'turns' && !x.answer)
      if (card) { card.answer = 'spoke'; card.answeredAt = new Date().toISOString() }
      l.save()
    } else if (body.ask) { l.fresh(id); l.save() } // 사용자가 기록에 단 글도 사용자의 말이다
    const posts = LIVE.has(c.state) || CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage' ? [] : l.posts(id)
    if (!posts.length) return super.send(id, m, prompt)
    // 중앙이 전한 말에 「사용자가 씀」을 붙이지 않는다: 누가 한 말인지는 그 말의 머리가 밝힌다 (agentConfirmCard.ts와 같은 글)
    const next = body.relayed ? '[End of the automatic message. The next message starts here:]' : '[The user writes:]'
    return this.withPosts(c, posts, () => super.send(id, m, `${posts.map(talkPrompt).join('\n\n')}\n\n${next}\n${prompt ?? promptOf(m.text, m.attach)}`))
  }

  /** 모아 둔 말을 꺼내 말풍선으로 보이고 보낸다. 보내지 못하면 되돌린다 */
  private withPosts(c: Stored, posts: TalkPost[], go: () => Chat): Chat {
    const l = this.ledgerOf(), was = c.items.length
    for (const p of posts) if (p.what === 'ask' || p.what === 'answer') c.items.push(this.bubble({ id: p.from, title: p.title }, p.what, p.text)) // 알림은 받은 때 이미 보였다
    l.drop(posts)
    try { const out = go(); l.save(); return out } catch (e) { c.items.splice(was); l.putBack(posts); throw e }
  }

  private deliverSoon(id: string, ms: number): void {
    const m = (this.talkTimers ??= new Map()), at = Date.now() + ms, was = m.get(id)
    if (was && was.at <= at) return
    if (was) clearTimeout(was.timer) // 더 이른 때로 당긴다
    const timer = setTimeout(() => { m.delete(id); this.deliver(id) }, ms)
    timer.unref?.()
    m.set(id, { at, timer })
  }

  /** 모아 둔 말로 대화를 깨운다. 깨우지 못할 때면 그대로 두고, 상태가 바뀌면(touch) 다시 온다 */
  private deliver(id: string): void {
    const c = this.chats.get(id), l = this.ledgerOf(), posts = l.posts(id)
    if (this.closing || !posts.some((p) => !quietPost(p))) return
    const why = this.gone(c)
    if (!c || why) {
      for (const p of posts) {
        const a = p.what === 'ask' && p.ask ? l.ask(p.ask) : undefined
        if (a?.state !== 'wait') continue
        a.state = 'none'
        l.refund(a.root, 1) // 답 차례는 부탁한 대화에 알리는 데 쓴다
        this.setLine(a, 'gone', why ?? 'missing')
        l.post({ to: a.from, from: a.to, title: c?.title ?? a.to, what: 'none', text: a.text, root: a.root, ask: a.id, gone: true })
        this.deliverSoon(a.from, 0)
      }
      l.drop(posts)
      l.save()
      return
    }
    if (LIVE.has(c.state) || waitCard(c) || this.stoppedByUser(id)) return
    const root = posts.find((p) => !quietPost(p))!.root
    const shown = posts.filter((p) => p.what === 'ask' || p.what === 'answer'), last = shown.at(-1)
    const none = t('자동 알림 · 부탁한 대화에서 답이 오지 않음', 'Automatic · no answer to the request')
    try {
      // 마지막 말은 보내기가 말풍선을 만들고, 앞의 말은 먼저 놓는다
      this.withPosts(c, posts, () => {
        if (last) c.items.pop()
        const out = super.send(id, { text: last?.text ?? none, relayed: true }, posts.map(talkPrompt).join('\n\n'))
        const it = [...c.items].reverse().find((x): x is UserItem => x.kind === 'user')
        if (it) {
          if (last) it.from = this.bubble({ id: last.from, title: last.title }, last.what === 'ask' ? 'ask' : 'answer', '').from
          else { it.auto = true; delete it.relayed }
          delete it.point // 되돌리기는 사용자 말에만
        }
        return out
      })
      l.join(id, root)
      l.save()
      this.touch(c)
    } catch { this.deliverSoon(id, 60_000) } // 지금 열 수 없음: 1분 뒤 다시
  }

  /** 다음 기한에 맞춰 시계를 건다 */
  private arm(): void {
    if (this.dueTimer) clearTimeout(this.dueTimer)
    const next = Math.min(...this.ledgerOf().waiting().map((a) => a.due))
    if (!Number.isFinite(next) || this.closing) return
    this.dueTimer = setTimeout(() => this.expireTalks(), Math.max(0, next - Date.now()))
    this.dueTimer.unref?.()
  }

  /** 기한이 지난 부탁을 「답 없음」으로 닫고, 예약해 둔 답 차례로 부탁한 대화에 한 번 알린다 */
  expireTalks(now = Date.now()): void {
    if (this.closing) return
    const l = this.ledgerOf()
    for (const a of l.waiting().filter((x) => x.due <= now)) {
      a.state = 'none'
      const unread = l.posts(a.to).filter((p) => p.ask === a.id)
      if (unread.length) { l.drop(unread); l.refund(a.root, 1) }
      this.setLine(a, 'none')
      l.post({ to: a.from, from: a.to, title: this.chats.get(a.to)?.title ?? a.to, what: 'none', text: a.text, root: a.root, ask: a.id })
      this.deliverSoon(a.from, 0)
    }
    l.save()
    this.arm()
  }

  /** 상태가 바뀔 때마다: 차례가 끝났거나 카드에 답했으면 모아 둔 말을 전한다 */
  protected override touch(c: Stored): void {
    super.touch(c)
    if (!LIVE.has(c.state) && this.ledgerOf().posts(c.id).some((p) => !quietPost(p))) this.deliverSoon(c.id, this.talkMs)
  }

  /** 앱이 다시 켜졌다: 지난 기한을 닫고, 전하지 못한 말을 다시 전한다 */
  override resumeRestarted(): number {
    const n = super.resumeRestarted()
    this.expireTalks()
    for (const id of this.ledgerOf().loud()) this.deliverSoon(id, this.talkMs)
    return n
  }

  override stopAll(): void {
    if (this.dueTimer) clearTimeout(this.dueTimer)
    for (const x of this.talkTimers?.values() ?? []) clearTimeout(x.timer)
    super.stopAll()
  }
}
