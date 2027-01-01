import { useEffect, useState } from 'react'
import { canonApi, docsApi, undoDocs, type CanonBodies, type DocMovePlaces, type NoteRow } from './api'
import { errorOf } from './AgentChatParts'
import { CANON_HINT, canMoveToCanon, isCanonRow, MOVE_REVIEWED, moveAll, useCanonRefresh, type CanonResult } from './canon'
import { flash } from './flash'
import { plural, t } from './i18n'
import { MoveFrame, PlaceRow, Route, type MoveRow } from './MoveFrame'
import { notesOf, projectRows, spaceTitle, undoneText } from './MoveNote'
import { ReviewIcon } from './noteInfoParts'
import { Button, TextButton } from './parts/Button'
import { StatusDot } from './parts/StatusDot'
import { Tag } from './parts/Tag'

/**
 * 「노트 옮기기」 창에서 작업의 노트를 여럿 골라 한 주제의 정본으로 옮긴다 (명세 156 Q18). 오른쪽 칸이 옮길 노트다.
 * 처음에 아무것도 고르지 않는다: 읽지 않은 노트에 ✓가 붙지 않게.
 */
export function MoveNotesDialog({ rid, notes, from, onClose }: { rid: string; notes: NoteRow[]; /** 노트가 있는 작업의 이름 */ from: string; onClose(): void }) {
  const refresh = useCanonRefresh(rid)
  const [places, setPlaces] = useState<DocMovePlaces | null>(null)
  const [find, setFind] = useState('')
  const [topic, setTopic] = useState<MoveRow | null>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [bodies, setBodies] = useState<CanonBodies['notes'] | null>(null)
  const [left, setLeft] = useState<CanonResult['left']>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 창을 연 때의 본문과 견준다. 못 옮긴 노트의 새 본문은 창을 다시 열 때 읽는다
  const [files] = useState(() => notes.map((n) => n.file))
  useEffect(() => {
    const fail = (e: unknown) => setError(errorOf(e))
    canonApi.bodies(rid, files).then(setBodies, fail)
    if (files[0]) docsApi(rid).movePlaces(files[0]).then(setPlaces, fail)
  }, [rid, files])

  const free = notes.filter(canMoveToCanon), chosen = free.filter((n) => picked.has(n.file))
  const toggle = (file: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(file)) n.add(file); return n })
  const submit = async () => {
    const group = topic?.to.group
    if (!group || !chosen.length || !bodies || busy) return
    setBusy(true); setError(null); setLeft([])
    const r = await moveAll(rid, group, chosen.flatMap((n) => { const b = bodies.find((x) => x.file === n.file); return b ? [{ file: n.file, title: n.title, body: b.body }] : [] }))
    setBusy(false); refresh()
    const first = r.moved[0], where = topic.title
    if (first) {
      flash(r.moved.length === 1 ? t(`"${first.title}" 노트를 「${where}」의 정본으로 옮겼습니다`, `Moved "${first.title}" to the canon of ${where}`) : t(`노트 ${r.moved.length}개를 「${where}」의 정본으로 옮겼습니다`, `Moved ${plural(r.moved.length, 'note')} to the canon of ${where}`), {
        label: t('되돌리기', 'Undo'),
        run: () => void (async () => {
          const skipped: string[] = []
          for (const x of [...r.moved].reverse()) { try { skipped.push(...(await undoDocs(x.undo)).skipped) } catch { skipped.push(x.title) } }
          refresh(); flash(undoneText(skipped))
        })(),
      })
    }
    if (!r.left.length) return onClose()
    // 못 옮긴 노트와 까닭은 창에 남긴다. 그새 바뀐 글을 읽은 것으로 치지 않게 고른 표시를 지운다
    setLeft(r.left); setPicked(new Set())
  }
  const rows = places ? projectRows(places, find).filter((r) => r.to.rid === rid && r.to.group !== null) : []
  const space = places ? spaceTitle(places, rid) : '', count = <span className="mv-stop-t">{notesOf(chosen.length)}</span>
  return (
    <MoveFrame title={t('노트 옮기기', 'Move notes')} ui="노트 옮기기" onClose={onClose} loading={!places} error={error}
      buttons={<>
        <Button onClick={onClose}>{left.length ? t('닫기', 'Close') : t('취소', 'Cancel')}</Button>
        <Button primary data-ui="옮기고 확인함" disabled={busy || !topic || !chosen.length || !bodies} onClick={() => void submit()}>{busy ? t('옮기는 중…', 'Moving…') : chosen.length ? `${MOVE_REVIEWED()} (${chosen.length})` : MOVE_REVIEWED()}</Button>
      </>}
      route={<Route loading={!places} now={places && { rid, space, place: `${space} › ${from}`, what: count }} after={topic && { rid, space, place: `${space} › ${topic.title}`, what: count }} />}
      find={find} onFind={setFind} placeholder={t('주제 찾기', 'Find a topic')}
      groups={[{ name: t('이 프로젝트의 주제', 'Topics in this project'), rows: rows.map((r) => <PlaceRow key={r.key} r={{ ...r, depth: 0 }} on={topic?.key === r.key} disabled={busy} onPick={() => setTopic(r)} />) }]}
      side={{ title: t('옮길 노트', 'Notes to move'), ui: '옮길 노트' }}>
      {free.length > 1 && <TextButton type="button" className="mv-all" data-ui="모두 고르기" onClick={() => setPicked(new Set(chosen.length === free.length ? [] : free.map((n) => n.file)))}>{chosen.length === free.length ? t('선택 해제', 'Clear all') : t('모두 고르기', 'Select all')}</TextButton>}
      <ul className="an-list mv-notes" data-ui="옮길 노트 목록">
        {notes.map((n) => { const ok = canMoveToCanon(n); return (
          <li key={n.file}>
            <label className={`an-row${picked.has(n.file) && ok ? ' on' : ''}`}>
              <input type="checkbox" checked={ok && picked.has(n.file)} disabled={!ok || busy} onChange={() => toggle(n.file)} />
              <StatusDot s={n.status} />
              <span className="an-title" title={n.title}>{n.title}</span>
              {!ok && (isCanonRow(n) ? <><ReviewIcon review="ok" /><span className="an-where muted">{t('이미 정본', 'Already canonical')}</span></> : <Tag>{t('LaTeX · 확인함이 없음', 'LaTeX · cannot be reviewed')}</Tag>)}
            </label>
          </li>) })}
      </ul>
      {left.length > 0 && <div role="alert" data-ui="못 옮긴 노트"><p className="error-text">{t(`노트 ${left.length}개는 옮기지 않았습니다`, `${plural(left.length, 'note')} not moved`)}</p><ul className="canon-left">{left.map((x) => <li key={x.file}>{x.title} · {x.why}</li>)}</ul></div>}
      <p className="muted mv-wait">{CANON_HINT()} {t('나온 작업은 노트 정보에 남습니다.', 'The note info keeps the task it came from.')}</p>
    </MoveFrame>
  )
}
