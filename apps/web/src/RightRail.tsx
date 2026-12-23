import { LIBRARY_RID } from '@rw/core'
import type { ReactNode } from 'react'
import { Icon } from './icons'
import { t } from './i18n'
import { isExtMode, useRecordsTurn, useRightHidden, useRightMode, useRightSlots, type ExtMode, type RightMode } from './noteScreen'
import { usePluginRail } from './plugins'
import { useReviewItems } from './ReviewPane'
import { useReviewHere } from './suggestionView'

const SLOT: Record<Exclude<RightMode, 'terminal' | ExtMode>, [ReactNode, string, string]> = {
  agent: [Icon.spark, '에이전트 대화', 'Agent chat'],
  info: [Icon.info, '정보', 'Info'],
  records: [Icon.comment, '기록', 'Records'],
  review: [Icon.review, '수정 검토', 'Edit review'],
}
/** 레일의 순서: 에이전트 대화가 맨 위, 구분선, 그 아래 열린 것의 정보 · 기록 · 수정 검토 */
const ORDER = ['agent', 'info', 'records', 'review'] as const

/** 지금 보이는 칸: 고른 갈래가 이 화면에 없으면 정보, 정보도 없으면 첫 칸 */
export function shownSlot(slots: RightMode[], chosen: RightMode): RightMode | null {
  if (chosen === 'terminal') return null
  return slots.includes(chosen) ? chosen : slots.includes('info') ? 'info' : slots[0] ?? null
}

/** 지금 오른쪽 사이드바에 보이는 칸: 닫혀 있거나 보일 것이 없으면 null (사이드바 에이전트 줄의 켠 모양, 명세 59) */
export function useRightShown(): RightMode | null {
  const slots = useRightSlots(), chosen = useRightMode(), hidden = useRightHidden()
  return slots && !hidden ? shownSlot(slots, chosen) : null
}

/**
 * 오른쪽 레일 (11/28 사용자 결정 「왼쪽은 어디, 오른쪽은 열린 것의 어느 면」): 버튼 하나가 오른쪽 사이드바의 칸 하나다.
 * 왼쪽 레일은 장소를 고르고 왼쪽 사이드바 · 가운데만 바꾼다. 오른쪽 레일은 가운데에 열린 것의 면(에이전트 대화 · 정보 · 기록 · 수정 검토)을 고르고 오른쪽 사이드바만 바꾼다.
 * 수정 검토(12/1)는 지금 연 문서의 기다리는 제안 · 에이전트 고침: 있으면 주황 수, 없으면 아이콘을 흐리게 둔다.
 * 켜진 칸을 다시 누르면 사이드바가 닫힌다. 이 화면에 없는 칸은 버튼이 없다(fallback은 사이드바가 닫혀 있을 때 화면 종류로 정한 칸).
 * 켜진 확장은 본체 아이콘 아래 구분선 밑에 버튼 하나씩을 둔다(12/22, .agents/design/design-system.md 6절 「확장의 자리」). 프로젝트 화면(rid)과 개념노트에 있다
 */
export function RightRail({ rid, fallback, open, onPick }: { rid?: string | null; fallback: RightMode[]; open: boolean; onPick(m: RightMode, on: boolean): void }) {
  const chosen = useRightMode()
  const known = useRightSlots() ?? fallback
  // 수정 검토 칸은 제안을 받는 문서가 열려 있을 때 기록 아래에 (사이드바가 닫혀 있어도 버튼과 수가 보인다)
  const reviewHere = useReviewHere()
  const core = reviewHere && known.includes('records') && !known.includes('review') ? [...known, 'review' as const] : known
  // 프로젝트 밖에서는 개념노트가 확장의 칸을 알린다: 그 칸은 라이브러리의 블록을 보인다
  const exts = usePluginRail(rid ?? (known.some(isExtMode) ? LIBRARY_RID : null))
  const slots = [...core.filter((m) => !isExtMode(m)), ...exts.map((x) => x.mode)]
  const hidden = useRightHidden()
  const turns = useRecordsTurn()
  const waiting = useReviewItems().count
  const shown = open && !hidden ? shownSlot(slots, chosen) : null
  const list = ORDER.filter((m) => slots.includes(m))
  if (!list.length) return null
  return (
    <nav className="rail rail-r" aria-label={t('열린 것의 보기', 'Views of what is open')} data-ui="오른쪽 레일">
      {list.map((m) => {
        const [icon, ko, en] = SLOT[m], on = shown === m
        return <span key={m} className="rail-r-cell">
          <button className={`rail-btn tip-left${on ? ' on' : ''}${m === 'review' && !waiting ? ' idle' : ''}`} data-mode={m} aria-pressed={on} data-tip={m === 'review' && !waiting ? t('수정 검토 — 기다리는 것 없음', 'Edit review: nothing waiting') : t(ko, en)} aria-label={t(ko, en)} onClick={() => onPick(m, on)}>{icon}
            {m === 'records' && turns > 0 && <span className="rail-count" aria-label={t(`내 차례 ${turns}`, `Your turn: ${turns}`)}>{turns}</span>}
            {m === 'review' && waiting > 0 && <span className="rail-count" aria-label={t(`정할 것 ${waiting}`, `To decide: ${waiting}`)}>{waiting}</span>}
          </button>
          {m === 'agent' && list.length > 1 && <span className="rail-hr" />}
        </span>
      })}
      {exts.length > 0 && <span className="rail-hr" data-ui="확장 버튼 구분선" />}
      {exts.map(({ mode, icon, name, count }) => <span key={mode} className="rail-r-cell">
        <button className={`rail-btn tip-left${shown === mode ? ' on' : ''}`} data-mode={mode} aria-pressed={shown === mode} data-tip={name} aria-label={name} onClick={() => onPick(mode, shown === mode)}>{icon}
          {count > 0 && <span className="rail-count" aria-label={t(`할 일 ${count}`, `To do: ${count}`)}>{count}</span>}
        </button>
      </span>)}
    </nav>
  )
}
