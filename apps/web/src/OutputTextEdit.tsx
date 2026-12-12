// 작업물을 앱 안에서 고치는 창 (명세 92 PR 1): md · txt · tex · tikz · svg · csv의 지금 판을 CodeMirror로 고치고, 저장하면 「나」의 새 판이 된다.
// svg는 옆에 실시간 미리 보기(<img>라 스크립트는 돌지 않는다). tikz의 실시간 미리 보기는 명세 92 PR 4(#1202 뒤)
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { xml } from '@codemirror/legacy-modes/mode/xml'
import { tags } from '@lezer/highlight'
import { OUTPUT_TEXT_EDIT } from '@rw/core/contract/outputs'
import { outputsApi, type OutputRow } from './api'
import { ConflictError } from './api/http'
import { Dialog } from './parts/Dialog'
import { Button } from './parts/Button'
import { flash } from './flash'
import { qk } from './queries'
import { t } from './i18n'

/** 앱에서 고칠 수 있는 작업물: 글 형식 · 10MB 이하(git 안) · 파일이 있음 */
export const canEditText = (o: OutputRow) => (OUTPUT_TEXT_EDIT as readonly string[]).includes(o.ext) && !o.outsideGit && !o.missing

const style = HighlightStyle.define([
  { tag: [tags.keyword, tags.tagName], color: 'var(--code-cmd)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.string, tags.number, tags.atom, tags.attributeName], color: 'var(--code-math)' },
  { tag: tags.bracket, color: 'var(--text-3)' },
])
const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--code-bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'var(--editor-font)', fontSize: 'var(--editor-size)', lineHeight: 'var(--editor-lh)' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--text-3)', border: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
})
const modeOf = (ext: string) => (ext === 'tex' || ext === 'tikz' ? [StreamLanguage.define(stex), syntaxHighlighting(style)]
  : ext === 'svg' ? [StreamLanguage.define(xml), syntaxHighlighting(style)] : [])

/** 고칠 수 있는 글 칸 (줄 번호 · 되돌리기 · ⌘S 저장) */
function TextArea({ ext, initial, onChange, onSave }: { ext: string; initial: string; onChange(text: string): void; onSave(): void }) {
  const host = useRef<HTMLDivElement>(null)
  const cb = useRef({ onChange, onSave })
  cb.current = { onChange, onSave }
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(), history(), EditorView.lineWrapping, theme, ...modeOf(ext),
          keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { cb.current.onSave(); return true } }, ...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of((u) => { if (u.docChanged) cb.current.onChange(u.state.doc.toString()) }),
        ],
      }),
    })
    view.focus()
    return () => view.destroy()
  }, [ext, initial])
  return <div className="out-edit-code" data-ui="작업물 고치기 글" ref={host} />
}

export function OutputTextEdit({ rid, o, onClose }: { rid: string; o: OutputRow; onClose(): void }) {
  const client = useQueryClient()
  const api = outputsApi(rid)
  const [base, setBase] = useState<{ text: string; hash: string } | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = async () => {
    setErr(null); setStale(false)
    try {
      const list = await api.list()
      const now = list.outputs.find((x) => x.id === o.id)
      if (!now) throw new Error(t('작업물이 없어졌습니다', 'The output is gone'))
      const body = await api.text(o.id)
      setBase({ text: body, hash: now.hash }); setText(body)
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { void load() }, [o.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = base !== null && text !== base.text
  const close = () => { if (!dirty || window.confirm(t('저장하지 않은 수정이 있습니다. 닫을까요?', 'You have unsaved edits. Close anyway?'))) onClose() }
  const save = async () => {
    if (!base || busy) return
    setBusy(true); setErr(null)
    try {
      const r = await api.editText(o.id, base.hash, text)
      setBase({ text, hash: r.output.hash })
      await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })])
      flash(t(`버전 ${r.output.versions.at(-1)?.n ?? ''}로 저장했습니다`, `Saved as v${r.output.versions.at(-1)?.n ?? ''}`))
      onClose()
    } catch (e) {
      if (e instanceof ConflictError) setStale(true)
      else setErr((e as Error).message)
    } finally { setBusy(false) }
  }
  const svg = o.ext === 'svg'
  return (
    <Dialog wide title={t(`수정: ${o.name}`, `Edit: ${o.name}`)} ui="작업물 고치기" onClose={close} footer={<>
      {stale && <span className="out-edit-stale">{t('다른 곳에서 바뀌었습니다.', 'It changed elsewhere.')} <Button sm data-ui="작업물 고치기 다시 읽기" onClick={() => void load()}>{t('다시 읽기', 'Read again')}</Button></span>}
      {err && <span className="err">{err}</span>}
      <Button onClick={close}>{t('닫기', 'Close')}</Button>
      <Button primary disabled={!dirty || busy || stale} onClick={() => void save()}>{busy ? t('저장하는 중…', 'Saving…') : t('저장 (새 버전)', 'Save (new version)')}</Button>
    </>}>
      <div className={`out-edit${svg ? ' split' : ''}`}>
        {base ? <TextArea ext={o.ext} initial={base.text} onChange={setText} onSave={() => void save()} /> : !err && <p className="muted">{t('읽는 중…', 'Reading…')}</p>}
        {svg && base && <div className="out-edit-pv" data-ui="작업물 고치기 미리 보기"><img alt={o.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`} /></div>}
      </div>
      <p className="out-hint">{o.ext === 'tikz' || o.ext === 'tex'
        ? t('저장하면 「나」의 새 버전이 되고, 앞 버전은 그대로 남습니다. tikz 그림은 저장한 뒤 미리 보기에 보입니다.', 'Saving makes a new version by you, and earlier versions stay. A tikz figure shows in the preview after saving.')
        : t('저장하면 「나」의 새 버전이 되고, 앞 버전은 그대로 남습니다.', 'Saving makes a new version by you, and earlier versions stay.')}</p>
    </Dialog>
  )
}
