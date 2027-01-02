/**
 * 정본 후보 카드 「정본으로 옮길까요?」 (명세 156 PR 3): 프로젝트 대화의 canon_propose는 카드만 연다. 여기서는 노트를 쓰지 않는다.
 * - 후보는 작업 노트다. LaTeX 노트는 「확인함」이 없어 받지 않는다.
 * - 카드 하나는 노트 하나다. 같은 노트의 새 제안만 답하지 않은 옛 카드를 대신한다.
 * - 「옮기고 확인함」은 사용자가 누른 뒤 서버가 옮긴다(canon.ts). 「있는 정본에 합치기」는 이 대화에 바로 맡긴다: 정본은 지켜지므로 에이전트의 고침은 제안이 된다.
 * - 다른 길로 옮긴 노트의 카드는 함께 닫는다 (canonDone).
 */
import crypto from 'node:crypto'
import { isTaskNote } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import type { CanonAnswerBody, CanonAskBody, CanonAsked, CanonCard, CanonCards } from '@rw/core/contract/canon'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import type { Answered } from './agentInfoCard.js'
import { MoveLineChats } from './agentMoveLine.js'
import { assertCanBeCanon, canonNote, isCanon, toCanon } from './canon.js'
import type { LeanMark } from './conceptNotes.js'
import { t } from './i18n.js'
import { listNotes } from './noteList.js'
import type { Registry } from './registry.js'
import { readTopics } from './topics.js'
import { WorkbenchError, type Workbench } from './workbench.js'

const cardsOf = (c: Stored): CanonCard[] => c.packed ? [] : c.items.filter((x): x is CanonCard => x.kind === 'canon')

/** 에이전트에게 전하는 답 */
export function canonCardNote(it: CanonCard): string {
  const head = `Canon card ${it.id} (note "${it.title}")`
  if (it.answer === 'dropped') return `${head}: the user chose not to move it. Do not propose it again unless the user asks or the note changes a lot.`
  if (it.answer === 'merging') return `${head}: the user wants its content merged into the canonical note "${it.same?.title}" (${it.same?.file}) instead of a new canonical note. Read both notes, then add what is missing to ${it.same?.file} with note_edit. That note is reviewed, so your edits wait for the user as suggestions. Leave the task note ${it.file} where it is.`
  return `${head}: the user moved it to the topic "${it.to}" and marked it as reviewed. From now on your edits to it wait for the user as suggestions, and its path may have changed: read note_list for the path now.`
}

export abstract class CanonCardChats extends MoveLineChats {
  /** canon_propose: 카드를 연다. 아무것도 바꾸지 않는다 */
  canonAsk(id: string, b: CanonAskBody, registry: Registry): CanonAsked {
    const c = this.mustProject(id, t('프로젝트 대화만 정본 후보를 낼 수 있습니다', 'Only a conversation of a research project can propose a canonical note'))
    const wb = registry.get(c.rid), note = canonNote(wb, b.file), { row } = note
    assertCanBeCanon(note)
    if (!isTaskNote(row)) throw new WorkbenchError(400, t('작업 노트만 정본 후보로 냅니다. 주제에 있는 노트는 사용자가 직접 확인합니다', 'Only a task note can be proposed. The user reviews a note that is already in a topic'))
    const topics = readTopics(wb)
    if (b.topic && !topics.some((x) => x.id === b.topic)) throw new WorkbenchError(404, t(`없는 주제: ${b.topic}`, `No topic with id ${b.topic}. Topic ids: ${topics.map((x) => x.id).join(', ') || '(none)'}`))
    const same = b.same && canonNote(wb, b.same.file).row
    if (same && (!isCanon(same) || same.file === row.file)) throw new WorkbenchError(400, t('same은 이 프로젝트의 정본 노트여야 합니다', 'same must be a canonical note of this project: a topic note the user marked as reviewed'))
    const card: CanonCard = {
      kind: 'canon', at: now(), id: crypto.randomBytes(6).toString('hex'), rid: c.rid, project: wb.readResearch().title, file: row.file, title: row.title, body: note.body, task: row.task,
      ...(b.topic && { topic: b.topic }), why: b.why, ...(same && b.same && { same: { file: same.file, title: same.title, why: b.same.why } }),
    }
    // 한 노트의 카드는 프로젝트에 하나다: 다른 대화가 연 옛 카드도 거둔다
    let replaced = false
    for (const other of this.chats.values()) {
      if (other.rid !== c.rid || other.machine) continue
      const open = cardsOf(other).filter((x) => !x.answer && x.file === row.file)
      if (!open.length) continue
      const key = (x: CanonCard) => JSON.stringify([x.body, x.topic, x.why, x.same])
      const dup = other === c && open.find((x) => key(x) === key(card))
      if (dup) return { card: dup.id, title: row.title, replaced: false }
      for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
      replaced = true
      if (other !== c) this.touch(other)
    }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, title: row.title, replaced }
  }

  /** 답을 기다리는 후보 카드. 노트가 없어졌거나 이미 작업 노트가 아니면 뺀다 */
  canonCards(rid: string, wb: Workbench): CanonCards {
    const open = [...this.chats.values()].filter((c) => c.rid === rid && !c.machine).flatMap((c) => cardsOf(c).filter((x) => !x.answer).map((card) => ({ chat: c.id, card })))
    if (!open.length) return { cards: [] }
    const files = new Set(listNotes(wb).filter((n) => isTaskNote(n)).map((n) => n.file))
    return { cards: open.filter((x) => files.has(x.card.file)) }
  }

  /** 노트가 정본이 되었다: 그 노트를 기다리던 카드를 닫는다. file = 옮기기 전의 자리, to = 받은 주제의 이름 */
  canonDone(rid: string, file: string, to: string): void {
    for (const c of this.chats.values()) {
      if (c.rid !== rid || c.machine) continue
      const open = cardsOf(c).filter((x) => !x.answer && x.file === file)
      for (const x of open) { x.answer = 'moved'; x.to = to; x.answeredAt = now() }
      if (open.length) this.touch(c)
    }
  }

  /** 사용자가 카드에 답한다 (화면의 길만, routes/canon.ts). 옮기지 못하면 카드는 그대로 기다린다 */
  canonAnswer(id: string, b: CanonAnswerBody, registry: Registry, marks?: (rid: string, file: string) => LeanMark[]): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 정본 후보 카드입니다', 'This canon card was already answered or does not exist'))
    if (b.answer === 'move') {
      const wb = registry.get(it.rid)
      const { from } = toCanon(wb, it.rid, { file: it.file, topic: b.topic, body: it.body }, marks && ((file) => marks(it.rid, file)))
      this.canonDone(it.rid, from, readTopics(wb).find((x) => x.id === b.topic)?.title ?? b.topic)
      return wireOf(c)
    }
    if (b.answer === 'merge' && !it.same) throw new WorkbenchError(400, t('합칠 정본이 없는 카드입니다', 'This card names no canonical note to merge into'))
    it.answer = b.answer === 'merge' ? 'merging' : 'dropped'
    it.answeredAt = now()
    if (b.answer === 'drop') { this.touch(c); return wireOf(c) }
    it.told = true
    try {
      return this.send(id, { text: t(`「${it.title}」의 내용을 정본 「${it.same?.title}」에 합쳐 주세요`, `Merge "${it.title}" into the canonical note "${it.same?.title}"`), typed: true }, `[Automatic message from the app, not from the user]\n${canonCardNote(it)}`)
    } catch (e) {
      delete it.told; delete it.answer; delete it.answeredAt
      this.touch(c)
      throw e
    }
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => canonCardNote(card) }))]
  }
}
