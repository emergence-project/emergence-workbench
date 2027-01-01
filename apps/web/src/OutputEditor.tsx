// 작업물 탭의 「편집」 본문 (명세 122): 글은 원본, 표는 칸을, HTML 슬라이드는 글을 눌러 바로 고친다. 저장은 outputEdit.ts
import { useCallback, useRef, useState } from 'react'
import type { OutputRow } from './api'
import { flash } from './flash'
import type { MergeFile } from './mergeFile'
import type { MergeGallery } from './MergeGallery'
import { MergeView } from './MergeView'
import { editsInPlace, type OutputEdit } from './outputEdit'
import { canMergeText, outputMergeFile, outputMergeFiles } from './outputMerge'
import { TableSheet, viewOf } from './OutputBody'
import { setCell } from './outputTable'
import { SlideEditor, type SlideNow } from './SlideEditor'
import { TikzCanvas } from './TikzCanvas'
import { SvgCanvas } from './SvgCanvas'
import { TextArea } from './TextEditDialog'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { PillButton } from './parts/PillBar'

/** 막대의 「보기 · 수정 · 저장」: 가운데 탭과 크게 보기가 함께 쓴다 */
export function OutputEditButtons({ o, e, onStart }: { o: OutputRow; e: OutputEdit; /** 수정을 켜기 전에 (댓글 끄기) */ onStart(): void }) {
  return <>
    <PillButton ui="작업물 보기" on={!e.on} tip={t('보기만 합니다. 손으로 고쳐지지 않습니다', 'Look only: nothing changes by hand')} onClick={() => void e.stop()}>{t('보기', 'View')}</PillButton>
    <PillButton ui="작업물 편집" on={e.on} tip={editsInPlace(o) ? t('글을 눌러 고치고, 상자의 테두리를 끌어 옮깁니다', 'Click a text to edit it, and drag the border of a box to move it') : t('내용을 고칩니다. 저장하면 「나」의 새 버전이 됩니다', 'Change the content. Saving makes a new version by you')} disabled={e.busy && !e.on} onClick={() => { onStart(); e.start() }}>{t('수정', 'Edit')}</PillButton>
    {e.on && <PillButton ui="작업물 저장" strong tip={editsInPlace(o) ? t('「나」의 새 버전으로 저장', 'Save as a new version by you') : t('「나」의 새 버전으로 저장 (⌘S)', 'Save as a new version by you (⌘S)')} disabled={!e.dirty || e.busy || e.stale} onClick={() => void e.save()}>{e.busy ? t('저장 중…', 'Saving…') : t('저장', 'Save')}</PillButton>}
  </>
}

/** merger: 병합할 창 (MergeGallery). 창 옆의 대화가 다시 작업물을 그려 여기서 불러오면 서로 물리므로 부르는 쪽이 준다.
 *  없으면 이미 크게 보기 창 안이다: 창을 겹치지 않고 본문 자리에서 병합한다 (이 작업물 하나) */
export function OutputEditor({ rid, o, e, zoom, merger: Merger, onSlide }: { merger?: typeof MergeGallery; rid: string; o: OutputRow; e: OutputEdit; zoom: number; /** 슬라이드에서 지금 누른 글 (막대의 도구) */ onSlide(now: SlideNow | null): void }) {
  const [files, setFiles] = useState<MergeFile[] | null>(null)
  const fail = (x: unknown) => flash(x instanceof Error ? x.message : String(x), undefined, { error: true })
  const merge = () => { if (!Merger) setFiles([outputMergeFile(rid, o)]); else void outputMergeFiles(rid, o).then(setFiles, fail) }
  const saved = (f: MergeFile) => { flash(t(`「${f.title}」 병합을 저장했습니다`, `Saved the merge of "${f.title}"`)); if (f === files?.[0]) void e.merged() }
  if (files && !Merger) return <MergeView file={files[0]!} onGone={() => setFiles(null)} onSaved={() => { setFiles(null); saved(files[0]!) }} />
  return <>
    {files && Merger && <Merger files={files} onClose={() => setFiles(null)} onSaved={saved} />}
    {e.stale && <Banner danger data-ui="작업물 새 판 알림">
      <span>{t('고치는 사이 새 버전이 생겨 저장하지 않았습니다. 고친 글은 그대로 있습니다.', 'A new version arrived while you were editing, so nothing was saved. Your edits are still here.')}</span>
      {canMergeText(o) && <Button sm data-ui="작업물 병합" onClick={merge}>{t('비교해서 병합', 'Compare and merge')}</Button>}
      <Button sm onClick={() => void navigator.clipboard.writeText(e.text).then(() => flash(t('고친 글을 복사했습니다', 'Copied your text')), (x: Error) => flash(x.message, undefined, { error: true }))}>{t('고친 글 복사', 'Copy my text')}</Button>
      <Button sm data-ui="작업물 고치기 다시 읽기" onClick={() => void e.reread()}>{t('다시 읽기', 'Read again')}</Button>
    </Banner>}
    {editsInPlace(o) ? <SlideEditor key={e.round} rid={rid} o={o} e={e} zoom={zoom} onNow={onSlide} /> : viewOf(o.ext) === 'table' ? <TableEditor key={e.round} o={o} e={e} zoom={zoom} /> : <SourceEditor key={e.round} rid={rid} o={o} e={e} />}
  </>
}

function SourceEditor({ rid, o, e }: { rid: string; o: OutputRow; e: OutputEdit }) {
  // 처음 연 글로 편집기를 한 번만 만든다: 고칠 때마다 다시 만들면 커서와 되돌리기가 사라진다
  const [initial] = useState(e.text)
  const svg = o.ext === 'svg', tikz = o.ext === 'tikz'
  const history = useRef<((redo: boolean) => void) | null>(null)
  // 그림에 초점이 있을 때의 ⌘Z · ⌘S (편집기 안의 것은 편집기가 한다)
  const key = (k: string, shift: boolean) => { if (k === 's') void e.save(); else history.current?.(shift) }
  return <div onKeyDown={(ev) => {
    const k = ev.key.toLowerCase()
    if (!(ev.metaKey || ev.ctrlKey) || (k !== 's' && k !== 'z') || (ev.target instanceof Element && ev.target.closest('.cm-editor'))) return
    ev.preventDefault(); key(k, ev.shiftKey)
  }} className={`text-edit in-tab${svg || tikz ? ' split' : ''}`}>
    <TextArea ui="작업물 원본" ext={o.ext} initial={initial} value={e.text} history={history} onChange={e.change} onSave={() => void e.save()} />
    {tikz && <TikzCanvas rid={rid} o={o} text={e.text} onMove={(name, next) => { e.moved(name); e.change(next) }} />}
    {svg && <SvgCanvas o={o} rid={rid} text={e.text} onChange={(next, name) => { if (name) e.moved(name); e.change(next) }} onKey={key} />}
  </div>
}

function TableEditor({ o, e, zoom }: { o: OutputRow; e: OutputEdit; zoom: number }) {
  const past = useRef<string[]>([])
  const text = useRef(e.text)
  text.current = e.text
  const { change } = e
  const changeRef = useRef(change)
  changeRef.current = change
  const put = useCallback((r: number, c: number, value: string) => {
    const next = setCell(text.current, o.ext, r, c, value)
    if (next === text.current) return
    past.current.push(text.current)
    if (past.current.length > 100) past.current.shift()
    changeRef.current(next)
  }, [o.ext])
  return <div className="ob-edit" onKeyDown={(ev) => {
    if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.nativeEvent.isComposing) return
    const k = ev.key.toLowerCase()
    if (k === 's') { ev.preventDefault(); if (ev.target instanceof HTMLElement) ev.target.blur(); window.setTimeout(() => void e.save(), 0) }
    // 칸에 적는 중의 되돌리기는 그 입력란이 한다. 막 연 칸(고치지 않음)에서는 앞에 고친 칸을 되돌린다
    else if (k === 'z' && !ev.shiftKey && !(ev.target instanceof HTMLInputElement && !ev.target.dataset.clean)) { const back = past.current.pop(); if (back !== undefined) { ev.preventDefault(); change(back) } }
  }}>
    <TableSheet text={e.text} ext={o.ext} zoom={zoom} edit={put} />
  </div>
}
