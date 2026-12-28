import { useRef, useState, type ReactNode } from 'react'
import { ConflictError } from './api'
import { josa, t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton } from './parts/Button'
import { useFitHeight } from './parts/ListArea'
import { useUnsent } from './unsent'

const oneLine = (s: string) => s.replace(/\s+/g, ' ')

/**
 * 작업 제목 (12/28): 제목이나 연필을 누르면 그 자리에서 고친다. Enter나 칸을 떠나면 저장, Esc는 취소. 긴 제목은 읽을 때처럼 줄이 바뀐다.
 * children = 제목 아래의 사실 줄. 고치는 동안에는 그 자리에 쓰는 법을, 그사이 제목이 바뀌었으면 고를 두 단추를 보인다 (배치가 밀리지 않게).
 * save는 고치기 시작할 때 본 제목(was)을 함께 보낸다: 다르면 서버가 저장하지 않는다.
 */
export function TaskTitle({ title, canEdit, save, children }: { title: string; canEdit: boolean; save(title: string, was: string): Promise<unknown>; children: ReactNode }) {
  const [draft, setDraft] = useState<{ text: string; was: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<{ conflict: boolean; text: string } | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  // Enter로 저장하면 칸이 닫히며 onBlur가 같은 저장을 한 번 더 부른다: 둘째는 옛 제목(was)이라 충돌이 되므로 막는다
  const saving = useRef(false)
  useFitHeight(area, draft?.text ?? '', draft !== null)
  useUnsent(busy || (!!draft && draft.text !== draft.was))
  const start = () => { setFail(null); setDraft({ text: title, was: title }) }
  const close = () => { setDraft(null); setFail(null) }
  if (!draft) {
    return <>
      <div className="note-head td-title">
        <h1 className="note-title" data-ui="작업 제목" onClick={canEdit ? start : undefined}>{title}</h1>
        {canEdit && <IconButton sm muted type="button" data-ui="작업 제목 고치기" title={t('제목 수정', 'Edit title')} aria-label={t('제목 수정', 'Edit title')} onClick={start}>{Icon.pencil}</IconButton>}
      </div>
      {children}
    </>
  }
  const send = async (was: string) => {
    if (saving.current) return
    const next = oneLine(draft.text).trim()
    if (!next || next === was) { close(); return }
    saving.current = true
    setBusy(true); setFail(null)
    try { await save(next, was); close() } catch (e) { setFail({ conflict: e instanceof ConflictError, text: e instanceof Error ? e.message : String(e) }) } finally { saving.current = false; setBusy(false) }
  }
  return <>
    <div className="note-head td-title">
      <textarea ref={area} className="note-title-input" data-ui="작업 제목 입력란" aria-label={t('작업 제목', 'Task title')} rows={1} maxLength={80} autoFocus value={draft.text} readOnly={busy}
        onFocus={(e) => { const n = e.target.value.length; e.target.setSelectionRange(n, n) }}
        onChange={(e) => setDraft({ ...draft, text: oneLine(e.target.value) })}
        onBlur={() => { if (!fail) void send(draft.was) }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') { e.preventDefault(); if (!fail?.conflict) void send(draft.was) } else if (e.key === 'Escape') { e.preventDefault(); if (!saving.current) close() }
        }} />
    </div>
    {fail?.conflict
      ? <div className="td-line td-wide" data-ui="제목 충돌">
        <span className="error-text" role="alert">{t(`적는 사이 제목이 「${title}」${josa(title, '로')} 바뀌어 저장하지 않았습니다.`, `The title changed to "${title}" while you were writing, so yours was not saved.`)}</span>
        <span className="sp" />
        <span className="td-acts td-end">
          <Button sm onMouseDown={(e) => e.preventDefault()} onClick={close}>{t('바뀐 제목 그대로 두기', 'Keep the new title')}</Button>
          <Button sm onMouseDown={(e) => e.preventDefault()} onClick={() => void send(title)}>{t('내 제목으로 덮어쓰기', 'Overwrite with mine')}</Button>
        </span>
      </div>
      : <div className="td-line muted">{fail ? <span className="error-text" role="alert">{fail.text}</span> : <span>{busy ? t('저장하는 중…', 'Saving…') : t('Enter 저장 · Esc 취소', 'Enter to save · Esc to cancel')}</span>}</div>}
  </>
}
