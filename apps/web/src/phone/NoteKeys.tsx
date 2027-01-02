import { redo, undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import type { ReactNode, RefObject } from 'react'
import { t } from '../i18n'
import { Icon } from '../icons'
import { boldSpec, bulletSpec, pairSpec } from '../noteKeys'
import { IconButton } from '../parts/Button'

interface Key { name: string; look: ReactNode; run(v: EditorView): void }
const put = (text: string) => (v: EditorView) => v.dispatch({ ...v.state.replaceSelection(text), scrollIntoView: true, userEvent: 'input' })
const KEYS: Key[] = [
  { name: t('되돌리기', 'Undo'), look: Icon.revert, run: undo },
  { name: t('다시 하기', 'Redo'), look: <span className="nk-redo">{Icon.revert}</span>, run: redo },
  { name: t('굵게', 'Bold'), look: <b>B</b>, run: (v) => v.dispatch(boldSpec(v.state)) },
  { name: t('목록', 'List'), look: Icon.list, run: (v) => v.dispatch(bulletSpec(v.state)) },
  { name: t('수식', 'Math'), look: '$', run: (v) => v.dispatch(pairSpec(v.state, '$', '$')) },
  { name: t('역빗금', 'Backslash'), look: '\\', run: put('\\') },
  { name: t('중괄호', 'Braces'), look: '{ }', run: (v) => v.dispatch(pairSpec(v.state, '{', '}')) },
  { name: t('위 첨자', 'Superscript'), look: '^', run: put('^') },
  { name: t('아래 첨자', 'Subscript'), look: '_', run: put('_') },
]

/** 폰에서 노트를 고칠 때 자판 바로 위의 한 줄 (2027-01-02 사용자 승인 시안 phone-note-edit B): 폰 자판에는 되돌리기가 없고 수식 기호는 자판을 바꿔야 나온다 */
export function NoteKeys({ view }: { view: RefObject<EditorView | null> }) {
  return (
    <div className="nk-row" role="toolbar" aria-label={t('되돌리기와 기호', 'Undo and symbols')} data-ui="노트 글쇠 줄">
      {/* 누르는 동안 편집기가 초점을 잃으면 자판이 내려간다 */}
      {KEYS.map((k) => <IconButton key={k.name} type="button" aria-label={k.name} onMouseDown={(e) => e.preventDefault()} onClick={() => { const v = view.current; if (v) { k.run(v); v.focus() } }}>{k.look}</IconButton>)}
    </div>
  )
}
