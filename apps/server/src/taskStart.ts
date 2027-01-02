// 사용자가 만드는 작업을 새 대화에 맡기는 길 (명세 108 PR 2, 설계는 명세 102 절 3 · 7).
// - 작업 추가 · 4절 「새 작업으로」 · 기록에서 전환은 같은 길(createTask의 open)이고, 있는 작업은 주 대화가 하위 대화에 넘긴다(kidTask).
// - 대화는 작업 파일이 있는 이 컴퓨터에서 연다: 의견을 받는 대화도 이 컴퓨터의 것만이다(taskOpinions.ts).
// - 함수는 모두 동기다: 대화 열기와 파일 쓰기 사이에 다른 요청이 끼지 않아 「프로젝트 + 대화」마다 작업이 하나다. await를 넣지 않는다.
import fs from 'node:fs'
import YAML from 'yaml'
import { convertedTask, convertedText, frontMatter, sourceRecordText } from '@rw/core'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { Task, TaskStart } from '@rw/core/contract/tasks'
import type { AgentChats } from './agentChats.js'
import type { KidTask } from './agentTalk.js'
import { LIVE } from './agentChatsBase.js'
import { appendAnswer } from './ask.js'
import { isAgentKind, readComments } from './commentsRead.js'
import { writeAtomic } from './fsutil.js'
import { t as tl } from './i18n.js'
import { writesFormat2 } from './taskFormat2.js'
import { holderOf } from './taskHolder.js'
import { opinionsMessage } from './taskOpinions.js'
import { draftFormat2, nextClaimId, readFormat2, taskOfChat } from './taskReport2.js'
import { unsentOpinions } from './taskUnsent.js'
import { editedText, markSent } from './taskVerdict.js'
import type { FirstClaim, OpenedTask } from './taskNew2.js'
import { createTask, readTask, saveTask, taskPath, type NewTask } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

const TEXT_MAX = 20_000
const quoted = (s: string) => s.trim().split(/\r?\n/).map((l) => (l ? `> ${l}` : '>')).join('\n')

/** A reference that is another task's file: <workbench folder>/tasks/<id>.md (tasks.ts repoRel) */
const TASK_REF = /(?:^|\/)tasks\/[^/\s]+\.md$/

/**
 * 참고 자료의 표기 풀이: 카드의 @ · [[ 목록이 개념노트는 [[이름]], 문헌은 [@키]로 적는다.
 * An earlier task among them carries the ways that already failed (the tried list of its claims, its attempts): say so, or a new conversation walks the same dead end again
 */
const refHelp = (refs: readonly string[]) => [
  ...(refs.some((r) => TASK_REF.test(r)) ? ['…/tasks/<id>.md = an earlier task (task_read with that id). Before you choose a method, read what it already tried and why that stopped: the tried list of its claims, and its attempts that ended against or stopped'] : []),
  ...(refs.some((r) => r.startsWith('[[')) ? ['[[name]] = a concept note (library_search, concept_read)'] : []),
  ...(refs.some((r) => r.startsWith('[@')) ? ['[@key] = a paper in the library, by its bib key (paper_read)'] : []),
].map((x) => `\n${x}`).join('')

/** 작업을 맡은 대화가 지킬 것: 기록 · 보고, 1절을 누가 썼는지에 따라 다른 것 */
const rulesOf = (planBy: OpenedTask['planBy']) => [
  'Log each calculation, formal check or build with task_run_add, and report with task_report.',
  ...(planBy === 'none' ? [
    'The user left the done condition open, so start right away: do one step, show it, and go on from what the user says. If the user says "step by step" or "to the end", follow that. Do not ask for a plan approval first.',
    'You may propose a done condition later with task_report plan, when it is clear what finishing means. Once you propose one, wait for the user to approve it.',
  ] : []),
  'When one piece of the work is finished, write a report note for the user: note_new with kind report. rules part: "tasks" 5.5 says what goes in it.',
  ...(planBy === 'user' ? ['Section 1 is locked: the user wrote it. Put your own working plan in section 3 (process).'] : []),
]

/** 작업과 함께 연 대화가 받을 첫 말: 보이는 글은 1절이고, 에이전트에게는 어느 작업을 맡았는지까지(도구 안내처럼 영어) */
function firstMessage(t: OpenedTask, more = ''): { shown: string; prompt: string } {
  const prompt = [
    `The user handed task ${t.id} ("${t.title}") to this conversation. You hold it now: one conversation, one task, and the task document is the report. Section 1 of the task:`,
    t.plan || '(empty)',
    ...(t.references.length ? [`References to read first:\n${t.references.map((r) => `- ${r}`).join('\n')}${refHelp(t.references)}`] : []),
    'Start with task_read (no id needed).',
    ...rulesOf(t.planBy),
    ...(more ? [more] : []),
  ].join('\n\n')
  return { shown: (t.plan || t.title).slice(0, TEXT_MAX), prompt }
}

const chatsOr = (chats: AgentChats | undefined): AgentChats => {
  if (!chats) throw new WorkbenchError(409, tl('이 앱에서는 대화를 열 수 없습니다', 'Conversations are not available in this app'))
  return chats
}

/** 대화를 여는 프로젝트. 라이브러리의 작업은 코드가 있는 짝 저장소에서 열고 라이브러리도 함께 고친다(also) */
type ChatAt = string | { rid: string; also: string[] }
/** 사용자가 프로젝트에서 여는 보통 새 대화와 같은 길로 연다. 제목은 작업 제목이다 */
function openChat(chats: AgentChats | undefined, at: ChatAt, start: TaskStart, t: OpenedTask, more?: string): string {
  const live = chatsOr(chats)
  live.startable(start)
  const m = firstMessage(t, more)
  const { rid, also } = typeof at === 'string' ? { rid: at, also: undefined } : at
  return live.create({ rid, text: m.shown, title: t.title, ...(also && { scope: { kind: 'project' as const, also } }), ...start }, { openedBy: { kind: 'user' } }, m.prompt).id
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
 * 주 대화가 하위 대화에 넘기는 작업 (12/26): 맡은 대화가 없거나 보관 · 삭제된 작업만. 연 대화가 맡은 대화가 되고, 전달하지 못한 의견을 함께 받는다.
 * 목표 · 완료 조건 · 계획 · 참고 자료는 첫 말에 옮겨 적지 않는다: 하위 대화가 작업 파일에서 읽는다. 넘길 수 있는지는 대화를 열기 전에 본다
 */
export function kidTask(wb: Workbench, rid: string, id: string, rows: readonly ChatRow[]): KidTask {
  const t = readFormat2(wb, id)
  if (!writesFormat2(wb)) throw new WorkbenchError(409, tl('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다.', 'This repository has not turned on writing task format 2.'))
  if (t.v2.closed) throw new WorkbenchError(409, tl('사용자가 닫은 작업입니다. 다시 여는 것은 사용자만 합니다.', 'The user closed this task. Only the user reopens it.'))
  const holder = holderOf(rows, rid, t)
  if (holder?.main) throw new WorkbenchError(409, tl('이 작업은 주 대화가 맡고 있습니다. 넘기지 말고 여기서 하세요.', 'The main conversation holds this task. Do it here instead of handing it over.'))
  if (holder) throw new WorkbenchError(409, tl(`이미 맡은 대화가 있습니다: ${holder.title} (${holder.id}). 새로 넘기지 말고 그 대화에 말하세요.`, `A conversation already holds this task: ${holder.id} "${holder.title}". Do not hand it over again; ask that conversation with chat_message.`))
  const write = (content: string, chat: string, agent: string) => editedText(content, (doc) => { doc.set('chat', chat); doc.set('agent', agent) })
  write(fs.readFileSync(taskPath(wb, id), 'utf8'), '', '')
  const opinions = unsentOpinions(t), told = opinions.length ? opinionsMessage(t, opinions) : undefined
  const prompt = [
    `You hold task ${id} ("${t.title}") now: one conversation, one task, and the task document is the report. Start with task_read (no id needed): the goal, done condition, plan and references are there.${refHelp(t.references)}`,
    ...rulesOf(t.v2.planBy),
    ...(told ? [told.prompt] : []),
  ].join('\n\n')
  return {
    title: t.title, prompt, ...(told && { shown: told.shown }),
    held: (chat, agent) => { saveTask(wb, t, (content) => write(content, chat, agent)); if (told) markSent(wb, id, opinions.map((o) => o.id)) },
  }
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
