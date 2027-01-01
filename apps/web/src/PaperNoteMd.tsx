import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LIBRARY_RID } from '@rw/core'
import { api, type LibraryInfo, type ResearchApi } from './api'
import { reread, useAutosave } from './autosave'
import { DraftOffer } from './DraftOffer'
import { useSaverMerge } from './textMerge'
import { ConceptEditor } from './ConceptEditor'
import { STATUS_NAME } from './KnowledgeMap'
import { useNoteSections } from './MarkdownNote'
import { NoteCitedPapers } from './Materials'
import { useCitesInView } from './NoteCites'
import { NoteHistoryBody, pickedFor, useNoteHistory } from './NoteHistory'
import { followLink, useNoteRender } from './noteReading'
import { useRightSlot } from './noteScreen'
import { PaperNoteSide, paperNoteFile } from './PaperNoteSide'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { Icon } from './icons'
import { t } from './i18n'
import { Tag } from './parts/Tag'
import { Button, IconButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { ConflictBanner } from './parts/ConflictBanner'
import { PaneHead } from './parts/PageHead'

/** 머리말(--- … ---)과 본문을 나눈다. 머리말은 이 화면에서 고치지 않고 그대로 붙여 저장한다 */
export function splitPaperNote(content: string): { fm: string; body: string } {
  const m = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/)
  return m ? { fm: m[0], body: content.slice(m[0].length) } : { fm: '', body: content }
}

/** 머리말의 status: 줄 (없으면 draft) */
export const paperStatus = (fm: string) => fm.match(/^status:\s*(\S+)\s*$/m)?.[1] ?? 'draft'
/** 머리말의 status: 줄을 바꾼다. 없으면 끝(---) 앞에 더한다 */
export function setPaperStatus(fm: string, status: string): string {
  if (!fm) return `---\nstatus: ${status}\n---\n`
  return /^status:.*$/m.test(fm) ? fm.replace(/^status:.*$/m, `status: ${status}`) : fm.replace(/\r?\n---\r?\n?$/, `\nstatus: ${status}\n---\n`)
}

/**
 * Markdown 문헌노트 (papers/<키>.md, 11/5 피드백 10/31 23:39 진행): 개념노트처럼 읽기 화면이 기본이고, 연필로 같은 편집기를 연다.
 * 오른쪽 사이드바는 연구노트 · 개념노트와 같다 (12/28 사용자 결정): 정보 · 링크는 PaperNoteSide.tsx, 인용한 논문은 여기서 그린다.
 * 옛 LaTeX 문헌노트(.tex)는 그대로 LibraryNoteEditor가 연다.
 */
export function PaperNoteMd({ id, info, rid, rapi, tocOwner = null, onChanged, onSaved }: {
  id: string; info: LibraryInfo | null; rid: string; rapi: ResearchApi
  /** 이 노트가 지금 칸에 보이면 그 탭 key: 그때만 오른쪽 사이드바에 제 것을 그린다 */
  tocOwner?: string | null
  onChanged(): void; onSaved(msg: string): void
}) {
  const note = info?.notes.find((n) => n.kind === 'paper' && n.id === id)
  const [loaded, setLoaded] = useState<{ fm: string; body: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const render = useNoteRender(loaded?.body ?? '', rapi, rid)
  const slot = useRightSlot(), history = useNoteHistory()
  const scroller = useRef<HTMLDivElement>(null)
  useNoteSections(scroller, editing ? null : tocOwner, loaded?.body ?? '', '.cn-body .ob-md h2, .cn-body .ob-md h3')
  useCitesInView(scroller, !!tocOwner && !editing)
  const { saver, state } = useAutosave(`paper/${id}`, {
    write: (text, hash) => api.saveLibraryNote('paper', id, text, hash),
    onSaved: () => onChanged(),
    onError: (e) => setError(e.message),
  })
  // 편집기는 열 때의 글을 쥐고 있어, 닫고 병합한 글을 보인다
  const merge = useSaverMerge(saver, state, { rid: LIBRARY_RID, path: paperNoteFile(id), title: note?.title ?? id, chip: { kind: 'paper' },
    read: () => api.readLibraryNote('paper', id).then((d) => ({ text: d.content, hash: d.hash })), show: (text) => { setLoaded(splitPaperNote(text)); setEditing(false) } })
  const read = useCallback((discard = false) => reread(saver, () => api.readLibraryNote('paper', id), (d) => {
    saver.load(d.content, d.hash); setLoaded(splitPaperNote(d.content)); setError(null)
    if (discard) setEditing(false) // 편집기는 열 때의 글을 쥐고 있어, 닫아야 다시 읽은 글로 연다
  }, { discard }).catch((e: Error) => setError(e.message)), [id, saver])
  useEffect(() => { setLoaded(null); setEditing(false); void read() }, [read])
  const fm = loaded?.fm ?? ''
  const status = loaded ? paperStatus(fm) : note?.status ?? 'draft'
  const edit = (body: string) => { if (!loaded) return; setLoaded({ fm, body }); saver.edit(fm + body) }
  const done = async () => { if (await saver.flush()) setEditing(false) }
  const mark = async (next: 'draft' | 'reviewed') => {
    if (!loaded) return
    const nfm = setPaperStatus(fm, next)
    setLoaded({ fm: nfm, body: loaded.body })
    saver.edit(nfm + loaded.body)
    if (await saver.flush()) onSaved(next === 'reviewed' ? t('확인함으로 표시했습니다', 'Marked as reviewed') : t('확인 전으로 되돌렸습니다', 'Set back to not reviewed'))
  }
  const saving = state === 'dirty' || state === 'saving' ? t('저장 중…', 'Saving…') : state === 'conflict' ? t('저장 멈춤', 'Saving stopped') : state === 'error' ? t('저장 실패', 'Save failed') : t('저장됨', 'Saved')
  return (
    <div className="ws-doc" data-ui="문헌노트">
      <section className="pane">
        <PaneHead ui="머리줄">
          <span className="crumb">{t('문헌노트', 'Literature note')} · <b>{note?.title ?? id}</b></span>
          <Tag className={`lib-status ${status}`} title={t('확인 전: 아직 확인하지 않음 · 확인함: 사용자가 내용을 검토함', 'Not reviewed: not checked yet · Reviewed: you reviewed the content')}>{STATUS_NAME[status as 'draft' | 'reviewed'] ?? status}</Tag>
          {note?.empty && <Tag className="lib-empty" title={t('구조만 있고 내용이 없습니다', 'Has structure but no content')}>{t('빈 노트', 'Empty note')}</Tag>}
          <span className="sp" />
          {editing && <span className="muted">{saving}</span>}
          {status === 'reviewed'
            ? <Button disabled={!loaded} onClick={() => void mark('draft')}>{t('확인 전으로 되돌리기', 'Mark not reviewed')}</Button>
            : <Button disabled={!loaded} onClick={() => void mark('reviewed')} title={t('사용자가 내용을 검토했을 때만', 'Only when you have reviewed the content')}>{t('확인함으로 표시', 'Mark reviewed')}</Button>}
          {editing
            ? <IconButton on data-ui="다 고침" data-tip={t('보기로', 'View')} aria-label={t('보기로', 'View')} onClick={() => void done()}>{Icon.eye}</IconButton>
            : <IconButton data-ui="고치기" data-tip={t('수정', 'Edit')} aria-label={t('수정', 'Edit')} disabled={!loaded} onClick={() => setEditing(true)}>{Icon.pencil}</IconButton>}
        </PaneHead>
        {state === 'conflict' && <ConflictBanner c={{ merge, text: () => saver.text, reload: () => void read(true) }} />}
        <DraftOffer saver={saver} hidden={editing} onRestore={(d) => { saver.restore(d); setLoaded(splitPaperNote(d.text)); setEditing(true) }} />
        {error && <Banner danger>{error}</Banner>}
        {/* 버전 기록에서 커밋을 고르면 본문 대신 그 버전과 바뀐 곳 (연구노트 · 개념노트와 같은 부품) */}
        {!editing && pickedFor(history, `${LIBRARY_RID}/${paperNoteFile(id)}`).length > 0 ? <NoteHistoryBody rid={LIBRARY_RID} file={paperNoteFile(id)} options={render} /> : <div className="scroll" ref={scroller} onClick={editing ? undefined : (e) => followLink(rid, e)}>
          {!loaded && !error && <p className="muted page-body">{t('읽는 중…', 'Loading…')}</p>}
          {loaded && (editing
            ? <ConceptEditor sharedPictures initial={loaded.body} options={render} editView="live" onChange={edit} onSave={() => void saver.flush()} onCancel={() => void done()}
              label={t('문헌노트 본문', 'Literature note body')} hint={t('요약부터 적어 보세요.', 'Start with the summary.')} />
            : <div className="page-body cn-body"><ObsidianMarkdown text={loaded.body} options={render} /></div>)}
        </div>}
        {loaded && <NoteCitedPapers rid={rid} rapi={rapi} text={loaded.fm + loaded.body} library={info} onSaved={onSaved} onLibraryChanged={onChanged} root={scroller} active={!!tocOwner} />}
      </section>
      {tocOwner && slot && loaded && createPortal(<PaperNoteSide id={id} rid={rid} info={info} status={status} body={loaded.body} />, slot)}
    </div>
  )
}
