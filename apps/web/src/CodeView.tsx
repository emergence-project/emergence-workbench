import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language'
import { javascript, json, typescript } from '@codemirror/legacy-modes/mode/javascript'
import { julia } from '@codemirror/legacy-modes/mode/julia'
import { python } from '@codemirror/legacy-modes/mode/python'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import { tags } from '@lezer/highlight'
import { useEffect, useRef } from 'react'
import { keepLineBreaks } from './lineBreaks'

/**
 * 코드 · 글 파일을 읽기만 하는 보기 (프로젝트 정보 › 파일과 파일 탭, 10/21 "코드는?"): 줄 번호와 문법 색.
 * 색은 LaTeX 편집기(Editor.tsx)와 같은 정도로: 명령·예약어, 주석, 수 · 글자열.
 */
const MODES: Record<string, StreamParser<unknown>> = {
  py: python, jl: julia, sh: shell, zsh: shell, bash: shell, yaml: yaml, yml: yaml, toml: toml,
  js: javascript, mjs: javascript, cjs: javascript, ts: typescript, tsx: typescript, json: json,
  tex: stex, sty: stex, cls: stex, bib: stex,
}

const style = HighlightStyle.define([
  { tag: [tags.keyword, tags.tagName, tags.definitionKeyword], color: 'var(--code-cmd)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.string, tags.number, tags.atom, tags.bool], color: 'var(--code-math)' },
  { tag: tags.bracket, color: 'var(--text-3)' },
])

const theme = EditorView.theme({
  '&': { backgroundColor: 'var(--code-bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'var(--editor-font)', fontSize: 'var(--editor-size)', lineHeight: 'var(--editor-lh)' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--text-3)', border: 'none' },
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--link) 22%, transparent) !important' },
})

export const codeModeOf = (path: string): string | null => {
  const ext = path.split('/').pop()!.split('.').pop()!.toLowerCase()
  return ext in MODES ? ext : null
}

/** 보기와 고치기가 같이 쓰는 모양: 줄 번호 · 줄 넘김 · 문법 색 */
const look = (path: string): Extension[] => {
  const mode = codeModeOf(path)
  return [lineNumbers(), EditorView.lineWrapping, theme, ...(mode ? [StreamLanguage.define(MODES[mode]!), syntaxHighlighting(style)] : [])]
}

export function CodeView({ path, text }: { path: string; text: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({ doc: text, extensions: [EditorState.readOnly.of(true), EditorView.editable.of(false), look(path)] }),
    })
    return () => view.destroy()
  }, [path, text])
  return <div className="code-view" data-ui="코드 보기" ref={host} />
}

/** 같은 모양으로 고친다 (파일 탭의 연필, 12/27). text는 열 때의 글이고, 다른 글로 다시 열 때는 부르는 쪽이 key를 바꾼다. base는 파일의 글: 그 줄바꿈(CRLF)을 지킨다 */
export function CodeEdit({ path, text, base, label, onChange, onSave }: { path: string; text: string; base: string; label: string; onChange(text: string): void; onSave(): void }) {
  const host = useRef<HTMLDivElement>(null)
  const now = useRef({ path, text, base, label, onChange, onSave })
  useEffect(() => { now.current = { path, text, base, label, onChange, onSave } })
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: now.current.text,
        extensions: [
          history(),
          keymap.of([
            { key: 'Mod-s', preventDefault: true, run: () => { now.current.onSave(); return true } },
            // 고른 글이 없으면 Tab은 다음 칸으로 간다 (ConceptEditor.tsx와 같게)
            { key: 'Tab', run: (v) => !v.state.selection.main.empty && indentMore(v), shift: (v) => !v.state.selection.main.empty && indentLess(v) },
            ...defaultKeymap, ...historyKeymap,
          ]),
          look(now.current.path),
          EditorView.contentAttributes.of({ 'aria-label': now.current.label }),
          EditorView.updateListener.of((u) => { if (u.docChanged) now.current.onChange(keepLineBreaks(u.state.doc.toString(), now.current.base)) }),
        ],
      }),
    })
    view.focus()
    return () => view.destroy()
  }, [])
  return <div className="code-view" data-ui="파일 고치는 칸" ref={host} />
}
