/**
 * 프로젝트 제안 카드 (12/14 피드백 14:38 「에이전트가 새 프로젝트를 제안하고, 내가 승인하면 바로 만들어지게」, 시안 https://claude.ai/artifact/MzJmnbLHn3dWcK8RLLCvJx).
 *
 * 피드백 카드(agentFeedbackCard.ts)와 같은 꼴이다. 중앙의 project_propose는 아무것도 만들지 않고 중앙 대화에 카드(ChatItem kind: project)를 연다.
 * 사용자가 「만들기」를 누르면 화면이 등록 창의 「새로 만들기」와 같은 길(POST /api/researches/new)로 만들고, 만든 프로젝트 id를 카드에 알린다.
 * 그 뒤 앱이 그 프로젝트의 대화를 열어 제안 글을 첫 지시로 넘긴다(12/15 정할 것 2 추천안). 끝난 조건은 두지 않는다(12/15 사용자).
 * 이 파일은 카드의 글만 다룬다. 부르는 쪽이 저장한다.
 */
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { PROJECT_DESCRIPTION_MAX } from '@rw/core'
import type { ChatItem, ProjectCardAnswerBody, ProjectCardText } from '@rw/core/contract/agentChats'
import { now, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type ProjectCard = Extract<ChatItem, { kind: 'project' }>

const isCard = (it: ChatItem): it is ProjectCard => it.kind === 'project'
/** 답하지 않은 프로젝트 제안 카드 (오래된 것부터) */
export const openProjectCards = (items: readonly ChatItem[]): ProjectCard[] => items.filter((it): it is ProjectCard => isCard(it) && !it.answer)

/** 만들 곳의 「~」를 이 컴퓨터의 홈으로 (에이전트는 흔히 ~/GitHub로 쓴다) */
export const expandHome = (p: string): string => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p)

export function tidyProject(b: { title: string; parent?: string | undefined; goal?: string | undefined }, fallbackParent: string): ProjectCardText {
  const title = b.title.replace(/\s+/g, ' ').trim().slice(0, 120)
  const parent = expandHome((b.parent ?? '').trim() || fallbackParent)
  const goal = b.goal?.replace(/\s+/g, ' ').trim().slice(0, PROJECT_DESCRIPTION_MAX)
  if (!title) throw new WorkbenchError(400, t('제목이 필요함', 'title is required'))
  if (!path.isAbsolute(parent)) throw new WorkbenchError(400, t('만들 곳은 절대 경로여야 합니다', 'The location must be an absolute path'))
  return { title, parent, ...(goal && { goal }) }
}
const same = (a: ProjectCardText, b: ProjectCardText) => a.title === b.title && a.parent === b.parent && (a.goal ?? '') === (b.goal ?? '')

/** 카드를 연다 (아무것도 만들지 않는다). 같은 글의 답하지 않은 카드가 있으면 그 카드를 돌려준다 */
export function openProjectCard(c: Stored, proj: ProjectCardText): { card: ProjectCard; opened: boolean } {
  const open = openProjectCards(c.items)
  const dup = open.find((x) => same(x.proj, proj))
  if (dup) return { card: dup, opened: false }
  if (open.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 프로젝트 제안 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} project cards still wait for the user's answer. Wait for the user; do not open more`))
  const card: ProjectCard = { kind: 'project', at: now(), id: crypto.randomBytes(6).toString('hex'), proj }
  c.items.push(card)
  return { card, opened: true }
}

/**
 * 사용자가 카드에 답한다 (화면의 길만 부른다). made: 화면이 이미 만든 프로젝트 id(rid)를 적는다. 만들기 자체는 등록 창과 같은 길이라 여기서 하지 않는다.
 * drop: 아무것도 만들지 않는다. 이미 답한 카드는 409
 */
export function answerProjectCard(c: Stored, b: ProjectCardAnswerBody, at = new Date()): ProjectCard {
  const card = c.items.find((it): it is ProjectCard => isCard(it) && it.id === b.card)
  if (!card || card.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 프로젝트 제안 카드입니다', 'This project card was already answered or does not exist'))
  if (b.answer === 'drop') {
    card.answer = 'dropped'
    card.answeredAt = at.toISOString()
    return card
  }
  if (!b.rid) throw new WorkbenchError(400, t('만든 프로젝트 id가 필요함', 'rid of the made project is required'))
  card.answer = 'made'
  card.answeredAt = at.toISOString()
  card.rid = b.rid
  if (b.edit && !same(b.edit, card.proj)) { card.proj = { title: b.edit.title, parent: b.edit.parent, ...(b.edit.goal && { goal: b.edit.goal }) }; card.edited = true }
  return card
}

/** 만든 프로젝트의 대화에 넘길 첫 지시 */
export const firstTask = (p: ProjectCardText): string =>
  [`The user just created this project from your proposal in the central conversation: "${p.title}".`,
    p.goal ? `Goal (the user's own words on the card): ${p.goal}` : 'No goal sentence was given.',
    'Read the project status, then propose the first topics and notes to the user, and ask before writing large content. new_topic makes a topic; making a note needs the user to turn on "Allow note writing" for this conversation.'].join('\n')

const BOOT = Date.now()
/** 중앙에게 알리는 카드 소식 (feedbackCardNote와 같은 꼴): 답을 기다리는 카드는 늘, 답이 난 카드는 한 번씩 */
export function projectCardNote(items: readonly ChatItem[], told: Set<string>, since = BOOT): string {
  const lines: string[] = []
  for (const it of items) {
    if (!isCard(it)) continue
    if (!it.answer) { lines.push(`- project card ${it.id} "${it.proj.title}": the user has not answered yet; nothing is made`); continue }
    if (told.has(it.id)) continue
    told.add(it.id)
    if (!it.answeredAt || Date.parse(it.answeredAt) < since) continue
    lines.push(it.answer === 'made'
      ? `- project card ${it.id}: the user made the project "${it.proj.title}"${it.edited ? ' after editing the card' : ''} (id ${it.rid ?? '?'})${it.kid ? `; the app opened its conversation ${it.kid} with your proposal` : ''}`
      : it.answer === 'withdrawn' ? `- project card ${it.id}: withdrawn; nothing was made`
        : `- project card ${it.id} "${it.proj.title}": the user chose not to make it; do not propose it again unless the user asks`)
  }
  return lines.length ? `\n[Project cards (only the user answers them)]\n${lines.join('\n')}` : ''
}
