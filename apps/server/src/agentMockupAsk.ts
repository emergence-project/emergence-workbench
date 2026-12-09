/**
 * 시안 카드 (11/30 사용자 결정 「시안 승인은 사용자만」, 시안 C-B-B 2절): 화면을 바꾸는 앱 고치기 대화가 시안을 보이고 진행을 기다릴 때
 * mockup_ask로 입력란 위에 카드를 연다(계획 카드와 같은 자리). 카드는 시안 그림 · 물음 · 안마다 「A로 진행」(안이 하나 이하면 「진행」) ·
 * 「아니요, 이렇게 바꿔서…」를 보이고, 사용자만 답한다(중앙의 chat_answer는 거절, agentCentral.ts answerKid).
 *
 * - 에이전트는 기다린다: MCP 도구(mcpChats.ts)가 카드를 연 뒤 GET …/mockup/<카드>?wait=로 답을 짧게 거듭 묻는다(긴 HTTP 하나로 잡지 않는다).
 *   기다리는 동안 대화는 waiting(사용자 차례)이고, 답하면 고른 안 · 한 말을 도구의 답으로 받는다.
 * - 답은 꼭 한 번 간다: 답을 카드에 적고(delivered 없음), 도구가 다음에 물으면 그 답을 주며 delivered를 적는다. 도는 차례가 없거나
 *   DELIVER_MS 안에 도구가 읽지 않으면 같은 세션에 새 말로 보내고 delivered를 적는다. 새 차례를 열 때 남은 답이 있으면 그 지시 앞에 붙인다(takeMockupAnswers).
 * - 카드는 차례가 끝나도 · 에이전트가 닫혀도 · 앱이 다시 켜져도 남는다(askMeta.mockup, keepAsks, agentChatsRun.ts). 피드백 대화의 한 차례 한도도 카드를 기다리는 동안은 멈추지 않는다.
 * - 사용자가 멈추면 카드는 「답하기 전에 멈춤」으로 닫힌다(closeMockups).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AskAnswer, Chat, ChatItem, ChatMessageBody, MockupAskBody, MockupState } from '@rw/core/contract/agentChats'
import { LIVE, now, type Stored } from './agentChatsBase.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { MOCKUP_TOOL, mockupAnswerText } from './agentMockupText.js'

type Ask = Extract<ChatItem, { kind: 'ask' }>

export const WAIT_MAX = 50
/** 답한 뒤 도구가 이만큼 읽지 않으면 새 말로 보낸다 (도구는 기다리는 동안 0.5초마다 본다). 시험이 줄인다 */
export const mockupTiming = { deliverMs: 15_000 }
/** 시안으로 보이는 파일: 그림이나 html (css만 있는 이름은 시안이 아니다) */
const SHOWN = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.html']

/** 시안 이름: 경로 · 확장자를 떼고 남은 이름 (mockups/a.png · …/mockups/a.html · a → a) */
export function mockupStem(s: string): string {
  const base = path.basename(s.trim().replace(/\\/g, '/'))
  const ext = path.extname(base).toLowerCase()
  const stem = [...SHOWN, '.css'].includes(ext) ? base.slice(0, -ext.length) : base
  if (!/^[\w][\w.-]{0,100}$/.test(stem) || stem.includes('..')) throw new WorkbenchError(400, t(`시안 이름이 올바르지 않습니다: ${s}`, `Invalid mockup name: ${s}`))
  return stem
}

/** 고를 안의 이름: 둘 이상이면 그대로, 없으면 시안이 둘 이상일 때 A · B …, 하나 이하면 없음(「진행」 한 버튼) */
function optionsOf(b: MockupAskBody, n: number): string[] {
  if (b.options) return b.options.length > 1 ? b.options : []
  return n > 1 ? Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)) : []
}

const dropMeta = (c: Stored, id: string) => {
  if (!c.askMeta?.[id]) return
  const { [id]: _, ...rest } = c.askMeta
  c.askMeta = Object.keys(rest).length ? rest : undefined
}

/** 열린 시안 카드를 「답하기 전에 멈춤」으로 닫는다 (사용자가 멈춤 · 새 카드로 바뀜). 닫았으면 true */
export function closeMockups(c: Stored): boolean {
  let n = 0
  for (const it of c.items) {
    if (it.kind !== 'ask' || !it.mockup || it.answer) continue
    it.answer = 'deny'; it.expired = true; it.delivered = true
    dropMeta(c, it.id); n++
  }
  return n > 0
}

/** 시안 카드를 연다. 같은 대화에 답하지 않은 시안 카드가 있으면 새 카드로 바꾼다(옛 카드는 닫힘) */
export function openMockup(c: Stored, b: MockupAskBody, o: { touch(c: Stored): void }): { ask: string } {
  if (!c.worktree) throw new WorkbenchError(409, t('작업 폴더가 아직 없습니다. 시안은 작업 폴더의 mockups/에 만듭니다', 'The work folder is not ready. Mockups go in mockups/ of the work folder'))
  const files = [...new Set(b.mockups.map(mockupStem))]
  const dir = path.join(c.worktree, 'mockups')
  const have = fs.existsSync(dir) ? fs.readdirSync(dir) : []
  const missing = files.filter((s) => !have.some((f) => f.startsWith(`${s}.`) && f.length === s.length + path.extname(f).length && SHOWN.includes(path.extname(f).toLowerCase())))
  if (missing.length) throw new WorkbenchError(400, t(`mockups/에 그림이나 html이 없는 시안: ${missing.join(', ')}`, `No picture or html for these mockups in mockups/: ${missing.join(', ')} (make <name>.png and <name>.html there first)`))
  closeMockups(c)
  const id = crypto.randomBytes(6).toString('hex')
  const options = optionsOf(b, files.length)
  const it: Ask = { kind: 'ask', at: now(), id, tool: MOCKUP_TOOL, summary: `${t('시안', 'Mockup')} · ${files.join(' · ')}`, mockup: { files, options, ...(b.q && { q: b.q }) } }
  c.items.push(it)
  // 다시 켜져도 카드를 남긴다 (keepAsks): 다시 부를 호출이 없어 지문은 비운다
  c.askMeta = { ...c.askMeta, [id]: { match: '', key: MOCKUP_TOOL, label: t('시안', 'Mockup'), mockup: true } }
  if (c.state === 'running') c.state = 'waiting'
  o.touch(c)
  return { ask: id }
}

const stateOf = (it: Ask): MockupState => {
  const option = it.choice !== undefined ? it.mockup?.options[it.choice] : undefined
  return { state: 'answered', go: it.answer !== 'deny', ...(it.choice !== undefined && { choice: it.choice }), ...(option && { option }), ...(it.note && { note: it.note }) }
}

/**
 * 도구가 묻는 카드의 상태. 답이 아직 가지 않았으면 이 답으로 주고 delivered를 적는다(꼭 한 번, 부르는 쪽이 곧 저장한다).
 * 이미 새 말로 갔으면 sent, 닫혔거나 없으면 gone. 묻는 것만으로는 아무것도 적지 않는다
 */
export function mockupState(c: Stored, ask: string): MockupState {
  const it = c.items.find((x): x is Ask => x.kind === 'ask' && x.id === ask && !!x.mockup)
  if (!it || it.expired) return { state: 'gone' }
  if (!it.answer) return { state: 'wait' }
  if (it.delivered) return { state: 'sent' }
  it.delivered = true
  cancel(it.id)
  return stateOf(it)
}

/** 에이전트에게 주는 답의 글. 카드 id를 넣어 줄 선 차례를 버릴 때 그 답을 되돌릴 수 있게 한다 (undeliverDropped) */
const answerPrompt = (it: Ask) => `Your mockup card ${it.id} (${it.mockup?.files.join(', ') ?? ''}) was answered while you were not waiting on it. ${mockupAnswerText(stateOf(it))}`

/** 답했지만 아직 가지 않은 시안 카드 */
const undelivered = (c: Stored): Ask[] => c.items.filter((it): it is Ask => it.kind === 'ask' && !!it.mockup && !!it.answer && !it.expired && !it.delivered)

/**
 * 새 차례를 열 때: 답했지만 아직 가지 않은 시안 카드의 답 (delivered를 적는다. 차례를 여는 길이 곧 저장한다).
 * 차례가 줄을 서면 그 글이 c.turn에 들어가므로, 줄 선 차례를 버리면 undeliverDropped로 되돌린다
 */
export function takeMockupAnswers(c: Stored): string[] {
  return undelivered(c).map((it) => { it.delivered = true; cancel(it.id); return answerPrompt(it) })
}

/** prompt에 실려 간 시안 카드의 답 글 (undeliverDropped가 되돌릴 것들) */
export function mockupAnswersIn(c: Stored, prompt: string): string[] {
  return c.items.flatMap((it) => (it.kind === 'ask' && it.mockup && it.delivered && !it.expired && prompt.includes(`Your mockup card ${it.id} `) ? [answerPrompt(it)] : []))
}

/** 버린 줄 선 차례(prompt)에 실려 있던 답을 아직 가지 않은 것으로 되돌린다. 되돌렸으면 true */
export function undeliverDropped(c: Stored, prompt: string | undefined): boolean {
  let n = 0
  if (!prompt) return false
  for (const it of c.items) if (it.kind === 'ask' && it.mockup && it.delivered && !it.expired && prompt.includes(`Your mockup card ${it.id} `)) { it.delivered = false; n++ }
  return n > 0
}

export interface AnswerOps {
  touch(c: Stored): void
  send(id: string, m: ChatMessageBody, prompt: string): Chat
  wire(c: Stored): Chat
  /** 그 대화가 아직 같은 대화인가 (지웠거나 앱이 닫히는 중이면 false) */
  alive(c: Stored): boolean
}

/** 카드마다 기다리는 새 말 보내기 (멈춤 · 보관 · 지우기 · 도구가 읽음이면 지운다) */
const timers = new Map<string, NodeJS.Timeout>()
function cancel(id: string): void {
  const x = timers.get(id)
  if (x) clearTimeout(x)
  timers.delete(id)
}

/** 이 대화의 기다리는 새 말 보내기를 모두 거둔다 (멈춤 · 보관 · 지우기): 답은 가지 않은 채 남아 다음 차례가 읽는다 */
export function cancelMockupDelivery(c: Stored): void {
  for (const it of c.items) if (it.kind === 'ask' && it.mockup) cancel(it.id)
}

/** DELIVER_MS 뒤에도 가지 않았으면 새 말로 보낸다. 멈췄거나 보관한 대화에는 보내지 않는다(새 차례를 열지 않는다) */
function deliverLater(c: Stored, it: Ask, o: AnswerOps): void {
  cancel(it.id)
  const x = setTimeout(() => {
    timers.delete(it.id)
    if (it.delivered || !o.alive(c) || c.state === 'stopped' || c.archived) return
    try { deliver(c, it, o) } catch { /* 보내지 못하면 다음 차례가 읽는다 (takeMockupAnswers) */ }
  }, mockupTiming.deliverMs)
  x.unref?.()
  timers.set(it.id, x)
}

/** 아직 가지 않은 답을 같은 세션에 새 말로 보낸다 (도는 중이면 그 차례에 섞여 읽힌다) */
function deliver(c: Stored, it: Ask, o: AnswerOps): Chat {
  if (it.delivered) return o.wire(c)
  const go = it.answer !== 'deny'
  const s = stateOf(it)
  it.delivered = true // 보내는 길(start)이 같은 답을 다시 붙이지 않게 먼저 적는다 (send가 저장한다)
  cancel(it.id)
  const text = go ? t(`시안 카드에 답했습니다: ${s.option ? `${s.option}로 진행` : '진행'}`, `Answered the mockup card: ${s.option ? `go with ${s.option}` : 'go ahead'}`) : t('시안 카드에 답했습니다: 바꿔서 다시', 'Answered the mockup card: change it')
  let chat: Chat
  try { chat = o.send(c.id, { text }, answerPrompt(it)) } catch (e) { it.delivered = false; throw e }
  // 사용자가 쓴 말이 아니라 카드의 답이다: 흐린 앱 줄로
  const u = [...c.items].reverse().find((x) => x.kind === 'user')
  if (u?.kind === 'user') { u.auto = true; o.touch(c) }
  return chat
}

/** 명령(/compact 등)으로 여는 차례: 답을 그 앞에 붙이지 못하니 아직 가지 않은 답은 따로 새 말로 보낸다 (DELIVER_MS 뒤) */
export function deliverAfterCommand(c: Stored, o: AnswerOps): void {
  for (const it of undelivered(c)) deliverLater(c, it, o)
}

/**
 * 사용자가 시안 카드에 답한다 (AgentChats.answer가 부른다). 허락 = 진행(안이 둘 이상이면 choice가 필요), 거절 = 「아니요, 이렇게 바꿔서…」(note).
 * 차례가 돌면 카드에 적고 도구가 읽기를 DELIVER_MS 기다린 뒤에도 읽지 않았으면 새 말로, 돌지 않으면 바로 새 말로 보낸다.
 * 쉬는 대화에서 할 말 없이 「아니요」면 카드만 닫는다 (차례를 열지 않는다)
 */
export function answerMockup(c: Stored, it: Ask, a: AskAnswer, more: { note?: string; choice?: number }, o: AnswerOps): Chat {
  if (it.answer) throw new WorkbenchError(409, t('이미 답한 시안 카드입니다', 'This mockup card was already answered'))
  const options = it.mockup?.options ?? []
  const go = a !== 'deny'
  if (go && options.length > 1 && (more.choice === undefined || !options[more.choice])) throw new WorkbenchError(400, t('어느 시안으로 진행할지 골라 주세요', 'Pick which mockup to go ahead with'))
  it.answer = go ? 'allow' : 'deny'
  it.answeredAt = now()
  if (go && options.length > 1) it.choice = more.choice
  if (more.note?.trim()) it.note = more.note.trim().slice(0, 2000)
  dropMeta(c, it.id)
  if (!LIVE.has(c.state)) {
    if (go || it.note) return deliver(c, it, o)
    it.delivered = true
    o.touch(c)
    return o.wire(c)
  }
  if (c.state === 'waiting' && !c.items.some((x) => x.kind === 'ask' && !x.answer)) c.state = 'running'
  o.touch(c)
  deliverLater(c, it, o)
  return o.wire(c)
}

/**
 * 피드백 대화의 한 차례 한도 (agentChatsRun.ts): 시안 카드를 기다린 시간은 세지 않는다.
 * 열린 카드가 있으면 'wait'(다시 잰다), 아니면 한도까지 남은 시간(0 이하면 멈춘다). since = 차례를 시작한 때
 */
export function limitLeft(items: readonly ChatItem[], since: number, at: number, limitMs: number): number | 'wait' {
  let waited = 0
  for (const it of items) {
    if (it.kind !== 'ask' || !it.mockup) continue
    if (!it.answer) return 'wait'
    const from = Math.max(Date.parse(it.at), since)
    const to = Math.min(it.answeredAt ? Date.parse(it.answeredAt) : from, at)
    if (to > from) waited += to - from
  }
  return limitMs - (at - since - waited)
}
