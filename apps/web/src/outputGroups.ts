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
  /** 작업의 묶음: 이 작업도 쓰지만 공통 묶음에 있는 작업물의 id */
  common?: string[]
  /** 작업에 적히지 않은 것: 건넨 대화 id (없으면 null) */
  chat?: string | null
}
/** 이 작업물을 두는 작업들: 버리거나 멈춰 닫은 작업은 뺀다. 그런 작업만 가리키면 그것들 */
export function homeTasks(o: OutputRow): OutputRow['uses'] {
  const uses = o.uses.filter((u) => u.kind === 'task'), live = uses.filter((u) => u.task !== 'closed')
  return live.length ? live : uses
}
/** 최근 목록의 한 줄에 적을 작업: 가리키는 작업 가운데 가장 최근에 고친 것 (서버가 그 차례로 준다) */
export const taskUseOf = (o: OutputRow) => o.uses.find((u) => u.kind === 'task')

/**
 * 작업 하나가 쓰면 그 작업의 묶음, 둘 이상이면 공통 묶음(shared)에 한 번만 둔다: 카드 수의 합이 전체 수와 같다 (12/23 사용자 「공통으로 두게」).
 * 공통만 쓰는 작업도 빈 묶음으로 남겨 머리의 「공통 n개」로 간다. 묶음의 차례는 받은 목록의 차례(기다림 먼저)에서 처음 나온 때다
 */
export function groupByTask(list: readonly OutputRow[], tasks: readonly Task[]): { tasks: OutputGroupRow[]; shared: OutputRow[]; rest: OutputGroupRow[] } {
  const byTask = new Map<string, OutputGroupRow>(), byChat = new Map<string, OutputGroupRow>()
  const shared: OutputRow[] = []
  const at = (map: Map<string, OutputGroupRow>, g: Omit<OutputGroupRow, 'outputs'>): OutputGroupRow => {
    const had = map.get(g.key) ?? { ...g, outputs: [] }
    map.set(g.key, had)
    return had
  }
  for (const o of list) {
    const homes = homeTasks(o)
    if (homes.length > 1) shared.push(o)
    for (const use of homes) {
      const task = tasks.find((x) => x.id === use.ref)
      const g = at(byTask, { key: `t:${use.ref}`, title: task?.title ?? use.label, task: { id: use.ref, row: task && taskListRow(task) } })
      if (homes.length > 1) g.common = [...g.common ?? [], o.id]
      else g.outputs.push(o)
    }
    if (!homes.length) { const { by, title, chat } = handedBy(o); at(byChat, { key: `c:${by}`, title, chat }).outputs.push(o) }
  }
  return { tasks: [...byTask.values()], shared, rest: [...byChat.values()] }
}

/** 가운데를 …로 줄인다. 끝을 조금 더 남긴다: 확장자와 번호가 끝에 있다 */
export function cutMiddle(name: string, keep: number): string {
  const chars = [...name]
  if (chars.length <= keep) return name
  const tail = Math.ceil(keep * 0.55)
  return `${chars.slice(0, keep - tail).join('')}…${chars.slice(-tail).join('')}`
}
