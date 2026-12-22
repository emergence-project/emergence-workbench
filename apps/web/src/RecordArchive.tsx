// 완료 기록 보관 (11/23 사용자 결정 "보관으로 옮기고"): 기록 목록의 「완료 n」 아래 접힌 줄 「보관 n」.
// 90일 지난 완료 기록을 보관으로 옮기고(지우지 않는다), 보관한 것을 읽고, 하나씩 꺼낸다. 옮긴 뒤에는 알림의 「되돌리기」
import { Card, CardActions } from './parts/Card'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ArchiveMove } from '@rw/core/contract/comments'
import { commentsApi } from './api'
import { flash } from './flash'
import { plural, t } from './i18n'
import { qk } from './queries'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { recordDate } from './recordsPanelHelpers'
import { Button, TextButton } from './parts/Button'

const archiveKey = (rid: string) => [...qk.records(rid), 'archive'] as const

// 보관한 기록 하나를 보여 달라 (전역 검색에서 「보관」 기록을 고를 때, 11/29): 그 곳의 「보관」을 펼치고 그 줄로 내려가 잠깐 표시한다.
// 몇 초 안에 보이지 못하면(그 곳을 열지 못함 등) 버린다: 나중에 다른 곳을 열 때 갑자기 펼쳐지지 않게
const REVEAL_MS = 5000
let pending: { rid: string; target: string; id: string } | null = null
let expire: number | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())
export function revealArchived(rid: string, target: string, id: string) {
  pending = { rid, target, id }
  window.clearTimeout(expire)
  expire = window.setTimeout(() => { pending = null; notify() }, REVEAL_MS)
  notify()
}
/** 지금 보여 달라는 보관 기록 (기록 칸이 종류 필터를 풀 때도 읽는다) */
export const useArchivedReveal = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => pending)
const usePending = useArchivedReveal

/** target을 주면 그 대상의 보관한 기록만 보인다 (정리는 늘 프로젝트 전체) */
export function RecordArchive({ rid, target, onChanged }: { rid: string; target?: string; onChanged(): void }) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: archiveKey(rid), queryFn: () => commentsApi(rid).archive() })
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const data = q.data
  const want = usePending()
  const box = useRef<HTMLDetailsElement>(null)
  const wanted = want && want.rid === rid && (!target || want.target === target) && data?.files.some((f) => f.target === want.target && f.comments.some((c) => c.id === want.id)) ? want : null
  useEffect(() => { if (wanted) setOpen(true) }, [wanted])
  useEffect(() => {
    if (!wanted || !open) return
    const row = box.current?.querySelector<HTMLElement>(`[data-record-key="${CSS.escape(`${wanted.target}:${wanted.id}`)}"]`)
    if (!row) return
    pending = null
    row.scrollIntoView({ block: 'center' })
    row.classList.add('flash')
    const timer = setTimeout(() => row.classList.remove('flash'), 1600)
    return () => clearTimeout(timer)
  }, [wanted, open])
  // 보관을 읽지 못하면 조용히 빠지지 않고 한 줄로 알린다 (명세 59)
  if (!data) return q.error ? <div className="record-archive-error muted" data-ui="보관 읽기 실패" role="status">
    {t(`보관한 기록을 읽지 못했습니다: ${q.error.message}`, `Could not read the archived records: ${q.error.message}`)} <TextButton data-ui="보관 다시 읽기" onClick={() => void q.refetch()}>{t('다시 읽기', 'Reload')}</TextButton>
  </div> : null
  const files = data.files.filter((f) => !target || f.target === target)
  const count = files.reduce((n, f) => n + f.comments.length, 0)
  if (!count && !data.ready) return null
  const done = async (work: () => Promise<string | void>) => {
    setBusy(true)
    try { await work() } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally {
      setBusy(false)
      void client.invalidateQueries({ queryKey: qk.records(rid) })
      onChanged()
    }
  }
  const restore = (moves: ArchiveMove[]) => done(async () => { const r = await commentsApi(rid).restoreArchive(moves); flash(t(`기록 ${r.restored}개를 꺼냈습니다`, `Took ${plural(r.restored, 'record')} out of the archive`)) })
  const tidy = () => done(async () => {
    const { moved } = await commentsApi(rid).archiveOld()
    const n = moved.reduce((sum, m) => sum + m.ids.length, 0)
    flash(t(`완료 기록 ${n}개를 보관으로 옮겼습니다`, `Moved ${plural(n, 'done record')} to the archive`), n ? { label: t('되돌리기', 'Undo'), run: () => void restore(moved) } : undefined)
  })
  return (
    <details ref={box} className="record-done-fold record-archive" data-ui="보관한 기록" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t('보관', 'Archive')} <span className="n">{count}</span>{data.ready > 0 && <span className="record-archive-ready"> · {t(`옮길 수 있는 기록 ${data.ready}`, `${data.ready} ready to move`)}</span>}</summary>
      {open && <>
        {data.ready > 0 && <div className="record-archive-tidy">
          <span className="muted">{t(`쓴 지 ${data.days}일 지난 완료 기록 ${data.ready}개 (이 프로젝트 전체). 지우지 않고 보관으로 옮깁니다.`, `${plural(data.ready, 'done record')} written more than ${data.days} days ago (whole project). They are moved to the archive, not deleted.`)}</span>
          <Button sm disabled={busy} onClick={() => void tidy()}>{t('보관으로 옮기기', 'Move to archive')}</Button>
        </div>}
        {files.map((f) => f.comments.map((c) => (
          <Card key={`${f.target}:${c.id}`} className="record-row done record-archive-row" data-ui="보관한 기록 줄" data-record-key={`${f.target}:${c.id}`}
            top={<><span className="kcard-m">{kindLabel(c.kind === '코멘트' || c.kind === '하이라이트' ? '메모' : c.kind)} · {recordDate(c.id)}{!target && ` · ${recordTitleLabel(f.title)}`}</span>
              <CardActions><TextButton sm disabled={busy} onClick={() => void restore([{ target: f.target, ids: [c.id] }])}>{t('꺼내기', 'Take out')}</TextButton></CardActions></>}>
            <div className="record-archive-body">{c.body}</div>
            {c.answers.map((a, i) => <div key={i} className="record-archive-answer"><span className="muted">{t('답', 'Answer')} · {a.by} · {a.at}</span><div>{a.body}</div></div>)}
          </Card>
        )))}
      </>}
    </details>
  )
}
