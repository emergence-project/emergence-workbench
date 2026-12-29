import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { canonApi, ConflictError, undoDocs, type CanonBodies, type NoteRow } from './api'
import { errorOf } from './AgentChatParts'
import { flash } from './flash'
import { plural, t } from './i18n'
import { undoneText } from './MoveNote'
import { ReviewIcon } from './noteInfoParts'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Empty } from './parts/Empty'
import { Select } from './parts/Select'
import { StatusDot } from './parts/StatusDot'
import { Tag } from './parts/Tag'
import { useTopicsOverview } from './projectQueries'
import { qk } from './queries'

/**
 * 「정본으로 옮기기」 창 (명세 156 PR 3): 받을 주제를 고르면 노트가 그 주제의 ✓ 노트가 된다.
 * 노트 하나(노트의 ⋯, 「읽을 글」의 줄)와 여럿(「읽을 글」의 머리)이 같은 창을 쓴다. 여럿이면 처음에 아무것도 고르지 않는다: 읽지 않은 노트에 ✓가 붙지 않게.
 * 옮기는 길은 노트 하나의 것이다. 노트마다 부르므로, 그새 본문이 바뀐 노트만 남고 나머지는 옮겨진다.
 */

export const CANON_MOVE = () => t('정본으로 옮기기', 'Move to canon')
/** 정본: 주제에 있고 확인함 (서버 canon.ts isCanon) */
export const isCanonRow = (n: Pick<NoteRow, 'topics' | 'review'>) => n.topics.length > 0 && n.review === 'ok'
/** 「정본으로 옮기기」를 둘 노트. LaTeX 노트에는 「확인함」이 없다 */
export const canMoveToCanon = (n: NoteRow) => n.format === 'md' && !isCanonRow(n)

/** 받을 주제 고르기 (창과 후보 카드가 같이 쓴다) */
export function TopicPick({ rid, value, onChange, disabled }: { rid: string; value: string; onChange(id: string): void; disabled?: boolean }) {
  const topics = useTopicsOverview(rid).data?.topics
  return (
    <label className="field"><span>{t('받을 주제', 'Topic')}</span>
      <Select value={value} disabled={disabled || !topics?.length} data-ui="받을 주제" onChange={(e) => onChange(e.target.value)}>
        <option value="">{topics && !topics.length ? t('주제가 없습니다. 왼쪽 목차의 ＋에서 먼저 만드세요', 'No topics yet. Create one with ＋ in the contents on the left') : t('주제 고르기', 'Pick a topic')}</option>
        {topics?.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </Select>
    </label>
  )
}

export interface CanonResult { moved: { file: string; title: string; undo: string }[]; left: { file: string; title: string; why: string }[] }
/** 고른 노트를 차례로 옮긴다. 하나가 막혀도 나머지는 옮긴다 */
export async function moveAll(rid: string, topic: string, picked: { file: string; title: string; body: string }[], move = canonApi.move): Promise<CanonResult> {
  const out: CanonResult = { moved: [], left: [] }
  for (const { file, title, body } of picked) {
    try { out.moved.push(await move(rid, { file, topic, body })) } catch (e) {
      out.left.push({ file, title, why: e instanceof ConflictError ? t('창을 연 뒤 본문이 바뀜', 'the text changed after this window opened') : errorOf(e) })
    }
  }
  return out
}

/** 앱이 다시 받을 것 */
export function useCanonRefresh(rid: string) {
  const client = useQueryClient()
  return () => { for (const queryKey of [qk.notes(rid), qk.topics(rid), qk.canonCards(rid)]) void client.invalidateQueries({ queryKey }) }
}

export function CanonDialog({ rid, notes, many, onClose, onMoved }: { rid: string; notes: NoteRow[]; many?: boolean; onClose(): void; onMoved?(): void }) {
  const refresh = useCanonRefresh(rid)
  const [topic, setTopic] = useState(many ? '' : notes[0]?.topics[0] ?? '')
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(many ? [] : notes.map((n) => n.file)))
  const [bodies, setBodies] = useState<CanonBodies['notes'] | null>(null)
  const [left, setLeft] = useState<CanonResult['left']>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // 창을 연 때의 본문과 견준다. 못 옮긴 노트의 새 본문은 창을 다시 열 때 읽는다
  const [files] = useState(() => notes.map((n) => n.file))
  useEffect(() => { canonApi.bodies(rid, files).then(setBodies, (e: unknown) => setError(errorOf(e))) }, [rid, files])

  const titles = useTopicsOverview(rid).data?.topics
  const free = notes.filter(canMoveToCanon), chosen = free.filter((n) => picked.has(n.file))
  const toggle = (file: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(file)) n.add(file); return n })
  const submit = async () => {
    if (!topic || !chosen.length || !bodies || busy) return
    setBusy(true); setError(''); setLeft([])
    const r = await moveAll(rid, topic, chosen.flatMap((n) => { const b = bodies.find((x) => x.file === n.file); return b ? [{ file: n.file, title: n.title, body: b.body }] : [] }))
    setBusy(false); refresh()
    const first = r.moved[0], where = titles?.find((x) => x.id === topic)?.title ?? topic
    if (first) {
      onMoved?.()
      flash(r.moved.length === 1 ? t(`"${first.title}" 노트를 「${where}」의 정본으로 옮겼습니다`, `Moved "${first.title}" to the canon of ${where}`) : t(`노트 ${r.moved.length}개를 「${where}」의 정본으로 옮겼습니다`, `Moved ${plural(r.moved.length, 'note')} to the canon of ${where}`), {
        label: t('되돌리기', 'Undo'),
        run: () => void (async () => {
          const skipped: string[] = []
          for (const x of [...r.moved].reverse()) { try { skipped.push(...(await undoDocs(x.undo)).skipped) } catch { skipped.push(x.title) } }
          refresh(); onMoved?.(); flash(undoneText(skipped))
        })(),
      })
    }
    if (!r.left.length) return onClose()
    // 못 옮긴 노트와 까닭은 창에 남긴다. 그새 바뀐 글을 읽은 것으로 치지 않게 고른 표시를 지운다
    setLeft(r.left); setPicked(new Set())
  }
  const only = many ? null : notes[0]
  return (
    <Dialog title={CANON_MOVE()} ui="정본으로 옮기기" onClose={onClose} footer={<>
      <Button onClick={onClose}>{left.length ? t('닫기', 'Close') : t('취소', 'Cancel')}</Button>
      <Button primary data-ui="옮기고 확인함" disabled={busy || !topic || !chosen.length || !bodies} onClick={() => void submit()}>{busy ? t('옮기는 중…', 'Moving…') : many && chosen.length ? t(`옮기고 확인함 (${chosen.length})`, `Move and mark reviewed (${chosen.length})`) : t('옮기고 확인함', 'Move and mark reviewed')}</Button>
    </>}>
      {only && <p className="canon-one"><b>{only.title}</b></p>}
      {many && <>
        <div className="canon-head"><span>{t('옮길 노트', 'Notes to move')}</span>
          {free.length > 1 && <TextButton type="button" data-ui="모두 고르기" onClick={() => setPicked(new Set(chosen.length === free.length ? [] : free.map((n) => n.file)))}>{chosen.length === free.length ? t('선택 해제', 'Clear all') : t('모두 고르기', 'Select all')}</TextButton>}
        </div>
        {notes.length === 0 ? <Empty className="an-empty">{t('옮길 노트가 없습니다.', 'No notes to move.')}</Empty> : <ul className="an-list" data-ui="옮길 노트 목록">
          {notes.map((n) => { const ok = canMoveToCanon(n); return (
            <li key={n.file}>
              <label className={`an-row${picked.has(n.file) && ok ? ' on' : ''}`}>
                <input type="checkbox" checked={ok && picked.has(n.file)} disabled={!ok || busy} onChange={() => toggle(n.file)} />
                <StatusDot s={n.status} />
                <span className="an-title">{n.title}</span>
                {!ok && (isCanonRow(n) ? <><ReviewIcon review="ok" /><span className="an-where muted">{t('이미 정본', 'Already canonical')}</span></> : <Tag>{t('LaTeX · 확인함이 없음', 'LaTeX · cannot be reviewed')}</Tag>)}
              </label>
            </li>) })}
        </ul>}
      </>}
      <TopicPick rid={rid} value={topic} onChange={setTopic} disabled={busy} />
      <p className="muted an-hint">{t('정본은 읽고 확인한 노트입니다. 옮기면 ✓가 붙고, 그 뒤 에이전트의 고침은 제안으로 옵니다. 나온 작업은 노트 정보에 남습니다.', 'A canonical note is one you have read and reviewed. Moving adds ✓, and agents can then only suggest changes. The note info keeps the task it came from.')}</p>
      {left.length > 0 && <div role="alert" data-ui="못 옮긴 노트"><p className="error-text">{t(`노트 ${left.length}개는 옮기지 않았습니다`, `${plural(left.length, 'note')} not moved`)}</p><ul className="canon-left">{left.map((x) => <li key={x.file}>{x.title} · {x.why}</li>)}</ul></div>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </Dialog>
  )
}
