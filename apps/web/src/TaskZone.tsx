import { useEffect, useRef, type ReactNode } from 'react'
import type { EditSuggestion } from './api'
import { ConceptEditor } from './ConceptEditor'
import { useConceptRender } from './conceptRender'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { RecordContext } from './RecordContext'
import { SuggestionCard } from './SuggestionReview'
import type { Zone } from './taskDocData'

/**
 * 작업의 글 고치기 (명세 156 PR 5): 1–5절과 주장의 문장을 읽던 자리에서 노트와 같은 편집기로 고친다. 수식과 굵은 글씨는 커서가 들어간 줄만 원문이다.
 * ⌘S · ⌘↵로 저장하고, 고치지 않았으면 Esc로 닫는다. 저장하는 사이 바뀌었으면 지금 글을 보이고, 덮어쓸지는 사용자가 고른다.
 * always: 늘 열려 있는 칸 (5절). 칸을 떠날 때 저장한다
 */
export function ZoneEditor({ rid, zone, label, hint, note, now, always = false, caret, approve, onSaved }: {
  rid: string; zone: Zone; label: string
  /** 빈 칸의 안내 */
  hint: string
  /** 단추 줄의 한 줄 안내 */
  note?: ReactNode
  /** 지금 파일의 글 */
  now: string
  always?: boolean
  /** 커서를 글의 끝에 둔다 (주장의 문장) */
  caret?: 'end'
  /** 「저장하고 승인」을 둔다 (1절) */
  approve?: boolean
  onSaved(approved: boolean): void
}) {
  const options = useConceptRender(rid), box = useRef<HTMLDivElement>(null), replace = useRef<((body: string) => void) | null>(null)
  const conflict = !!zone.fail?.conflict
  const save = async (approved = false) => { if (await zone.save({ over: conflict, approve: approved })) onSaved(approved) }
  // 늘 열린 칸: 적던 글이 없을 때 밖에서 바뀐 글을 넣는다
  useEffect(() => { if (always && !zone.dirty && !zone.busy) replace.current?.(now) }, [always, now, zone.dirty, zone.busy])
  const leave = (e: React.FocusEvent) => { if (always && zone.dirty && !zone.fail && !(e.relatedTarget instanceof Node && box.current?.contains(e.relatedTarget))) void save() }
  return (
    <div ref={box} className={always ? 'td-zone is-box' : 'td-zone ns-edit'} data-ui="작업 글 편집" onBlur={leave} onClick={(e) => e.stopPropagation()}
      // ⌘↵는 편집기의 줄 넣기보다 먼저 받는다. 부딪혔으면 단추로만 덮어쓴다
      onKeyDownCapture={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); if (!conflict) void save() } }}>
      <RecordContext.Provider value={null}>
        <ConceptEditor initial={zone.text} options={options} notePreview rid={rid} editView="live" caret={always ? 'none' : caret} label={label} hint={hint} replace={replace}
          onChange={zone.write} onSave={() => { if (!conflict) void save() }} onCancel={(dirty) => { if (!dirty) zone.cancel() }} />
      </RecordContext.Provider>
      {zone.fail && <p className="error-text" role="alert">{zone.fail.text}</p>}
      {conflict && <Card data-ui="지금 글"><p className="muted">{t('지금 파일의 글', 'What the file says now')}</p>{now.trim() ? <ObsidianMarkdown text={now} /> : <p className="muted">{t('비어 있음', 'Empty')}</p>}</Card>}
      {(!always || zone.dirty) && <div className="ns-edit-acts" onMouseDown={(e) => e.preventDefault()}>
        {note && <span className="muted">{note}</span>}
        <span className="sp" />
        <Button sm disabled={zone.busy} data-tip={zone.dirty ? undefined : 'Esc'} onClick={zone.cancel}>{t('취소', 'Cancel')}</Button>
        <Button sm primary={!approve} disabled={zone.busy} data-tip={conflict ? undefined : '⌘↵'} onClick={() => void save()}>{conflict ? t('내 글로 덮어쓰기', 'Overwrite with mine') : t('저장', 'Save')}</Button>
        {approve && !conflict && <Button sm primary disabled={zone.busy} data-ui="저장하고 승인" onClick={() => void save(true)}>{t('저장하고 승인', 'Save and approve')}</Button>}
      </div>}
    </div>
  )
}

/** 절 머리의 「수정」. 고치는 동안에는 없다 */
export const ZoneEdit = ({ zone, name }: { zone: Zone; /** 어느 절인지 (읽어 주는 이름) */ name: string }) =>
  <TextButton muted type="button" data-ui="절 수정" aria-label={t(`수정 — ${name}`, `Edit: ${name}`)} onClick={() => zone.start()}>{t('수정', 'Edit')}</TextButton>

/** 그 절의 제안: 사용자가 쓴 문단을 에이전트의 보고가 바꾸려 한 것 (C13). 파일의 글은 그대로다 */
export function ZoneSuggestions({ rid, held, n }: { rid: string; held: readonly EditSuggestion[]; n: number }) {
  const options = useConceptRender(rid), mine = held.filter((s) => s.section?.startsWith(`${n}.`))
  if (!mine.length) return null
  return <div className="td-held" data-ui="절의 제안">
    <p className="muted">{t('내가 쓴 문단이라 에이전트가 바꾸지 않고 제안했습니다.', 'You wrote this text, so the agent suggested a change instead of making it.')}</p>
    {mine.map((s) => <SuggestionCard key={s.id} s={s} rid={rid} options={options} />)}
  </div>
}
