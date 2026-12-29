import { LIBRARY_RID } from '@rw/core'
import type { ReactNode } from 'react'
import { Icon } from './icons'
import { t } from './i18n'
import { useCurrentLayoutEditor } from './layoutEdit'
import { isExtMode, openRight, useRecordsTurn, useRightMode, useRightSlots, type RightMode } from './noteScreen'
import { usePluginRail } from './plugins'
import { RailButtons, RAIL_AGENT, RAIL_INFO, type RailItem } from './railButtons'
import { useReviewCount } from './reviewData'
import { setRightOpen } from './rightSide'
import { useReviewHere } from './suggestionView'

/** 위젯 배치를 고치는 상태를 켜고 끄는 단추의 이름 (12/5부터 쓰던 이름 그대로) */
const LAYOUT_LABEL = t('배치 고치기', 'Edit layout')
/** 구분선 아래: 지금 연 것에 따라 있거나 없는 단추의 차례. 링크 · 인용한 논문은 노트에만 (12/28 사용자 결정, 차례는 승인한 시안 rail-order) */
const OWN = ['records', 'review', 'links', 'cites', 'terminal'] as const

/** 지금 보이는 칸: 고른 갈래가 이 화면에 없으면 정보, 정보도 없으면 첫 칸. 터미널은 단추가 없는 화면에서도 코드 블록이 열 수 있어 아무 단추도 켜지 않는다 */
export function shownSlot(slots: RightMode[], chosen: RightMode): RightMode | null {
  if (slots.includes(chosen)) return chosen
  return chosen === 'terminal' ? null : slots.includes('info') ? 'info' : slots[0] ?? null
}

/**
 * 오른쪽 레일 (11/28 사용자 결정 「왼쪽은 어디, 오른쪽은 열린 것의 어느 면」): 버튼 하나가 오른쪽 사이드바의 칸 하나다.
 * 왼쪽 레일은 장소를 고르고 왼쪽 사이드바 · 가운데만 바꾼다. 오른쪽 레일은 오른쪽 사이드바만 바꾼다.
 * 구분선 위는 모든 화면에 늘 있는 에이전트 대화 · 정보, 아래는 지금 연 것에 따라 달라지는 기록 · 수정 검토(12/1) · 링크 · 인용한 논문(노트만, 12/28) · 터미널이다 (12/27 사용자 승인 시안 right-rail-v3, railButtons.tsx).
 * 켜진 칸을 다시 누르면 사이드바가 닫힌다. 이 화면에 없는 칸은 버튼이 없다(fallback은 사이드바가 닫혀 있을 때 화면 종류로 정한 칸).
 * 켜진 확장은 본체 아이콘 아래 구분선 밑에 버튼 하나씩을 둔다(12/22, .agents/design/design-system.md 6절 「확장의 자리」). 프로젝트 화면(rid)과 개념노트에 있다
 * 맨 아래의 「배치 고치기」는 사이드바가 아니라 가운데의 위젯 격자를 고치는 예외다(12/26 사용자 승인). 격자가 있는 첫 화면에서만 보인다
 */
export function RightRail({ rid, fallback, open }: { rid?: string | null; fallback: RightMode[]; open: boolean }) {
  const chosen = useRightMode()
  const known = useRightSlots() ?? fallback
  // 수정 검토 칸은 제안을 받는 문서가 열려 있을 때 기록 아래에 (사이드바가 닫혀 있어도 버튼과 수가 보인다)
  const reviewHere = useReviewHere()
  const core = reviewHere && known.includes('records') && !known.includes('review') ? [...known, 'review' as const] : known
  // 프로젝트 밖에서는 개념노트가 확장의 칸을 알린다: 그 칸은 라이브러리의 블록을 보인다
  const exts = usePluginRail(rid ?? (known.some(isExtMode) ? LIBRARY_RID : null))
  const slots: RightMode[] = ['agent', 'info', ...core.filter((m) => !isExtMode(m)), ...exts.map((x) => x.mode)]
  const turns = useRecordsTurn(), waiting = useReviewCount().count
  const shown = open ? shownSlot(slots, chosen) : null
  const layout = useCurrentLayoutEditor()
  const item = (key: RightMode, icon: ReactNode, label: string, more?: Partial<RailItem>): RailItem => {
    const on = shown === key
    return { key, icon, label, tip: label, on, onClick: () => (on ? setRightOpen(false) : openRight(key)), ...more }
  }
  const own: Record<(typeof OWN)[number], RailItem> = {
    links: item('links', Icon.link, t('링크', 'Links')),
    cites: item('cites', Icon.quote, t('인용한 논문', 'Cited papers')),
    records: item('records', Icon.comment, t('기록', 'Records'), { count: turns, countLabel: t(`내 차례 ${turns}`, `Your turn: ${turns}`) }),
    review: item('review', Icon.review, t('수정 검토', 'Edit review'), { count: waiting, countLabel: t(`정할 것 ${waiting}`, `To decide: ${waiting}`) }),
    terminal: item('terminal', Icon.terminal, t('터미널', 'Terminal')),
  }
  return (
    <nav className="rail rail-r" aria-label={t('열린 것의 보기', 'Views of what is open')} data-ui="오른쪽 레일">
      <RailButtons common={[item('agent', Icon.spark, RAIL_AGENT), item('info', Icon.info, RAIL_INFO)]} own={OWN.filter((m) => slots.includes(m)).map((m) => own[m])}
        exts={exts.map(({ mode, icon, name, count }) => item(mode, icon, name, { count, countLabel: t(`할 일 ${count}`, `To do: ${count}`) }))}
        end={layout && <button className={`rail-btn tip-left${layout.editing ? ' on' : ''}`} data-ui="배치 고치기" aria-pressed={layout.editing} aria-label={LAYOUT_LABEL}
          data-tip={layout.editing ? t(`${LAYOUT_LABEL} 끝내기`, 'Finish editing the layout') : t(`${LAYOUT_LABEL} — 위젯을 옮기고 크기를 바꾸고 빼거나 더합니다`, `${LAYOUT_LABEL}: move, resize, remove or add widgets`)} onClick={layout.toggle}>{Icon.layout}</button>} />
    </nav>
  )
}
