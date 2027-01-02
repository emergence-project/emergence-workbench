/**
 * 앱 밖 에이전트의 말로 시작하는 일의 허락 카드 (명세 195 PR 3).
 * 그 말이 온 때부터 사용자가 중앙에 말할 때까지, 중앙의 대화 열기(chat_open)와 전하기(chat_send)는 바로 하지 않고 카드가 된다.
 * 사용자가 화면에서 「허락」을 누르면 카드에 적힌 그대로 한 번만 한다. 나머지 바꾸는 요청은 거절한다 (outsideStop.ts)
 */
import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { APP_RID, CENTRAL_RID, type Chat } from '@rw/core/contract/agentChats'
import type { OutsideAnswerBody, OutsideCard, OutsideCarded } from '@rw/core/contract/outsideCard'
import type { z } from 'zod'
import type { Answered } from './agentInfoCard.js'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { centralOnly } from './agentSettingCard.js'
import { OpenForBody, SendForBody } from './centralHelp.js'
import { parseBody } from './contract.js'
import { t } from './i18n.js'
import { OutsideSayChats } from './outsideSay.js'
import { CARD_ROUTES, stopped } from './outsideStop.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): OutsideCard[] => c.packed ? [] : c.items.filter((x): x is OutsideCard => x.kind === 'outside')
const did = (x: OutsideCard): string => !x.open ? `the app sent the text to ${x.send?.id ?? 'the conversation'}`
  : x.held !== undefined ? `"${x.open.title}" is held (#${x.held}) and the app opens it when there is room` : `the app opened ${x.kid ?? 'the conversation'} "${x.open.title}"`
const noteOf = (x: OutsideCard): string => x.answer === 'allowed'
  ? `The user allowed permission card ${x.id}: ${did(x)}. Do not do it again.`
  : `The user refused permission card ${x.id} (${x.open ? `opening "${x.open.title}"` : `sending to ${x.send?.id ?? 'a conversation'}`}). Nothing was done. Do not ask for the same thing again.`

type Ask = Pick<OutsideCard, 'to' | 'text' | 'open' | 'send'>

export class OutsideChats extends OutsideSayChats {
  /** 중앙의 chat_open: 열지 못할 일이면 카드 대신 그 까닭을 바로 알린다 */
  async outsideAskOpen(b: z.infer<typeof OpenForBody>): Promise<OutsideCarded> {
    const c = this.central()
    if (b.request) this.checkRequest(b.request)
    if (c && b.work) this.checkWork(c, b.work)
    const { task, ...open } = b
    let to = b.app
    if (b.role === 'project') {
      if (!b.project || b.project === APP_RID || b.project === CENTRAL_RID) throw new WorkbenchError(400, t('프로젝트 작성에는 project(프로젝트 id)가 필요합니다', 'role project needs project (a project id from project_list)'))
      to = this.deps.project(b.project).title
    } else if (b.role === 'feedback') {
      to = b.feedback ?? b.feedbacks?.[0]
      if (!to) throw new WorkbenchError(400, t('피드백 처리에는 feedback(피드백 키)이 필요합니다', 'role feedback needs feedback (a key)'))
    }
    if (b.role !== 'feedback' && (b.agent || b.model || b.effort)) await this.openPick(b, b.role === 'app' ? APP_RID : b.project ?? '', 'sub')
    this.checkOpen(b, await this.mergedFor(b))
    return this.openOutsideCard({ text: task, open, ...(to && { to }) })
  }

  /** 중앙의 chat_send */
  outsideAskSend(b: z.infer<typeof SendForBody>): OutsideCarded {
    if (b.request) this.checkRequest(b.request)
    return this.openOutsideCard({ to: this.sendable(b.id).title, text: b.text, send: { id: b.id, ...(b.request && { request: b.request }) } })
  }

  private openOutsideCard(b: Ask): OutsideCarded {
    const c = this.central(), by = c?.outside?.by
    if (!c || !by) throw new WorkbenchError(409, t('그사이 사용자가 중앙에 말했습니다. 다시 부르세요', 'The user spoke to Central meanwhile. Call the tool again'))
    const open = cardsOf(c).filter((x) => !x.answer), same = open.find((x) => JSON.stringify([x.text, x.open, x.send]) === JSON.stringify([b.text, b.open, b.send]))
    if (same) return { outsideCard: same.id }
    if (open.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 허락 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} permission cards still wait for the user's answer. Wait for the answers`))
    const card: OutsideCard = { kind: 'outside', at: now(), id: crypto.randomBytes(6).toString('hex'), by, ...b }
    c.items.push(card)
    this.touch(c)
    return { outsideCard: card.id }
  }

  /** 사용자가 카드에 답한다 (화면의 길만). 하지 못하면 까닭을 던지고 카드를 다시 연다 */
  async outsideAnswer(id: string, b: OutsideAnswerBody): Promise<Chat> {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.id !== this.central()?.id) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
    // 먼저 적는다: 여는 동안 한 번 더 눌러도 두 번 하지 않는다
    it.answer = b.answer === 'allow' ? 'allowed' : 'refused'
    it.answeredAt = now()
    if (b.answer === 'refuse' && b.note) it.note = b.note
    this.touch(c)
    try {
      if (it.answer === 'allowed') await this.runOutside(it)
      else if (b.note) return this.send(id, { text: b.note, typed: true })
    } catch (e) {
      delete it.answer; delete it.answeredAt; delete it.note
      this.touch(c)
      throw e
    }
    this.touch(c)
    return wireOf(c)
  }

  private async runOutside(it: OutsideCard): Promise<void> {
    if (it.open) {
      const r = await this.openOrHold({ ...it.open, task: it.text })
      if (r.kid) it.kid = r.kid.id
      if (r.held !== undefined) it.held = r.held
    } else if (it.send) {
      // 사용자가 누른 것이라 「사용자 없이 보낸 횟수」에 넣지 않는다
      const w = this.w(), auto = w.auto
      w.auto = false
      try { it.kid = this.sendKid(it.send.id, it.text, it.send.request).id } finally { w.auto = auto }
    }
  }

  protected override answered(c: Stored): Answered[] { return [...super.answered(c), ...cardsOf(c).filter((x) => x.answer === 'allowed' || x.answer === 'refused').map((card) => ({ card, note: () => noteOf(card) }))] }
}

const fromCentral = (headers: Parameters<typeof centralOnly>[0]): boolean => { try { centralOnly(headers); return true } catch { return false } }

/** 중앙의 도구가 보낸 바꾸는 요청을 라우트에 닿기 전에 거른다. 몸을 읽은 뒤, 다른 컴퓨터로 넘기기(routes/chatPlace.ts preHandler) 앞이다 */
export function holdCentral(app: FastifyInstance, chats: Pick<OutsideChats, 'outsideNow' | 'outsideAskOpen' | 'outsideAskSend'>): void {
  app.addHook('preValidation', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || !chats.outsideNow() || !fromCentral(req.headers)) return
    const route = req.routeOptions.url ?? ''
    if (route === '/api/agent-central/open') return reply.send(await chats.outsideAskOpen(parseBody(OpenForBody, req.body)))
    if (route === '/api/agent-central/send') return reply.send(chats.outsideAskSend(parseBody(SendForBody, req.body)))
    if (!CARD_ROUTES.includes(route)) throw new WorkbenchError(403, stopped().message)
  })
}
