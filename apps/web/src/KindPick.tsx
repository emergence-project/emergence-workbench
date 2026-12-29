import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type KeyboardEvent } from 'react'
import type { ProjectKindBody, ProjectKindRow } from '@rw/core/contract/research'
import { PROJECT_KIND_NAME_MAX, PROJECT_KINDS_MAX } from '@rw/core/contract/research'
import { editProjectKinds, projectKinds } from './api'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'
import { Popover } from './parts/Popover'
import { builtInKind, kindRowName } from './projectProfile'
import { qk } from './queries'

/** 유형 목록 (명세 171): 모든 프로젝트가 함께 쓴다 */
export const useKinds = (): ProjectKindRow[] | undefined => useQuery({ queryKey: qk.projectKinds, queryFn: projectKinds, staleTime: 60_000 }).data?.kinds

/**
 * 유형 고르기 (명세 171): 누르면 목록이 열리고, 그 자리에서 이름을 고치고 새 유형을 더한다.
 * 프로젝트가 쓰는 유형과 처음부터 있는 둘은 지우지 않는다. value = 유형의 id (처음 둘은 research · work, 더한 것은 그 이름)
 */
export function KindPick({ value, name, disabled, onChange }: { value: string; /** 목록을 읽기 전에 보일 이름 */ name?: string; disabled?: boolean; onChange(id: string): void }) {
  const client = useQueryClient()
  const kinds = useKinds()
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<{ id: string; text: string }>()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const box = useRef<HTMLSpanElement>(null), button = useRef<HTMLButtonElement>(null)
  const close = () => { setOpen(false); setEdit(undefined); setText(''); setError('') }
  const now = kinds?.find((k) => k.id === value)
  const label = now ? kindRowName(now) : name ?? value
  const send = async (body: ProjectKindBody): Promise<boolean> => {
    setError('')
    try {
      client.setQueryData(qk.projectKinds, await editProjectKinds(body))
      // 이름을 고치면 홈 · 레일의 이름표도 바뀐다
      if (body.op === 'rename') void client.invalidateQueries({ queryKey: qk.researches })
      return true
    } catch (e) { setError((e as Error).message); return false }
  }
  const pick = (id: string) => { onChange(id); close(); button.current?.focus() }
  const add = async () => { const v = text.trim(); if (!v) return; if (kinds?.some((k) => kindRowName(k) === v)) return pick(kinds.find((k) => kindRowName(k) === v)!.id); if (await send({ op: 'add', name: v })) pick(v) }
  const rename = async () => {
    if (!edit) return
    const v = edit.text.trim(), was = edit.id
    if (!v || !await send({ op: 'rename', id: was, name: v })) return
    // 더한 유형의 id는 그 이름이라 함께 바뀐다
    if (was === value && !builtInKind(was)) onChange(v)
    setEdit(undefined)
  }
  const keys = (e: KeyboardEvent, run: () => Promise<void>, back?: () => void) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (back) back(); else { close(); button.current?.focus() } }
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void run() }
  }
  return (
    <span className="kp" ref={box}>
      <button ref={button} type="button" className={`pop-chip kp-chip${open ? ' on' : ''}`} disabled={disabled} data-ui="유형 고르기" aria-haspopup="listbox" aria-expanded={open} aria-label={t(`유형: ${label}`, `Type: ${label}`)} onClick={() => (open ? close() : setOpen(true))}>
        <span className="pop-chip-t">{label}</span><span className="pop-chip-caret" aria-hidden>{Icon.caret}</span>
      </button>
      {open && <Popover anchor={box} align="start" follow escape={!edit} onClose={close} className="kp-menu" data-ui="유형 목록">
        <div className="kp-list">
          {(kinds ?? []).map((k) => {
            const n = kindRowName(k)
            if (edit?.id === k.id) return (
              <div key={k.id} className="kp-row">
                <input className="net-pick-input" autoFocus maxLength={PROJECT_KIND_NAME_MAX} value={edit.text} aria-label={t('유형 이름 수정', 'Rename the type')} onChange={(e) => setEdit({ id: k.id, text: e.target.value })} onKeyDown={(e) => keys(e, rename, () => setEdit(undefined))} />
                <IconButton type="button" sm aria-label={t('이름 저장', 'Save the name')} title={t('저장', 'Save')} disabled={!edit.text.trim()} onClick={() => void rename()}>{Icon.check}</IconButton>
              </div>
            )
            const keep = builtInKind(k.id) ? t('처음부터 있는 유형은 삭제할 수 없습니다', 'A built-in type cannot be deleted') : k.used ? t('프로젝트가 쓰는 유형은 삭제할 수 없습니다', 'A type in use cannot be deleted') : undefined
            return (
              <div key={k.id} className={`kp-row${k.id === value ? ' on' : ''}`} data-ui="유형 줄" data-ui-item={n}>
                <button type="button" className="kp-pick" aria-pressed={k.id === value} onClick={() => pick(k.id)}><span>{n}</span><span className="muted">{k.used ? t(`프로젝트 ${k.used}개`, plural(k.used, 'project')) : t('프로젝트 없음', 'No projects')}</span></button>
                <IconButton type="button" sm aria-label={t(`${n} 이름 수정`, `Rename ${n}`)} title={t('이름 수정', 'Rename')} onClick={() => { setError(''); setEdit({ id: k.id, text: n }) }}>{Icon.pencil}</IconButton>
                <IconButton type="button" sm disabled={!!keep || k.id === value} aria-label={t(`${n} 삭제`, `Delete ${n}`)} title={keep ?? (k.id === value ? t('지금 고른 유형입니다', 'This type is selected') : t('삭제', 'Delete'))} onClick={() => void send({ op: 'remove', id: k.id })}>{Icon.trash}</IconButton>
              </div>
            )
          })}
        </div>
        {(kinds?.length ?? 0) < PROJECT_KINDS_MAX && <div className="kp-row kp-add">
          <input className="net-pick-input" maxLength={PROJECT_KIND_NAME_MAX} value={text} placeholder={t('새 유형 이름', 'New type name')} aria-label={t('새 유형 이름', 'New type name')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => keys(e, add)} />
          <IconButton type="button" sm data-ui="유형 추가" aria-label={t('유형 추가', 'Add type')} title={t('추가', 'Add')} disabled={!text.trim()} onClick={() => void add()}>{Icon.plus}</IconButton>
        </div>}
        {error && <p className="error-text kp-err" role="alert">{error}</p>}
      </Popover>}
    </span>
  )
}
