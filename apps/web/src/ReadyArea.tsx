import { useState } from 'react'
import { t } from './i18n'
import { MemoText } from './memo'
import { ListArea } from './parts/ListArea'
import { RepoPathContext } from './repoPaths'

/**
 * 저장된 글을 고치는 칸 (12/23 피드백 「맡길 내용을 보고 고쳐서」): 고치지 않을 때는 목록 · 코드 · 링크를 그려 보이고, 누르면 그 자리에서 고친다.
 * 비어 있으면 바로 적는 칸이다
 */
export function ReadyArea({ value, onText, label, rid, rows = 2, placeholder }: { value: string; onText(v: string): void; label: string; rid: string; rows?: number; placeholder?: string }) {
  const [editing, setEditing] = useState(false)
  if (editing || !value.trim()) return (
    <ListArea grow rows={rows} rid={rid} value={value} aria-label={label} placeholder={placeholder} onText={onText} onFocus={() => setEditing(true)}
      // 다른 앱으로 옮겨 간 것은(초점 자리가 그대로) 떠난 것이 아니다
      onBlur={(e) => { if (document.activeElement !== e.currentTarget) setEditing(false) }}
      // 눌러서 연 칸은 글 끝에서 이어 적는다
      ref={(el) => { if (el && editing && document.activeElement !== el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }} />
  )
  return (
    <div className="rf-ready" data-ui="그려 보인 칸" role="button" tabIndex={0} aria-label={t(`${label} 수정`, `Edit ${label}`)}
      onClick={(e) => { if (!(e.target instanceof Element && e.target.closest('a, button')) &&!getSelection()?.toString()) setEditing(true) }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setEditing(true) } }}>
      <RepoPathContext.Provider value={{ rid }}><MemoText text={value} /></RepoPathContext.Provider>
    </div>
  )
}
