/**
 * 프로젝트로 보내기 카드 (12/15 사용자 결정 「대화 카드 모음」 정할 것 2):
 * 중앙이나 다른 대화에서 나눈 일이 다른 프로젝트의 것이면, 그 프로젝트의 새 대화로 넘긴다. 기록이 필요하면 받은 프로젝트 대화가 만든다(보내는 쪽은 넘기기만).
 * 프로젝트 제안 카드(agentProjectCard.ts)와 같은 꼴이다. 중앙의 project_send는 아무것도 보내지 않고 중앙 대화에 카드(ChatItem kind: send)를 연다.
 * 사용자가 「보내기」를 누르면 앱이 그 프로젝트의 대화를 열어 글을 첫 지시로 넘긴다.
 * 이 파일은 카드의 글만 다룬다. 부르는 쪽이 저장한다.
 */
import crypto from 'node:crypto'
import type { ChatItem, SendCardAnswerBody, SendCardText } from '@rw/core/contract/agentChats'
import { now, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type SendCard = Extract<ChatItem, { kind: 'send' }>

const isCard = (it: ChatItem): it is SendCard => it.kind === 'send'
/** 답하지 않은 보내기 카드 (오래된 것부터) */
export const openSendCards = (items: readonly ChatItem[]): SendCard[] => items.filter((it): it is SendCard => isCard(it) && !it.answer)

/** 넘길 글을 고른다: 앞뒤 빈칸만 지우고 줄은 그대로 (목록 · 식이 깨지지 않게) */
export function tidySend(b: { rid: string; title: string; text: string; why?: string | undefined }): SendCardText {
  const text = b.text.trim().slice(0, 4000)
  const why = b.why?.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!text) throw new WorkbenchError(400, t('보낼 글이 필요함', 'text is required'))
  return { rid: b.rid, title: b.title, text, ...(why && { why }) }
}
const same = (a: SendCardText, b: SendCardText) => a.rid === b.rid && a.text === b.text

/** 카드를 연다 (아무것도 보내지 않는다). 같은 글의 답하지 않은 카드가 있으면 그 카드를 돌려준다 */
export function openSendCard(c: Stored, send: SendCardText): { card: SendCard; opened: boolean } {
  const open = openSendCards(c.items)
  const dup = open.find((x) => same(x.send, send))
  if (dup) return { card: dup, opened: false }
  if (open.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 보내기 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} send cards still wait for the user's answer. Wait for the user; do not open more`))
  const card: SendCard = { kind: 'send', at: now(), id: crypto.randomBytes(6).toString('hex'), send }
  c.items.push(card)
  return { card, opened: true }
}

/** 사용자가 카드에 답한다. 보내기 자체(대화 열기)는 부르는 쪽이 한다. edit = 받을 곳이나 글을 고침 (title은 부르는 쪽이 다시 채운다). 이미 답한 카드는 409 */
export function answerSendCard(c: Stored, b: SendCardAnswerBody, titleOf: (rid: string) => string | undefined, at = new Date()): SendCard {
  const card = c.items.find((it): it is SendCard => isCard(it) && it.id === b.card)
  if (!card || card.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 보내기 카드입니다', 'This send card was already answered or does not exist'))
  card.answeredAt = at.toISOString()
  if (b.answer === 'drop') { card.answer = 'dropped'; return card }
  if (b.edit) {
    const title = titleOf(b.edit.rid)
    if (title === undefined) throw new WorkbenchError(404, t('받을 프로젝트를 찾지 못했습니다', 'The project to send to was not found'))
    const next = tidySend({ rid: b.edit.rid, title, text: b.edit.text, ...(card.send.why && { why: card.send.why }) })
    if (!same(next, card.send)) { card.send = next; card.edited = true }
  }
  card.answer = 'sent'
  return card
}

/** 받는 프로젝트 대화의 이름: 넘긴 글의 첫 줄 */
export const sendTitle = (text: string): string => (text.split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) ?? text).slice(0, 60)

/** 하던 대화로 받을 때 그 대화에 보이는 글: 어디서 왔는지 한 줄 + 넘긴 글 */
export const sendText = (text: string, from?: string): string => `${from ? `「${from}」에서 넘겨받음\n\n` : ''}${text}`

/** 받는 프로젝트 대화에 넘길 첫 지시. from = 글이 나온 대화의 이름 */
export const sendTask = (text: string, from?: string): string =>
  [`The user handed this over to your project${from ? ` from the conversation "${from}"` : ''}:`, '', text, '',
    'Read the project status first. Then work on it in this project. If it should be kept (a memo, a to-do, a decision), record it yourself with the record tools; the conversation that sent it does not.'].join('\n')

const BOOT = Date.now()
/** 중앙에게 알리는 카드 소식 (projectCardNote와 같은 꼴): 답을 기다리는 카드는 늘, 답이 난 카드는 한 번씩 */
export function sendCardNote(items: readonly ChatItem[], told: Set<string>, since = BOOT): string {
  const lines: string[] = []
  for (const it of items) {
    if (!isCard(it)) continue
    if (!it.answer) { lines.push(`- send card ${it.id} to "${it.send.title}": the user has not answered yet; nothing is sent`); continue }
    if (told.has(it.id)) continue
    told.add(it.id)
    if (!it.answeredAt || Date.parse(it.answeredAt) < since) continue
    lines.push(it.answer === 'sent'
      ? `- send card ${it.id}: the user sent it to "${it.send.title}"${it.edited ? ' after editing' : ''}${it.kid ? `; ${it.into ? 'the app passed it into the existing project conversation' : 'the app opened the project conversation'} ${it.kid}, which records it if needed` : ''}`
      : it.answer === 'withdrawn' ? `- send card ${it.id}: withdrawn; nothing was sent`
        : `- send card ${it.id}: the user chose not to send it; do not offer it again unless the user asks`)
  }
  return lines.length ? `\n[Send cards (only the user answers them)]\n${lines.join('\n')}` : ''
}
