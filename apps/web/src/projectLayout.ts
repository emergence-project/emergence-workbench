// 프로젝트 첫 화면의 위젯 목록과 기본 배치 (12/5 격자 위젯, 설정 ui.layouts.project). 흐름 위젯은 흐름 플러그인이 더한다(plugins/flow).
// 그리는 함수는 화면(OverviewPage.tsx)이 붙인다
import { WIDGET_PERIODS, WIDGET_VIEWS, type WidgetId } from '@rw/core'
import { t } from './i18n'
import type { WidgetDef } from './parts/WidgetGrid'

/** 플러그인이 더하는 위젯(흐름)을 뺀, 화면이 직접 그리는 위젯 id */
export type ProjectWidgetId = Exclude<WidgetId<'project'>, 'flows'>
export type ProjectWidget = Omit<WidgetDef, 'id' | 'render'> & { id: ProjectWidgetId }

// 4칸 기본 배치(명세 114, 12/18 사용자 결정): 소개(2 × 2) 옆에 결과 판정(2 × 2), 그 아래 할 일(2 × 2)과 확인할 것(2 × 2), 그다음 전체 폭 주제(4 × 3)와 노트(4 × 3).
// 넓은 화면 5칸(명세 114, 12/23 사용자 결정): 소개(3 × 2) 옆에 결과 판정(2 × 2), 주제(3 × 4) 옆에 할 일(2 × 2)과 확인할 것(2 × 2), 맨 아래 전체 폭 노트(5 × 3).
// 확인할 것 · 할 일은 12/6 사용자 결정으로 한 「작업」 위젯(1 × 5)을 둘로 나눈 것. 확인할 것은 예전 작업의 id(work)를 이어 받아 저장한 배치에서 제자리를 지킨다
export const PROJECT_WIDGETS: readonly ProjectWidget[] = [
  { id: 'intro', title: t('프로젝트 소개', 'Project intro'), desc: t('제목 · 설명 · 성격 · 분야', 'Title, description, kind, fields'), ui: '프로젝트 소개 위젯', size: { w: 2, h: 2 }, min: { w: 2, h: 2 }, at: { x: 0, y: 0 }, wide: { size: { w: 3, h: 2 }, at: { x: 0, y: 0 } } },
  // 배치를 저장한 사용자에게는 소개를 밀지 않고 그 아래에 끼운다 (under)
  { id: 'judge', title: t('결과 판정', 'Results to judge'), desc: t('내 차례 작업', 'Tasks that are your turn'), ui: '결과 판정 위젯', size: { w: 2, h: 2 }, min: { w: 1, h: 2 }, at: { x: 2, y: 0 }, wide: { size: { w: 2, h: 2 }, at: { x: 3, y: 0 } }, under: 'intro' },
  { id: 'work', title: t('확인할 것', 'To check'), desc: t('검토 대기 · 에이전트 고침 · 멈춤', 'Awaiting review, agent edits, blocked'), ui: '확인 항목 위젯', size: { w: 2, h: 2 }, min: { w: 1, h: 2 }, at: { x: 2, y: 2 }, wide: { size: { w: 2, h: 2 }, at: { x: 3, y: 4 } } },
  { id: 'todo', title: t('할 일', 'To-do'), desc: t('남은 할 일', 'Open to-dos'), ui: '할 일 위젯', size: { w: 2, h: 2 }, min: { w: 1, h: 2 }, at: { x: 0, y: 2 }, wide: { size: { w: 2, h: 2 }, at: { x: 3, y: 2 } } },
  {
    id: 'topics', title: t('주제', 'Topics'), desc: t('주제 카드 · 목록', 'Topic cards or list'), ui: '주제 위젯', size: { w: 4, h: 3 }, min: { w: 2, h: 3 }, at: { x: 0, y: 4 }, wide: { size: { w: 3, h: 4 }, at: { x: 0, y: 2 } },
    options: { view: WIDGET_VIEWS }, defaults: { view: 'cards' },
  },
  {
    id: 'notes', title: t('노트', 'Notes'), desc: t('최근 손댄 노트', 'Recently touched notes'), ui: '노트 위젯', size: { w: 4, h: 3 }, min: { w: 2, h: 3 }, at: { x: 0, y: 7 }, wide: { size: { w: 5, h: 3 }, at: { x: 0, y: 6 } },
    options: { period: WIDGET_PERIODS, amount: ['fit', 6, 12], view: WIDGET_VIEWS }, defaults: { period: 'week', amount: 'fit', view: 'cards' },
  },
  { id: 'records', title: t('기록', 'Records'), desc: t('답할 질문 · 최근 기록', 'Questions to answer, recent records'), ui: '기록 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 } },
  { id: 'reviews', title: t('수정 검토', 'Edit review'), desc: t('에이전트가 고친 곳', 'What agents changed'), ui: '수정 검토 위젯', size: { w: 1, h: 2 }, min: { w: 1, h: 2 } },
  { id: 'outputs', title: t('작업물', 'Outputs'), desc: t('최근 작업물', 'Recent outputs'), ui: '작업물 위젯', size: { w: 1, h: 2 }, min: { w: 1, h: 2 } },
]

/** 위젯 정의에 그리는 함수를 붙인다. 플러그인 위젯(흐름)은 기록 다음, 「+ 위젯」 목록의 지금까지 차례대로 */
export function projectDefs(render: Record<ProjectWidgetId, WidgetDef['render']>, plugins: readonly WidgetDef[] = []): WidgetDef[] {
  const defs = PROJECT_WIDGETS.map((w) => ({ ...w, render: render[w.id] }))
  const at = defs.findIndex((d) => d.id === 'records') + 1
  return [...defs.slice(0, at), ...plugins, ...defs.slice(at)]
}
