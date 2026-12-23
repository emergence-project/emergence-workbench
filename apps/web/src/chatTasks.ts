import { useMemo } from 'react'
import type { ChatRow, OutputRow, Task } from './api'
import { taskListRow, type TaskListRow } from './taskList'
import { useTasks } from './WorkTasks'

/** 대화가 맡은 작업 (형식 2, 작업 파일의 chat 칸). 여럿이 같은 대화를 적었으면 가장 최근에 고친 작업 */
export function chatTasks(tasks: readonly Task[]): Map<string, TaskListRow> {
  const map = new Map<string, TaskListRow>()
  for (const task of [...tasks].sort((a, b) => a.mtime - b.mtime)) if (task.v2?.chat) map.set(task.v2.chat, taskListRow(task))
  return map
}

export function useChatTasks(rid?: string): (chat: string) => TaskListRow | undefined {
  const { tasks } = useTasks(rid ?? '', !!rid)
  const map = useMemo(() => chatTasks(tasks), [tasks])
  return (chat) => map.get(chat)
}

/** 최근 것을 보이는 수 (에이전트 화면의 두 칸, 명세 114) */
export const RECENT_ROWS = 5

/** 「최근 대화」: 보관한 것을 빼고 마지막 활동부터. 다른 컴퓨터의 대화도 그대로 보인다 */
export const recentChats = (chats: readonly ChatRow[]): ChatRow[] =>
  chats.filter((c) => !c.archived).sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, RECENT_ROWS)

export type RecentWork = { at: number; task: TaskListRow; output?: undefined } | { at: number; output: OutputRow; task?: undefined }
/** 「최근 작업 · 작업물」: 고친 때 순으로 섞는다. 작업의 때는 작업 목록의 「최근순」과 같은 값(mtime)이고, 보관한 작업물은 뺀다 */
export function recentWork(tasks: readonly Task[], outputs: readonly OutputRow[]): RecentWork[] {
  return [
    ...tasks.map((x): RecentWork => ({ at: x.mtime, task: taskListRow(x) })),
    ...outputs.filter((o) => o.state !== 'archived').map((o): RecentWork => ({ at: Date.parse(o.updated.replace(' ', 'T')) || 0, output: o })),
  ].sort((a, b) => b.at - a.at).slice(0, RECENT_ROWS)
}
