import type { OutputRow, Task } from './api'
import { t } from './i18n'
import { taskListRow, type TaskListRow } from './taskList'

// 작업물 화면의 「작업별」 묶음 (명세 114 결정 5 · 7). 어느 작업의 것인지는 서버가 계산한 쓰임(kind: task)에서 읽는다

/** 누가 건넸나: 마지막 버전을 건넨 대화. 대화가 건넨 버전에만 대화 이름(title)이 적힌다: 그때 by가 대화 id라 「대화 열기」로 간다 */
export function handedBy(o: OutputRow): { by: string; title: string; chat: string | null } {
  const v = o.versions.at(-1), by = v?.by ?? o.chat ?? ''
  return { by, title: v?.title ?? (by === 'me' ? t('나', 'Me') : by || t('이름 없는 대화', 'Untitled conversation')), chat: v?.title && by ? by : null }
}

export interface OutputGroupRow {
  key: string
  title: string
  outputs: OutputRow[]
  /** 작업의 묶음: 작업 id. 상태는 작업을 읽은 뒤에 있다 */
  task?: { id: string; row?: TaskListRow | undefined }
  /** 작업에 적히지 않은 것: 건넨 대화 id (없으면 null) */
  chat?: string | null
}
/** 이 작업물이 속한 작업: 가리키는 작업 가운데 가장 최근에 고친 것 (서버가 그 차례로 준다) */
export const taskUseOf = (o: OutputRow) => o.uses.find((u) => u.kind === 'task')

/** 묶음의 차례는 받은 목록의 차례(기다림 먼저)에서 처음 나온 때다 */
export function groupByTask(list: readonly OutputRow[], tasks: readonly Task[]): { tasks: OutputGroupRow[]; rest: OutputGroupRow[] } {
  const byTask = new Map<string, OutputGroupRow>(), byChat = new Map<string, OutputGroupRow>()
  const into = (map: Map<string, OutputGroupRow>, o: OutputRow, g: Omit<OutputGroupRow, 'outputs'>) => {
    const had = map.get(g.key)
    if (had) had.outputs.push(o)
    else map.set(g.key, { ...g, outputs: [o] })
  }
  for (const o of list) {
    const use = taskUseOf(o)
    if (use) {
      const task = tasks.find((x) => x.id === use.ref)
      into(byTask, o, { key: `t:${use.ref}`, title: task?.title ?? use.label, task: { id: use.ref, row: task && taskListRow(task) } })
    } else { const { by, title, chat } = handedBy(o); into(byChat, o, { key: `c:${by}`, title, chat }) }
  }
  return { tasks: [...byTask.values()], rest: [...byChat.values()] }
}

/** 가운데를 …로 줄인다. 끝을 조금 더 남긴다: 확장자와 번호가 끝에 있다 */
export function cutMiddle(name: string, keep: number): string {
  const chars = [...name]
  if (chars.length <= keep) return name
  const tail = Math.ceil(keep * 0.55)
  return `${chars.slice(0, keep - tail).join('')}…${chars.slice(-tail).join('')}`
}
