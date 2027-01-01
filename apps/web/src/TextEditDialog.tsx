// 앱 안 글 편집 창 (명세 92): 작업물(PR 1)과 그림 원본(PR 2)이 같이 쓴다.
// CodeMirror로 고치고, 저장하면 base hash를 함께 보낸다. 409면 「다시 읽기」. svg는 옆에 실시간 미리 보기(<img>라 스크립트는 돌지 않는다)
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { xml } from '@codemirror/legacy-modes/mode/xml'
import { tags } from '@lezer/highlight'
import { ConflictError } from './api/http'
import { askConfirm } from './askText'
import { Dialog } from './parts/Dialog'
import { Button } from './parts/Button'
import { changedPart, keepLineBreaks } from './lineBreaks'
import { flash } from './flash'
import { useMergeWindow } from './mergeOpen'
import { copyDraft } from './parts/ConflictBanner'
import { textMergeFile, type TextDoc } from './textMerge'
import { t } from './i18n'

export interface TextBase { text: string; hash: string }

const style = HighlightStyle.define([
  { tag: [tags.keyword, tags.tagName], color: 'var(--code-cmd)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.string, tags.number, tags.atom, tags.attributeName], color: 'var(--code-math)' },
  { tag: tags.bracket, color: 'var(--text-3)' },
])
export const editorTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--code-bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'var(--editor-font)', fontSize: 'var(--editor-size)', lineHeight: 'var(--editor-lh)' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--text-3)', border: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
})
const modeOf = (ext: string) => (ext === 'tex' || ext === 'tikz' ? [StreamLanguage.define(stex), syntaxHighlighting(style)]
  : ext === 'svg' ? [StreamLanguage.define(xml), syntaxHighlighting(style)] : [])

/** 고칠 수 있는 글 칸 (줄 번호 · 되돌리기 · ⌘S 저장). 작업물 탭의 편집도 쓴다 */
export function TextArea({ ui, ext, initial, value, history: undoer, onChange, onSave }: { ui: string; ext: string; initial: string; /** 밖(그림에서 끌기)에서 바꾼 글. 편집기와 다르면 다른 곳만 바꿔 넣어 되돌리기가 이어진다 */ value?: string; /** 편집기 밖(그림)에서 누른 ⌘Z가 부를 되돌리기 */ history?: RefObject<((redo: boolean) => void) | null>; onChange(text: string): void; onSave(): void }) {
  const made = useRef<EditorView | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const cb = useRef({ onChange, onSave })
  cb.current = { onChange, onSave }
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(), history(), EditorView.lineWrapping, editorTheme, ...modeOf(ext),
          keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { cb.current.onSave(); return true } }, ...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of((u) => { if (u.docChanged) cb.current.onChange(keepLineBreaks(u.state.doc.toString(), initial)) }),
        ],
      }),
    })
    made.current = view
    if (undoer) undoer.current = (again) => { (again ? redo : undo)(view) }
    view.focus()
    return () => { made.current = null; if (undoer) undoer.current = null; view.destroy() }
  }, [ext, initial, undoer])
  useEffect(() => {
    const view = made.current
    if (!view || value === undefined) return
    const change = changedPart(view.state.doc.toString(), value.replace(/\r\n?/g, '\n'))
    if (change) view.dispatch({ changes: change, selection: { anchor: change.from, head: change.from + change.insert.length }, scrollIntoView: true, annotations: isolateHistory.of('full') })
  }, [value])
  return <div className="text-edit-code" data-ui={`${ui} 글`} ref={host} />
}

export function TextEditDialog({ title, ui, ext, name, at, load, save, saveLabel, hint, top, side, onClose }: {
  title: string
  /** data-ui 이름. 글 칸 · 미리 보기 · 다시 읽기는 「<ui> 글」처럼 붙는다 */
  ui: string
  ext: string
  name: string
  /** 이 글이 있는 파일: 저장이 충돌하면 병합 창이 쓴다 */
  at: Pick<TextDoc, 'rid' | 'path'>
  load(): Promise<TextBase>
  /** 저장하고 창을 닫는다. 다른 곳에서 바뀌었으면 ConflictError */
  save(base: TextBase, text: string): Promise<void>
  saveLabel: string
  hint: ReactNode
  /** 글 칸 위에 두는 줄 (tikz 그림: 빠진 TeX 패키지를 묻는 줄) */
  top?: ReactNode
  /** 글 칸 옆의 미리 보기 (tikz 그림). svg는 이 창이 스스로 보인다 */
  side?(text: string): ReactNode
  onClose(): void
}) {
  const [base, setBase] = useState<TextBase | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const read = async () => {
    setErr(null); setStale(false)
    try {
      const b = await load()
      // 글이 그대로면(메타만 바뀐 충돌) 편집기도 그대로라 내 고침을 남긴다. 글이 바뀌었으면 편집기가 새 글로 다시 열린다
      setText((cur) => (base && b.text === base.text ? cur : b.text))
      setBase(b)
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { void read() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = base !== null && text !== base.text
  const close = async () => {
    if (!dirty || await askConfirm({ title: t('저장하지 않은 수정을 버릴까요?', 'Discard unsaved edits?'), hint: t('파일은 저장한 그대로 남습니다.', 'The file stays as last saved.'), ok: t('버리기', 'Discard'), danger: true })) onClose()
  }
  const write = async () => {
    if (!base || busy || stale) return
    setBusy(true); setErr(null)
    try { await save(base, text); onClose() } catch (e) {
      if (e instanceof ConflictError) setStale(true)
      else setErr((e as Error).message)
    } finally { setBusy(false) }
  }
  const svg = ext === 'svg', merged = useRef(false)
  const [merging, setMerging] = useState(false)
  const merge = useMergeWindow(stale && base ? textMergeFile({
    ...at, key: `dialog:${at.rid}/${at.path}`, title: name, draft: () => ({ base: base.text, text }), read: load,
    write: async (next, hash) => { await save({ text: base.text, hash }, next); merged.current = true },
  }) : undefined)
  // 병합 창이 이 창을 대신한다. 닫으면 적던 글로 돌아온다
  if (merging) return null
  return (
    <Dialog wide title={title} ui={ui} onClose={() => void close()} footer={<>
      {stale && <span className="text-edit-stale">{t('다른 곳에서 바뀌었습니다. 다시 읽으면 고친 글이 새 글로 바뀝니다.', 'It changed elsewhere. Reading again replaces your edits.')}
        {merge && <Button sm data-ui="비교해서 병합" onClick={() => { setMerging(true); merge(() => { setMerging(false); if (merged.current) onClose() }) }}>{t('비교해서 병합', 'Compare and merge')}</Button>}
        <Button sm onClick={() => copyDraft(text)}>{t('고친 글 복사', 'Copy my text')}</Button>
        <Button sm data-ui={`${ui} 다시 읽기`} onClick={() => void read()}>{t('다시 읽기', 'Read again')}</Button></span>}
      {err && <span className="err">{err}</span>}
      <Button onClick={() => void close()}>{t('닫기', 'Close')}</Button>
      <Button primary disabled={!dirty || busy || stale} onClick={() => void write()}>{busy ? t('저장하는 중…', 'Saving…') : saveLabel}</Button>
    </>}>
      {top}
      <div className={`text-edit${svg || side ? ' split' : ''}`}>
        {base ? <TextArea ui={ui} ext={ext} initial={base.text} onChange={setText} onSave={() => void write()} /> : !err && <p className="muted">{t('읽는 중…', 'Reading…')}</p>}
        {base && side?.(text)}
        {svg && base && <div className="text-edit-pv" data-ui={`${ui} 미리 보기`}><img alt={name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`} /></div>}
      </div>
      <p className="out-hint">{hint}</p>
    </Dialog>
  )
}
