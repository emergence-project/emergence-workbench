import type { ReactNode } from 'react'
import type { LinkMarkKind } from './linkMark'
import type { NoteLinks } from './api'
import type { CheckState } from '@rw/core/contract/concepts'
import { statusLabel } from './format'
import { go } from './router'
import { taskListRow } from './taskList'
import { useTasks } from './WorkTasks'
import { ReviewIcon, reviewLabel } from './noteInfoParts'
import { LinkChip } from './parts/LinkChip'
import { StatusDot } from './parts/StatusDot'
import { t } from './i18n'

/**
 * 「링크」 칸의 한 줄 (12/28 사용자 결정 시안 2a): 상태 기호 · 링크 칩 · 오른쪽에 상태 이름.
 * 개념노트는 확인 상태(✓ 확인함, ○ 확인 전 · 확인 뒤 고침)와 미완성, 노트와 작업은 색 점. 다른 프로젝트의 것이면 그 프로젝트의 이름도
 */
function LinkRow({ kind, mark, state, open, children }: { kind: LinkMarkKind; mark?: ReactNode; state?: string; open(): void; children: string }) {
  return <span className="iv-row">
    <span className="iv-mark">{mark}</span>
    <LinkChip kind={kind} title={children} onClick={(e) => { e.stopPropagation(); open() }}>{children}</LinkChip>
    {state && <span className="iv-state" title={state}>{state}</span>}
  </span>
}

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

export function ConceptLinkRow({ c, open }: { c: { title: string; checked?: CheckState; unfinished?: boolean }; open(): void }) {
  return <LinkRow kind="concept" mark={c.checked && <ReviewIcon review={c.checked} />} open={open}
    state={join(c.checked && reviewLabel(c.checked), c.unfinished && t('미완성', 'Unfinished'))}>{c.title}</LinkRow>
}

export function ProjectNoteLinkRow({ rid, n }: { rid: string; n: NoteLinks['citedBy'][number] | NoteLinks['notes'][number] }) {
  const project = 'project' in n ? n.project : undefined
  return <LinkRow kind="manuscript" mark={<StatusDot s={n.status} />} state={join(project?.title, statusLabel(n.status))}
    open={() => go({ page: 'part', rid: project?.rid ?? rid, file: n.file })}>{n.title}</LinkRow>
}

/** 작업의 상태는 작업 목록과 같은 셈(taskList.ts) */
export function TaskLinkRow({ rid, task }: { rid: string; task: NoteLinks['tasks'][number] }) {
  const at = task.project?.rid ?? rid
  const found = useTasks(at).tasks.find((x) => x.id === task.id)
  const row = found && taskListRow(found)
  return <LinkRow kind="task" mark={row && <StatusDot s={row.dot} name={row.text} />} state={join(task.project?.title, row?.text)}
    open={() => go({ page: 'task', rid: at, task: task.id })}>{task.title}</LinkRow>
}

/** 묶음 안의 종류 하나: 「개념노트 2」와 그 줄들. 비면 숨는다 */
export function LinkKind({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  if (!count) return null
  return <div className="iv-kind" data-ui="링크 종류" data-ui-item={label}><span className="iv-kind-h">{label} {count}</span>{children}</div>
}
