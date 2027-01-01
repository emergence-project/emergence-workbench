/**
 * 피드백 카드를 여는 · 답하는 길 (12/1, 카드의 일 자체는 agentFeedbackCard.ts). 중앙 대화(agentCentral.ts)와 방(agentRoom.ts) 사이의 한 겹이다:
 * agentCentral.ts가 줄 수 한도에 닿아 있어 MockupChats처럼 따로 둔다
 */
import { LIBRARY_RID, myGuideOfFile } from '@rw/core'
import { APP_RID, CENTRAL_RID } from '@rw/core/contract/agentChats'
import type { GuideCard, GuideCardAnswerBody, GuideCardAskBody } from '@rw/core/contract/agentGuideCard'
import type { CentralFreshDraft, Chat, ChatMessageBody, FeedbackCardAnswerBody, FeedbackCardAsked, FeedbackCardReviseBody, FeedbackCardText, ProjectCardAnswerBody, ProjectCardAskBody, SendCardAnswerBody, SendCardAskBody, SendToProjectBody, SendToProjectDone } from '@rw/core/contract/agentChats'
import type { SettingAnswerBody, SettingAskBody, SettingAsked, SettingRows } from '@rw/core/contract/agentSettingCard'
import { CentralChats } from './agentCentral.js'
import { centralStartTask, centralStartText, type StartPlace } from './centralStart.js'
import { ensureMain, freshMain, freshMainDraft, followState, interviewMain, interviews, interviewTask, isOldMain, mainTask, openMain, opensMain, relayedMain, setMain, unshelve, yieldMain, type MainHost } from './agentMainChat.js'
import { rowOf, wireOf, type SendBody, type Stored } from './agentChatsBase.js'
import { answerFeedbackCard, feedbackCardNote, openFeedbackCard, openFeedbackCards, reviseFeedbackCard, type FeedbackCard } from './agentFeedbackCard.js'
import { answerProjectCard, firstTask, openProjectCard, openProjectCards, projectCardNote, tidyProject } from './agentProjectCard.js'
import { answerSendCard, openSendCard, openSendCards, sendCardNote, sendTask, sendText, sendTitle, tidySend } from './agentSendCard.js'
import { answerSettingCard, draftSettingCard, openSettingCard, openSettingCards, settingCards, settingNote, settingRows, type SettingReader } from './agentSettingCard.js'
import type { Answered } from './agentInfoCard.js'
import { applyGuideEdits, guideCardNote, guideCardOf, guideScope, openGuideCard, openGuideCards, type GuideDoor } from './agentGuideCard.js'
import { LIVE, promptOf } from './agentChats.js'
import { CC_COMMAND } from './agentPrompts.js'
import { t } from './i18n.js'
import { ConflictError, WorkbenchError } from './workbench.js'

/** 고침을 넣어 본다. 앱 지침은 대화를 연 뒤 바뀌었을 수 있고 에이전트가 읽을 파일이 없으므로, 맞지 않으면 지금 글을 함께 준다 (명세 157) */
function guideEdits(raw: string, b: GuideCardAskBody): ReturnType<typeof applyGuideEdits> {
  try { return applyGuideEdits(raw, b.edits, undefined, b.file) } catch (e) {
    if (!(e instanceof WorkbenchError) || !myGuideOfFile(b.file)) throw e
    throw new WorkbenchError(e.status, `${e.message}\n\n${t('지금 글', 'The text now')}:\n\n${raw}`)
  }
}

export class FeedbackCardChats extends CentralChats {
  // 부모 생성자가 요약을 만들 수 있어 필드 초기값 대신 처음 쓸 때 만든다
  private cardsTold?: Set<string>
  private projectsTold?: Set<string>
  private sendsTold?: Set<string>
  /** 지금 파일에 넣는 중인 지침 제안 카드 (두 번 누름) */
  private guidesBusy?: Set<string>

  /**
   * feedback_add: 피드백 파일에 쓰지 않고 그 대화에 카드를 연다. 누가 이 길을 부르든 결과는 사용자에게 묻는 카드뿐이다.
   * chat = 중앙이 아닌 앱 안 대화(12/2 사용자 「대화에서 명시적으로 요청한 것은 바로 피드백 카드로」), 없으면 중앙 대화
   */
  feedbackCardAsk(b: FeedbackCardText & { chat?: string }): FeedbackCardAsked {
    if (!this.deps.feedback) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const c = b.chat ? this.must(b.chat) : this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { card, opened } = openFeedbackCard(c, { kind: b.kind, target: b.target, text: b.text })
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** feedback_revise: 카드를 연 대화가 답 전의 카드를 고치거나 거둔다 (12/14). 올리기는 여전히 사용자만 */
  feedbackCardRevise(b: FeedbackCardReviseBody): FeedbackCardAsked {
    const c = b.chat ? this.must(b.chat) : this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const card = reviseFeedbackCard(c, b)
    this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** 사용자가 카드에 답한다 (화면의 길만 부른다, routes/agentCentral.ts). 답한 카드를 함께 돌려준다 (올렸으면 부르는 쪽이 올리기 · 맡기기를 건다) */
  feedbackCardAnswer(id: string, b: FeedbackCardAnswerBody, version?: string): { chat: Chat; card: FeedbackCard } {
    const c = this.must(id)
    const fb = this.deps.feedback
    const card = answerFeedbackCard(c, b, fb && { dir: fb.dir, ...(version && { version }) })
    this.touch(c)
    return { chat: wireOf(c), card }
  }

  /** project_propose (12/14 피드백 14:38): 중앙 대화에 프로젝트 제안 카드를 연다. 아무것도 만들지 않는다. fallbackParent = 만들 곳을 적지 않았을 때 (등록된 프로젝트들의 폴더) */
  projectCardAsk(b: ProjectCardAskBody, fallbackParent: string): FeedbackCardAsked {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { card, opened } = openProjectCard(c, tidyProject(b, fallbackParent))
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** 사용자가 프로젝트 제안 카드에 답한다 (화면의 길만). 만들었으면 그 프로젝트의 대화를 열어 제안을 첫 지시로 넘긴다 (못 열어도 만든 것은 그대로) */
  async projectCardAnswer(id: string, b: ProjectCardAnswerBody): Promise<Chat> {
    const c = this.must(id)
    const card = answerProjectCard(c, b)
    this.touch(c)
    if (card.answer === 'made' && card.rid) {
      try {
        // 새 프로젝트의 첫 대화가 곧 주 대화다 (12/15 예외 점검: 따로 만들면 새 프로젝트에 대화가 둘 생긴다)
        // 빈 프로젝트면 인터뷰부터 하고, 제안한 첫 주제는 그 뒤에 이어 한다 (명세 171)
        const lang = this.mainHost.lang(), first = firstTask(card.proj)
        const r = await this.openOrHold({ role: 'project', title: card.proj.title.slice(0, 60), task: interviews(this.mainHost, card.rid) ? interviewTask(lang, first) : `${mainTask(lang)}\n\n${first}`, project: card.rid })
        if (r.kid) { card.kid = r.kid.id; this.touch(c); this.setMain(r.kid.id, true) }
      } catch { /* 대화를 못 열면 카드에 링크가 없을 뿐: 중앙이 소식을 듣고 연다 */ }
    }
    return wireOf(c)
  }

  /** project_send (12/15): 중앙 대화에 프로젝트로 보내기 카드를 연다. 아무것도 보내지 않는다. titleOf = 등록된 프로젝트의 이름 (없으면 undefined) */
  sendCardAsk(b: SendCardAskBody, titleOf: (rid: string) => string | undefined): FeedbackCardAsked {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const title = titleOf(b.project)
    if (title === undefined) throw new WorkbenchError(404, t(`프로젝트 ${b.project}를 찾지 못했습니다. project_list의 id를 쓰세요`, `Project ${b.project} not found. Use an id from the project list`))
    const { card, opened } = openSendCard(c, tidySend({ rid: b.project, title, text: b.text, ...(b.why && { why: b.why }) }))
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** 사용자가 보내기 카드에 답한다 (화면의 길만). 보냈으면 그 프로젝트의 새 대화를 열어 글을 첫 지시로 넘긴다 */
  async sendCardAnswer(id: string, b: SendCardAnswerBody, titleOf: (rid: string) => string | undefined): Promise<Chat> {
    const c = this.must(id)
    const card = answerSendCard(c, b, titleOf)
    this.touch(c)
    if (card.answer === 'sent') {
      try {
        if (b.to) { card.kid = this.sendInto(b.to, card.send.rid, card.send.text, c.title); card.into = true }
        else card.kid = (await this.sendToProject({ rid: card.send.rid, text: card.send.text, from: c.id })).kid
        this.touch(c)
      } catch (e) {
        // 못 열면 보내지 않은 것: 카드를 다시 답할 수 있게 되돌리고 까닭을 화면에 보인다
        delete card.answer; delete card.answeredAt; delete card.into
        this.touch(c)
        throw e
      }
    }
    return wireOf(c)
  }

  /** 사용자가 카드에서 고른, 그 프로젝트의 열린 대화에 글을 넘긴다 (12/15 사용자 「카드에서 내가 고름」). 받은 대화 id */
  private sendInto(id: string, rid: string, text: string, from: string): string {
    const k = this.chats.get(id)
    if (!k || k.rid !== rid || k.archived || k.machine) throw new WorkbenchError(409, t('받을 대화가 그 프로젝트의 열린 대화가 아닙니다. 카드에서 다시 고르세요', 'The receiving conversation is not an open conversation of that project. Pick again on the card'))
    this.openMain(id) // 사용자가 고른 것: 열지 않은 주 대화면 기본 점검부터 (이미 열었으면 그대로)
    this.send(id, { text: sendText(text, from) }, sendTask(text, from))
    return id
  }

  /** 보내기 카드의 「보내기」: 그 프로젝트의 새 대화를 열어 글을 넘긴다 */
  async sendToProject(b: SendToProjectBody): Promise<SendToProjectDone> {
    const from = b.from && this.chats.has(b.from) ? this.must(b.from).title : undefined
    const kid = await this.openKid({ role: 'project', title: sendTitle(b.text), task: sendTask(b.text, from), project: b.rid })
    return { kid: kid.id }
  }

  /** settings_read의 제안할 수 있는 설정 (명세 139) */
  settingList(read: SettingReader): Promise<SettingRows> { return settingRows(read) }

  /** setting_propose (명세 139): 중앙 대화에 설정 제안 카드를 연다. 아무것도 바꾸지 않는다 */
  async settingCardAsk(b: SettingAskBody, read: SettingReader): Promise<SettingAsked> {
    const card = await draftSettingCard(b, read), c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { opened, ...asked } = openSettingCard(c, card)
    if (opened) this.touch(c)
    return asked
  }

  /** 사용자가 설정 카드에 답한다 (화면의 길만, routes/agentSettingCard.ts) */
  async settingCardAnswer(id: string, b: SettingAnswerBody, read: SettingReader): Promise<Chat> {
    const c = this.must(id)
    await answerSettingCard(c, b, read)
    this.touch(c)
    return wireOf(c)
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...settingCards(c).map((card) => ({ card, note: () => settingNote(card) }))]
  }

  /** guide_propose (명세 126): 지침 제안 카드를 연다. 파일은 그대로다. chat이 없으면 중앙(공통 규칙) */
  async guideCardAsk(asked: GuideCardAskBody, door: GuideDoor): Promise<FeedbackCardAsked> {
    const c = asked.chat ? this.must(asked.chat) : this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    guideScope(c.rid, asked.file, !!c.scope.app)
    const doc = await door.read(c.rid, asked.file), b = { ...asked, edits: door.shape?.(c.rid, asked.file, asked.edits) ?? asked.edits }
    const { body } = guideEdits(doc.body, b)
    await door.check?.(c.rid, b.file, body, doc.hash)
    if (b.replaces && doc.fresh !== 'decision') throw new WorkbenchError(400, t('replaces는 새 결정을 낼 때만 씁니다', 'replaces is only for a new decision'))
    const { card, opened, replaced } = openGuideCard(c, b, doc, b.replaces ? await door.replaced?.(c.rid, b.replaces) : undefined, door.safety?.(b.file, body), this.guidesBusy)
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id, ...(replaced && { replaced }) }
  }

  /**
   * 사용자가 지침 제안 카드에 답한다 (화면의 길만). 승인이면 파일에 넣고, 제안한 뒤 파일이 바뀌었거나 없어졌으면 넣지 않고 그렇게 적는다.
   * 의견(note)이 있으면 어느 답이든 그 결과와 함께 바로 대화에 보낸다 (12/28). 없으면 전처럼 다음 말 앞에 붙는다
   */
  async guideCardAnswer(id: string, b: GuideCardAnswerBody, door: GuideDoor): Promise<Chat> {
    const c = this.must(id), card = guideCardOf(c, b.card), busy = (this.guidesBusy ??= new Set())
    if (b.answer === 'say' && !b.note) throw new WorkbenchError(400, t('보낼 의견이 없습니다', 'A comment is required'))
    if (busy.has(card.id)) throw new WorkbenchError(409, t('이미 넣는 중입니다', 'It is already being written'))
    busy.add(card.id)
    try {
      if (b.answer === 'reject') card.answer = 'rejected'
      else if (b.answer === 'say') card.answer = 'said'
      else {
        const { file, hash, edits, replaces } = card.guide
        guideScope(c.rid, file, !!c.scope.app)
        try {
          const doc = await door.read(c.rid, file)
          if (doc.hash !== hash) card.answer = 'stale'
          else {
            const { body, parts } = applyGuideEdits(doc.body, edits, b.texts, file)
            // 사용자가 카드에서 고친 글이 카드에 보이지 않은 안전 규칙을 더 빼면 넣지 않고 알린다 (명세 157)
            const lost = b.texts ? door.safety?.(file, body).filter((l) => !card.guide.safety?.includes(l)) ?? [] : []
            if (lost.length) throw new WorkbenchError(400, t(`고친 글에 안전 규칙이 그대로 없습니다. 그 줄을 남기거나, 앱 문서의 에이전트 지침에서 수정하세요: ${lost.join(' / ')}`, `Your edit leaves out a safety rule. Keep the line, or edit the guide in App docs › Agent guidance: ${lost.join(' / ')}`))
            const { unpushed } = await door.write(c.rid, file, body, hash, replaces)
            card.answer = 'applied'
            if (unpushed) card.unpushed = true
            if (b.texts?.some((x, i) => x !== parts[i]?.new)) card.texts = b.texts
          }
        } catch (e) {
          if (!(e instanceof ConflictError) && !(e instanceof WorkbenchError && e.status === 404)) throw e
          card.answer = 'stale'
        }
      }
      card.answeredAt = new Date().toISOString()
      if (b.note) card.note = b.note
      this.touch(c)
      if (b.note) return this.guideNoteSend(c.id, card, b.note, c.rid === APP_RID)
    } finally { busy.delete(card.id) }
    return wireOf(c)
  }

  /** 의견을 카드의 결과와 함께 보낸다. 못 보내면: 의견만이면 카드를 다시 열고 까닭을 알리고, 파일에 답이 난 뒤면 다음 말 앞에 붙게 둔다 */
  private guideNoteSend(id: string, card: GuideCard, note: string, app: boolean): Chat {
    const say: SendBody = { text: note, typed: true }
    try { return this.send(id, say, guideCardNote([card], { app })) } catch (e) {
      const c = this.must(id)
      delete card.told
      if (card.answer === 'said') { delete card.answer; delete card.answeredAt; delete card.note; this.touch(c); throw e }
      this.touch(c)
      return wireOf(c)
    }
  }

  /** 프로젝트의 주 대화 (agentMainChat.ts, 12/15 사용자): 정하기 · 프로젝트를 처음 열 때 만들기 */
  setMain(id: string, main: boolean): Chat { return setMain(this.mainHost, id, main) }
  ensureMain(rid: string): Chat | undefined { return ensureMain(this.mainHost, rid) }
  /** 사용자가 인터뷰로 시작하기를 고름 (「에이전트와 만들기」, 명세 171) */
  interviewMain(rid: string, context?: string): Chat { return interviewMain(this.mainHost, rid, context) }
  /** 시작하기를 마친 사용자를 중앙이 이어서 안내한다 (명세 171, centralStart.ts). 주 대화는 만들어만 두고 열지 않는다. library = 라이브러리 폴더가 있다 */
  startCentral(rid: string | undefined, library: boolean): Chat {
    const place = (at: string): StartPlace | undefined => {
      this.ensureMain(at)
      const c = [...this.chats.values()].find((x) => x.rid === at && x.main && !x.machine && !x.archived)
      return c && { title: c.title, id: c.id, ...(c.unopened && { opens: interviews(this.mainHost, at, c.id) ? 'interview' : 'check' }) }
    }
    const project = rid === undefined ? undefined : place(rid), lib = library ? place(LIBRARY_RID) : undefined
    const s = { ...(project && { project }), ...(lib?.opens === 'interview' && { library: lib }) }
    return this.talkTask(centralStartText(s), centralStartTask(this.mainHost.lang(), s))
  }
  /** 보관 · 꺼내기: 주 대화의 「앱이 보관함」 표시는 지운다 (agentMainChat.ts followState가 그 뒤에 다시 단다) */
  override archive(id: string, archived: boolean): Chat {
    const c = this.chats.get(id)
    if (c && isOldMain(c) && !archived) throw new WorkbenchError(409, t('옛 주 대화는 보관함에서 꺼내지 않고 읽기만 합니다', 'An earlier main conversation stays in the archive: read it, do not restore it'))
    if (c) unshelve(c)
    const out = super.archive(id, archived), now = this.chats.get(id)
    if (!archived && now && yieldMain(this.mainHost, now)) { this.touch(now); return wireOf(now) } // 새 주 대화가 이미 있으면 꺼낸 것은 보통 대화로
    return out
  }
  openMain(id: string): Chat { return openMain(this.mainHost, id) }
  /** 주 대화 새로 시작 (중앙과 같은 창: 넘길 요약을 고쳐 새 주 대화로) */
  freshMainDraft(id: string): CentralFreshDraft { return freshMainDraft(this.mainHost, id) }
  freshMain(id: string, text: string): Chat { return freshMain(this.mainHost, id, text) }
  /** 열어 보지 않은 주 대화에 사용자의 말이 오면(입력란 · 보내기 카드) 기본 점검을 먼저 시작하고, 그 말은 그 차례에 이어 읽는다. 중앙이 전한 말은 점검 없이 간다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.chats.get(id)
    if (c && isOldMain(c)) throw new WorkbenchError(409, t('옛 주 대화는 읽기만 합니다. 지금 주 대화에 말하세요', 'An earlier main conversation is read-only. Talk to the current main conversation'))
    if (c && opensMain(c, m)) this.openMain(id)
    else if (c?.unopened && !c.items.length) prompt = `${relayedMain(c.rid)}\n\n${prompt ?? promptOf(m.text, m.attach)}`
    // 답이 난 지침 제안 카드를 다음 말 앞에 한 번 알린다 (중앙은 reviewLine이 알린다). 명령과 일하는 중에 온 말에는 붙이지 않고 다음으로 미룬다
    if (!c || c.rid === CENTRAL_RID || LIVE.has(c.state) || CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage') return super.send(id, m, prompt)
    const fresh = c.items.filter((it) => it.kind === 'guide' && it.answer && !it.told), note = guideCardNote(fresh, { app: c.rid === APP_RID })
    if (!note) return super.send(id, m, prompt)
    try { return super.send(id, m, `${note}\n\n${prompt ?? promptOf(m.text, m.attach)}`) } catch (e) {
      for (const it of fresh) if (it.kind === 'guide') delete it.told
      throw e
    }
  }
  /** 프로젝트 진행 상태가 바뀐 뒤 (완료면 주 대화 보관, 되돌리면 꺼냄). rid가 없으면 모든 프로젝트 (정리 때) */
  followState(rid?: string): number { return followState(this.mainHost, rid) }
  private readonly mainMaking = new Set<string>()
  private get mainHost(): MainHost {
    return { chats: this.chats, making: this.mainMaking, must: (id) => this.must(id), touch: (c) => this.touch(c), title: (rid) => this.deps.project(rid).title, state: (rid) => this.deps.project(rid).state ?? 'active', bare: (rid) => this.deps.bare?.(rid) ?? false, lang: () => this.deps.lang?.() ?? 'ko', hold: (b) => this.create(b, { hold: true, openedBy: { kind: 'app' } }), make: (b, prompt) => this.create(b, { openedBy: { kind: 'user' } }, prompt), send: (id, text, prompt) => { const m: SendBody = { text, app: true }; return this.send(id, m, prompt) }, remove: (id) => this.remove(id), archive: (id, archived) => this.archive(id, archived), save: (c) => { this.write(c); this.deps.notify(rowOf(c)) } }
  }

  /**
   * 중앙 새로 시작 (12/1 검토): 답 없는 피드백 카드를 새 중앙으로 옮긴다. 옛 중앙은 보관되어 카드가 보이지 않게 되고, 답 소식도 새 중앙이 들어야 한다.
   * 옮기지 못해도 새로 시작은 그대로 둔다(카드는 옛 중앙에 남아 보관함에서 답할 수 있다)
   */
  override freshStart(from: string, text: string): Chat {
    const made = super.freshStart(from, text)
    // 옛 중앙은 보관되며 줄이 압축될 수 있다: must로 풀어 읽는다
    const old = this.chats.has(from) ? this.must(from) : undefined, c = this.chats.get(made.id)
    const open = old && c && old !== c ? [...openFeedbackCards(old.items), ...openProjectCards(old.items), ...openSendCards(old.items), ...openSettingCards(old.items), ...openGuideCards(old.items)] : []
    if (!old || !c || !open.length) return made
    old.items = old.items.filter((it) => !open.some((x) => x === it))
    c.items.push(...open)
    this.touch(old)
    this.touch(c)
    return wireOf(c)
  }

  /** 중앙의 요약 앞에 붙는 줄에 카드 소식을 더한다: 기다리는 카드와, 사용자가 답한 카드를 한 번씩 (중앙이 올라갔는지 모른 채 말하지 않게) */
  protected override reviewLine(): string {
    const c = this.central(), guides = c ? guideCardNote(c.items, { waiting: true }) : ''
    return `${super.reviewLine()}${guides && `\n${guides}`}${c ?feedbackCardNote(c.items, (this.cardsTold ??= new Set())) + projectCardNote(c.items, (this.projectsTold ??= new Set())) + sendCardNote(c.items, (this.sendsTold ??= new Set())) : ''}`
  }
}
