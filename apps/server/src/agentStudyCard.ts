/**
 * 공부 주제를 에이전트와 정하고 조율한다 (명세 181 PR 2). study_propose는 카드만 연다: 「이대로 만들기」 · 「적용」을 누르기 전에는 study/에 아무것도 쓰지 않는다 (C8).
 * - 정하는 중인 대화에는 표시(study)를 둔다. 공부 화면은 그 표시로 초안과 하단 띠를 보인다. 안에 답하거나 그만두면 지운다. 대화는 남아 이어 말할 수 있다.
 * - 한 대화에는 답하지 않은 안이 하나다: 새 안이 옛 안을 대신한다.
 * - 적기와 답 적기가 한 번에 끝나(동기) 두 번 눌러도 주제는 하나다. await를 넣지 않는다.
 * - 답은 대화를 깨우지 않고, 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts send).
 */
import crypto from 'node:crypto'
import { LIBRARY_RID, STUDY_ABOUT, STUDY_REF_USES } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import type { StudyAskBody, StudyAsked, StudyBase, StudyCard, StudyCardAnswerBody, StudyDraft, StudyKeep, StudyKeepNote, StudyNoteAskBody, StudyNoteAsked, StudyTalk, StudyTalkBody } from '@rw/core/contract/studyCard'
import { LIVE, now, wireOf, type SendBody, type Stored } from './agentChatsBase.js'
import type { Answered } from './agentInfoCard.js'
import { CC_COMMAND, promptOf } from './agentPrompts.js'
import { ScreenChats } from './agentScreenCard.js'
import { t, type Lang } from './i18n.js'
import { applyStudy, createStudy, studyBase } from './study.js'
import { WorkbenchError } from './workbench.js'

/** book = 조율하는 주제 (없으면 새 주제). concept = 시작한 개념노트의 id. task = 사용자의 첫말 앞에 붙일 안내 (아직 말하지 않은 조율 대화) */
export interface StudyMark { book?: string; title: string; concept?: string; task?: true }
/** 라이브러리를 읽는 길: 라우트가 준다 (routes/agentStudyCard.ts) */
export interface StudyDoor {
  lib(): string | undefined
  paper(key: string): boolean
  /** 그 개념노트의 이름. 없으면 undefined */
  concept(id: string): string | undefined
  /** 지식에 넣을 노트를 공부 안에 마련한다 (studyNotes.ts readyNote) */
  ready(b: Omit<StudyNoteAskBody, 'why'>): Omit<StudyNoteAsked, 'card'> & Pick<StudyKeepNote, 'of'>
  /** 그 노트가 지금 어디에 있는가 (studyNotes.ts keepState) */
  kept(note: StudyKeepNote): 'study' | 'kept' | 'gone'
  /** 지식에 넣은 것을 되돌렸는가 (studyNotes.ts backInStudy) */
  back(note: StudyKeepNote): boolean
}

const allOf = (c: Stored): StudyCard[] => c.packed ? [] : c.items.filter((x): x is StudyCard => x.kind === 'study')
/** 주제의 안. 지식에 넣을 노트(명세 175 PR 4)는 따로 센다: 안을 새로 내거나 닫아도 그대로 기다린다 */
const cardsOf = (c: Stored): StudyCard[] => allOf(c).filter((x) => !x.note)
const notesOf = (c: Stored): KeepCard[] => allOf(c).filter((x): x is KeepCard => !!x.note)
const keepsOf = (c: Stored): KeepCard[] => notesOf(c).filter((x) => !x.answer)
type KeepCard = StudyCard & { note: StudyKeepNote }
const bad = (ko: string, en: string) => new WorkbenchError(400, t(ko, en))
const langName = (l: Lang) => (l === 'en' ? 'English' : 'Korean')

/** 안을 다듬는다. 적용할 수 없는 안은 카드로 열지 않고 까닭을 돌려준다. base = 있는 주제의 지금 목차 */
export function tidyStudy(d: StudyDraft, base: readonly StudyBase[] | undefined, paper: (key: string) => boolean): StudyDraft {
  const wrong: string[] = [], seen = new Set<number>()
  const refs = d.refs?.filter((r) => r.key || r.text || r.url), missing = (refs ?? []).flatMap((r) => (r.key && !paper(r.key) ? [r.key] : []))
  if (missing.length) wrong.push(`these keys are not in the library: ${missing.join(', ')}. Find papers with library_search, or give text and url instead of key`)
  if (refs?.some((r) => r.url && !/^https?:\/\//i.test(r.url))) wrong.push('a reference url must start with http:// or https://')
  d.chapters?.forEach((c, i) => {
    if (c.was === undefined) { if (!c.title) wrong.push(`chapter ${i + 1} needs a title`); return }
    if (!base) wrong.push(`chapter ${i + 1}: a new topic has no existing chapters, so leave out was`)
    else if (c.was > base.length) wrong.push(`chapter ${i + 1}: there is no existing chapter ${c.was} (${base.length} chapters)`)
    else if (seen.has(c.was)) wrong.push(`chapter ${i + 1}: existing chapter ${c.was} is used twice`)
    seen.add(c.was)
  })
  if (!base && !d.chapters?.length) wrong.push('a new topic needs chapters')
  if (wrong.length) throw bad(`안을 보이지 않았습니다. ${wrong.join(' / ')}`, `Nothing was proposed. ${wrong.join(' / ')}`)
  const chapters = d.chapters?.map((c) => { if (!c.title) { const { title: _, ...left } = c; return left } return c })
  const about = d.about && Object.fromEntries(STUDY_ABOUT.flatMap((k) => (d.about![k] ? [[k, d.about![k].map((x) => x.trim()).filter(Boolean)]] : [])))
  return { ...d, ...(refs && { refs }), ...(chapters && { chapters }), ...(about && { about }) }
}

/** 지금과 달라지는 것이 있는가 */
function changes(d: StudyDraft, base: readonly StudyBase[]): boolean {
  if (d.title || d.summary !== undefined || d.due || Object.keys(d.about ?? {}).length || d.refs?.length) return true
  return !!d.chapters && (d.chapters.length !== base.length || d.chapters.some((c, i) => c.was !== i + 1 || !!c.goals || (!!c.title && c.title !== base[i]!.title) || (c.group !== undefined && c.group !== (base[i]!.group ?? ''))))
}

const RULES = [
  `Write the proposal with study_propose. about has these fields, each a list of short lines: goal (what the user can do at the end), scope, out (left out on purpose), why (what started it), level (what the user already knows), how (how the user studies), agent (how you should help). Write only what the user said or what follows from it, and leave the rest out.`,
  `Chapters are the units the user studies one at a time. When there is a textbook, a syllabus or an official exam outline, start from its own table of contents and say in refs which one it is (use: ${STUDY_REF_USES.join(', ')}). Use group for the subjects of an exam or the parts of a book. Give each chapter one to three goals the user can check by themselves. Do not invent a table of contents you have not seen: look it up, or say in why that it is your own split.`,
  'study_propose saves nothing. The draft shows on the study page and the user makes it there. After the call, say in one or two lines what you put in and what you were unsure of, then end your turn. When the user asks for a change, call study_propose again with the whole new draft.',
  'Do not write study/*.yaml yourself.',
]
/** 새 주제의 첫 지시: 명세 171의 인터뷰처럼 짧게 묻는다. 물음은 모두 건너뛸 수 있다 */
export const studyInterviewTask = (lang: Lang, title: string, concept?: string): string => [
  `The user wants to start a study topic in the knowledge library: "${title}". One topic is one exam, one course, or one concept they got stuck on. Settle it together, in ${langName(lang)}.`,
  ...(concept ? [`It starts from the concept note [[${concept}]]. Read that note first, and put [[${concept}]] in about.why.`] : []),
  '1. Look at what the library already has on it: the papers and concept notes (library_search) and the other study topics (study_chapter without arguments, if you have that tool). Do not ask what you can find there.',
  '2. Ask with the question card (AskUserQuestion), at most three questions at once, only what would change the outline: usually what the user wants to be able to do at the end and by when, what they already know, and which book or course they follow. Fit the choices to the topic, in everyday words. Every question may be skipped: then choose the usual way and say so. Do not ask the user to pick a type of topic. At most one more round.',
  '3. Propose the first draft. The user would rather correct a draft than answer more questions.',
  ...RULES,
].join('\n')
/** 있는 주제를 조율하는 대화: 사용자의 첫말 앞에 한 번 붙는다 */
export const studyAdjustTask = (lang: Lang, book: string, title: string): string => [
  `The user opened this conversation to adjust the study topic "${title}" (id ${book}) with you, in ${langName(lang)}. Read it now with study_chapter (plan: ${book}): it lists the chapters with their numbers.`,
  `Turn what the user says into a proposal with study_propose and topic: "${book}". chapters is the whole new outline in order: { was: N } alone keeps existing chapter N as it is, was with title, group or goals changes only those, and an entry without was is a new chapter. A chapter you leave out is removed together with its progress, so leave one out only when the user asks. Send only the fields that change. If the user's words can mean two different outlines, ask one short question first. When the user asks for a separate new topic, send new_topic: true with its title and chapters instead of topic: this topic then stays as it is.`,
  ...RULES,
].join('\n')

/** 에이전트에게 전하는 답 */
export function studyNote(it: StudyCard): string {
  if (it.note) {
    const head = `Study note "${it.title}" (${it.note.id}), made ready for Knowledge`
    return it.answer === 'moved' ? `${head}: the user read it and put it in Knowledge as a reviewed concept note${it.note.of ? ` (${it.note.of.id}); the study copy is gone` : ''}. Your edits to that concept note now wait for the user as suggestions.`
      : `${head}: the user chose not to put it in Knowledge. It stays in the study. Do not offer it again unless the user asks.`
  }
  const head = `Study proposal ${it.id} ("${it.title}")`
  if (it.answer === 'dropped') return `${head}: the user discarded it. Nothing was saved. Do not propose it again unless the user asks.`
  return it.answer === 'created' ? `${head}: the user made the topic (id ${it.made}). To change it later, pass topic: "${it.made}".` : `${head}: the user applied it to the topic ${it.book}. Read study_chapter again before the next proposal: the chapter numbers may have changed.`
}

/** 답하지 않은 안을 거둔다 */
function closeOpen(c: Stored): boolean {
  const open = cardsOf(c).filter((x) => !x.answer)
  for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
  return open.length > 0
}

export abstract class StudyCardChats extends ScreenChats {
  /** study_propose: 카드를 연다. 라이브러리에는 쓰지 않는다 */
  studyAsk(id: string, b: StudyAskBody, door: StudyDoor): StudyAsked {
    const refusal = t('프로젝트와 지식 라이브러리의 대화만 공부 주제를 제안합니다', 'Only a conversation of a project or the knowledge library can propose a study topic')
    const c = this.must(id).rid === LIBRARY_RID ? this.must(id) : this.mustProject(id, refusal)
    if (c.asked || c.machine) throw new WorkbenchError(403, refusal)
    if (!door.lib()) throw new WorkbenchError(409, t('지식 라이브러리가 없습니다', 'There is no knowledge library'))
    if (b.fresh && b.topic) throw bad('새 주제에는 topic을 적지 않습니다', 'Send either topic or new_topic, not both')
    // 조율하는 대화에서 새 주제를 부탁받은 안이 있던 목차를 모두 갈아치우지 않게: 어느 쪽인지 적지 않았고 있던 장을 하나도 잇지 않으면 되묻는다
    if (!b.topic && !b.fresh && c.study?.book && b.draft.title && b.draft.chapters?.length && b.draft.chapters.every((x) => x.was === undefined)) {
      throw bad(`어느 쪽인지 적어 주세요. 따로 만드는 새 주제면 new_topic: true, 「${c.study.title}」의 목차를 모두 바꾸는 것이면 topic: "${c.study.book}"`, `Say which one this is: new_topic: true for a separate new topic, or topic: "${c.study.book}" to replace the whole outline of "${c.study.title}"`)
    }
    const book = b.fresh ? undefined : b.topic ?? c.study?.book, at = book ? studyBase(door.lib(), book) : undefined
    const draft = tidyStudy(b.draft, at?.base, (k) => door.paper(k))
    if (at && !changes(draft, at.base)) throw bad('지금 주제와 다른 것이 없습니다', 'Nothing to change: this is what the topic already says')
    const title = draft.title ?? at?.title ?? (b.fresh ? undefined : c.study?.title)
    if (!title) throw bad('새 주제에는 이름이 필요합니다', 'A new topic needs a title')
    const replaced = closeOpen(c)
    const card: StudyCard = { kind: 'study', at: now(), id: crypto.randomBytes(6).toString('hex'), ...(book && { book }), title, ...(!book && c.rid !== LIBRARY_RID && { from: c.rid }), draft, ...(at && { base: at.base, said: at.said }), why: b.why }
    // 연구하던 대화가 낸 안도 공부 화면에서 보고 답한다
    c.study = { ...(book && { book }), title, ...(!book && !b.fresh && c.study?.concept && { concept: c.study.concept }) }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, title, made: !!book, replaced }
  }

  /**
   * study_note_ready (명세 175 PR 4): 사용자가 지식에 넣자고 한 개념의 노트를 공부 안에 마련하고 대화에 한 줄을 남긴다. 지식에 넣는 것은 사용자가 그 노트를 읽고 누른다.
   * 노트 하나를 기다리는 줄은 하나다: 같은 대화면 있던 줄을, 다른 대화면 새 줄이 대신한다
   */
  studyNoteAsk(id: string, { why, ...b }: StudyNoteAskBody, door: StudyDoor): StudyNoteAsked {
    const c = this.must(id)
    if (c.rid !== LIBRARY_RID || c.asked || c.machine) throw new WorkbenchError(403, t('지식 라이브러리의 대화만 지식에 넣을 노트를 마련합니다', 'Only a conversation of the knowledge library can make a note ready for Knowledge'))
    const { of, ...made } = door.ready(b)
    for (const other of this.chats.values()) {
      if (other.machine) continue
      const open = keepsOf(other).find((x) => x.note.id === made.id)
      if (!open) continue
      if (other === c) return { card: open.id, ...made }
      open.answer = 'withdrawn'; open.answeredAt = now()
      this.touch(other)
    }
    const card: StudyCard = { kind: 'study', at: now(), id: crypto.randomBytes(6).toString('hex'), book: b.topic, title: made.title, draft: {}, note: { id: made.id, ...(of && { of }) }, why }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, ...made }
  }

  /** 지식에 넣은 것을 되돌린 노트의 줄을 다시 연다. 노트마다 마지막 줄만 본다: 그 뒤에 다시 마련했거나 넣지 않기로 했으면 그 답이 맞다 */
  private reopenKeeps(chats: readonly Stored[], door: StudyDoor): void {
    const last = new Map<string, { c: Stored; x: KeepCard }>()
    for (const c of chats) for (const x of notesOf(c)) if (!(last.get(x.note.id) && last.get(x.note.id)!.x.at > x.at)) last.set(x.note.id, { c, x })
    for (const { c, x } of last.values()) {
      if (x.answer !== 'moved' || !door.back(x.note)) continue
      // 전한 표시도 지운다: 다음 답을 에이전트가 다시 안다
      delete x.answer; delete x.answeredAt; delete x.told
      this.touch(c)
    }
  }

  /** 사용자가 읽고 정할 노트들. 그사이 지식에 들어갔거나 없어진 노트의 줄은 닫는다: 옮기는 창은 대화를 모르고, 다른 컴퓨터에서 옮겼을 수도 있다 */
  studyKeeps(door: StudyDoor): StudyKeep[] {
    const chats = [...this.chats.values()].filter((c) => !c.machine && !c.archived && !c.handedTo)
    this.reopenKeeps(chats, door)
    return chats.flatMap((c) => {
      const open = keepsOf(c), left = open.filter((x) => {
        const at = door.kept(x.note)
        if (at !== 'study') { x.answer = at === 'kept' ? 'moved' : 'withdrawn'; x.answeredAt = now() }
        return at === 'study'
      })
      if (left.length < open.length) this.touch(c)
      return left.map((card) => ({ chat: c.id, card }))
    })
  }

  /** 사용자가 안에 답한다 (화면의 길만). 쓰지 못하면 안은 그대로 기다린다 */
  studyAnswer(id: string, b: StudyCardAnswerBody, door: StudyDoor): Chat {
    const c = this.must(id), it = allOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 제안입니다', 'This proposal was already answered or does not exist'))
    if (it.note) {
      if (b.answer !== 'drop') throw bad('이 노트는 노트 화면의 「지식에 넣기…」로 넣습니다', 'This note goes into Knowledge from its own page')
      it.answer = 'dropped'; it.answeredAt = now()
      this.touch(c)
      return wireOf(c)
    }
    if (b.answer === 'drop') it.answer = 'dropped'
    else if (it.book) { applyStudy(door.lib(), it.book, it.draft, it.base ?? [], it.said); it.answer = 'changed' } else {
      const { summary, due, about, refs, chapters = [] } = it.draft
      it.made = createStudy(door.lib(), { title: it.title, ...(summary && { summary }), ...(due && { due }), chapters: chapters.map((x) => ({ title: x.title ?? '', ...(x.group && { group: x.group }) })) },
        { ...(about && { about }), ...(refs && { refs }), ...(it.from && { from: it.from }), goals: chapters.map((x) => x.goals ?? []) }).id
      it.answer = 'created'
    }
    it.answeredAt = now()
    delete c.study
    this.touch(c)
    return wireOf(c)
  }

  /** 「에이전트와 정하기」는 바로 묻기 시작하고, 「에이전트와 목차 조율」은 사용자의 말을 기다린다. 같은 것을 정하는 중이면 그 대화를 잇는다 */
  studyTalk(b: StudyTalkBody, door: StudyDoor): StudyTalk {
    if (!door.lib()) throw new WorkbenchError(409, t('지식 라이브러리가 없습니다', 'There is no knowledge library'))
    const lang = this.deps.lang?.() ?? 'ko', kind = b.agent ?? this.deps.settings?.().agent, agent = kind && { agent: kind }
    if ('book' in b) {
      const { title } = studyBase(door.lib(), b.book), open = this.studyChats().find((c) => c.study.book === b.book)
      if (open) return this.studyRow(open)
      this.startable(agent ?? {})
      const made = this.create({ rid: LIBRARY_RID, title: t(`목차 조율 · ${title}`, `Outline · ${title}`).slice(0, 60), text: '', ...agent }, { hold: true, openedBy: { kind: 'user' } })
      return this.studyMark(made.id, { book: b.book, title, task: true })
    }
    const concept = b.concept === undefined ? undefined : door.concept(b.concept)
    if (b.concept !== undefined && concept === undefined) throw new WorkbenchError(404, t('없는 개념노트입니다', 'No such concept note'))
    const open = this.studyChats().find((c) => !c.study.book && c.study.title === b.title && c.study.concept === b.concept)
    if (open) return this.studyRow(open)
    this.startable(agent ?? {})
    const made = this.create({ rid: LIBRARY_RID, title: t(`주제 정하기 · ${b.title}`, `New topic · ${b.title}`).slice(0, 60), text: t(`「${b.title}」 공부 주제를 정하려고 합니다. 몇 가지 물어보고 설명과 목차의 초안을 보여 주세요.`, `I want to set up the study topic "${b.title}". Ask me a few questions, then show me a draft of its description and outline.`), ...agent },
      { openedBy: { kind: 'user' } }, studyInterviewTask(lang, b.title, concept))
    return this.studyMark(made.id, { title: b.title, ...(b.concept !== undefined && { concept: b.concept }) })
  }

  private studyMark(id: string, study: StudyMark): StudyTalk {
    const c = this.must(id)
    c.study = study
    this.touch(c)
    return this.studyRow({ ...c, study })
  }

  private studyChats(): (Stored & { study: StudyMark })[] {
    return [...this.chats.values()].filter((c): c is Stored & { study: StudyMark } => !!c.study && !c.archived && !c.handedTo && !c.machine)
  }
  private studyRow(c: Stored & { study: StudyMark }): StudyTalk {
    const card = cardsOf(c).find((x) => !x.answer), { book, title } = c.study
    return { chat: c.id, rid: c.rid, ...(book && { book }), title, busy: LIVE.has(c.state) && c.state !== 'waiting', asks: c.state === 'waiting', ...(card && { card }) }
  }
  /** 정하거나 조율하는 중인 대화들 (최근에 연 것부터) */
  studyTalks(): StudyTalk[] { return this.studyChats().sort((a, b) => b.created.localeCompare(a.created)).map((c) => this.studyRow(c)) }

  /** 「취소」: 하던 차례를 멈추고 안을 닫는다. 말이 오간 대화는 남긴다 */
  studyQuit(id: string): void {
    const c = this.must(id)
    if (!c.study) return
    if (LIVE.has(c.state)) this.stop(id, 'user')
    delete c.study
    closeOpen(c)
    if (!c.items.length && !LIVE.has(c.state)) this.remove(id); else this.touch(c)
  }

  /** 조율 대화의 첫말 앞에 무엇을 하는 대화인지 한 번 붙인다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.must(id), s = c.study
    if (!s?.task || !s.book || CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage') return super.send(id, m, prompt)
    delete s.task
    try { return super.send(id, m, `[Automatic message from the app, not from the user]\n${studyAdjustTask(this.deps.lang?.() ?? 'ko', s.book, s.title)}\n\n[The user writes:]\n${prompt ?? promptOf(m.text, m.attach)}`) } catch (e) { s.task = true; throw e }
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...allOf(c).map((card) => ({ card, note: () => studyNote(card) }))]
  }
}
