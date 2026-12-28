import { useMemo, useState } from 'react'
import { ConceptEditor } from './ConceptEditor'
import { useHunkDraft } from './hunkEdit'
import { t } from './i18n'
import type { RenderOptions } from './ObsidianMarkdown'
import { Button } from './parts/Button'
import { Tag } from './parts/Tag'
import { RecordContext } from './RecordContext'
import { hunkAt, type ReviewItem } from './reviewItems'
import { aroundOf } from './reviewPlace'
import { canSaveNow, SaveWhileAnswering } from './SuggestionReview'
import { caretFor, saveSuggestion } from './suggestionView'

/**
 * 읽는 본문에서 제안의 문단을 바로 고친다 (12/27 사용자가 고른 시안): 상자 없이 그 문단 자리에 커서가 있고, 수식과 인용은 커서가 들어갔을 때만 원문으로 보인다.
 * 적는 글은 칸의 「수정」과 같은 곳(hunkEdit.ts)에 있어 다른 패널에 다녀와도 남는다. 다른 곳을 눌러도 저장하지 않는다.
 * 고치는 사이 그 문단이 바뀌면 지금 글을 위에 다시 보이고, 「적은 글로 바꾸기」를 눌러야 바꾼다(⌘↵는 듣지 않는다)
 */
export function BodyEdit({ x, label, text, options, asset, title, save: saveWith = (written) => saveSuggestion(x.id, written) }: {
  /** label: 「제안 n」. 왼쪽 「수정 검토」 화면에는 번호가 없다 (12/28) */
  x: ReviewItem; label?: string; text: string; options: RenderOptions; asset?(name: string): string; title?: string
  /** 저장을 맡는 곳: 처음 값은 오른쪽 「수정 검토」 칸. 돌려주는 글 = 저장하지 못한 까닭 */
  save?(text: string): Promise<string | null>
}) {
  const { rv, h } = hunkAt(x), edit = useHunkDraft(rv, h, 'edit')
  const [initial] = useState(edit.text ?? ''), [caret] = useState(() => caretFor(x.id))
  const [busy, setBusy] = useState(false), [fail, setFail] = useState<string | null>(null)
  const own = x.edit ? x.after : x.before, around = useMemo(() => aroundOf(text, own), [text, own])
  if (edit.text === null) return null
  const stop = busy || !canSaveNow(x.s, edit.text)
  const save = async () => {
    if (edit.text === null || stop) return
    setBusy(true); setFail(null)
    const why = await saveWith(edit.text)
    if (why === null) edit.close(); else setFail(why)
    setBusy(false)
  }
  const byKey = () => { if (!edit.moved) void save() }
  return (
    <div className="ns-edit" data-ui="본문에서 수정" data-ui-item={x.section ?? x.title} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
      // ⌘↵는 편집기의 줄 넣기보다 먼저 받는다
      onKeyDownCapture={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); byKey() } }}>
      {edit.moved && <p className="error-text" role="alert">{t('수정하는 사이 이 문단이 바뀌었습니다. 위가 지금 글입니다. 적은 글은 아직 노트에 넣지 않았습니다.', 'This paragraph changed while you were editing. The current text is above. Your text is not in the note yet.')}</p>}
      <RecordContext.Provider value={null}>
        <ConceptEditor initial={initial} options={options} asset={asset} noteTitle={title} notePreview around={around} caret={caret} editView="live" label={label ? t(`${label} 수정`, `Edit ${label}`) : t('이 문단 수정', 'Edit this paragraph')} hint={t('이 문단의 글', 'Text of this paragraph')}
          onChange={edit.write} onSave={byKey} onCancel={edit.close} />
      </RecordContext.Provider>
      <div className="ns-edit-acts">
        {label && <Tag>{label}</Tag>}
        {fail && <span className="error-text" role="alert">{fail}</span>}
        <SaveWhileAnswering s={x.s} text={edit.text} />
        <span className="sp" />
        <Button sm disabled={busy} data-tip="Esc" onClick={edit.close}>{t('취소', 'Cancel')}</Button>
        <Button sm primary disabled={stop} data-tip={edit.moved ? undefined : '⌘↵'} onClick={() => void save()}>{edit.moved ? t('적은 글로 바꾸기', 'Replace with my text') : t('저장하고 승인', 'Save and approve')}</Button>
      </div>
    </div>
  )
}
