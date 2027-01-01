import { useEffect, useState } from 'react'
import { studyOutput } from '@rw/core'
import { studyApi, type StudyBook, type StudyChapter } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { go } from './router'
import { studyChanged, useStudyBooks } from './studyData'
import { chapterBody, nowIndex, readBody, topicsOf } from './studyModel'
import { ChapterPick, LinePreview, NEW_CHAPTER } from './StudyParts'

/**
 * 노트와 작업물의 ⋯ 「공부에 추가…」 (명세 175 PR 3): 있는 공부의 장을 고르거나, 책이나 강의 없이 새 「모음」을 만든다.
 * 노트는 「읽을 것」에, 작업물은 장의 「공부 노트와 작업물」에 보인다. 둘 다 이름과 앱 주소만 적는다.
 */
export function AddToStudyDialog({ name, url, onClose }: { name: string; url: string; onClose(): void }) {
  const { books, enabled } = useStudyBooks(), list = topicsOf((books ?? []).filter((b) => !b.archived)).map((x) => x.b)
  const output = !!studyOutput(url), base = output ? name.replace(/\.[^.\s]+$/, '') || name : name
  const [chosen, setMode] = useState<'have' | 'new' | null>(null), mode = chosen ?? (books && !list.length ? 'new' : 'have')
  const [picked, setPicked] = useState(''), id = picked || list[0]?.id || ''
  const [book, setBook] = useState<StudyBook | null>(null), [chapter, setChapter] = useState('')
  const [title, setTitle] = useState(base), [first, setFirst] = useState(base)
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setBook(null); setError(null)
    if (id) studyApi.get(id).then((b) => { if (live) { const at = nowIndex(b.chapters); setBook(b); setChapter(at >= 0 ? String(at) : NEW_CHAPTER) } }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [id])
  // 작업물은 만든 결과라 체크한 것으로 적는다: 읽을 것에 남은 수로 세지 않는다 (StudyOutputs.tsx와 같다)
  const item = { text: name, url, ...(output && { done: true }) }
  const fresh = mode === 'new' || chapter === NEW_CHAPTER
  const ready = mode === 'new' ? !!title.trim() && !!first.trim() : !!book && (chapter !== NEW_CHAPTER || !!first.trim())
  const save = async (): Promise<{ id: string; at: number | null }> => {
    if (mode === 'new') return { id: (await studyApi.create({ title: title.trim(), kind: '모음', chapters: [{ title: first.trim(), read: [item] }] })).id, at: 0 }
    // 창을 연 사이 바뀌었으면 서버가 거절하므로, 지금 파일을 읽어 그 장에 더한다
    const now = await studyApi.get(id), was = book?.chapters[Number(chapter)]
    const same = (c: StudyChapter | undefined) => !!c && c.title === was?.title && c.group === was?.group
    const at = chapter === '' ? null : chapter === NEW_CHAPTER ? now.chapters.length : same(now.chapters[Number(chapter)]) ? Number(chapter) : now.chapters.findIndex(same)
    if (at === -1) throw new Error(t('그새 목차가 바뀌었습니다. 창을 닫고 다시 골라 주세요.', 'The outline changed meanwhile. Close this window and pick again.'))
    if ((at === null ? now.read : now.chapters[at]?.read ?? []).some((r) => r.url === url)) throw new Error(t('이미 그 자리에 있습니다.', 'It is already there.'))
    const chapters = now.chapters.map((c, i) => { const b = chapterBody(c, i); return i === at ? { ...b, read: [...b.read, { ...item, done: output }] } : b })
    await studyApi.save(id, at === null ? { baseHash: now.hash, read: [...now.read.map(readBody), item] }
      : { baseHash: now.hash, chapters: at < now.chapters.length ? chapters : [...chapters, { title: first.trim(), state: '아직', concepts: [], read: [item] }] })
    return { id, at }
  }
  const add = async () => {
    setBusy(true); setError(null)
    try {
      const to = await save()
      studyChanged()
      flash(t('공부에 추가했습니다', 'Added to Study'), { label: t('열기', 'Open'), run: () => go({ page: 'study', book: to.id, ...(to.at === null || !output ? { view: 'plan' } : { chapter: to.at + 1 }) }) })
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('공부에 추가', 'Add to Study')} ui="공부에 추가" wide onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !enabled || !ready} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </>}>
      {!enabled ? <p className="st-none">{t('지식 라이브러리를 정하면 쓸 수 있습니다.', 'Available once a knowledge library is set.')}</p> : <div className="st-form">
        <p className="muted st-form-hint"><LinePreview text={name} /></p>
        <Segmented role="group" aria-label={t('더할 곳', 'Where to add')}>
          <button className={mode === 'have' ? 'on' : ''} aria-pressed={mode === 'have'} disabled={!list.length} onClick={() => setMode('have')}>{t('있는 공부', 'Existing topic')}</button>
          <button className={mode === 'new' ? 'on' : ''} aria-pressed={mode === 'new'} onClick={() => setMode('new')}>{t('새 모음', 'New collection')}</button></Segmented>
        {mode === 'new' ? <label className="field"><span>{t('모음 이름', 'Collection name')}</span><input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label> : <>
          <label className="field"><span>{t('공부', 'Topic')}</span><Select value={id} onChange={(e) => setPicked(e.target.value)}>{list.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</Select></label>
          {book && <label className="field"><span>{t('장', 'Chapter')}</span><ChapterPick book={book} value={chapter} onChange={setChapter} loose={!output} fresh /></label>}</>}
        {fresh && <label className="field"><span>{mode === 'new' ? t('첫 장 이름', 'First chapter') : t('새 장 이름', 'New chapter')}</span><input value={first} maxLength={300} onChange={(e) => setFirst(e.target.value)} /></label>}
        {mode === 'new' && <p className="muted st-form-hint">{t('모음은 책이나 강의 없이 노트와 작업물로 하는 공부입니다.', 'A collection is a study made of notes and outputs, without a book or a course.')}</p>}
      </div>}
    </Dialog>
  )
}
