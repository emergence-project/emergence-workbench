// 작업의 글에서 사용자가 쓴 문단을 지킨다 (명세 156 PR 5, C13): 에이전트의 보고가 그 문단을 바꾸거나 빼면 그 문단만 제안으로 남긴다.
// 누가 썼는지는 노트와 같게 git 기록으로 본다(agentSuggest.ts humanBlocks). 작업 파일에는 사용자의 판정도 적히므로 에이전트의 보고가 커밋되지 않거나
// 사용자의 이름으로 함께 커밋될 수 있다. 그래서 보고가 쓴 문단을 앱 설정 폴더에 적어 두고 그것은 에이전트의 글로 본다.
// 거꾸로 사용자가 앱에서 쓴 문단을 에이전트가 자기 이름으로 커밋할 수도 있다. 그 문단도 적어 두고 git 기록이 무엇이라 하든 사용자의 글로 본다
import path from 'node:path'
import type { EditTarget } from '@rw/core/contract/agentEdits'
import type { Task } from '@rw/core/contract/tasks'
import type { AgentEditStore } from './agentEditsStore.js'
import { splitBlocks, type Twin } from './agentEditsDiff.js'
import { heirs, holdHumanEdits, humanBlocks, samePlace, talkOn, type Suggestion } from './agentSuggest.js'
import { targetKey } from './agentEdits.js'
import { taskPath, TASKS_DIR } from './tasks.js'
import type { Workbench } from './workbench.js'

export interface Held { before: string; after: string; section?: string; twin?: Twin }
/** 보고를 쓰는 동기 부분에 넘기는 것. hash = 주인을 본 때의 파일: 그사이 바뀌었으면 다시 본다. hold가 없으면 가리지 않고 쓴다 (예제 모드). 함수로 넘겨 taskReport2.ts가 이 파일을 부르지 않게 한다 (순환) */
export interface OwnGuard { hash: string; hold?: HoldSection }
export type HoldSection = (head: string, now: string, next: string) => { text: string; held: Held[] }

/** 절 머리와 붙어 있는 첫 문단에서 머리 줄을 뗀다 */
const noHead = (b: string) => b.replace(/^## [1-5]\.[^\n]*(?:\n|$)/, '').trim()
const blocksOf = (body: string) => splitBlocks(body.replace(/\r\n/g, '\n')).map((b) => noHead(b.trim())).filter(Boolean)
export const taskTarget = (rid: string, wb: Workbench, id: string): Extract<EditTarget, { kind: 'task' }> => ({ kind: 'task', rid, id, file: path.posix.join(path.basename(wb.root), TASKS_DIR, `${id}.md`) })

export async function guardOf(store: AgentEditStore, wb: Workbench, rid: string, task: Task, sandbox: boolean): Promise<OwnGuard> {
  const owned = await humanBlocks(taskPath(wb, task.id), task.body, wb.root)
  if (owned === null && sandbox) return { hash: task.hash }
  const kept = store.read(true), key = targetKey(taskTarget(rid, wb, task.id)), agent = new Set(kept.tasks?.[key] ?? []), own = new Set(kept.ownTasks?.[key] ?? [])
  // 주인을 모르면(git 밖) 노트처럼 모두 사용자의 글로 본다
  const mine = new Set((owned ? [...owned].map((b) => noHead(b.replace(/\r\n/g, '\n'))) : blocksOf(task.body)).filter((b) => b && !agent.has(b)))
  for (const b of blocksOf(task.body)) if (own.has(b)) mine.add(b)
  return { hash: task.hash, hold: (head, now, next) => holdSection(head, now, next, mine) }
}

/** 한 절의 새 글(next)에서 사용자의 문단을 바꾸는 곳을 뺀다. head = 그 절의 머리 줄 (제안의 자리 이름이 된다) */
function holdSection(head: string, now: string, next: string, mine: ReadonlySet<string>): { text: string; held: Held[] } {
  const top = `${head.trim()}\n\n`, lf = (s: string) => s.replace(/\r\n/g, '\n').trim()
  if (!mine.size || !lf(now)) return { text: next, held: [] }
  const { applied, held } = holdHumanEdits(`${top}${lf(now)}\n`, `${top}${lf(next)}\n`, new Set(mine))
  return held.length ? { text: applied.slice(top.length).trim(), held } : { text: next, held }
}

/** 보고를 쓴 뒤: 제안을 적고, 이 보고가 새로 쓴 문단을 에이전트의 글로 적는다. 같은 문단에 다시 온 제안은 앞의 것을 갈음하되 id는 그대로다 */
export function keepReport(store: AgentEditStore, target: Extract<EditTarget, { kind: 'task' }>, was: string, now: Task, held: readonly Held[], from: { agent?: string | undefined; chat?: string | undefined }): void {
  const key = targetKey(target), at = new Date().toISOString(), before = new Set(blocksOf(was))
  store.update((d) => {
    const had = new Set(d.tasks?.[key] ?? [])
    d.tasks = { ...d.tasks, [key]: [...new Set(blocksOf(now.body).filter((b) => had.has(b) || !before.has(b)))] }
    if (!held.length) return
    const all = d.suggestions ?? [], same = (x: Suggestion) => x.key === key && held.some((h) => samePlace(h, x)), heir = heirs(all.filter(same))
    d.suggestions = [...all.filter((x) => !same(x)), ...held.map((h, k): Suggestion => {
      const old = heir(h)
      return { ...talkOn(old, { by: from.agent, chat: from.chat, at }), id: old?.id ?? `${Date.now().toString(36)}-t${k}`, key, target, title: now.title, ...h, ...(from.agent && { by: from.agent }), at, ...(from.chat && { chat: from.chat }) }
    })]
  })
}

/** 사용자가 앱에서 작업의 글을 저장한 뒤: 이번에 새로 쓴 문단을 사용자의 글로 적는다. 글에 없는 문단은 지운다 */
export function keepMine(store: AgentEditStore, target: Extract<EditTarget, { kind: 'task' }>, was: string, now: Task): void {
  const key = targetKey(target), before = new Set(blocksOf(was)), wrote = blocksOf(now.body).filter((b) => !before.has(b))
  if (!wrote.length) return
  store.update((d) => {
    const had = new Set(d.ownTasks?.[key] ?? []), fresh = new Set(wrote)
    d.ownTasks = { ...d.ownTasks, [key]: [...new Set(blocksOf(now.body).filter((b) => had.has(b) || fresh.has(b)))] }
    if (d.tasks?.[key]) d.tasks = { ...d.tasks, [key]: d.tasks[key].filter((b) => !fresh.has(b)) }
  })
}

/** 그대로 승인한 제안의 글은 에이전트의 글이다 */
export function keepTaken(store: AgentEditStore, s: Suggestion): void {
  if (s.target.kind !== 'task') return
  const took = blocksOf(s.after)
  store.update((d) => {
    d.tasks = { ...d.tasks, [s.key]: [...new Set([...(d.tasks?.[s.key] ?? []), ...took])] }
    if (d.ownTasks?.[s.key]) d.ownTasks = { ...d.ownTasks, [s.key]: d.ownTasks[s.key]!.filter((b) => !took.includes(b)) }
  })
}
