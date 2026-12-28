// 앱 홈의 더할 수 있는 위젯 (12/6): 달력 메모 · 답할 것 · 최근 노트. 격자는 parts/WidgetGrid.tsx, 위젯 목록은 homeLayout.ts, 화면은 HomePage.tsx
import { useQueries, useQuery } from '@tanstack/react-query'
import type { WidgetAmount, WidgetPeriod } from '@rw/core'
import { commentsApi, memosApi, notesApi, type ResearchListItem } from './api'
import { cardTime } from './parts/cardParts'
import { DayMemos } from './DayMemos'
import { inPeriod, ListWidget, periodNote, type ListRow } from './LibraryWidgets'
import { qk } from './queries'
import { routeOfNote } from './RightSidebar'
import { go } from './router'
import { openRecordEntry } from './openRecord'
import { t } from './i18n'
import { Empty } from './parts/Empty'
import { WidgetBox } from './parts/WidgetBox'
import { recordLine, userTurnRecords } from './workRecords'

/** 홈 위젯이 모아 보는 프로젝트: 이 컴퓨터에서 열 수 있고 진행 중인 것 (폰의 내 차례와 같다) */
const activeOf = (projects: ResearchListItem[]) => projects.filter((r) => r.available && r.state === 'active')

/** 달력 메모: 그 전에 한 일 달력 아래에 늘 있던 메모 목록(DayMemos). 칸이 모자라면 칸 안에서 내린다 */
export function MemosWidget() {
  const on = useQuery({ queryKey: qk.memos, queryFn: memosApi.list }).data?.on
  if (on === false) return <WidgetBox ui="달력 메모 없음" title={t('달력 메모', 'Memos')}><Empty>{t('피드백 폴더가 없어 메모를 적을 수 없습니다.', 'Memos need a feedback folder.')}</Empty></WidgetBox>
  // 읽는 동안에도 틀은 보인다: 다른 위젯과 나란히 있어 빈자리가 눈에 띈다 (12/28)
  if (on === undefined) return <WidgetBox ui="달력 메모" title={t('달력 메모', 'Memos')}><Empty>{t('읽는 중…', 'Loading…')}</Empty></WidgetBox>
  return <DayMemos />
}

/** 답할 것: 모든 진행 중 프로젝트의 기록에서 내 답을 기다리는 것(에이전트가 물은 질문 · 판단할 지시, 기록 화면 맨 위와 같은 계산). 줄을 누르면 그 프로젝트의 기록 */
export function AnswersWidget({ projects }: { projects: ResearchListItem[] }) {
  const shown = activeOf(projects)
  const qs = useQueries({ queries: shown.map((r) => ({ queryKey: qk.records(r.id), queryFn: () => commentsApi(r.id).records() })) })
  const ready = qs.every((q) => !q.isPending)
  const rows: ListRow[] = shown.flatMap((r, i) => userTurnRecords(qs[i]?.data?.files ?? []).map((rec) => {
    const line = recordLine(rec.entry) || rec.entry.kind
    // 프로젝트에 단 기록은 자리 이름이 프로젝트 이름과 같다: 한 번만
    const where = rec.file.title && rec.file.title !== r.title ? `${r.title} · ${rec.file.title}` : r.title
    return { key: `${r.id}/${rec.file.target}/${rec.entry.id}`, title: line, item: line, sub: where, tip: `${line}\n${where}`, go: () => openRecordEntry(r.id, rec.file, rec.entry.id) }
  }))
  return <ListWidget boxed ui="답할 것" rowUi="답할 것 줄" allTip={t('내 차례에서 모두 보기', 'See all in Your turn')} title={t('답할 것', 'To answer')} note={rows.length ? String(rows.length) : undefined}
    rows={ready ? rows : null} empty={t('답을 기다리는 기록이 없습니다.', 'Nothing is waiting for your answer.')} onAll={() => go({ page: 'turns' })} />
}

/** 최근 노트: 모든 진행 중 프로젝트에서 최근 손댄 노트(고친 때 순). 기간 · 보이는 양은 위젯 고르기(⋯). 줄을 누르면 그 노트 */
export function HomeNotesWidget({ projects, period, amount }: { projects: ResearchListItem[]; period: WidgetPeriod; amount: WidgetAmount }) {
  const shown = activeOf(projects)
  const qs = useQueries({ queries: shown.map((r) => ({ queryKey: qk.notes(r.id), queryFn: () => notesApi(r.id).list() })) })
  const ready = qs.every((q) => !q.isPending)
  const all = shown.flatMap((r, i) => (qs[i]?.data ?? []).map((n) => ({ r, n }))).filter(({ n }) => inPeriod(n.mtime, period)).sort((a, b) => b.n.mtime - a.n.mtime)
  const rows: ListRow[] = (amount === 'fit' ? all : all.slice(0, amount)).map(({ r, n }) => ({
    key: `${r.id}/${n.file}`, title: n.title, item: n.title, sub: r.title, end: cardTime(n.mtime), tip: `${n.title}\n${r.title}`, go: () => go(routeOfNote(r.id, n)),
  }))
  // 제목은 글(「›」 없음): 프로젝트를 건너 노트를 모아 보는 화면이 없다. 넘치는 줄은 「n개 더 보기」로 편다 (12/8 사용자 결정)
  return <ListWidget boxed ui="홈 최근 노트" rowUi="홈 최근 노트 줄" title={t('최근 노트', 'Recent notes')} note={periodNote(period)}
    rows={ready ? rows : null} empty={period === 'all' ? t('노트가 없습니다.', 'No notes yet.') : t('이 기간에 손댄 노트가 없습니다.', 'No notes touched in this period.')}
    />
}
