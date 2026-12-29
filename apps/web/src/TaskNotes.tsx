import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isTaskNote } from '@rw/core'
import { useEffect, useState } from 'react'
import { notesApi, researchApi, type NoteRow } from './api'
import { CANON_MOVE, CanonDialog, canMoveToCanon } from './CanonDialog'
import { t } from './i18n'
import { historyKey, setNoteHistory, useCommits } from './NoteHistory'
import { noteKindLabel } from './noteKinds'
import { cardDay } from './parts/cardParts'
import { TextButton } from './parts/Button'
import { SecHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { ReviewIcon } from './noteInfoParts'
import { qk } from './queries'
import { go } from './router'
import { useTasks } from './WorkTasks'
import { DocCard, readTextHead } from './DocCard'
import { OutputCard } from './OutputsPage'
import { CardGrid } from './parts/CardGrid'
import { useTaskOutputs } from './TaskGroupCard'

/** 작업 노트 (명세 156 PR 2): 작업에 딸린 노트를 작업의 「읽을 글」에 모으고, 노트 위에는 어느 작업의 것인지와 버전 기록을 보인다 */

/** 정본으로 옮긴 보고 노트(성격 「요약」). 그 작업의 「읽을 글」에 ✓와 함께 남는다 (C20) */
const isCanonReport = (n: NoteRow) => n.kind === 'summary' && n.topics.length > 0 && !!n.review
const made = (n: NoteRow) => n.madeAt ?? n.mtime

/** 이 작업의 「읽을 글」 (명세 156 PR 6). reports: 보고 노트(성격 「요약」), 최근 것부터. used: 보고가 링크한 노트, 먼저 쓴 보고부터 처음 나온 순서. rest: 어느 보고에도 없는 노트, 만든 순서 */
export function readingOf(notes: NoteRow[], task: string): { reports: NoteRow[]; used: NoteRow[]; rest: NoteRow[] } {
  const rows = notes.filter((n) => n.task === task && (isTaskNote(n) || isCanonReport(n)))
  const reports = rows.filter((n) => n.kind === 'summary').sort((a, b) => b.mtime - a.mtime), others = rows.filter((n) => n.kind !== 'summary')
  const order = new Set([...reports].sort((a, b) => made(a) - made(b)).flatMap((n) => n.reads ?? []))
  const used = [...order].flatMap((file) => others.find((n) => n.file === file) ?? [])
  return { reports, used, rest: others.filter((n) => !order.has(n.file)).sort((a, b) => made(a) - made(b)) }
}

/** 작업 화면의 「읽을 글」. 딸린 노트가 없으면 절도 없다. 보고가 있으면 나머지는 접는다 */
export function TaskReading({ rid, task }: { rid: string; task: string }) {
  const { reports, used, rest } = readingOf(useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data ?? [], task)
  const rows = [...reports, ...used, ...rest]
  const [canon, setCanon] = useState<{ notes: NoteRow[]; many: boolean } | null>(null)
  const outputs = useTaskOutputs(rid, task)
  if (!rows.length && !outputs.length) return null
  const free = rows.filter(canMoveToCanon)
  const list = (notes: NoteRow[], numbered = false) => <ul className="td-read">
    {notes.map((n) => { const at = numbered ? used.indexOf(n) + 1 : 0; return (
      <li key={n.file} className="td-line" data-ui="읽을 글 줄" data-ui-item={n.title}>
        {numbered && <span className="muted td-read-n">{at || ''}</span>}
        <TextButton strong={!numbered} type="button" className="td-read-title" onClick={() => go({ page: 'part', rid, file: n.file })}>{n.title}</TextButton>
        {n.review && <ReviewIcon review={n.review} />}
        {n.kind && <Tag>{n.kind === 'summary' ? t('보고', 'Report') : noteKindLabel(n.kind)}</Tag>}
        <span className="muted">{cardDay(new Date(n.mtime).toLocaleDateString('sv'))}</span>
        {canMoveToCanon(n) && <TextButton muted type="button" className="td-end" data-ui="정본으로 옮기기" onClick={() => setCanon({ notes: [n], many: false })}>{CANON_MOVE()}</TextButton>}
      </li>
    ) })}
  </ul>
  const folded = [used.length && t(`보고에 쓴 노트 ${used.length}`, `Notes used in reports ${used.length}`), rest.length && t(`그 밖의 노트 ${rest.length}`, `Other notes ${rest.length}`)].filter(Boolean).join(' · ')
  return (
    <section className="td-sec" data-ui="읽을 글">
      <SecHead ui="절 머리"><h2>{t('보고 노트와 작업물', 'Reports and outputs')}</h2><span className="count">{reports.length + outputs.length}</span>
        {free.length > 1 && <TextButton muted type="button" className="td-end" data-ui="여럿 골라 정본으로 옮기기" data-tip={t('여러 노트를 골라 한 번에 옮깁니다', 'Pick several notes and move them at once')} onClick={() => setCanon({ notes: rows, many: true })}>{t('골라서 정본으로 옮기기…', 'Pick notes for the canon…')}</TextButton>}</SecHead>
      {reports.length + outputs.length > 0 ? <CardGrid min="var(--doc-card-min)" className="tg-reports">
        {reports.map((n) => <DocCard key={n.file} ui="보고 카드" item={n.title} title={n.title} titleTip={n.title} onOpen={() => go({ page: 'part', rid, file: n.file })}
          preview={{ key: `note:${rid}:${n.file}:${n.mtime}`, load: () => readTextHead(researchApi(rid).repoFileRawUrl(n.file)), format: n.format }}
          meta={<><span>{t('보고', 'Report')}</span><span className="kcard-when">{n.review === 'ok' && <ReviewIcon review="ok" />} {cardDay(new Date(n.mtime).toLocaleDateString('sv'))}</span></>} />)}
        {outputs.map((o) => <OutputCard key={o.id} rid={rid} o={o} on={false} who={false} onPress={() => go({ page: 'outputs', rid })} />)}
      </CardGrid> : list(rest)}
      {reports.length > 0 && !!folded && <details className="td-plan" data-ui="보고에 쓴 노트"><summary className="muted">{folded}</summary>{list([...used, ...rest], used.length > 0)}</details>}
      {canon && <CanonDialog rid={rid} notes={canon.notes} many={canon.many} onClose={() => setCanon(null)} />}
    </section>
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
