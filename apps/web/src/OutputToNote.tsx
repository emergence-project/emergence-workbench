// 작업물 막대 ⋯ › 「노트에 넣기」에서 옆에 열린 노트가 없을 때: 노트를 골라 그 끝에 넣는다 (명세 122)
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ConflictError, notesApi, researchApi, type OutputRow } from './api'
import { flash } from './flash'
import { appendToNote, noteBeside, outputInNote } from './noteInsert'
import { qk } from './queries'
import { goNewTab } from './workspaceTabs'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Empty } from './parts/Empty'
import { StatusDot } from './parts/StatusDot'

const done = (rid: string, file: string, title: string) => flash(t(`노트 「${title}」에 넣었습니다`, `Added to the note "${title}"`), { label: t('노트 열기', 'Open note'), run: () => goNewTab({ page: 'part', rid, file }) })

/** 옆에 열린 노트 편집기가 있으면 그 커서 자리에 넣고 true */
export function putInOpenNote(rid: string, o: OutputRow): boolean {
  const note = noteBeside(rid)
  if (!note) return false
  note.insert(outputInNote(note.file, o))
  flash(t('옆에 열린 노트의 커서 자리에 넣었습니다', 'Added at the cursor of the open note'))
  return true
}

export function OutputToNote({ rid, o, onClose }: { rid: string; o: OutputRow; onClose(): void }) {
  const q = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() })
  const [query, setQuery] = useState('')
  const [file, setFile] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const find = query.trim().toLowerCase()
  const notes = q.data?.filter((n) => n.format === 'md' && !n.locked)
  const rows = notes?.filter((n) => !find || n.title.toLowerCase().includes(find) || n.file.toLowerCase().includes(find)).sort((a, b) => b.mtime - a.mtime)
  const put = async () => {
    const note = notes?.find((n) => n.file === file)
    if (!note || busy) return
    const item = outputInNote(note.file, o)
    // 가려진 탭에서 고치는 중이면 그 편집기에 넣는다: 파일을 따로 고치면 그 편집기와 부딪힌다
    const editor = noteBeside(rid, note.file)
    if (editor) { editor.insert(item); done(rid, note.file, note.title); onClose(); return }
    setBusy(true); setError('')
    try {
      const api = researchApi(rid), d = await api.readPart(note.file)
      await api.savePart(note.file, appendToNote(d.content, item), d.hash)
      done(rid, note.file, note.title)
      onClose()
    } catch (e) {
      setError(e instanceof ConflictError ? t('다른 곳에서 노트가 바뀌었습니다. 다시 눌러 주세요.', 'The note changed elsewhere. Try again.') : e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('노트에 넣기', 'Add to a note')} ui="작업물 노트에 넣기" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !file} onClick={() => void put()}>{t('끝에 넣기', 'Add at the end')}</Button>
    </>}>
      <label className="field"><span>{t('찾기', 'Search')}</span>
        <input autoFocus placeholder={t('노트 이름', 'Note name')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {!rows ? <Empty className="an-empty">{q.error ? q.error.message : t('불러오는 중…', 'Loading…')}</Empty>
        : !rows.length ? <Empty className="an-empty">{t('넣을 수 있는 노트가 없습니다. 잠근 노트와 LaTeX 노트는 빼고 보입니다.', 'No notes to add to. Locked notes and LaTeX notes are left out.')}</Empty>
          : <ul className="an-list" data-ui="넣을 노트 목록">
            {rows.map((n) => <li key={n.file}><label className={`an-row${file === n.file ? ' on' : ''}`}>
              <input type="radio" name="output-to-note" checked={file === n.file} onChange={() => setFile(n.file)} />
              <StatusDot s={n.status} /><span className="an-title">{n.title}</span>
            </label></li>)}
          </ul>}
      <p className="muted an-hint">{t('노트를 옆 패널에서 고치는 중이면 이 창 없이 그 커서 자리에 바로 들어갑니다.', 'If you are editing a note in the other pane, it goes straight to the cursor there.')}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}
