/**
 * 작업 제안 카드 (12/26 피드백 19:15, 시안 task-propose-final): 프로젝트의 주 대화의 task_propose는 카드만 연다. 여기서는 작업을 만들지 않는다.
 * - 카드 하나는 작업 하나다. 여러 장이 함께 기다리고, 같은 제목의 새 제안만 답하지 않은 옛 카드를 대신한다.
 * - 누른 뒤에야 만들기가 거절되는 카드를 열지 않는다: 제목 · 절의 틀 · 참고 자료를 먼저 본다.
 * - 「만들기」는 작업 파일만 쓴다. 대화를 열지 않는다. 만들기와 답 적기가 한 번에 끝나(동기) 두 번 눌러도 작업은 하나다. await를 넣지 않는다.
 * - 답은 대화를 깨우지 않고, 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts send).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { readTaskRef } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import { TASK_CARD_ASKS_MAX, type TaskAskBody, type TaskAsked, type TaskCard, type TaskCardAnswerBody, type TaskCardAsk, type TaskDraft } from '@rw/core/contract/taskCard'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import type { Answered } from './agentInfoCard.js'
import { TopicCardChats } from './agentTopicCard.js'
import { t } from './i18n.js'
import { repoRelative } from './repoFiles.js'
import { writesFormat2 } from './taskFormat2.js'
import { draftFormat2 } from './taskReport2.js'
import { createTask, TITLE_MAX } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

/** 함께 기다릴 수 있는 작업 카드. 다음 할 일을 한꺼번에 올려 달라는 부탁(12/26, 일곱 개)이 들어가는 수 */
export const TASK_CARDS_MAX = 10

/** 작업을 읽고 쓰는 길: 라우트가 준다 (routes/agentTaskCard.ts) */
export interface TaskDoor {
  wbOf(rid: string): Workbench
  /** 그 이름의 개념노트가 라이브러리에 있는가 */
  concept(name: string): boolean
  /** 그 키의 문헌이 프로젝트나 라이브러리의 bib에 있는가 */
  paper(rid: string, key: string): boolean
}

const cardsOf = (c: Stored): TaskCard[] => c.packed ? [] : c.items.filter((x): x is TaskCard => x.kind === 'newtask')
const bad = (ko: string, en: string) => new WorkbenchError(400, t(ko, en))

/** 빈 칸을 빼고 제목을 한 줄로 */
function tidy(d: TaskDraft): TaskDraft {
  const title = d.title.replace(/\s+/g, ' ').trim()
  if ([...title].length > TITLE_MAX) throw bad(`제목은 ${TITLE_MAX}자까지`, `title is ${[...title].length} characters; the limit is ${TITLE_MAX}`)
  const { why, end, sofar, limits, output } = d, refs = [...new Set(d.refs)]
  return { title, task: d.task, ...(why && { why }), ...(end && { end }), ...(refs.length && { refs }), ...(sofar && { sofar }), ...(limits && { limits }), ...(output && { output }) }
}

/** 답하지 않은 물음: 카드에 보인 값 그대로 남은 칸의 것 */
const unanswered = (it: Pick<TaskCard, 'draft' | 'asks'>, made: TaskDraft): TaskCardAsk[] =>
  (it.asks ?? []).filter(({ field: f }) => JSON.stringify(it.draft[f] ?? '') === JSON.stringify(made[f] ?? ''))

/** 작업 문서에 들어갈 글. 완료 조건 · 하지 않을 것 · 참고 자료는 작업의 제 칸으로 간다 (tasks.ts createTask) */
function textOf(d: TaskDraft, asks: readonly TaskCardAsk[]): string {
  const part = (name: string, body: string | undefined) => body ? `### ${name}\n\n${body}` : ''
  return [
    d.task, part(t('이유', 'Why'), d.why), part(t('지금까지 한 것', 'Done so far'), d.sofar), part(t('남길 결과', 'Results to leave'), d.output),
    part(t('아직 모르는 것', 'Not known yet'), asks.map((a) => `- ${a.q.replace(/\s+/g, ' ')}`).join('\n')),
  ].filter(Boolean).join('\n\n')
}

/** 에이전트에게 전하는 답 */
export function taskNote(it: TaskCard): string {
  const head = `Task card ${it.id} ("${it.draft.title}")`
  if (it.answer === 'dropped') return `${head}: the user chose not to create it. Do not propose it again unless the user asks.`
  return `${head}: the user created task ${it.task}${it.edited ? ` ("${it.title}") after editing your text; task_read has the text now` : ' as you proposed'}. No conversation works on it yet: start it only when the user asks.`
}

/** 저장소 안에 그 파일이 있는가 */
export const repoFileThere = (wb: Workbench, p: string): boolean => { try { return fs.statSync(path.join(wb.repo, repoRelative(wb.repo, p))).isFile() } catch { return false } }

export abstract class TaskCardChats extends TopicCardChats {
  /** task_propose: 카드를 연다. 작업은 만들지 않는다 */
  taskAsk(id: string, b: TaskAskBody, door: TaskDoor): TaskAsked {
    const refusal = t('작업은 프로젝트의 주 대화만 카드로 제안합니다', 'Only the main conversation of a research project can propose tasks')
    const c = this.mustProject(id, refusal)
    if (!c.main) throw new WorkbenchError(403, refusal)
    const wb = door.wbOf(c.rid), draft = tidy(b.draft), asks = b.asks ?? []
    if (asks.length > TASK_CARD_ASKS_MAX) throw bad(`물음은 카드 하나에 ${TASK_CARD_ASKS_MAX}개까지`, `A card takes at most ${TASK_CARD_ASKS_MAX} questions; you sent ${asks.length}. Keep the ones that change the task, or ask in the conversation first`)
    if (new Set(asks.map((a) => a.field)).size < asks.length) throw bad('물음은 칸 하나에 하나까지', 'At most one question per field')
    if (!draft.why && !asks.some((a) => a.field === 'why')) throw bad('이유가 필요함', 'why is required. If you do not know it, put a question with field "why" in asks')
    const missing = this.missingRefs(wb, c.rid, draft.refs ?? [], door)
    if (missing.length) throw bad(`없는 참고 자료: ${missing.join(', ')}`, `These references do not exist: ${missing.join(', ')}. Use a file path from the top of the repository, [[concept note name]] or [@bib key]; find them with note_list or library_search`)
    // 만들 때와 같은 글로 절의 틀을 먼저 본다
    if (writesFormat2(wb)) draftFormat2(wb, { title: draft.title, slug: b.slug, plan: [textOf(draft, asks), draft.end, draft.limits].filter(Boolean).join('\n\n') }, new Date())
    const card: TaskCard = { kind: 'newtask', at: now(), id: crypto.randomBytes(6).toString('hex'), rid: c.rid, project: wb.readResearch().title, draft, ...(asks.length && { asks }), ...(b.slug && { slug: b.slug }) }
    const open = cardsOf(c).filter((x) => !x.answer), same = open.filter((x) => x.draft.title === draft.title)
    const key = (x: TaskCard) => JSON.stringify([x.draft, x.asks ?? [], x.slug ?? ''])
    const dup = same.find((x) => key(x) === key(card))
    if (dup) return { card: dup.id, title: draft.title, replaced: false, open: open.length }
    if (open.length - same.length >= TASK_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 작업 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} task cards still wait for the user's answer. Wait for the user; do not open more`))
    // 화면이 고치던 글을 새 카드로 잇는 이름 (AgentTaskCard.tsx taskCardRoot)
    if (same[0]) card.root = same[0].root ?? same[0].id
    for (const x of same) { x.answer = 'withdrawn'; x.answeredAt = now() }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, title: draft.title, replaced: same.length > 0, open: open.length - same.length + 1 }
  }

  /** 가리키는 꼴(경로 · [[개념노트]] · [@문헌])인데 없는 것. 그 밖의 글은 글로 받는다 (strict면 그것도 없는 것으로 친다) */
  protected missingRefs(wb: Workbench, rid: string, refs: readonly string[], door: TaskDoor, strict = false): string[] {
    return refs.filter((x) => {
      const r = readTaskRef(x)
      return r ? !(r.kind === 'path' ? repoFileThere(wb, r.key) : r.kind === 'concept' ? door.concept(r.key) : door.paper(rid, r.key)) : strict
    })
  }

  /** 사용자가 카드에 답한다 (화면의 길만). 만들지 못하면 카드는 그대로 기다린다 */
  taskAnswer(id: string, b: TaskCardAnswerBody, door: TaskDoor): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 작업 카드입니다', 'This task card was already answered or does not exist'))
    if (b.answer === 'create') {
      const made = b.draft ? tidy(b.draft) : it.draft
      const done = createTask(door.wbOf(it.rid), {
        title: made.title, task: textOf(made, unanswered(it, made)), agent: c.agent, references: made.refs ?? [], ...(made.end && { endCondition: made.end }), ...(made.limits && { avoid: made.limits }), ...(it.slug && { slug: it.slug }),
      }, new Date(), false, { agreed: true })
      it.task = done.id
      it.title = done.title
      if (JSON.stringify(made) !== JSON.stringify(it.draft)) it.edited = true
    }
    it.answer = b.answer === 'create' ? 'created' : 'dropped'
    it.answeredAt = now()
    this.touch(c)
    return wireOf(c)
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => taskNote(card) }))]
  }
}
