import type { CSSProperties, ReactNode } from 'react'
import { LIBRARY_RID } from '@rw/core'
import type { DocMoveTo } from './api'
import { initials, projectColor } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'

/**
 * 옮기는 창의 틀 (12/28 안 B, 12/29에 부품 하나로): 맨 위 「지금 → 옮긴 뒤」, 왼쪽 받는 곳, 오른쪽 바뀌는 것, 아래 버튼.
 * 노트 하나(MoveNote.tsx) · 노트 여럿(MoveNotes.tsx) · 주제(MoveTopic.tsx)가 같은 틀을 쓴다. 옮기는 창을 새로 그리지 않고 여기에 채운다.
 */

export interface MoveRow { key: string; to: DocMoveTo; title: string; depth: number; meta: string; /** 프로젝트 줄 */ project?: boolean }

/** 옮길 곳 줄의 들여쓰기 (move-note.css) */
const depthStyle = (depth: number) => ({ '--mv-depth': depth } as CSSProperties)
export const Tile = ({ rid, title, study }: { rid: string; title: string; /** 공부 (명세 175) */ study?: boolean }) => (study ? <span className="sr-icon" aria-hidden>{Icon.study}</span> : rid === LIBRARY_RID ? <span className="sr-icon" aria-hidden>{Icon.library}</span>
  : <span className="mv-tile" style={{ '--pc': projectColor(rid) } as CSSProperties} aria-hidden>{initials(title)}</span>)

/** 받는 곳 한 줄. here = 지금 자리 */
export function PlaceRow({ r, here, on, disabled, onPick }: { r: MoveRow; here?: boolean; on: boolean; disabled?: boolean; onPick(to: DocMoveTo): void }) {
  return (
    <button type="button" className={cx('sr-row', on && 'on')} style={depthStyle(r.depth)} aria-pressed={on} disabled={disabled} title={r.title} data-ui="옮길 곳" data-ui-item={r.key} onClick={() => onPick(r.to)}>
      {r.project ? <Tile rid={r.to.rid} title={r.title} /> : r.to.rid === LIBRARY_RID && r.depth === 0 ? <Tile rid={LIBRARY_RID} title="" study={!!r.to.study} /> : r.to.task ? <span className="sr-icon" aria-hidden>{Icon.task}</span> : null}
      <span className="sr-title">{r.title}</span>
      <span className="sr-kind">{on ? <span className="sr-icon" aria-hidden>{Icon.check}</span> : here ? t('지금 자리', 'Now here') : r.meta}</span>
    </button>)
}

/** 맨 위의 한쪽. place가 없으면 아직 고르지 않았다 */
export interface MoveStop { rid: string; study?: boolean; space: string; place: string; what: ReactNode }
export function Route({ loading, now, after }: { loading: boolean; now: MoveStop | null; after: MoveStop | null }) {
  const stop = (label: string, at: MoveStop | null) => (
    <div className={cx('mv-stop', !at && 'unset')}>
      <span className="mv-stop-l">{label}</span>
      {at ? <><span className="mv-stop-p"><Tile rid={at.rid} title={at.space} study={at.study} /><b title={at.place}>{at.place}</b></span>{at.what}</>
        : <span className="muted">{loading ? t('읽는 중…', 'Loading…') : t('아래에서 옮길 곳을 고르세요', 'Pick a place below')}</span>}
    </div>)
  return <div className="mv-route" data-ui="지금과 옮긴 뒤">{stop(t('지금', 'Now'), now)}<span className="mv-arrow" aria-hidden>{Icon.goto}</span>{stop(t('옮긴 뒤', 'After the move'), after)}</div>
}

export function MoveFrame({ title, ui, onClose, hint, buttons, route, find, onFind, placeholder, loading, groups, side, error, children }: {
  title: string; ui: string; onClose(): void
  /** 아래 왼쪽의 한 줄. 없으면 되돌리는 법 */
  hint?: string
  buttons: ReactNode; route: ReactNode
  find: string; onFind(q: string): void; placeholder: string
  loading: boolean
  /** 받는 곳의 묶음. 빈 묶음은 보이지 않는다. more = 줄 아래의 한 줄 */
  groups: { name: string; rows: ReactNode[]; more?: string }[]
  /** 오른쪽 칸의 제목과 부위 이름. 없으면 「옮기면 바뀌는 것」 */
  side?: { title: string; ui: string }
  error: string | null
  children: ReactNode
}) {
  const shown = groups.filter((g) => g.rows.length > 0)
  return (
    <Dialog title={title} ui={ui} className="mv-dialog" onClose={onClose}
      footer={<><span className="muted mv-undo" role="status">{hint ?? t('옮긴 뒤 알림에서 되돌릴 수 있습니다', 'You can undo it from the notice after moving')}</span>{buttons}</>}>
      {route}
      <div className="mv-two">
        <div className="mv-left">
          <div className="mv-h">{t('옮길 곳 고르기', 'Pick a place')}</div>
          <FindBox slash={false} value={find} onChange={(e) => onFind(e.target.value)} placeholder={placeholder} aria-label={t('옮길 곳 찾기', 'Find where to move')} data-ui="옮길 곳 찾기" />
          <div className="mv-list" data-ui="옮길 곳 목록">
            {loading && !error && <p className="muted mv-wait">{t('읽는 중…', 'Loading…')}</p>}
            {shown.map((g) => <div key={g.name}><div className="sr-head">{g.name}</div>{g.rows}{g.more && <p className="muted mv-wait">{g.more}</p>}</div>)}
            {!loading && !shown.length && <p className="muted mv-wait">{find.trim() ? t('맞는 곳이 없습니다', 'No match') : t('옮길 곳이 없습니다. 왼쪽 목차의 ＋에서 주제를 먼저 만드세요', 'Nowhere to move yet. Create a topic with ＋ in the contents on the left')}</p>}
          </div>
        </div>
        <div className="mv-right" data-ui={side?.ui ?? '옮기면 바뀌는 것'} aria-live="polite">
          <div className="mv-h">{side?.title ?? t('옮기면 바뀌는 것', 'What changes')}</div>
          {error && <p className="mv-refuse" role="alert">{error}</p>}
          {children}
        </div>
      </div>
    </Dialog>
  )
}
