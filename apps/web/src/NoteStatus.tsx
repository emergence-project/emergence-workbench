import { BLOCK_STATUSES, type BlockStatus } from '@rw/core'
import { Popover } from './parts/Popover'
import { useRef, useState } from 'react'
import type { NoteState } from './api'
import { statusLabel } from './format'
import { Icon } from './icons'
import { StatusDot } from './parts/StatusDot'
import { t } from './i18n'

/** 도구 줄의 네 상태를 연구노트·계산 노트 note.yaml의 기존 값으로 쓴다. */
export const NOTE_STATE: Record<BlockStatus, NoteState> = { 'in-progress': 'active', blocked: 'paused', stopped: 'stopped', solved: 'done' }

/** 노트 상태는 같은 색 점과 이름. 바꿀 수 있을 때만 넷 중에서 고르는 메뉴를 연다. */
export function NoteStatus({ status, onChange, title, disabled, face, off }: {
  status: BlockStatus
  onChange?(status: BlockStatus): void
  title?: string
  disabled?: boolean
  /** 단추에 보일 점과 이름이 고른 상태와 다를 때: 작업의 「판정 대기」처럼 앱이 계산한 이름 (TaskHead.tsx) */
  face?: { dot: BlockStatus; name: string }
  /** 지금 고를 수 없는 상태면 그 까닭 */
  off?(status: BlockStatus): string | undefined
}) {
  const [open, setOpen] = useState(false)
  const now = face?.name ?? statusLabel(status)
  const dot = <StatusDot s={face?.dot ?? status} name={now} label />
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="note-status" ref={box}>
      {onChange ? <button type="button" className="note-status-control" data-ui="상태 버튼"
        title={t(`상태 바꾸기 — 지금 ${now}${title ? ` · ${title}` : ''}`, `Change status (now ${now})${title ? ` · ${title}` : ''}`)} disabled={disabled}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {dot}<span className="ico note-status-chevron" aria-hidden>{Icon.forward}</span>
      </button> : <span className="note-status-control" title={title}>{dot}</span>}
      {open && onChange && <Popover anchor={box} onClose={() => setOpen(false)} align="start" className="note-status-menu" role="menu" data-ui="상태 메뉴" onMouseLeave={() => setOpen(false)}>
        {BLOCK_STATUSES.map((s) => <button key={s} type="button" role="menuitem" className={s === status ? 'on' : ''} disabled={!!off?.(s)} title={off?.(s)}
          onClick={() => { setOpen(false); onChange(s) }}><StatusDot s={s} label /></button>)}
      </Popover>}
    </div>
  )
}
