import { MoreMenu } from './parts/MoreMenu'
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { TitleText } from './parts/cardParts'
import { relativeTime } from './format'
import { Icon } from './icons'
import { t } from './i18n'
import { Segmented } from './parts/Segmented'
import { Button, IconButton, TextButton } from './parts/Button'
import { usePhoneBack } from './phoneBack'
import { usePhone } from './phoneLayout'
import { BarAct } from './phone/BarAct'
import { BarShown, useScreenBar } from './phone/screen'

/**
 * 노트 머리줄 (10/5 시안 "노트 도구 줄"): 연구노트 · 계산 노트 · 보조 노트가 같은 줄을 쓴다.
 * - 읽을 때: 왼쪽 노트 상태, 오른쪽 저장 상태 · 고치기(연필) · 컴파일 ▶ · ⋯ (기록과 이력은 오른쪽 레일 · 정보 머리줄이 연다, 11/28)
 * - 고칠 때: 왼쪽 제목 · 상태, 가운데 보기 전환(Markdown 노트), 오른쪽 저장 상태 · "편집 완료"
 * ⋯에는 컴파일에 딸린 설정과 드문 일(서식 고르기 · PDF 보기 · 내보내기 · 파일 다시 읽기 · Finder에서 보기 · 지우기)을 둔다.
 */
export type ToolbarSave = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error'
export type EditView = 'source' | 'split' | 'live'
export interface ToolbarItem { label: string; onClick(): void; disabled?: boolean; danger?: boolean; tip?: string; ui?: string }

const SAVE_LABEL: Record<ToolbarSave, string> = { saved: t('저장됨', 'Saved'), dirty: t('고치는 중…', 'Editing…'), saving: t('저장 중…', 'Saving…'), conflict: t('저장 멈춤', 'Save paused'), error: t('저장 실패', 'Save failed') }
export const EDIT_VIEWS: { id: EditView; label: string; tip: string }[] = [
  { id: 'source', label: t('원문', 'Source'), tip: t('원문만 봅니다', 'Show the source only') },
  { id: 'split', label: t('원문 | 미리보기', 'Source | Preview'), tip: t('왼쪽 원문, 오른쪽 미리보기', 'Source on the left, preview on the right') },
  { id: 'live', label: t('바로 보기', 'Live'), tip: t('커서가 있는 줄만 원문으로 보이고 나머지는 미리보기', 'Only the cursor line shows as source; the rest is preview') },
]

/** 고칠 때의 보기 고르기 (노트 머리줄과 앱 문서의 편집기가 함께 쓴다) */
export function EditViewPick({ view, onView }: { view: EditView; onView(v: EditView): void }) {
  return <Segmented small className="nt-view" role="radiogroup" aria-label={t('보기', 'View')} data-ui="편집 보기">
    {EDIT_VIEWS.map((v) => <button key={v.id} className={view === v.id ? 'on' : ''} role="radio" aria-checked={view === v.id} title={v.tip} onClick={() => onView(v.id)}>{v.label}</button>)}
  </Segmented>
}

/** "저장됨 · 3분 전". 30초마다 다시 그린다 */
function useSaveLabel(save: ToolbarSave, at?: number | null) {
  const [, tick] = useState(0)
  useEffect(() => { const h = window.setInterval(() => tick((x) => x + 1), 30_000); return () => window.clearInterval(h) }, [])
  return SAVE_LABEL[save] + (save === 'saved' && at ? ` · ${relativeTime(at)}` : '')
}

/** 노트 머리줄에 넘기는 것. 노트 화면 틀(NoteScreen)도 이 모양으로 받는다 */
export interface NoteToolbarProps {
  /** 피드백 부위 이름 (두 노트 모두 기본값 「노트 도구 줄」, 명세 70 ④) */
  ui?: string
  /** 고치는 중 본문에서 올라온 제목 입력칸 */
  title?: ReactNode
  /** 왼쪽 첫 자리의 노트 상태 (색 점과 이름, 있는 경우 상태 메뉴도 함께) */
  status?: ReactNode
  save: ToolbarSave
  savedAt?: number | null
  /** 충돌 · 실패를 해결하는 기존 행동. 좁은 칸에서도 숨기지 않는다 */
  saveAction?: ReactNode
  saveUi?: string
  /** PDF가 이전 결과일 때 짧은 알림 (C3, "PDF는 이전 결과") */
  pdfNote?: string | null
  editing: boolean
  /** 고칠 때의 보기 (Markdown 노트만) */
  view?: EditView
  onView?(v: EditView): void
  /** 연필. 없으면 보이지 않는다 */
  onEdit?(): void
  editDisabled?: boolean
  onDone?(): void
  doneDisabled?: boolean
  onCompile?(): void
  /** ⌘↵로도 컴파일한다(LaTeX 편집기만). 툴팁에 단축키를 적는다 */
  compileKey?: boolean
  compiling?: boolean
  compileDisabled?: boolean
  compileTip?: string
  compileUi?: string
  menu: (ToolbarItem | null | false | undefined)[]
  /** ⋯ 옆에 붙여 둘 상자의 자리 (컴파일 서식 · 내보내기 상자가 여기서 열린다) */
  anchors?: ReactNode
  /** 오른쪽 기호들 앞에 둘 것 (예: 할 일 칸 여닫기) */
  extra?: ReactNode
}

export function NoteToolbar({ ui = '노트 도구 줄', title, status, save, savedAt, saveAction, saveUi, pdfNote, editing, view, onView, onEdit, editDisabled, onDone, doneDisabled, onCompile, compiling, compileDisabled, compileTip, compileKey, compileUi = '컴파일 버튼', menu, anchors, extra }: NoteToolbarProps) {
  const saveLabel = useSaveLabel(save, savedAt)
  const hasView = editing && view && onView
  const items = menu.filter((x): x is ToolbarItem => !!x)
  const phone = usePhone()
  useScreenBar(phone ? { items } : null)
  // 폰에서는 Markdown 노트만 고친다 (2027-01-02 사용자 승인 시안 phone-note-edit): 「수정」 · 저장 상태 · 「완료」가 머리줄에 서고, 고치는 동안 이 줄은 접힌다.
  // 뒤로 가기는 먼저 저장하고 읽기로 돌아간다. 저장하지 못한 때에는 붙잡지 않고 화면을 떠난다: 적은 글은 초안으로 남는다
  const onPhone = phone && !!view && !!onView, writing = onPhone && editing, shown = useContext(BarShown)
  usePhoneBack(() => onDone?.(), { on: writing && shown && save !== 'conflict' && save !== 'error' })
  return (
    <div className={`note-toolbar${writing ? ' is-writing' : ''}`} data-ui={ui}>
      {onPhone && <BarAct>{editing
        ? <><span className={`save-state ${save}`} data-ui="저장 상태" role="status">{SAVE_LABEL[save]}</span>{save === 'error' ? saveAction : <TextButton data-ui="다 고침" disabled={doneDisabled} onClick={onDone}>{t('완료', 'Done')}</TextButton>}</>
        : onEdit && <TextButton data-ui="고치기" disabled={editDisabled} onClick={onEdit}>{t('수정', 'Edit')}</TextButton>}</BarAct>}
      <div className={`nt-row${hasView && !phone ? ' bar3 nt-with-view' : ''}`}>
        {!writing && <div className="nt-left">{editing && title}{status}</div>}
        {hasView && !phone && <EditViewPick view={view} onView={onView} />}
        <div className="nt-right">
          <span className="nt-state" data-ui={saveUi}>
            <span className={`save-state ${save}`} data-ui="저장 상태" title={saveLabel} role="status">
              {SAVE_LABEL[save]}{save === 'saved' && savedAt ? <span className="nt-save-time">{saveLabel.slice(SAVE_LABEL[save].length)}</span> : null}
            </span>
            {saveAction}
            {!editing && pdfNote && <span className={`nt-pdf${pdfNote.includes(t('실패', 'failed')) ? ' bad' : ''}`} role="status" data-ui="PDF 이전 결과">{pdfNote}</span>}
          </span>
          <div className="nt-actions">
              {extra}
              {onPhone ? null : editing ? <IconButton on data-ui="다 고침" data-tip={t('보기로 (Esc)', 'View (Esc)')} aria-label={t('보기로', 'View')} disabled={doneDisabled} onClick={onDone}>{Icon.eye}</IconButton>
                : onEdit && <IconButton data-ui="고치기" data-tip={`${t('수정', 'Edit')} · ${saveLabel}`} aria-label={t('수정', 'Edit')} disabled={editDisabled} onClick={onEdit}>{Icon.pencil}</IconButton>}
              {onCompile && <Button primary className="btn-icon nt-play" data-ui={compileUi} disabled={compileDisabled || compiling} aria-label={compileTip ?? t('컴파일', 'Compile')} title={t(`${compileTip ?? '컴파일'} — 컴파일하고 PDF를 엽니다${compileKey ? ' (⌘↵)' : ''}`, `${compileTip ?? 'Compile'}: compile and open the PDF${compileKey ? ' (⌘↵)' : ''}`)} onClick={onCompile}>{compiling ? '…' : Icon.play}</Button>}
              <span className="nt-more">
                {/* 폰은 노트의 일을 머리줄의 ⋯ 시트에 모은다 (phone/PhoneBar.tsx) */}
                {!phone && <MoreMenu items={items} />}
                {anchors}
              </span>
          </div>
        </div>
      </div>
    </div>
  )
}

/** 도구 줄로 옮겨도 이름을 저장하는 경로는 호출하는 화면에 그대로 둔다. Enter와 Esc는 눈(「보기로」)과 같다 */
export function NoteTitleInput({ title, draft, onDraft, onDone }: { title: string; draft?: string; onDraft(v: string): void; onDone?(): void }) {
  return <input className="note-title-input" data-ui="노트 이름" aria-label={t('노트 이름', 'Note name')} title={draft ?? title} value={draft ?? title} size={Math.max(1, (draft ?? title).length)} maxLength={120} onChange={(e) => onDraft(e.target.value)}
    onKeyDown={onDone && ((e) => { if ((e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent.isComposing) { e.preventDefault(); onDone() } })} />
}

/** 읽는 본문의 큰 제목. 고치는 중 제목은 도구 줄에 둔다. */
export function NoteHead({ title, editing, draft, onDraft, children }: {
  title: string; editing: boolean; draft?: string; onDraft?(v: string): void; children?: ReactNode
}) {
  return (
    <div className="note-head" data-ui="노트 머리">
      {editing && onDraft
        ? <NoteTitleInput title={title} draft={draft} onDraft={onDraft} />
        : <h1 className="note-title"><TitleText text={title} /></h1>}
      {children}
    </div>
  )
}
