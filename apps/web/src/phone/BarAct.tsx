import { useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton } from '../parts/Button'
import { usePhone } from '../phoneLayout'
import { PhoneLine } from './lines'
import { BarShown, useBarSlot, useScreenBar } from './screen'
import { afterSheet } from '../phoneBack'
import { Sheet } from './Sheet'

/** 폰 머리줄의 이름과 ⋯ 사이: 그 화면에서 가장 자주 쓰는 일 하나만 (2027-01-02 사용자 승인 시안 phone-first-top). 나머지는 useScreenBar의 ⋯ 줄로 */
export function BarAct({ children }: { children: ReactNode }) {
  const at = useBarSlot(), shown = useContext(BarShown)
  return at && shown ? createPortal(children, at) : null
}

export interface OpenTab { key: string; name: string; icon?: ReactNode; on: boolean; open(): void; close(): void }

/** 폰에는 탭 줄이 없다 (2027-01-02 사용자 승인): 열어 둔 탭은 ⋯의 「열린 탭」에서 고르고 닫는다 */
export function OpenTabs({ tabs }: { tabs: readonly OpenTab[] }) {
  const [open, setOpen] = useState(false), phone = usePhone()
  useScreenBar(phone && tabs.length ? { items: [{ label: t(`열린 탭 ${tabs.length}`, `Open tabs ${tabs.length}`), ui: '열린 탭', lead: Icon.layers, onClick: () => setOpen(true) }] } : null)
  if (!phone || !open || !tabs.length) return null
  return (
    <Sheet head={t('열린 탭', 'Open tabs')} ui="열린 탭 시트" onClose={() => setOpen(false)}>
      <div className="ph-menu">
        {tabs.map((x) => <div key={x.key} className="ph-tab-row">
          <PhoneLine plain ui="열린 탭 줄" item={x.name} icon={x.icon} title={x.name} end={x.on ? Icon.check : undefined} pale onClick={() => { setOpen(false); afterSheet(x.open) }} />
          <IconButton aria-label={t(`탭 닫기: ${x.name}`, `Close tab: ${x.name}`)} onClick={x.close}>{Icon.x}</IconButton>
        </div>)}
      </div>
    </Sheet>
  )
}
