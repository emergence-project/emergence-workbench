// 사용자가 만드는 작업을 새 대화에 맡기는 길 (명세 108 PR 2, 설계는 명세 102 절 3 · 7).
// - 작업 추가 · 4절 「새 작업으로」 · 기록에서 전환은 같은 길(createTask의 open)이고, 「새 대화에 맡기기」는 있는 작업에 새 대화를 붙인다.
// - 대화는 작업 파일이 있는 이 컴퓨터에서 연다: 의견을 받는 대화도 이 컴퓨터의 것만이다(taskOpinions.ts).
// - 함수는 모두 동기다: 대화 열기와 파일 쓰기 사이에 다른 요청이 끼지 않아 「프로젝트 + 대화」마다 작업이 하나다. await를 넣지 않는다.
import fs from 'node:fs'
import YAML from 'yaml'
import type { z } from 'zod'
import { convertedTask, convertedText, frontMatter, planHasEnd, sourceRecordText } from '@rw/core'
import type { HandedTask } from '@rw/core/contract/agentChats'
import type { HandOverBody, Task, TaskStart } from '@rw/core/contract/tasks'
import type { AgentChats } from './agentChats.js'
import { LIVE } from './agentChatsBase.js'
import { appendAnswer } from './ask.js'
import { isAgentKind, readComments } from './commentsRead.js'
import { writeAtomic } from './fsutil.js'
import { t as tl } from './i18n.js'
import { writesFormat2 } from './taskFormat2.js'
import { opinionsMessage } from './taskOpinions.js'
import { draftFormat2, nextClaimId, readFormat2, taskOfChat } from './taskReport2.js'
import { unsentOpinions } from './taskUnsent.js'
import { editedText, markSent, sameZones } from './taskVerdict.js'
import type { FirstClaim, OpenedTask } from './taskNew2.js'
import { createTask, readTask, saveTask, stamp, taskPath, type NewTask } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

const TEXT_MAX = 20_000
const quoted = (s: string) => s.trim().split(/\r?\n/).map((l) => (l ? `> ${l}` : '>')).join('\n')

/** 참고 자료의 표기 풀이: 카드의 @ · [[ 목록이 개념노트는 [[이름]], 문헌은 [@키]로 적는다 */
const refHelp = (refs: readonly string[]) => [
  ...(refs.some((r) => r.startsWith('[[')) ? ['[[name]] = a concept note (search_library, read_concept)'] : []),
  ...(refs.some((r) => r.startsWith('[@')) ? ['[@key] = a paper in the library, by its bib key (read_paper_text)'] : []),
].map((x) => `\n${x}`).join('')

/** 새 대화가 받을 첫 말: 보이는 글은 카드의 할 말(say)이고 작업 추가처럼 할 말이 없는 길은 1절이다. 에이전트에게는 어느 작업을 맡았는지까지(도구 안내처럼 영어) */
function firstMessage(t: OpenedTask, more = '', say?: string): { shown: string; prompt: string } {
  const prompt = [
    `The user handed task ${t.id} ("${t.title}") to this conversation. You hold it now: one conversation, one task, and the task document is the report.${say ? ` The user says:\n\n${say}\n\n` : ' '}Section 1 of the task:`,
    t.plan || '(empty)',
    ...(t.references.length ? [`References to read first:\n${t.references.map((r) => `- ${r}`).join('\n')}${refHelp(t.references)}`] : []),
    'Start with read_task (no id needed). Log each calculation, formal check or build with record_run, and report with report_task.',
    ...(t.planBy === 'none' ? ['The user left the done condition open. Before the main work, propose it once with report_task plan (goal, endCondition, plan), then wait for the user to confirm. The app keeps what the user wrote and adds your done condition and plan under it.'] : []),
    ...(t.planBy === 'user' ? ['Section 1 is locked: the user wrote it. Put your own working plan in section 3 (process).'] : []),
    ...(more ? [more] : []),
  ].join('\n\n')
  return { shown: ((say === undefined ? t.plan : say) || t.title).slice(0, TEXT_MAX), prompt }
}

const chatsOr = (chats: AgentChats | undefined): AgentChats => {
  if (!chats) throw new WorkbenchError(409, tl('이 앱에서는 대화를 열 수 없습니다', 'Conversations are not available in this app'))
  return chats
}

/** 대화를 여는 프로젝트. 라이브러리의 작업은 코드가 있는 짝 저장소에서 열고 라이브러리도 함께 고친다(also) */
type ChatAt = string | { rid: string; also: string[] }
/** 사용자가 프로젝트에서 여는 보통 새 대화와 같은 길로 연다. 제목은 작업 제목이다 */
function openChat(chats: AgentChats | undefined, at: ChatAt, start: TaskStart, t: OpenedTask, more?: string, card?: { say: string; handed: HandedTask }): string {
  const live = chatsOr(chats)
  if (!live.hasAccount(start.agent ?? 'claude-code', start.account)) throw new WorkbenchError(404, tl('고른 계정이 이 컴퓨터에 없습니다. 계정을 다시 고르세요.', 'The picked account is not on this computer. Pick one again.'))
  const m = firstMessage(t, more, card?.say)
  const { rid, also } = typeof at === 'string' ? { rid: at, also: undefined } : at
  return live.create({ rid, text: m.shown, title: t.title, ...(also && { scope: { kind: 'project' as const, also } }), ...start }, card ? { task: card.handed } : {}, m.prompt).id
}

/** 작업 추가 · 4절 「새 작업으로」 · 기록에서 전환이 함께 쓰는 만들기 */
export function startTask(wb: Workbench, at: ChatAt, input: NewTask, chats: AgentChats | undefined, now = new Date(), claim?: FirstClaim): { task: Task; already?: true } {
  const { start, record } = input
  if ((start || record) && !writesFormat2(wb)) throw new WorkbenchError(409, tl('작업 형식 2를 켠 저장소에서만 새 대화에 맡기거나 기록을 전환합니다.', 'Handing over to a new conversation and converting records need task format 2.'))
  const open = start && ((t: OpenedTask) => openChat(chats, at, start, t, claim?.more))
  if (!record) return { task: createTask(wb, input, now, false, { open, claim }) }
  const file = readComments(wb.root, record.target)
  const q = file.comments.find((c) => c.id === record.id)
  if (!q || !(isAgentKind(q.kind) || q.kind === '할 일') || q.by) throw new WorkbenchError(404, tl('작업으로 전환할 질문이나 지시, 할 일이 없습니다', 'No such question, instruction or to-do to convert'))
  const before = convertedTask(q)
  if (before) try { return { task: readTask(wb, before), already: true } } catch { /* 그 작업 파일을 지웠으면 새로 만든다 */ }
  const row = chats?.recordChat(typeof at === 'string' ? at : at.rid, record.target, record.id)
  if (row && LIVE.has(row.state)) throw new WorkbenchError(409, tl('에이전트가 이 기록을 처리하는 중입니다. 끝나거나 멈춘 뒤에 전환하세요.', 'The agent is working on this record. Convert it after that ends or you stop it.'))
  const original = q.body.trim() || q.quote?.trim() || ''
  const quote = { text: original, source: `${quoted(original)}\n\n${sourceRecordText({ target: record.target, id: q.id, title: file.title }, { source: tl('출처', 'Source'), record: tl('기록', 'record') })}` }
  const task = createTask(wb, input, now, false, { open, quote })
  appendAnswer(wb.root, record.target, record.id, '앱', convertedText(task.id), now, q.kind === '할 일' ? '대기' : '답함') // 할 일은 사용자가 끝낼 때까지 열려 있다
  return { task }
}

/**
 * 「새 대화에 맡기기」: 맡은 대화가 없거나 보관 · 삭제된 작업에 새 대화를 붙이고, 전달하지 못한 의견을 함께 보낸다.
 * 카드에서 고친 1절 · 참고 자료는 새 대화의 첫 말과 작업 문서에 같은 글로 들어간다. 글은 대화를 열기 전에 검사한다.
 * 고친 1절은 사용자가 쓴 것으로 잠근다(savePlan과 같다). 다만 비어 있던 완료 조건을 그대로 비우면 잠그지 않는다: 에이전트가 한 번 제안한다(작업 추가와 같다)
 */
export function handOver(wb: Workbench, rid: string, id: string, body: z.output<typeof HandOverBody>, chats: AgentChats | undefined, now = new Date()): Task {
  const { start, say, references } = body
  const t = readFormat2(wb, id)
  if (!writesFormat2(wb)) throw new WorkbenchError(409, tl('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다.', 'This repository has not turned on writing task format 2.'))
  if (t.v2.closed) throw new WorkbenchError(409, tl('닫은 작업입니다. 다시 연 뒤에 맡기세요.', 'This task is closed. Reopen it before handing it over.'))
  const holder = t.v2.chat ? chatsOr(chats).list().find((c) => c.id === t.v2.chat && c.rid === rid && !c.archived) : undefined
  if (holder) throw new WorkbenchError(409, tl(`이미 맡은 대화가 있습니다: ${holder.title}. 그 대화를 보관한 뒤에 넘길 수 있습니다.`, `A conversation already holds this task: ${holder.title}. Archive it before handing the task over.`))
  if (body.plan !== undefined) sameZones(t, body.baseHash ?? '', [1])
  const plan = body.plan?.trim() ?? t.v2.sections?.plan ?? ''
  const planBy = body.plan === undefined ? t.v2.planBy : t.v2.planBy === 'none' && !planHasEnd(plan) ? 'none' : 'user'
  const write = (content: string, chat: string) => editedText(content, (doc) => {
    doc.set('chat', chat)
    doc.set('agent', start.agent ?? 'claude-code')
    if (references) { if (references.length) doc.set('references', doc.createNode(references)); else doc.delete('references') }
    if (body.plan !== undefined && planBy === 'user') { doc.set('plan-by', 'user'); doc.set('plan-confirmed-at', stamp(now)) }
  }, body.plan === undefined ? undefined : { n: 1, text: plan })
  write(fs.readFileSync(taskPath(wb, id), 'utf8'), '')
  const opinions = unsentOpinions(t)
  const refs = references ?? t.references
  const handed: HandedTask = { id, title: t.title, plan, references: [...refs], ...(opinions.length && { opinions: opinions.map((o) => ({ id: o.id, text: o.reason })) }) }
  const chat = openChat(chats, rid, start, { id, title: t.title, plan, planBy, references: refs }, opinions.length ? opinionsMessage(t, opinions).prompt : undefined, { say: say?.trim() ?? '', handed })
  const task = saveTask(wb, t, (content) => write(content, chat))
  return opinions.length ? markSent(wb, id, opinions.map((o) => o.id), now) : task
}

function editFrontText(content: string, change: (doc: YAML.Document) => void): string {
  const m = frontMatter(content)
  if (!m) throw new WorkbenchError(409, tl('머리말이 없는 파일입니다.', 'The file has no front matter.'))
  const doc = YAML.parseDocument(m.yaml)
  change(doc)
  return `---${m.eol}${doc.toString({ lineWidth: 0 }).replace(/\n$/, '').split('\n').join(m.eol)}${m.eol}---${m.eol}${m.body}`
}

/**
 * 「주장으로 남기기」 (명세 102 절 3): 대화의 답에서 고른 문장 그대로와 출처를 그 대화의 작업에 주장으로 더한다. 노트에는 쓰지 않고, 보고(result-at)로 치지 않는다.
 * at = 고른 글이 있는 답의 시각. 출처의 turn은 대화의 처음부터 센 그 답의 줄 번호다(1부터. 오래된 앞 줄을 지워도 바뀌지 않는다)
 */
export function keepClaim(wb: Workbench, rid: string, body: { chat: string; at: string; statement: string }, chats: AgentChats | undefined, now = new Date()): { task: Task; claim: string } {
  const chat = chatsOr(chats).get(body.chat)
  if (chat.rid !== rid) throw new WorkbenchError(404, tl('이 프로젝트의 대화가 아닙니다', 'That conversation is not in this project'))
  const i = chat.items.map((x) => (x.kind === 'text' ? x.at : '')).lastIndexOf(body.at)
  if (i < 0) throw new WorkbenchError(404, tl('고른 답을 대화에서 찾지 못했습니다', 'That answer is not in the conversation'))
  const statement = body.statement.trim()
  if (!statement) throw new WorkbenchError(400, tl('고른 글이 비었습니다', 'The selected text is empty'))
  const from = { chat: chat.id, turn: (chat.trimmed ?? 0) + i + 1 }
  let claim = ''
  const add = (content: string) => editFrontText(content, (doc) => {
    const raw: unknown = doc.toJS()
    const claims: unknown[] = raw && typeof raw === 'object' && 'claims' in raw && Array.isArray(raw.claims) ? raw.claims : []
    claim = nextClaimId(claims)
    doc.set('claims', doc.createNode([...claims, { id: claim, statement, evidence: [], from }]))
  })
  const own = taskOfChat(wb, chat.id)
  if (own) {
    const t = readFormat2(wb, own.id)
    if (!writesFormat2(wb)) throw new WorkbenchError(409, tl('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다.', 'This repository has not turned on writing task format 2.'))
    if (t.v2.closed) throw new WorkbenchError(409, tl('이 대화의 작업을 닫아 두었습니다. 작업을 다시 연 뒤에 남기세요.', 'The task of this conversation is closed. Reopen it, then keep the claim.'))
    const task = saveTask(wb, t, add)
    return { task, claim }
  }
  const asked = chat.items.slice(0, i).filter((x) => x.kind === 'user' && !x.auto).at(-1)
  const question = asked?.kind === 'user' ? asked.text : ''
  const plan = [...(question.trim() ? [quoted(question)] : []), `${tl('출처', 'Source')}: ${tl('대화', 'conversation')} ${chat.id} · ${chat.title}`].join('\n\n')
  const d = draftFormat2(wb, { title: chat.title, agent: chat.agent, chat: chat.id, planBy: 'none', plan }, now)
  writeAtomic(taskPath(wb, d.id), add(d.content))
  return { task: readTask(wb, d.id), claim }
}
