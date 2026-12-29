import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { notesApi, type OutputRow, type Task } from './api'
import { t } from './i18n'
import { Card } from './parts/Card'
import { useOutputs } from './outputsView'
import { qk } from './queries'
import { readingOf } from './TaskNotes'

/** 작업에 이어진 작업물 */
export const useTaskOutputs = (rid: string, id: string): OutputRow[] =>
  (useOutputs(rid).data?.outputs ?? []).filter((o) => !o.archived && o.uses.some((u) => u.kind === 'task' && u.ref === id))

/** 목표의 첫 문장들: 제목과 「목표:」를 뗀 첫 문단 */
export const goalOf = (tk: Task): string => {
  const text = (tk.v2 ? tk.v2.sections?.plan ?? '' : tk.task).replace(/<!--[^]*?-->/g, '')
  return text.split(/\n\s*\n|\n(?=#)|(?<=^#[^\n]*)\n/m).map((p) => p.trim()).find((p) => p && !p.startsWith('#'))?.replace(/^목표:\s*/, '') ?? ''
}
const SHOWN = 3

/** 작업 탭의 카드: 문서 한 장의 미리보기가 아니라, 목표와 그 안의 보고 노트를 보인다 */
export function TaskGroupCard({ rid, task: tk, meta, onOpen }: { rid: string; task: Task; meta: ReactNode; onOpen(): void }) {
  const { reports, used, rest } = readingOf(useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data ?? [], tk.id)
  const outputs = useTaskOutputs(rid, tk.id), notes = used.length + rest.length
  const has = [reports.length && t(`보고 ${reports.length}`, `${reports.length} reports`), notes && t(`노트 ${notes}`, `${notes} notes`), outputs.length && t(`작업물 ${outputs.length}`, `${outputs.length} outputs`)].filter(Boolean)
  return <Card link className="tg-card" role="link" tabIndex={0} data-ui="작업 카드" data-ui-item={tk.id} onClick={onOpen}
    top={<span className="kcard-title tg-title">{tk.title}</span>}
    bottom={meta}>
    <p className="tg-goal">{goalOf(tk)}</p>
    {reports.length > 0 && <ul className="tg-list">{reports.slice(0, SHOWN).map((n) => <li key={n.file}><span className="tg-name">{n.title}</span></li>)}</ul>}
    {!has.length && <p className="muted tg-has">{t('아직 보고 없음', 'No reports yet')}</p>}
    {has.length > 0 && <p className="muted tg-has">{has.join(' · ')}</p>}
  </Card>
}
