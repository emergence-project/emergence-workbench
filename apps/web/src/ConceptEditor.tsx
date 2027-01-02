import { useNoteVoice } from './VoiceInput'
import { startCompletion } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { Decoration, EditorView, highlightActiveLine, keymap, placeholder } from '@codemirror/view'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { conceptCommands, type Command } from './conceptCommands'
import { summaryHint } from './conceptSummary'
import { livePreview, macrosFacet, notePreviewFacet, sourceHighlight } from './conceptLive'
import { replaceSpec } from './editorReplace'
import { mathZones } from './mathZones'
import type { Around } from './notePreview'
import { continueListItem, indentListItem, outdentListItem } from './conceptLists'
import { ObsidianMarkdown, type RenderOptions } from './ObsidianMarkdown'
import { NoteMarkdown } from './NoteMarkdown'
import { summaryPlace } from '@rw/core'
import { RecordContext, useRecordContext } from './RecordContext'
import { findRecordRange, selectionAnchor } from './recordAnchors'
import { readRecordSelection } from './recordMarks'
import { recordMarkLook, recordRevealRange } from './recordHelpers'
import { keepLineBreaks } from './lineBreaks'
import { openNote, placeInsert } from './noteInsert'
import { t } from './i18n'
import { LIBRARY_RID } from '@rw/core'
import { LIBRARY_SCOPE } from './api'
import { Button } from './parts/Button'
import { NoteKeys } from './phone/NoteKeys'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'
import { pastesText, addPictures, pictureTypes, type PendingPicture } from './notePictures'

/**
 * 개념노트 본문 고치기 (3단계 편집기).
 * - 바로 보기(기본): Obsidian처럼 커서가 없는 줄은 읽기 화면처럼, 커서가 들어간 줄·수식만 원문이 보인다.
 * - 원문과 미리보기: 왼쪽 원문, 오른쪽 미리보기 (첫 판의 모양. 긴 수식을 고칠 때)
 * - "/"(줄 머리나 빈칸 뒤) 또는 ⌘K로 명령 메뉴, `[[`로 개념노트 찾기, `[@`로 출처 찾기.
 * 머리말은 여기서 고치지 않는다 (서버가 그대로 둔다). ⌘S · Esc는 바깥에 알린다 (노트 화면에서 ⌘S는 바로 저장하고 편집을 이어 가며, Esc는 "편집 완료", 10/12 14:43).
 */
type Mode = 'live' | 'split' | 'source'

export function ConceptEditor({ initial, options, onSave, onCancel, commands, label = t('개념노트 본문', 'Concept note body'), hint = t('한두 문장 요약부터 적어 보세요. "/"로 틀과 수식을 넣을 수 있습니다.', 'Start with a one or two sentence summary. Type "/" to insert outlines and math.'), editView: mode, onChange, notePreview = false, asset, rid, doc, sharedPictures, noteTitle, at, replace, around, caret, summary = false, keys = false }: {
  /** 노트 화면 전체를 고칠 때: 폰에서는 자판 위에 글쇠 줄을 두고, 그림 삽입은 머리줄의 ⋯로 간다 (2027-01-02) */
  keys?: boolean
  initial: string; options: RenderOptions; onSave(body: string): void; onCancel(dirty: boolean): void
  /**
   * 보기는 노트 머리줄이 가진다 (10/10 노트 화면 틀): 원문(source) · 원문과 미리보기(split) · 미리보기(live, 커서가 있는 줄만 원문).
   * 저장 상태 · "편집 완료"도 머리줄에 있다
   */
  editView: Mode
  /** 고칠 때마다 (자동 저장) */
  onChange?(body: string): void
  /** "/" 명령 목록 (연구노트·보조 노트는 자기 틀). 빼면 개념노트 틀 */
  commands?: Command[]
  /** 편집 칸 이름과 빈 칸 안내 */
  label?: string
  hint?: string
  /** 문서 전체의 번호 · 참조 · 각주 · 그림을 읽기 화면과 같이 그린다 (연구 · 보조 노트와 개념노트, 명세 70) */
  notePreview?: boolean
  /** 본문 첫 줄 "# 제목"이 노트 제목이면 그 제목 (개념노트): 절 번호를 세지 않는다 */
  noteTitle?: string
  asset?(name: string): string
  /** 프로젝트 노트의 파일: ![[로 다른 노트의 블록을 찾고(명세 123), 작업물의 「노트에 넣기」가 이 편집기의 커서 자리에 넣는다 (noteInsert.ts) */
  doc?: string
  /** 처음 열 때 커서를 둘 자리 (앱 문서: 읽던 자리에서 연다, 명세 133) */
  at?: number
  /** 노트의 한 문단만 고친다(본문에서 바로 고치기, BodyEdit.tsx): 그 앞뒤의 글. 인용 · 식 번호를 노트 전체에서 센다 */
  around?: Around
  /** 처음에 커서를 둘 곳: 화면의 점, 글의 끝, 'none'은 커서를 받지 않는다. 빼면 글의 처음. 화면을 스크롤하지 않는다 */
  caret?: { x: number; y: number } | 'end' | 'none'
  /** 개념노트 전체를 고칠 때: 빈 요약 자리에 흐린 안내를 보이고 커서를 그 자리에 둔다 */
  summary?: boolean
  /**
   * 바깥(에이전트나 다른 편집기)에서 바뀐 본문을 편집기에 넣는 함수를 받을 곳. 저장하지 않은 고침이 없을 때만 부른다.
   * 달라진 부분만 바꿔 커서를 지키고, 되돌리기에는 넣지 않는다
   */
  replace?: React.RefObject<((body: string) => void) | null>
  /** 프로젝트 노트: [@ 인용 찾기가 이 프로젝트 bib의 키도 함께 보인다 */
  sharedPictures?: boolean
  rid?: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const voice = useNoteVoice(view, JSON.stringify([rid, doc, label]))
  const parts = useRef({ mode: new Compartment(), macros: new Compartment(), note: new Compartment(), records: new Compartment() })
  const records = useRecordContext()
  const recordsRef = useRef(records)
  recordsRef.current = records
  const [text, setText] = useState(initial)
  const [shown, setShown] = useState(initial)
  const scope = sharedPictures || rid === LIBRARY_RID ? LIBRARY_SCOPE : rid
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef(new Set<PendingPicture>())
  const [uploading, setUploading] = useState(0)
  const phone = usePhone() && keys
  useScreenBar(phone && scope ? { items: [{ label: t('그림 삽입', 'Insert image'), ui: '노트 그림 삽입', onClick: () => input.current?.click() }] } : null)
  const add = (v: EditorView, files: File[], at = v.state.selection.main.head) => {
    if (!scope || !files.length) return
    const point = { at }
    pending.current.add(point)
    setUploading(pending.current.size)
    void addPictures(v, scope, files, point, () => view.current === v).finally(() => {
      pending.current.delete(point)
      if (view.current === v) setUploading(pending.current.size)
    })
  }
  const cb = useRef({ onSave, onCancel, initial, onChange })
  cb.current = { onSave, onCancel, initial, onChange }

  useEffect(() => {
    let selectionTimer: ReturnType<typeof setTimeout> | undefined
    const selected = (editor: EditorView) => {
      clearTimeout(selectionTimer)
      selectionTimer = setTimeout(() => {
        const context = recordsRef.current
        if (!context) return
        const selection = editor.state.selection.main
        const source = context.source.slice(0, context.contentOffset) + editor.state.doc.toString()
        const anchor = selectionAnchor(source, context.contentOffset + selection.from, context.contentOffset + selection.to)
        const rect = anchor && editor.coordsAtPos(selection.to)
        context.onSelect(anchor && rect ? { ...anchor, x: rect.left, y: rect.bottom } : null)
      }, 0)
    }
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          highlightActiveLine(),
          ...(scope ? [Prec.highest(EditorView.domEventHandlers({
            dragover(e) {
              if (!e.dataTransfer?.types.includes('Files')) return false
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              return true
            },
            drop(e, editor) {
              if (!e.dataTransfer?.files.length) return false
              e.preventDefault()
              const at = editor.posAtCoords({ x: e.clientX, y: e.clientY }, false)
              editor.dispatch({ selection: { anchor: at } })
              editor.focus()
              add(editor, [...e.dataTransfer.files], at)
              return true
            },
            paste(e, editor) {
              if (!e.clipboardData?.files.length || pastesText(e.clipboardData)) return false
              e.preventDefault()
              add(editor, [...e.clipboardData.files])
              return true
            },
          }))] : []),
          history(),
          // markdown()의 Enter(목록 잇기)보다 앞에 둔다: 목록은 코멘트 입력란과 같은 규칙으로. 자동 완성의 Enter(highest)는 그대로 먼저
          Prec.high(keymap.of([{ key: 'Enter', run: continueListItem }])),
          markdown(),
          conceptCommands(commands, rid, doc),
          mathZones(),
          parts.current.mode.of(mode === 'live' ? livePreview() : sourceHighlight()),
          parts.current.macros.of(macrosFacet.of(options.macros)),
          parts.current.note.of(notePreviewFacet.of(notePreview ? { options, asset, title: noteTitle, around } : undefined)),
          parts.current.records.of([]),
          placeholder(hint),
          summary ? summaryHint() : [],
          keymap.of([
            { key: 'Mod-s', preventDefault: true, run: (view) => { cb.current.onSave(keepLineBreaks(view.state.doc.toString(), cb.current.initial)); return true } },
            { key: 'Mod-k', preventDefault: true, run: startCompletion },
            { key: 'Escape', run: (view) => { cb.current.onCancel(keepLineBreaks(view.state.doc.toString(), cb.current.initial) !== cb.current.initial); return true } },
            { key: 'Tab', run: indentListItem, shift: outdentListItem },
            // 목록 밖에서도 고른 글이 있으면 VSCode처럼 고른 줄을 두 칸씩 들여쓰고 내어 쓴다. 고른 글이 없으면 Tab은 다음 칸으로 (10/29 09:19)
            { key: 'Tab', run: (v) => !v.state.selection.main.empty && indentMore(v), shift: (v) => !v.state.selection.main.empty && indentLess(v) },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.domEventHandlers({
            mouseup: (_event, editor) => { selected(editor); return false },
            click: (event, editor) => {
              const mark = (event.target as HTMLElement).closest<HTMLElement>('[data-record-id]')
              if (!mark || !recordsRef.current || !editor.state.selection.main.empty) return false
              clearTimeout(selectionTimer)
              const rect = mark.getBoundingClientRect()
              recordsRef.current.onHighlight(mark.dataset.recordId!, { x: rect.left, y: rect.bottom })
              event.preventDefault(); event.stopPropagation()
              return true
            },
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) for (const point of pending.current) point.at = u.changes.mapPos(point.at, -1)
            if (u.docChanged) { voice.clear(); const t = keepLineBreaks(u.state.doc.toString(), cb.current.initial); setText(t); cb.current.onChange?.(t) }
            if (u.selectionSet) selected(u.view)
          }),
        ],
      }),
    })
    view.current = v
    // 점으로 정하는 자리는 편집기가 제자리에 놓인 뒤에 잰다
    const place = caret && caret !== 'none' ? requestAnimationFrame(() => {
      v.dispatch({ selection: { anchor: caret === 'end' ? v.state.doc.length : v.posAtCoords(caret, false) } })
      v.focus()
    }) : 0
    if (!caret) v.focus()
    const blank = summary && !at ? summaryPlace(initial) : -1
    if (blank >= 0) v.dispatch({ selection: { anchor: blank } })
    if (at) { const to = Math.min(at, v.state.doc.length); v.dispatch({ selection: { anchor: to }, effects: EditorView.scrollIntoView(to, { y: 'start', yMargin: 40 }) }) }
    const note = rid && doc ? openNote({
      rid, file: doc, visible: () => v.dom.getClientRects().length > 0,
      insert: (item) => {
        const { at, insert } = placeInsert(v.state.doc.toString(), v.state.selection.main.head, item)
        v.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true })
      },
    }) : null
    const use = () => note?.use()
    v.dom.addEventListener('focusin', use)
    return () => { clearTimeout(selectionTimer); cancelAnimationFrame(place); note?.close(); v.destroy(); view.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useImperativeHandle(replace, () => (body) => {
    const v = view.current, change = v && replaceSpec(v.state, body, true)
    if (v && change) v.dispatch(change)
  }, [])

  // 바로 보기 ↔ 원문과 미리보기
  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.mode.reconfigure(mode === 'live' ? livePreview() : sourceHighlight()) })
  }, [mode])
  // 기호 모음(macros)은 나중에 도착할 수 있다
  useEffect(() => { view.current?.dispatch({ effects: parts.current.macros.reconfigure(macrosFacet.of(options.macros)) }) }, [options.macros])
  useEffect(() => { view.current?.dispatch({ effects: parts.current.note.reconfigure(notePreviewFacet.of(notePreview ? { options, asset, title: noteTitle, around } : undefined)) }) }, [notePreview, options, asset, noteTitle, around])
  useEffect(() => {
    const highlights = records?.highlights ?? []
    const contentOffset = records?.contentOffset ?? 0
    const prefix = records?.source.slice(0, contentOffset) ?? ''
    const decoration = EditorView.decorations.compute(['doc'], (state) => {
      const source = prefix + state.doc.toString()
      return Decoration.set(highlights.flatMap((highlight) => {
        if (highlight.page) return []
        const range = findRecordRange(source, highlight)
        if (!range || range.from < contentOffset) return []
        const look = recordMarkLook(highlight)
        return [Decoration.mark({ class: look.className, attributes: { 'data-record-id': highlight.id, style: `${look.background && `background-color:${look.background};`}color:inherit` } }).range(range.from - contentOffset, range.to - contentOffset)]
      }), true)
    })
    view.current?.dispatch({ effects: parts.current.records.reconfigure(records ? decoration : []) })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- records 객체는 렌더마다 새로 만들어지므로 쓰는 칸만 본다
  }, [records?.highlights, records?.contentOffset, records?.source])

  useEffect(() => {
    const editor = view.current
    if (!editor || !records?.reveal) return
    const offset = records.contentOffset
    const source = records.source.slice(0, offset) + editor.state.doc.toString()
    const range = recordRevealRange(source, records.reveal)
    if (!range || range.from < offset) return
    const anchor = range.from - offset, head = range.to - offset
    editor.dispatch({ selection: { anchor, head }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
    editor.focus()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 기록 열기(nonce)가 바뀔 때만 그 자리로 간다
  }, [records?.reveal?.nonce])

  // 미리보기는 입력이 잠깐 멈춘 뒤에 다시 그린다 (긴 노트에서도 타자가 밀리지 않게)
  useEffect(() => { if (mode !== 'split') return; const h = setTimeout(() => setShown(text), 200); return () => clearTimeout(h) }, [text, mode])
  const previewRecords = records && { ...records, source: records.source.slice(0, records.contentOffset) + shown }
  const selectPreview = () => {
    const selection = window.getSelection()
    if (records && preview.current && selection && previewRecords) records.onSelect(readRecordSelection(preview.current, selection, previewRecords.source, records.contentOffset))
  }
  return (
    <div className={`cn-edit ${mode === 'live' ? 'cn-edit-live' : mode === 'split' ? 'cn-edit-split' : 'cn-edit-source'}${notePreview ? ' md-note-preview' : ''}`} data-ui="개념노트 편집기">
      {voice.panel}
      {(scope || voice.mic) && <div className="cn-picture-tools" hidden={phone && !uploading && !voice.mic}>
        {voice.mic}
        {scope && <>
        {!phone && <Button type="button" sm data-ui="노트 그림 삽입" onClick={() => input.current?.click()}>{t('그림 삽입', 'Insert image')}</Button>}
        <input ref={input} type="file" multiple hidden accept={pictureTypes} onChange={e => {
          if (view.current && e.target.files?.length) { view.current.focus(); add(view.current, [...e.target.files]) }
          e.target.value = ''
        }} />
        <span className="muted" role="status">{uploading ? t('그림 저장 중…', 'Saving images…') : t('파일을 본문에 놓거나 복사한 그림을 붙여넣으세요.', 'Drop files into the text or paste a copied image.')}</span>
        </>}
      </div>}
      <div className="cn-edit-panes">
        <div className="cn-edit-src" ref={host} />
        {mode === 'split' && <div ref={preview} className="cn-edit-preview page-body cn-body" onMouseUp={selectPreview} onKeyUp={(event) => { if (event.key === 'Shift' || event.shiftKey) selectPreview() }}><RecordContext.Provider value={previewRecords}>{notePreview ? <NoteMarkdown text={shown} options={options} asset={asset} title={noteTitle} /> : <ObsidianMarkdown text={shown} options={options} />}</RecordContext.Provider></div>}
      </div>
      {voice.result}
      {phone && <NoteKeys view={view} />}
    </div>
  )
}
