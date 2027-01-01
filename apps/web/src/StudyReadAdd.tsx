import { useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { appAddressOf } from '@rw/core'
import { useProjects } from './AgentChatParts'
import { conceptsApi, notesApi, type StudyBook } from './api'
import { t } from './i18n'
import { LinkMark } from './linkMark'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { qk } from './queries'
import { ChapterPick, LinePreview } from './StudyParts'
import { withOwn } from './studyModel'

/** 「읽을 것 추가」 창 (명세 175 PR 3): 주제의 참고 자료에서 고르거나, 라이브러리와 프로젝트의 노트를 이름으로 찾는다 */

export interface ReadNew { key?: string; text?: string; url?: string; at?: string }
interface Found { url: string; title: string; place: string; kind: 'concept' | 'draft' | 'manuscript' }

/** 더할 수 있는 노트: 이 주제의 공부 노트 · 개념노트 · 모든 프로젝트의 노트. 읽지 못한 프로젝트는 빠진다 */
function useNotes(book: StudyBook): { notes: Found[]; pending: boolean } {
  const projects = useProjects()
  const concepts = useQuery({ queryKey: [...qk.library, 'study-notes'], queryFn: () => conceptsApi.list({ showEmpty: true, limit: 2000 }).then((r) => r.items.map((x) => ({ id: x.id, title: x.title }))) })
  const own = useQueries({ queries: (projects ?? []).map((p) => ({ queryKey: qk.notes(p.id), queryFn: () => notesApi(p.id).list(), retry: false })) })
  return {
    pending: !projects || concepts.isPending || own.some((q) => q.isPending),
    notes: [
      ...withOwn(book, concepts.data ?? []).map((n): Found => ({ url: appAddressOf({ kind: 'concept', id: n.id }), title: n.title, place: n.studying ? book.title : t('지식 라이브러리', 'Knowledge library'), kind: n.studying ? 'draft' : 'concept' })),
      ...(projects ?? []).flatMap((p, i) => (own[i]?.data ?? []).map((n): Found => ({ url: appAddressOf({ kind: 'note', rid: p.id, file: n.file }), title: n.title, place: p.title, kind: 'manuscript' }))),
    ],
  }
}

/** 한 번에 보이는 수 */
const FOUND = 8
const FROM = ['ref', 'note'] as const
const FROM_NAME = { ref: t('참고 자료', 'References'), note: t('노트', 'Notes') }

export function ReadDialog({ book, start, busy, onAdd, onClose, onRefs }: { book: StudyBook; /** 처음에 고른 장 */ start: string; busy: boolean; onAdd(chapter: string, r: ReadNew): Promise<boolean>; onClose(): void; onRefs(): void }) {
  const [from, setFrom] = useState<(typeof FROM)[number]>(book.refs.length ? 'ref' : 'note'), [chapter, setChapter] = useState(start)
  const [pick, setPick] = useState(''), [part, setPart] = useState(''), [q, setQ] = useState(''), [url, setUrl] = useState('')
  const { notes, pending } = useNotes(book), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  // 그 장에 이미 있는 노트는 빼고 보인다
  const has = new Set((chapter === '' ? book.read : book.chapters[Number(chapter)]?.read ?? []).map((r) => r.url))
  const found = notes.filter((n) => !has.has(n.url) && words.every((w) => `${n.title} ${n.place}`.toLowerCase().includes(w)))
  const ref = pick === '' ? undefined : book.refs[Number(pick)], note = found.find((n) => n.url === url)
  const what: ReadNew | undefined = from === 'note' ? note && { text: note.title, url: note.url }
    : ref && { ...(ref.key ? { key: ref.key } : { text: ref.text ?? ref.label }), ...(ref.url && { url: ref.url }), ...(part.trim() && { at: part.trim() }) }
  const add = async () => { if (what && await onAdd(chapter, what)) onClose() }
  return (
    <Dialog title={t('읽을 것 추가', 'Add reading')} ui="읽을 것 추가" wide onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !what} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <Segmented role="group" aria-label={t('더할 것', 'What to add')}>{FROM.map((f) => <button key={f} className={from === f ? 'on' : ''} aria-pressed={from === f} onClick={() => setFrom(f)}>{FROM_NAME[f]}</button>)}</Segmented>
        {from === 'ref' && (book.refs.length ? <>
          <label className="field"><span>{t('참고 자료', 'Reference')}</span><Select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">{t('자료 고르기', 'Pick a reference')}</option>{book.refs.map((r, i) => <option key={i} value={i}>{r.label}</option>)}</Select></label>
          <label className="field"><span>{t('쪽 · 절 (선택)', 'Pages or sections (optional)')}</span><input value={part} onChange={(e) => setPart(e.target.value)} /></label></>
          : <p className="st-none">{t('이 주제에 참고 자료가 없습니다.', 'This topic has no references.')} <Button sm onClick={onRefs}>{t('참고 자료 열기', 'Open references')}</Button></p>)}
        {from === 'note' && <>
          <label className="field"><span>{t('노트에서 찾기', 'Search notes')}</span><input type="search" autoFocus value={q} placeholder={t('노트 이름 · 프로젝트', 'Note name or project')} onChange={(e) => { setQ(e.target.value); setUrl('') }} /></label>
          <div className="st-found" role="radiogroup" aria-label={t('찾은 노트', 'Matches')}>
            {found.slice(0, FOUND).map((n) => <button key={n.url} type="button" role="radio" aria-checked={url === n.url} className={url === n.url ? 'on' : ''} data-ui="추가할 노트 줄" data-ui-item={n.title} title={n.title} onClick={() => setUrl(n.url)}><LinkMark kind={n.kind} /><span className="st-title"><LinePreview text={n.title} /></span><span className="st-n">{n.place}</span></button>)}
            {!found.length ? <p className="st-none">{pending ? t('읽는 중…', 'Reading…') : words.length ? t('맞는 노트가 없습니다.', 'No matches.') : t('추가할 노트가 없습니다.', 'No notes to add.')}</p>
              : found.length > FOUND && <p className="st-none">{t(`${found.length - FOUND}개가 더 있습니다. 찾는 말을 적으면 줄어듭니다.`, `${found.length - FOUND} more. Type to narrow down.`)}</p>}
          </div></>}
        {book.chapters.length > 0 && <label className="field"><span>{t('장', 'Chapter')}</span><ChapterPick book={book} value={chapter} onChange={(v) => { setChapter(v); setUrl('') }} /></label>}
      </div>
    </Dialog>
  )
}
