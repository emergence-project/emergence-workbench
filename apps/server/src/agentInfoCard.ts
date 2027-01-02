/**
 * 프로젝트 정보 제안 카드 (12/23 피드백 09:12, 시안 project-edit-propose): 프로젝트 대화의 project_info_propose는 카드만 연다. 여기서는 프로젝트 정보를 쓰지 않는다.
 * - 프로젝트는 그 대화의 것이다. 시작일과 「레일에 보이기」는 계약(InfoPatch)에 없어 거절된다.
 * - 값은 프로젝트 수정 창과 같은 기준으로 먼저 본다: 누른 뒤에야 저장이 거절되는 카드를 열지 않는다.
 * - 저장은 사용자가 누른 뒤 화면이 수정 창과 같은 길로 하고 답을 알린다. 답은 대화를 깨우지 않고, 다음 말 앞에 한 번 붙여 전한다. 의견을 함께 적었으면 바로 보낸다 (12/28).
 */
import crypto from 'node:crypto'
import { charCount, descriptionCount, LIBRARY_RID, PROJECT_DESCRIPTION_MAX } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from '@rw/core/contract/agentChats'
import type { InfoAnswerBody, InfoAskBody, InfoAsked, InfoCard, InfoPatch } from '@rw/core/contract/projectInfoCard'
import { infoFieldsOf, infoLeft, infoNow, infoValues } from '@rw/core/contract/projectInfoValues'
import { now, wireOf, type SendBody, type Stored } from './agentChatsBase.js'
import { EntrustedChats } from './agentEntrust.js'
import { CC_COMMAND, promptOf } from './agentPrompts.js'
import { cardFigureRef } from './figures.js'
import { t } from './i18n.js'
import { ownFolders, projectImage, projectSummary } from './projectInfo.js'
import { MAX_FIELD_LENGTH, MAX_TAGS, normalizeTags, type Registry } from './registry.js'
import { TITLE_MAX } from './topics.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): InfoCard[] => c.packed ? [] : c.items.filter((x): x is InfoCard => x.kind === 'info')
const bad = (ko: string, en: string) => new WorkbenchError(400, t(ko, en))

/** 제안한 값을 저장할 꼴로 다듬는다. 수정 창이나 저장이 받지 않을 값은 400 */
export function tidyInfo(registry: Registry, rid: string, p: InfoPatch): InfoPatch {
  const out: InfoPatch = { ...p }
  if (p.title !== undefined) {
    out.title = p.title.replace(/\s+/g, ' ').trim()
    if (!out.title) throw bad('이름이 비어 있음', 'title is empty')
    if (charCount(out.title) > TITLE_MAX) throw bad(`이름은 ${TITLE_MAX}자까지`, `title is ${charCount(out.title)} characters; the limit is ${TITLE_MAX}`)
  }
  if (p.question !== undefined) {
    out.question = p.question.trim()
    const n = descriptionCount(out.question)
    if (n > PROJECT_DESCRIPTION_MAX) throw bad(`설명은 ${PROJECT_DESCRIPTION_MAX}자까지 (지금 ${n}자)`, `question is ${n} characters; the limit is ${PROJECT_DESCRIPTION_MAX} (math counts visible characters, links count their names)`)
  }
  if (p.summary !== undefined) out.summary = projectSummary(p.summary)
  if (p.fields !== undefined) {
    const fields = normalizeTags(p.fields, MAX_FIELD_LENGTH)
    if (!fields) throw bad(`분야는 ${MAX_TAGS}개까지, 하나에 ${MAX_FIELD_LENGTH}자까지`, `Up to ${MAX_TAGS} fields, ${MAX_FIELD_LENGTH} characters each`)
    out.fields = fields
  }
  if (p.image !== undefined) {
    cardFigureRef(registry, rid, p.image)
    out.image = projectImage(registry.get(rid).repo, p.image)
  }
  if (p.folders !== undefined) out.folders = ownFolders(p.folders)
  return out
}

/** 에이전트에게 전하는 답 */
export function infoNote(it: InfoCard): string {
  const head = `Project info card ${it.id} (${infoFieldsOf(it.next).join(', ')})`
  const note = it.note ? `\nThe user's comment with this answer:\n${it.note.replace(/^/gm, '> ')}` : ''
  if (it.answer === 'said') return `${head}: the user did not decide yet and sent a comment instead. Nothing is changed and the card is closed. Answer the comment, and propose again when the values should change.${note}`
  if (it.answer === 'dropped') return `${head}: the user chose not to change it. Do not propose it again unless the user asks.${note}`
  return `${head}: the user changed the project info${it.edited ? ' after editing your values; read project_status for the values now' : ' as you proposed'}.${note}`
}

/** 답한 제안 카드 하나와 그 답을 전하는 글. told를 적어 한 번만 전한다 */
export interface Answered { card: { answer?: string; told?: true }; note: () => string }

export abstract class InfoChats extends EntrustedChats {
  /** 제안 카드를 열 수 있는 대화: 이 컴퓨터의 연구 프로젝트 대화만 */
  protected mustProject(id: string, refusal: string): Stored {
    const c = this.must(id)
    if ([APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(c.rid) || c.asked || c.machine) throw new WorkbenchError(403, refusal)
    return c
  }

  /** project_info_propose: 카드를 연다. 아무것도 바꾸지 않는다 */
  infoAsk(id: string, b: InfoAskBody, registry: Registry): InfoAsked {
    const c = this.mustProject(id, t('프로젝트 대화만 프로젝트 정보를 제안할 수 있습니다', 'Only a conversation of a research project can propose project info'))
    const listed = registry.list().find((r) => r.id === c.rid)
    if (!listed) throw new WorkbenchError(404, t('프로젝트를 찾지 못했습니다', 'The project was not found'))
    const research = registry.get(c.rid).readResearch(), cur = infoValues(research, listed)
    const next = infoLeft(tidyInfo(registry, c.rid, b.changes), cur), fields = infoFieldsOf(next)
    if (!fields.length) throw bad('지금 값과 다른 칸이 없습니다', 'Nothing to change: every value you sent is already the current one')
    const card: InfoCard = { kind: 'info', at: now(), id: crypto.randomBytes(6).toString('hex'), rid: c.rid, project: research.title, now: infoNow(next, cur), next, why: b.why }
    const open = cardsOf(c).filter((x) => !x.answer)
    const key = (x: InfoCard) => JSON.stringify([x.now, x.next, x.why])
    const dup = open.find((x) => key(x) === key(card))
    if (dup) return { card: dup.id, title: dup.project, fields, replaced: false }
    for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, title: card.project, fields, replaced: open.length > 0 }
  }

  /** 사용자가 카드에 답한다 (화면의 길만, routes/agentCentral.ts). changed = 화면이 이미 저장했다 */
  infoAnswer(id: string, b: InfoAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 프로젝트 정보 카드입니다', 'This project info card was already answered or does not exist'))
    if (b.answer === 'say' && !b.note) throw new WorkbenchError(400, t('보낼 의견이 없습니다', 'A comment is required'))
    it.answer = b.answer === 'drop' ? 'dropped' : b.answer === 'say' ? 'said' : 'changed'
    it.answeredAt = now()
    if (it.answer === 'changed' && b.edited) it.edited = true
    if (b.note) it.note = b.note
    this.touch(c)
    if (!b.note) return wireOf(c)
    // 의견이 있으면 답과 함께 바로 보낸다 (12/28). 못 보내면: 의견만이면 카드를 다시 열고, 아니면 다음 말 앞에 붙게 둔다
    const say: SendBody = { text: b.note, typed: true }
    it.told = true
    try { return this.send(id, say, `[Automatic message from the app, not from the user]\n${infoNote(it)}`) } catch (e) {
      delete it.told
      if (it.answer === 'said') { delete it.answer; delete it.answeredAt; delete it.note; this.touch(c); throw e }
      this.touch(c)
      return wireOf(c)
    }
  }

  /** 답을 다음 말로 전하는 카드들. 주제 카드(agentTopicCard.ts) · 계정 카드(agentAccountCard.ts) · 설정 카드(agentFeedbackCardChats.ts)가 제 카드를 더한다 */
  protected answered(c: Stored): Answered[] { return cardsOf(c).map((card) => ({ card, note: () => infoNote(card) })) }

  /** 아직 전하지 않은 답을 다음 말 앞에 붙인다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.must(id)
    const notes = CC_COMMAND.test(m.text.trim()) || m.text.trim() === '/usage' ? [] : this.answered(c).filter(({ card: x }) => !x.told && (x.answer === 'changed' || x.answer === 'dropped' || x.answer === 'refused' || x.answer === 'allowed' || x.answer === 'switched' || x.answer === 'accepted' || x.answer === 'undone' || x.answer === 'created' || x.answer === 'moved' || x.answer === 'opened'))
    if (!notes.length) return super.send(id, m, prompt)
    for (const x of notes) x.card.told = true
    const next = prompt === undefined && !m.relayed ? '[The user writes:]' : '[End of the automatic message. The next message starts here:]'
    try { return super.send(id, m, `[Automatic message from the app, not from the user]\n${notes.map((x) => x.note()).join('\n')}\n\n${next}\n${prompt ?? promptOf(m.text, m.attach)}`) } catch (e) { for (const x of notes) delete x.card.told; throw e }
  }
}
