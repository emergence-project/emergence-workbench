/** PDF · 노트 기록 화면 (코멘트 달 수 있는 PDF, 본문 고른 글 메뉴). 목록과 입력란은 오른쪽 사이드바 기록 칸(RecordsPanel.tsx), 대상 이름과 읽어 둔 기록은 commentStore.ts */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { commentsApi, ConflictError, type CommentFile, type PaintColor, type NoteHighlight, type PdfBox } from './api'
import { PdfView, type PdfMark, type PdfPaint, type PdfSelection } from './PdfView'
import { Icon } from './icons'
import type { LearnFrom } from './api'
import { PickActions, PickBox, type Picking } from './PickBox'
import { placeOfPick } from './pickedRange'
import { RecordContext, openRecordComposer, setRecordSelectionDraft, type RecordSelection } from './RecordContext'
import { PaintDots, RecordMenu } from './RecordMenus'
import { useHighlightColor } from './ui'
import { useRecordSelection } from './recordSelection'
import { useSuggestionReview } from './suggestionView'
import { flash } from './flash'
import { quotedRecordHighlights } from './recordHelpers'
import { TEXT_HIT_ID, textRevealAnchor } from './textReveal'
import { useRecordsTurnOwner } from './noteScreen'
import { isUserTurnRecord } from './recordsPanelHelpers'
import { shown, t } from './i18n'
import { kindLabel, stateLabel } from './recordLabels'
import { recordWrites, useRecordActions, type RecordWrites } from './useRecordActions'
export { type CommentTarget, paperTarget, topicTarget, taskTarget, manuscriptTarget, noteTarget, targetOfTab, libraryPaperTarget, backend, keyOf, patch, load, commentsChanged, bumpPending, revealComment, useSlot, usePendingTick, OPEN_CONTEXT, asking, askErrors, askKey, useAskTick, askClaude } from './commentStore'
import { type CommentTarget, backend, keyOf, patch, load, useSlot, openRecordsSidebar } from './commentStore'
import { PillButton } from './parts/PillBar'
import { usePhone } from './phoneLayout'
import { CommentBox, useViewComments, type CommentTo } from './ViewComments'
import type { CommentFile as AskFile } from './viewSpots'

/** 코멘트를 달 수 있는 PDF. PdfTab·원고 PDF·자료 보기가 PdfView 대신 쓴다 */
export function CommentablePdf({ rid, target, url, empty, file, to, highlight, onPick, remember, sideToc }: {
  rid: string; target: CommentTarget; url: string | null; /** url이 없을 때 보일 것 (PdfView) */ empty?: ReactNode;/** 댓글(에이전트에게 하는 말)이 가리킬 파일과 받는 곳. 기록에는 남지 않는다 */ file: AskFile; to: CommentTo; highlight: PdfBox[]; onPick(page: number, x: number, y: number, text: string): void; remember?: string; sideToc?: string
}) {
  const key = keyOf(rid, target.target)
  const slot = useSlot(rid, target.target)
  const owner = useRef<HTMLDivElement>(null)
  const comments = slot.file?.comments ?? []
  const ask = useViewComments({ keep: `pdf:${rid}/${target.target}`, file, to })
  const byId = new Map(comments.map((c) => [c.id, c]))
  const color = useHighlightColor()
  const marks: PdfMark[] = comments.filter((c) => c.page).map((c) => ({
    id: c.id, page: c.page!, rects: c.rects, kind: c.kind === '질문' ? 'question' : 'comment', color: c.color, on: slot.active === c.id,
    title: `${kindLabel(c.kind)} · ${shown(c.where)}${c.state ? ` · ${stateLabel(c.state)}` : ''}\n${c.body || c.quote || ''}`.slice(0, 300),
  }))
  const revealed = slot.reveal && (byId.get(slot.reveal.id) ?? slot.file?.highlights.find((h) => h.id === slot.reveal!.id))
  const reveal = revealed?.page ? { page: revealed.page, y: revealed.rects[0]?.[1] ?? 0, nonce: slot.reveal!.nonce } : null
  // 라이브러리 논문: 글을 고르지 않고 남긴 기록은 쪽이 아니라 논문 전체에 대한 것
  const library = rid === LIBRARY_RID
  // 고른 글의 칸 (12/26): 메뉴와 막대의 「기록」이 같은 칸을 고른 글 아래에 연다. 고른 글이 없으면 오른쪽 기록 입력란으로 쪽(논문이면 전체)에 남긴다
  const [picking, setPicking] = useState<Picking | null>(null)
  // 글이 없는 영역을 대화에 붙일 때는 쪽의 어디인지를 적는다: 붙인 글이 비면 받은 에이전트가 자리를 모른다
  const pick = (mode: Picking['mode'], sel: PdfSelection, button: Element) => setPicking({ mode, place: placeOfPick(cornerOf(button)), draft: { page: sel.page, rects: sel.rects, pageHeight: sel.pageHeight, quote: mode === 'attach' && sel.area ? sel.spot.where : sel.text, color } })
  const phone = usePhone()
  const paint = usePaint(rid, target, owner, (h, button) => setPicking({
    mode: 'record', place: { at: cornerBox(button) }, draft: { page: h.page, rects: h.rects, pageHeight: h.pageHeight, quote: h.quote, color: h.color },
  }))
  // 이 PDF 기록 중 내 차례 수: 오른쪽 레일 기록 버튼의 주황 배지 (11/30 시안 코멘트 안 A, 머리줄의 「전체 · 답 기다림」 단추를 뺌)
  useRecordsTurnOwner(comments.filter(isUserTurnRecord).length)
  return <>
    <PdfView rootRef={owner} ask={ask} url={url} empty={empty}highlight={highlight} onPick={onPick} marks={marks} reveal={reveal} remember={remember} sideToc={sideToc}
      reader={{ items: (page) => [
        ask.kept.length > 0 && { label: t(`모은 댓글 ${ask.kept.length}`, `Collected: ${ask.kept.length}`), ui: '모은 댓글 열기', lead: Icon.comment, onClick: () => ask.show({ left: 0, right: 0, top: 0, bottom: 0 }) },
        { label: library ? t('논문 전체에 기록', 'Record on the whole paper') : t(`${page}쪽에 기록`, `Record on page ${page}`), ui: '코멘트 단추', lead: Icon.memo, onClick: () => openRecordComposer(rid, target, library ? {} : { page }) },
      ] }}
      onMark={(id) => { patch(key, { active: id }); openRecordsSidebar() }}
      paints={paint.paints} paintMenu={paint.menu}
      onSelectionDefault={(sel, clear) => { void paint.add(sel, color); clear() }}
      tools={({ page, sel, clearSel }) => <>
        <PillButton ui="형광펜 단추" disabled={!sel || paint.busy} tip={sel ? t('고른 글을 처음 색으로 하이라이트합니다', 'Highlight the selected text in the first color') : t('글을 끌어 고른 뒤 누르면 하이라이트합니다 (고르면 뜨는 메뉴에서 색을 고릅니다)', 'Select text, then click to highlight it (pick a color in the menu that appears)')}
          onClick={() => { if (sel) { void paint.add(sel, color); clearSel() } }}>
          <span className="ico">{Icon.highlight}</span><span className="pdf-dot" style={{ background: `linear-gradient(var(--paint-${color}), var(--paint-${color})), var(--paper)` }} /> <span className="pdf-tool-label">{t('하이라이트', 'Highlight')}</span>
        </PillButton>
        <PillButton ui="코멘트 단추" tip={sel ? t('고른 글에 기록 남기기', 'Leave a record on the selected text') : library ? t('논문 전체에 기록 남기기 — 글을 끌어 고르면 그 부분에', 'Leave a record on the whole paper. Select text to record on that part') : t(`${page}쪽에 기록 남기기 — 글을 끌어 고르면 그 부분에`, `Leave a record on page ${page}. Select text to record on that part`)}
          onClick={(e) => { if (sel) { pick('record', sel, e.currentTarget); clearSel() } else openRecordComposer(rid, target, library ? {} : { page }) }}><span className="ico">{Icon.comment}</span> <span className="pdf-tool-label">{t('기록', 'Record')}</span></PillButton>
      </>}
      selectionMenu={(sel, clear) => <>
        <PaintDots color={color} disabled={paint.busy} onChange={(c) => { void paint.add(sel, c); clear() }} />
        <span className="record-separator" />
        <PickActions onAsk={phone ? (button) => { ask.place(sel.spot, cornerBox(button), sel.text || t(`${sel.page}쪽의 영역`, `Area on p. ${sel.page}`)); clear() } : undefined}
          onAttach={(button) => { pick('attach', sel, button); clear() }} onRecord={(button) => { pick('record', sel, button); clear() }} />
      </>} />
    <CommentBox c={ask} />
    {picking && <PickBox rid={rid} target={target} picking={picking} onClose={() => setPicking(null)} />}
  </>
}

/** 메뉴(없으면 단추)의 왼쪽 위: 고른 글이 풀렸을 때 칸이 뜰 자리 */
const cornerOf = (button: Element) => { const r = (button.closest('.record-menu') ?? button).getBoundingClientRect(); return { x: r.left, y: r.top } }
const cornerBox = (button: Element) => { const { x, y } = cornerOf(button); return { left: x, right: x, top: y, bottom: y } }

// ---------- PDF 하이라이트 (노트 결과 · 논문) ----------

type PdfHighlight = NoteHighlight & { page: number; pageHeight?: number }

/** 본문 파일은 건드리지 않고 대상의 기록 파일에 쪽·사각형·색을 저장한다. */
function usePaint(rid: string, target: CommentTarget, owner: { current: HTMLElement | null }, onRecord: (h: PdfHighlight, button: Element) => void) {
  const key = keyOf(rid, target.target)
  const slot = useSlot(rid, target.target)
  const file = slot.file
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const undo = useRef<PdfHighlight | null>(null)
  const active = useRef(false)
  const mutate = useCallback(async (write: () => Promise<CommentFile>): Promise<boolean> => {
    if (busyRef.current) return false
    busyRef.current = true; setBusy(true)
    try { patch(key, { file: await write() }); return true } catch (e) {
      if (e instanceof ConflictError) {
        await load(rid, target.target)
        flash(t('그사이 기록이 바뀌어 다시 읽었습니다. 다시 눌러 주세요', 'The records changed in the meantime and were reloaded. Please click again.'))
      } else flash((e as Error).message)
      return false
    } finally { busyRef.current = false; setBusy(false) }
  }, [key, rid, target.target])
  const save = useCallback(async (h: Pick<PdfHighlight, 'page' | 'rects' | 'pageHeight' | 'color' | 'quote' | 'line' | 'prefix' | 'suffix' | 'body'>) => {
    await backend(rid).add(target.target, {
      kind: '하이라이트', title: target.title, source: target.source, text: h.body ?? '',
      page: h.page, rects: h.rects, pageHeight: h.pageHeight, color: h.color, quote: h.quote,
      line: h.line, prefix: h.prefix, suffix: h.suffix,
    })
    return backend(rid).read(target.target)
  }, [rid, target.target, target.title, target.source])
  const restore = useCallback(async (h: PdfHighlight) => {
    if (undo.current?.id !== h.id || busyRef.current) return
    undo.current = null
    if (await mutate(() => save(h))) flash(t('되살렸습니다', 'Restored'))
    else undo.current = h
  }, [mutate, save])
  // 마지막으로 누른 PDF에서만 ⌘Z를 처리한다. 숨은 탭과 입력칸의 되돌리기를 가로채지 않는다.
  useEffect(() => {
    const onPointer = (e: PointerEvent) => { active.current = e.target instanceof Node && Boolean(owner.current?.contains(e.target)) }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !undo.current || !active.current || !owner.current?.getClientRects().length) return
      const t = e.target
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(t instanceof Element && t.closest('input, textarea, [contenteditable="true"]'))) {
        e.preventDefault(); void restore(undo.current)
      }
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); window.removeEventListener('keydown', onKey) }
  }, [owner, restore])
  const highlights = (file?.highlights ?? []).filter((h): h is PdfHighlight => Boolean(h.page && h.rects.length && !h.lost))
  const quoted = quotedRecordHighlights(file?.comments ?? []).filter((h): h is PdfHighlight => Boolean(h.page && h.rects.length && !h.lost))
  const paints: PdfPaint[] = [...highlights, ...quoted].map((h) => ({ id: h.id, page: h.page, rects: h.rects, color: h.color }))
  const add = (sel: PdfSelection, color: PaintColor) => mutate(() => save({ page: sel.page, rects: sel.rects, pageHeight: sel.pageHeight, color, quote: sel.text }))
  const menu = (p: PdfPaint, close: () => void) => {
    const h = highlights.find((x) => x.id === p.id)
    if (!h) {
      const comment = file?.comments.find((entry) => entry.id === p.id)
      return comment ? <button onClick={() => { close(); patch(key, { active: comment.id }); openRecordsSidebar() }}><span className="ico">{Icon.comment}</span> {t('기록 보기', 'View record')}</button> : null
    }
    return <>
      <PaintDots color={h.color} action="바꾸기" disabled={busy} onChange={(color) => {
        close()
        if (color !== h.color && file) void mutate(() => commentsApi(rid).update(target.target, h.id, { color, baseHash: file.hash }))
      }} />
      <span className="record-separator" />
      <PickActions onRecord={(button) => { onRecord(h, button); close() }} />
      <button aria-label={t('삭제', 'Delete')} title={t('삭제', 'Delete')} disabled={busy || !file} onClick={() => {
        close()
        active.current = true
        if (file) void mutate(() => backend(rid).remove(target.target, h.id, file.hash)).then((removed) => {
          if (removed) { undo.current = h; flash(t('지웠습니다', 'Deleted'), { label: t('되돌리기', 'Undo'), run: () => { void restore(h) } }) }
        })
      }}><span className="ico">{Icon.trash}</span></button>
    </>
  }
  return { paints, add, menu, busy }
}

/** 기록은 본문 바깥에 저장하며 읽기·편집기에서 같은 메뉴를 쓴다. */
/** found: 본문 찾기로 연 줄 (명세 87 PR 3). 기록을 열 때처럼 그 자리로 내려 찾는 말을 잠깐 칠한다 */
export function NoteAsk({ rid, target, source = '', contentOffset = 0, found, children }: { rid: string; target: CommentTarget | null; source?: string; contentOffset?: number; from?: LearnFrom; found?: TextFound; children: ReactNode }) {
  return target ? <NoteRecords key={`${rid}|${target.target}`} rid={rid} target={target} source={source} contentOffset={contentOffset} found={found}>{children}</NoteRecords> : <>{children}</>
}

export interface TextFound { line: number; word: string; nonce: number }
function NoteRecords({ rid, target, source, contentOffset, found, children }: { rid: string; target: CommentTarget; source: string; contentOffset: number; found?: TextFound; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const slot = useSlot(rid, target.target)
  const key = keyOf(rid, target.target)
  const color = useHighlightColor()
  const [sel, setSel] = useState<RecordSelection | null>(null)
  const [active, setActive] = useState<{ id: string; x: number; y: number } | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  const { busy, run } = useRecordActions(rid, { report: 'flash', conflict: t('그사이 기록이 바뀌어 다시 읽었습니다. 한 번 더 눌러 주세요.', 'The records changed in the meantime and were reloaded. Please click once more.') })
  // 수정 검토 칸이 열려 있으면 고침에서 주고받은 말은 그 제안 아래에 보인다: 본문에는 뺀 글 · 넣은 글의 색만 둔다 (12/27)
  const reviewing = useSuggestionReview().shown
  const highlights = [...(slot.file?.highlights ?? []), ...quotedRecordHighlights((slot.file?.comments ?? []).filter((c) => !(reviewing && c.edit)))]
  const revealed = slot.reveal && slot.file?.comments.find((record) => record.id === slot.reveal!.id)
  const recordReveal = revealed && !revealed.lost && revealed.line ? { id: revealed.id, line: revealed.line, quote: revealed.quote, prefix: revealed.prefix, suffix: revealed.suffix, nonce: slot.reveal!.nonce } : undefined
  // 본문 찾기로 연 줄: 기록 열기와 같은 길로 칠한다. 둘 다 있으면 나중에 연 것
  const foundAnchor = useMemo(() => found && textRevealAnchor(source, found.line, found.word), [found, source])
  const reveal = foundAnchor && found && !(recordReveal && recordReveal.nonce > found.nonce) ? { id: TEXT_HIT_ID, ...foundAnchor, nonce: found.nonce } : recordReveal
  // 본문에 자리가 없는 글(보고서의 결론 문장)은 줄 없이 그 글만
  const draftOf = (s: RecordSelection) => ({ quote: s.quote, ...(s.line && { line: s.line, prefix: s.prefix, suffix: s.suffix }), color, part: s.part, partText: s.partText })
  useEffect(() => {
    setRecordSelectionDraft(rid, target.target, sel && draftOf(sel))
    return () => setRecordSelectionDraft(rid, target.target, null)
  }, [rid, target.target, sel, color]) // eslint-disable-line react-hooks/exhaustive-deps -- draftOf는 sel과 color만 본다
  const selected = highlights.find((h) => h.id === active?.id)
  useRecordSelection(box, source, contentOffset, (selection) => { setSel(selection); if (selection) setActive(null) })
  const done = () => { setSel(null); window.getSelection()?.removeAllRanges() }
  const pick = (mode: Picking['mode']) => {
    if (!sel) return
    setPicking({ mode, place: placeOfPick(sel), draft: draftOf(sel) })
    done()
  }
  const write = (operation: (w: RecordWrites) => Promise<void>) => run(target.target, operation)
  const add = (paint: PaintColor) => {
    if (!sel?.line) return
    const { quote, line, prefix, suffix } = sel
    void write(async (w) => {
      await w.add(target.target, { kind: '하이라이트', title: target.title, source: target.source, color: paint, quote, line, prefix, suffix, text: '' })
      done()
    })
  }
  const remove = () => {
    if (!selected || !slot.file) return
    const h = selected
    void write(async (w) => {
      await w.remove(target.target, h.id, slot.file!.hash)
      setActive(null)
      let restored = false
      const restore = async () => {
        if (restored) return
        restored = true
        try {
          await recordWrites(rid).add(target.target, { kind: '하이라이트', title: target.title, source: target.source, color: h.color, quote: h.quote, line: h.line, prefix: h.prefix, suffix: h.suffix, page: h.page, rects: h.rects, text: h.body ?? '' })
          flash(t('되살렸습니다', 'Restored'))
        } catch (e) { restored = false; flash((e as Error).message, { label: t('되돌리기', 'Undo'), run: () => { void restore() } }) }
      }
      flash(t('지웠습니다', 'Deleted'), { label: t('되돌리기', 'Undo'), run: () => { void restore() } })
    })
  }
  return (
    <RecordContext.Provider value={{ source, contentOffset, highlights, reveal,
      onSelect: (selection) => { setSel(selection); if (selection) setActive(null) },
      onHighlight: (id, point) => {
        done()
        if (slot.file?.comments.some((record) => record.id === id)) { patch(key, { active: id }); openRecordsSidebar() }
        else setActive({ id, ...point })
      },
    }}><div ref={box} className="note-ask">
      {children}
      {sel && (
        <RecordMenu anchor={sel} owner={box.current} quote={sel.quote} onClose={() => setSel(null)}onDefault={() => add(color)}>
          <PaintDots color={color} onChange={add} disabled={busy || !sel.line} />
          <span className="record-menu-sep" />
          <PickActions disabled={busy} onAttach={() => pick('attach')} onRecord={() => pick('record')} />
        </RecordMenu>
      )}
      {active && selected && <RecordMenu anchor={active} highlight owner={box.current} quote={selected.quote}onClose={() => setActive(null)}>
        <PaintDots color={selected.color} action="바꾸기" disabled={busy} onChange={(paint) => { if (paint !== selected.color && slot.file) void write(async (w) => { await w.update(target.target, selected.id, { color: paint, baseHash: slot.file!.hash }) }) }} />
        <span className="record-menu-sep" />
        <PickActions disabled={busy} onRecord={() => { setPicking({ mode: 'record', place: placeOfPick(active), draft: { quote: selected.quote, line: selected.line, prefix: selected.prefix, suffix: selected.suffix, color: selected.color } }); setActive(null) }} />
        <button disabled={busy} aria-label={t('삭제', 'Delete')} title={t('삭제', 'Delete')} onClick={remove}><span className="ico">{Icon.trash}</span></button>
      </RecordMenu>}
      {picking && <PickBox rid={rid} target={target} picking={picking} onClose={() => setPicking(null)} />}
    </div></RecordContext.Provider>
  )
}
