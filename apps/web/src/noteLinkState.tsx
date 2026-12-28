// 링크 줄의 상태 (12/28 사용자 결정 시안 2a): 칩 앞의 기호와 오른쪽 끝의 이름.
// 개념노트는 확인 상태(✓ 확인함, ○ 확인 전 · 확인 뒤 고침)와 미완성, 노트와 작업은 색 점. 다른 프로젝트의 것이면 그 프로젝트의 이름도
import type { CheckState } from '@rw/core/contract/concepts'
import type { NoteLinks } from './api'
import { statusLabel } from './format'
import type { NoteLink } from './LinkPane'
import { ReviewIcon, reviewLabel } from './noteInfoParts'
import { StatusDot } from './parts/StatusDot'
import { go } from './router'
import { taskListRow } from './taskList'
import { useTasks } from './WorkTasks'
import { t } from './i18n'

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

/** 개념노트로 가는 줄. unfinished는 색인이 준 까닭 목록이거나 있는지만 */
export const conceptLink = (c: { id: string; title: string; checked?: CheckState; unfinished?: true | string[] }, onClick: () => void): NoteLink => ({
  key: c.id, title: c.title, kind: 'concept', onClick,
  ...(c.checked && { mark: <ReviewIcon review={c.checked} />, state: join(reviewLabel(c.checked), (Array.isArray(c.unfinished) ? c.unfinished.length > 0 : c.unfinished) && t('미완성', 'Unfinished')) }),
})

type Linked = NoteLinks['citedBy'][number] & Pick<NoteLinks['notes'][number], 'project'>
/** 프로젝트 노트로 가는 줄 */
export const projectNoteLink = (rid: string, n: Linked): NoteLink => ({
  key: `${n.project?.rid ?? ''}:${n.file}`, title: n.title, kind: 'manuscript', mark: <StatusDot s={n.status} />, state: join(n.project?.title, statusLabel(n.status)),
  onClick: () => go({ page: 'part', rid: n.project?.rid ?? rid, file: n.file }),
})

/** 작업의 상태는 작업 목록과 같은 셈(taskList.ts) */
function useTaskRow(rid: string, id: string) {
  const task = useTasks(rid).tasks.find((x) => x.id === id)
  return task && taskListRow(task)
}
function TaskMark({ rid, id }: { rid: string; id: string }) {
  const row = useTaskRow(rid, id)
  return row ? <StatusDot s={row.dot} name={row.text} /> : null
}
function TaskState({ rid, id, project }: { rid: string; id: string; project?: string }) {
  const text = join(project, useTaskRow(rid, id)?.text)
  return <span title={text}>{text}</span>
}
/** 작업으로 가는 줄 */
export const taskLink = (rid: string, task: NoteLinks['tasks'][number]): NoteLink => {
  const at = task.project?.rid ?? rid
  return { key: `${at}:${task.id}`, title: task.title, kind: 'task', mark: <TaskMark rid={at} id={task.id} />, state: <TaskState rid={at} id={task.id} project={task.project?.title} />,
    onClick: () => go({ page: 'task', rid: at, task: task.id }) }
}
