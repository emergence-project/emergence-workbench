// 오른쪽 레일의 단추 (12/27 사용자 승인 시안 right-rail-v3): 모든 화면의 레일이 이 부품 하나로 그린다 (RightRail.tsx, 대화는 chatRail.tsx).
import type { ReactNode } from 'react'
import { t } from './i18n'

/** 단추 하나 = 오른쪽 사이드바의 칸 하나. ui는 피드백 부위 이름, tip은 가리킬 때의 설명 */
export interface RailItem {
  key: string; ui?: string; icon: ReactNode; tip: string; label: string; on: boolean; onClick(): void
  /** 주황 수와 그 읽는 이름 (0이면 없다) */
  count?: number; countLabel?: string
}

const button = ({ key, ui, icon, tip, label, on, onClick, count = 0, countLabel }: RailItem) => (
  <button key={key} className={`rail-btn tip-left${on ? ' on' : ''}`} data-mode={key} data-ui={ui} aria-pressed={on} data-tip={tip} aria-label={label} onClick={onClick}>
    {icon}{count > 0 && <span className="rail-count" aria-label={countLabel}>{count}</span>}
  </button>
)

/**
 * 구분선의 기준: 위(common)는 모든 화면에 늘 있는 단추(에이전트 · 정보), 아래(own)는 지금 연 것에 따라 달라지는 단추.
 * 켠 확장의 단추(exts)는 앱 단추 아래에 구분선을 하나 더 두고 놓는다(12/22 사용자 결정). 둘 단추가 없는 구분선은 그리지 않는다.
 * end는 레일 맨 아래(「배치 고치기」)
 */
export function RailButtons({ common, own = [], exts = [], end }: { common: RailItem[]; own?: RailItem[]; exts?: RailItem[]; end?: ReactNode }) {
  return <>
    {common.map(button)}
    {own.length > 0 && <span className="rail-hr" />}
    {own.map(button)}
    {exts.length > 0 && <span className="rail-hr" data-ui="확장 버튼 구분선" />}
    {exts.map(button)}
    {end && <span className="rail-r-end">{end}</span>}
  </>
}

/** 어느 화면에서나 같은 두 단추의 이름 */
export const RAIL_AGENT = t('에이전트 대화', 'Agent chat')
export const RAIL_INFO = t('정보', 'Info')
