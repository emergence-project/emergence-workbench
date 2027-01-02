import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isTaskNote } from '@rw/core'
import { useEffect, useState, type ReactNode } from 'react'
import { notesApi, type NoteRow, type OutputRow } from './api'
import { CANON_MOVE, canMoveToCanon } from './canon'
import { t } from './i18n'
import { MoveNoteDialog } from './MoveNote'
import { MoveNotesDialog } from './MoveNotes'
import { historyKey, setNoteHistory, useCommits } from './NoteHistory'
import { noteKindLabel } from './noteKinds'
import { cardDay } from './parts/cardParts'
import { TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { WidgetBox } from './parts/WidgetBox'
import { ReviewIcon } from './noteInfoParts'
import { formatLabel, openOutputTab } from './outputsView'
import { qk } from './queries'
import { go } from './router'
import { useTasks } from './WorkTasks'

/** 작업 노트 (명세 156 PR 2): 작업에 딸린 노트를 작업의 「노트와 작업물」에 모으고, 노트 위에는 어느 작업의 것인지와 버전 기록을 보인다 */

/** 정본으로 옮긴 보고 노트(성격 「요약」). 그 작업의 「노트와 작업물」에 ✓와 함께 남는다 (C20) */
export const isCanonReport = (n: NoteRow) => n.kind === 'summary' && n.topics.length > 0 && !!n.review
const made = (n: NoteRow) => n.madeAt ?? n.mtime

/** 이 작업의 「노트와 작업물」 (명세 156 PR 6). reports: 보고 노트(성격 「요약」), 최근 것부터. used: 보고가 링크한 노트, 먼저 쓴 보고부터 처음 나온 순서. rest: 어느 보고에도 없는 노트, 만든 순서 */
export function readingOf(notes: NoteRow[], task: string): { reports: NoteRow[]; used: NoteRow[]; rest: NoteRow[] } {
  const rows = notes.filter((n) => n.task === task && (isTaskNote(n) || isCanonReport(n)))
  const reports = rows.filter((n) => n.kind === 'summary').sort((a, b) => b.mtime - a.mtime), others = rows.filter((n) => n.kind !== 'summary')
  const order = new Set([...reports].sort((a, b) => made(a) - made(b)).flatMap((n) => n.reads ?? []))
  const used = [...order].flatMap((file) => others.find((n) => n.file === file) ?? [])
  return { reports, used, rest: others.filter((n) => !order.has(n.file)).sort((a, b) => made(a) - made(b)) }
}

/** 작업에 딸린 노트와 정본으로 옮긴 보고 */
export const useTaskNotes = (rid: string, task: string) => readingOf(useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data ?? [], task)

/** 작업 화면의 「노트와 작업물」 (명세 180). 작업물 줄에는 그것을 낸 시도의 번호가 붙는다. 둘 다 없으면 위젯도 없다 */
export function TaskReading({ rid, task, outputs = [], refs }: { rid: string; task: string; outputs?: readonly { id: string; row?: OutputRow | undefined }[]; refs?(output: string): ReactNode }) {
  const { reports, used, rest } = useTaskNotes(rid, task), rows = [...reports, ...used, ...rest]
  const [canon, setCanon] = useState<NoteRow | 'many' | null>(null)
  const name = useTasks(rid).tasks.find((x) => x.id === task)?.title ?? task
  if (!rows.length && !outputs.length) return null
  const free = rows.filter(canMoveToCanon)
  const list = (notes: NoteRow[], numbered = false) => <ul className="td-read">
    {notes.map((n) => { const at = numbered ? used.indexOf(n) + 1 : 0; return (
      <li key={n.file} className="td-line" data-ui="읽을 글 줄" data-ui-item={n.title}>
        {numbered && <span className="muted td-read-n">{at || ''}</span>}
        <TextButton strong={!numbered} type="button" className="td-read-title" onClick={() => go({ page: 'part', rid, file: n.file })}>{n.title}</TextButton>
        {n.review && <ReviewIcon review={n.review} />}
        {n.kind !== 'summary' && <Tag line>{t('노트', 'Note')}</Tag>}{n.kind && <Tag>{n.kind === 'summary' ? t('보고', 'Report') : noteKindLabel(n.kind)}</Tag>}
        <span className="muted">{cardDay(new Date(n.mtime).toLocaleDateString('sv'))}</span>
        {canMoveToCanon(n) && <TextButton muted type="button" className="td-end" data-ui="정본으로 옮기기" onClick={() => setCanon(n)}>{CANON_MOVE()}</TextButton>}
      </li>
    ) })}
  </ul>
  const folded = [used.length && t(`보고에 쓴 노트 ${used.length}`, `Notes used in reports ${used.length}`), rest.length && t(`그 밖의 노트 ${rest.length}`, `Other notes ${rest.length}`)].filter(Boolean).join(' · ')
  return (
    <WidgetBox title={t('노트와 작업물', 'Notes and outputs')} ui="노트와 작업물" className="td-wide" note={String(rows.length + outputs.length)}
      actions={free.length > 1 && <TextButton muted type="button" data-ui="여럿 골라 정본으로 옮기기" data-tip={t('여러 노트를 골라 한 번에 옮깁니다', 'Pick several notes and move them at once')} onClick={() => setCanon('many')}>{t('골라서 정본으로 옮기기…', 'Pick notes for the canon…')}</TextButton>}>
      {reports.length ? list(reports) : rest.length > 0 && list(rest)}
      {reports.length > 0 && !!folded && <details className="td-plan" data-ui="보고에 쓴 노트"><summary className="muted">{folded}</summary>{list([...used, ...rest], used.length > 0)}</details>}
      {outputs.length > 0 && <ul className="td-read">
        {outputs.map(({ id, row }) => (
          <li key={id} className="td-line" data-ui="작업의 작업물 줄" data-ui-item={id}>
            {row || !id.includes('/') ? <TextButton strong type="button" className="td-read-title" onClick={() => openOutputTab(rid, id)}>{row?.name ?? id}</TextButton> : <span className="mono">{id}</span>}
            <Tag line>{t('작업물', 'Output')}</Tag>{row && <Tag>{formatLabel(row)}</Tag>}
            {row && <span className="muted">{cardDay(row.updated.slice(0, 10))}</span>}
            <span className="td-end tf-refs">{refs?.(id)}</span>
          </li>
        ))}
      </ul>}
      {canon === 'many' ? <MoveNotesDialog rid={rid} notes={rows} from={name} onClose={() => setCanon(null)} />
        : canon && <MoveNoteDialog rid={rid} canon note={{ doc: canon.file, title: canon.title }} onClose={() => setCanon(null)} onMoved={() => {}} onUndone={() => {}} />}
    </WidgetBox>
  )
}

/** 노트 정보의 「나온 작업」: 그 작업으로 가는 링크 */
export function TaskOfNote({ rid, id }: { rid: string; id: string }) {
  const title = useTasks(rid).tasks.find((x) => x.id === id)?.title ?? id
  return <TextButton inherit type="button" className="in-text" onClick={() => go({ page: 'task', rid, task: id })}>{title}</TextButton>
}

/** 커밋은 쓴 뒤에 잠깐 걸려 남는다: 그만큼 기다려 다시 센다 */
const COMMIT_WAIT = 4000

/** 작업 노트의 제목 아래 한 줄: 나온 작업 · 고친 횟수 · 버전 기록. 에이전트의 고침이 검토 없이 들어가므로 바뀐 것을 여기서 찾는다 */
export function TaskNoteLine({ rid, row }: { rid: string; row: NoteRow & { task: string } }) {
  const client = useQueryClient(), { file, mtime, task } = row
  useEffect(() => {
    const timer = window.setTimeout(() => void client.invalidateQueries({ queryKey: historyKey(rid, file) }), COMMIT_WAIT)
    return () => window.clearTimeout(timer)
  }, [client, rid, file, mtime])
  // 첫 커밋은 만든 것이다
  const edits = (useCommits(rid, file).data?.commits.length ?? 0) - 1
  return (
    <p className="muted tn-line" data-ui="작업 노트 줄">
      <span>{t('작업', 'Task')} · <TaskOfNote rid={rid} id={task} /></span>
      {edits > 0 && <span data-ui="고친 횟수">{t(`고침 ${edits}번`, `Edited ${edits === 1 ? 'once' : `${edits} times`}`)}</span>}
      <TextButton muted type="button" data-ui="작업 노트 버전 기록" onClick={() => setNoteHistory(true)}>{t('버전 기록', 'Version history')} ›</TextButton>
    </p>
  )
}
