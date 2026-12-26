import type { ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { Button } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { PageHead } from './parts/PageHead'
import { Segmented } from './parts/Segmented'
import type { BoardState, RecordView } from './RecordBoard'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { SIDE_KINDS } from './recordsPanelHelpers'
import type { RecordPlace } from './workRecords'

/** 필터 메뉴의 넷 (명세 108 C4). 수가 0이면 두지 않는다 */
const MORE: [RecordView, string, string][] = [
  ['fresh', '답이 온 질문', 'Answered questions'],
  ['working', '에이전트가 일하는 중', 'Agent working'],
  ['due', '마감 있는 할 일', 'To-dos with a deadline'],
  ['old', '7일 넘게 열린 질문', 'Questions open over 7 days'],
]

/**
 * 메모 · 할 일 · 질문 화면의 머릿줄 (12/26): 자주 고르는 것(모두 · 내 차례 · 종류)은 수와 함께 탭으로 꺼내고, 나머지 거르기와 묶기는 오른쪽 기록 칸과 같은 아이콘 메뉴에 둔다.
 * 메뉴에서 고른 거르기는 탭 옆에 이름과 ×로 보인다
 */
export function RecordHead({ state, view, total, turns, count, places, doneCount, children }: {
  state: BoardState; view: RecordView; total: number; turns: number; count(v: RecordView): number; places: RecordPlace[]; doneCount: number; children: ReactNode
}) {
  const { setView } = state, all = () => setView('all')
  const tabs: [RecordView, string, number][] = [['all', t('모두', 'All'), total], ['turn', t('내 차례', 'Your turn'), turns], ...SIDE_KINDS.map((k): [RecordView, string, number] => [`kind:${k}`, kindLabel(k), count(`kind:${k}`)])]
  const place = view.startsWith('place:') ? places.find((p) => `place:${p.target}` === view) : undefined
  const more = MORE.find(([v]) => v === view), named = tabs.some(([v]) => v === view) ? null : place ? recordTitleLabel(place.title) : more ? t(more[1], more[2]) : view === 'kind:지시' ? kindLabel('지시') : null
  const items: MoreItem[] = [
    ...MORE.map(([v, ko, en]) => ({ v, label: t(ko, en), n: count(v) })).filter((x) => x.n > 0 || x.v === view)
      .map((x): MoreItem => ({ label: x.label, note: String(x.n), checked: view === x.v, radio: { group: t('필터', 'Filter') }, onClick: () => setView(view === x.v ? 'all' : x.v) })),
    ...(places.length ? [{ label: t('곳', 'Place'), ui: '기록 곳 고르기', divider: true, onClick: () => undefined, select: { value: place?.target ?? '', options: [{ value: '', label: t('모든 곳', 'Everywhere') }, ...places.map((p) => ({ value: p.target, label: `${recordTitleLabel(p.title)} ${p.count}` }))], onChange: (v: string) => setView(v ? `place:${v}` : 'all') } }] : []),
    { label: t('완료한 것도 보기', 'Show done too'), checked: state.doneOpen, note: String(doneCount), divider: true, onClick: () => state.setDoneOpen((v) => !v) },
  ]
  return <PageHead ui="기록 둘째 줄" className="record-head" title={<>
    <Segmented small role="radiogroup" aria-label={t('보기', 'Show')} data-ui="기록 보기">
      {tabs.map(([v, label, n]) => <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} data-ui="기록 탭" data-ui-item={v} onClick={() => setView(v)}>{label} <span className={v === 'turn' && n > 0 ? 'n turn' : 'n'}>{n}</span></button>)}
    </Segmented>
    {named && <Button sm data-ui="필터 풀기" aria-label={t(`${named} 필터 풀기`, `Clear filter: ${named}`)} onClick={all}>{named}{Icon.x}</Button>}
  </>}>
    <MoreMenu small icon={Icon.filter} tip={t('필터', 'Filter')} ui="기록 필터" on={!!named} items={items} />
    <MoreMenu small icon={Icon.sort} tip={t('묶기', 'Group')} ui="기록 묶기" on={state.group !== 'doc'} items={([['doc', t('문서별', 'By document'), '문서별 묶기'], ['new', t('최근 것 먼저', 'Newest first'), '최근 것 먼저']] as const).map(([g, label, ui]) => ({ label, ui, checked: state.group === g, radio: { group: t('묶기', 'Group') }, onClick: () => state.setGroup(g) }))} />
    {children}
  </PageHead>
}
