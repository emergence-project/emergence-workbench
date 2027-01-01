import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { t } from './i18n'
import { store } from './store'
import { cx } from './parts/cx'
import { IconButton } from './parts/Button'
import { PopButton } from './parts/PopButton'
import type { GalleryPicture } from './PictureGallery'

/**
 * 크게 본 시안 고르기 (1/1 피드백 "제목과 목록 방식으로"): 시안마다 탭이 늘던 것을 지금 시안의 제목 하나와 목록으로 바꿨다.
 * 제목을 누르면 목록이 펼쳐지고, 「왼쪽에 고정」하면 그림 왼쪽에 계속 보인다(PictureGallery.tsx). 이름이 같은 앞의 시안(pick.old)은 「앞 판」으로 접는다
 */
const PIN_KEY = 'rw-gallery-list-pinned'

export function usePinnedList(): [boolean, (v: boolean) => void] {
  const [pinned, setPinned] = useState(() => store.get(PIN_KEY, false))
  return [pinned, (v) => { setPinned(v); store.set(PIN_KEY, v) }]
}

const titleOf = (p: GalleryPicture) => p.pick?.title ?? p.tab ?? p.label

/** 지금 그림과 함께 넘기는 그림들의 자리: 새 시안을 볼 때는 앞 판을 건너뛰고, 앞 판을 볼 때는 앞 판끼리 넘긴다 */
export function ringOf(pictures: GalleryPicture[], at: number): number[] {
  const old = !!pictures[at]?.pick?.old
  return pictures.flatMap((x, k) => (!!x.pick?.old === old ? [k] : []))
}

interface Props { /** 글의 목록이면 그 이름 (PictureGallery의 texts). 줄에 그림을 두지 않는다 */ texts?: string; pictures: GalleryPicture[]; at: number; onPick(k: number): void; pinned: boolean; /** 없으면 고정할 자리가 없는 좁은 창 */ onPin?(v: boolean): void }

export function PickList({ texts, pictures, at, onPick, pinned, onPin }: Props) {
  const [open, setOpen] = useState(false)
  const rows = pictures.map((p, k) => ({ p, k })), old = rows.filter((r) => r.p.pick?.old)
  // 앞 판을 보는 동안은 접어도 지금 줄이 보이게 편다
  const unfolded = open || !!pictures[at]?.pick?.old
  const pinTip = pinned ? t('고정 풀기', 'Unpin') : t('왼쪽에 고정', 'Pin to the left')
  const row = ({ p, k }: (typeof rows)[number]) => (
    <button key={p.src} type="button" className={cx('gp-row', k === at && 'on')} aria-current={k === at || undefined} title={titleOf(p)} onClick={() => onPick(k)}>
      {!texts && <img src={p.src} alt="" />}
      <span className="gp-text">
        <span className="gp-title">{titleOf(p)}</span>
        {p.pick && <span className="muted gp-sub">{[p.pick.file !== p.pick.title && p.pick.file, p.pick.at, p.pick.note].filter(Boolean).join(' · ')}</span>}
      </span>
    </button>
  )
  return (
    <div className={cx('gp-list', pinned && 'pinned')} data-ui="시안 목록">
      <div className="gp-head">
        <span className="muted">{texts ?? t('그림과 시안', 'Pictures and mockups')}</span>
        {onPin && <IconButton type="button" sm on={pinned} data-ui="시안 목록 고정" aria-pressed={pinned} data-tip={pinTip} aria-label={pinTip} onClick={() => onPin(!pinned)}>{Icon.pin}</IconButton>}
      </div>
      {rows.filter((r) => !r.p.pick?.old).map(row)}
      {old.length > 0 && <button type="button" className={cx('gp-old', unfolded && 'open')} data-ui="앞 판 시안" aria-expanded={unfolded} onClick={() => setOpen(!unfolded)}>{t('앞 판', 'Earlier versions')}<span className="muted">{old.length}</span>{Icon.caret}</button>}
      {unfolded && old.map(row)}
    </div>
  )
}

/** 위 줄: 지금 시안의 제목과 몇 번째인지. 목록을 고정했으면 글만, 아니면 누르면 목록이 펼쳐진다 */
export function PickTitle({ steps, ...props }: Props & { /** 이름 옆의 넘기기 단추 */ steps?: ReactNode }) {
  const { texts, pictures, at, onPick, pinned, onPin } = props
  const ring = ringOf(pictures, at), p = pictures[at]
  if (!p) return null
  const name = <><b className="pop-chip-t">{titleOf(p)}</b><span className="muted">{p.pick?.old && `${t('앞 판', 'Earlier')} `}{ring.indexOf(at) + 1}/{ring.length}</span></>
  return (
    <span className="gallery-pick" data-fit="name">
      {pinned ? <span className="gallery-label" title={titleOf(p)}>{name}</span> : (
        <PopButton ui="크게 보기 고르기" tip={texts ?? t('볼 시안 고르기', 'Pick a mockup')} chip down start wide label={name}>
          {(close) => <PickList {...props} onPick={(k) => { close(); onPick(k) }} onPin={onPin && ((v) => { close(); onPin(v) })} />}
        </PopButton>
      )}
      {steps}
    </span>
  )
}
