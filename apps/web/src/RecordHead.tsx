import type { ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { PageHead } from './parts/PageHead'
import { Segmented } from './parts/Segmented'
import type { BoardState, RecordView } from './RecordBoard'
import { kindLabel } from './recordLabels'
import { RecordPlacePick } from './RecordPlacePick'
import type { RecordPlace } from './workRecords'

/** 필터 메뉴의 종류 셋 (12/28: 종류별 칸을 없앤 뒤 종류는 여기서 고른다). 수가 0이면 두지 않는다 */
const KINDS = ['질문', '할 일', '메모'] as const
/** 그 아래의 넷 (명세 108 C4). 수가 0이면 두지 않는다 */
const MORE: [RecordView, string, string][] = [
  ['fresh', '답이 온 질문', 'Answered questions'],
  ['working', '에이전트가 일하는 중', 'Agent working'],
  ['due', '마감 있는 할 일', 'To-dos with a deadline'],
  ['old', '7일 넘게 열린 질문', 'Questions open over 7 days'],
]

/**
 * 기록 화면의 머릿줄 (12/26): 모두 · 내 차례는 수와 함께 탭으로, 종류와 나머지 거르기는 오른쪽 기록 칸과 같은 아이콘 메뉴에 둔다. 맨 왼쪽에서 노트를 고르면 그 노트의 기록만 남는다. 탭의 수도 그 노트의 것이다.
 * 메뉴에서 고른 거르기는 탭 옆에 이름과 ×로 보인다
 */
export function RecordHead({ state, view, total, turns, count, place, places, onOpenPlace, doneCount, children }: {
  state: BoardState; view: RecordView; total: number; turns: number; count(v: RecordView): number; place: string | null; places: RecordPlace[]; onOpenPlace(): void; doneCount: number; children: ReactNode
}) {
  const { setView } = state, all = () => setView('all')
  const tabs: [RecordView, string, number][] = [['all', t('모두', 'All'), total], ['turn', t('내 차례', 'Your turn'), turns]]
  const more = MORE.find(([v]) => v === view), named = tabs.some(([v]) => v === view) ? null : more ? t(more[1], more[2]) : view.startsWith('kind:') ? kindLabel(view.slice(5)) : null
  const pick = (list: { v: RecordView; label: string }[], divider = false) => list.map((x) => ({ ...x, n: count(x.v) })).filter((x) => x.n > 0 || x.v === view)
    .map((x, i): MoreItem => ({ label: x.label, note: String(x.n), checked: view === x.v, divider: divider && i === 0, radio: { group: t('필터', 'Filter') }, onClick: () => setView(view === x.v ? 'all' : x.v) }))
  const kinds = pick(KINDS.map((k) => ({ v: `kind:${k}`, label: kindLabel(k) })))
  const items: MoreItem[] = [
    ...kinds, ...pick(MORE.map(([v, ko, en]) => ({ v, label: t(ko, en) })), kinds.length > 0),
    { label: t('완료한 것도 보기', 'Show done too'), checked: state.doneOpen, note: String(doneCount), divider: true, onClick: () => state.setDoneOpen((v) => !v) },
  ]
  return <PageHead ui="기록 둘째 줄" className="record-head" title={<>
    {places.length > 0 && <RecordPlacePick places={places} place={place} onPick={state.setPlace} />}
    {place && place !== 'project' && <IconButton sm data-ui="고른 노트 열기" data-tip={t('노트 열기', 'Open the note')} aria-label={t('노트 열기', 'Open the note')} onClick={onOpenPlace}>{Icon.goto}</IconButton>}
    <Segmented small role="radiogroup" aria-label={t('보기', 'Show')} data-ui="기록 보기">
      {tabs.map(([v, label, n]) => <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} data-ui="기록 탭" data-ui-item={v} onClick={() => setView(v)}>{label} <span className={v === 'turn' && n > 0 ? 'n turn' : 'n'}>{n}</span></button>)}
    </Segmented>
    {named && <Button sm data-ui="필터 풀기" aria-label={t(`${named} 필터 풀기`, `Clear filter: ${named}`)} onClick={all}>{named}{Icon.x}</Button>}
  </>}>
    <MoreMenu small icon={Icon.filter} tip={t('필터', 'Filter')} ui="기록 필터" on={!!named} items={items} />
    {children}
  </PageHead>
}
