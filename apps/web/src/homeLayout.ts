// 앱 홈의 위젯 목록과 기본 배치 (12/6 사용자 결정: 화면 종류마다 배치 하나, 설정 ui.layouts.home).
// 기본 배치는 그 전 홈과 같은 차례 · 내용(프로젝트 → 한 일 달력). 그리는 함수는 화면(HomePage.tsx)이 붙인다
import { WIDGET_PERIODS, type WidgetAmount, type WidgetId } from '@rw/core'
import { t } from './i18n'
import type { WidgetDef } from './parts/WidgetGrid'

export type HomeWidget = Omit<WidgetDef, 'id' | 'render'> & { id: WidgetId<'home'> }

/** 최근 노트의 보이는 양 (라이브러리 최근 위젯과 같은 값) */
const RECENT_AMOUNTS: readonly WidgetAmount[] = ['fit', 6, 12]

export const HOME_WIDGETS: readonly HomeWidget[] = [
  { id: 'projects', title: t('프로젝트 목록', 'Project list'), desc: t('목록 · 카드로 보기', 'As a list or cards'), ui: '프로젝트 위젯', size: { w: 4, h: 3 }, min: { w: 2, h: 3 }, at: { x: 0, y: 0 } },
  { id: 'calendar', title: t('한 일 달력', 'Activity calendar'), desc: t('한 주의 한 일 · 마감 · 일정', "The week's work, deadlines and events"), ui: '한 일 달력 위젯', size: { w: 3, h: 4 }, min: { w: 2, h: 3 }, at: { x: 0, y: 3 } },
  { id: 'memos', title: t('달력 메모', 'Memos'), desc: t('어디에도 속하지 않는 메모', 'Memos that belong to no project'), ui: '달력 메모 위젯', size: { w: 1, h: 4 }, min: { w: 1, h: 2 }, at: { x: 3, y: 3 } },
  { id: 'answers', title: t('답할 것', 'To answer'), desc: t('모든 프로젝트에서 내 답을 기다리는 기록', 'Records waiting for your answer in every project'), ui: '답할 것 위젯', size: { w: 1, h: 3 }, min: { w: 1, h: 2 } },
  {
    id: 'notes', title: t('최근 노트', 'Recent notes'), desc: t('모든 프로젝트에서 최근 손댄 노트', 'Recently touched notes in every project'), ui: '홈 최근 노트 위젯', size: { w: 3, h: 3 }, min: { w: 1, h: 2 },
    options: { period: WIDGET_PERIODS, amount: RECENT_AMOUNTS }, defaults: { period: 'all', amount: 'fit' },
  },
  // 12/14 사용자 결정 (「추천 논문」 시안 1-A): 논문 첫 화면의 위젯을 그대로. 기본 배치에는 넣지 않고 「+ 위젯」으로 더한다
  { id: 'recommend', title: t('추천 논문', 'Recommended papers'), desc: t('내 논문 · 관심 분야 · 프로젝트와 가까운 새 논문 (Semantic Scholar)', 'New papers close to your papers, interests and projects (Semantic Scholar)'), ui: '홈 추천 논문 위젯', size: { w: 2, h: 4 }, min: { w: 1, h: 3 } },
]

/** 위젯 정의에 그리는 함수를 붙인다. 화면이 모든 위젯의 그리기를 주어야 한다 */
export function homeDefs(render: Record<WidgetId<'home'>, WidgetDef['render']>): WidgetDef[] {
  return HOME_WIDGETS.map((w) => ({ ...w, render: render[w.id] }))
}
