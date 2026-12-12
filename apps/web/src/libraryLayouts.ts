// 라이브러리 첫 화면(지식 · 논문 · 그림)의 위젯 목록과 기본 배치 (12/6 사용자 결정: 화면 종류마다 배치 하나, 설정 ui.layouts.<종류>).
// 기본 배치는 그 전 첫 화면과 같은 차례 · 내용. 그리는 함수는 화면(KnowledgeHome.tsx · LibraryHome.tsx)이 붙인다
import { WIDGET_PERIODS, WIDGET_VIEWS, type LayoutKind, type WidgetAmount, type WidgetId } from '@rw/core'
import { t } from './i18n'
import type { WidgetDef } from './parts/WidgetGrid'

export type LibraryKind = Exclude<LayoutKind, 'project' | 'projectWide' | 'home'>
export type LibraryWidget<K extends LibraryKind> = Omit<WidgetDef, 'id' | 'render'> & { id: WidgetId<K> }

/** 최근 항목 위젯의 고르기: 기간 · 보이는 양 · 보기 (처음 값은 그 전 화면처럼 전체 · 크기에 맞춤 · 카드) */
const RECENT_AMOUNTS: readonly WidgetAmount[] = ['fit', 6, 12]
const recentOptions = { options: { period: WIDGET_PERIODS, amount: RECENT_AMOUNTS, view: WIDGET_VIEWS }, defaults: { period: 'all', amount: 'fit', view: 'cards' } } as const

const find = (desc: string) => ({ id: 'find', title: t('찾기', 'Search'), desc, ui: '찾기 위젯', size: { w: 4, h: 1 }, min: { w: 2, h: 1 }, at: { x: 0, y: 0 }, spill: true, fit: true }) as const
const check = (desc: string, y: number) => ({ id: 'check', title: t('점검', 'Check'), desc, ui: '점검 위젯', size: { w: 2, h: 2 }, min: { w: 1, h: 2 }, at: { x: 0, y } }) as const
const stats = (desc: string, y: number) => ({ id: 'stats', title: t('통계', 'Stats'), desc, ui: '통계 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 }, at: { x: 2, y } }) as const

export const LIBRARY_WIDGETS: { [K in LibraryKind]: readonly LibraryWidget<K>[] } = {
  knowledge: [
    find(t('개념노트 · 본문 찾기', 'Find concept notes and text')),
    // 4 × 4: 그 전 화면의 최근 노트 8장과 만들기 카드(두 줄)가 들어가는 높이 (표의 4 × 3은 한 줄만 들어감)
    { id: 'recent', title: t('최근 노트', 'Recent notes'), desc: t('연 것 · 고친 것', 'Opened and edited'), ui: '최근 노트 위젯', size: { w: 4, h: 4 }, min: { w: 2, h: 3 }, at: { x: 0, y: 1 }, ...recentOptions },
    check(t('확인 전 · 확인 뒤 바뀜 · 초안 · 수정 검토', 'Not reviewed, changed, drafts, edits'), 5),
    stats(t('비어 있음 · 끊긴 링크 · 출처 없음 …', 'Empty, broken links, no source …'), 5),
    { id: 'subjects', title: t('분류', 'Subjects'), desc: t('맨 위 분류와 노트 수', 'Top subjects and note counts'), ui: '분류 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 } },
    { id: 'map', title: t('지도 미리 보기', 'Map preview'), desc: t('링크가 많은 노트', 'Most linked notes'), ui: '지도 미리 보기 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 } },
  ],
  papers: [
    find(t('라이브러리 · PDF 폴더 · 인터넷', 'Library, PDF folders, internet')),
    { id: 'opened', title: t('최근 확인한 논문', 'Recently checked papers'), desc: t('답이 온 질문 · 연 논문', 'Answered questions, opened papers'), ui: '최근 확인한 논문 위젯', size: { w: 2, h: 4 }, min: { w: 1, h: 3 }, at: { x: 0, y: 1 }, ...recentOptions },
    { id: 'recommend', title: t('추천 논문', 'Recommended papers'), desc: t('Semantic Scholar 추천', 'From Semantic Scholar'), ui: '추천 논문 위젯', size: { w: 2, h: 4 }, min: { w: 1, h: 3 }, at: { x: 2, y: 1 } },
    check(t('PDF 폴더 · 답이 온 질문', 'PDF folder, answered questions'), 5),
    stats(t('PDF 없음 · 프로젝트에 안 묶임 · 논문 · 책 …', 'No PDF, not in a project, papers, books …'), 5),
    { id: 'projects', title: t('프로젝트별 논문', 'Papers by project'), desc: t('프로젝트마다 묶은 논문 수', 'Papers linked to each project'), ui: '프로젝트별 논문 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 } },
  ],
  figures: [
    find(t('그림 이름 · 설명 찾기', 'Find figures by name and description')),
    { id: 'recent', title: t('최근 더한 그림', 'Recently added figures'), desc: t('새로 더한 그림 카드', 'Newest figure cards'), ui: '최근 더한 그림 위젯', size: { w: 4, h: 3 }, min: { w: 2, h: 3 }, at: { x: 0, y: 1 }, ...recentOptions },
    check(t('그림으로 못 바꾼 tikz', 'tikz that failed to render'), 4),
    stats(t('tikz · svg · 사진 · pdf …', 'tikz, svg, photos, pdf …'), 4),
    { id: 'unused', title: t('쓰는 노트 없는 그림', 'Figures no note uses'), desc: t('어느 노트도 넣지 않은 그림', 'Figures not embedded in any note'), ui: '쓰는 노트 없는 그림 위젯', size: { w: 2, h: 3 }, min: { w: 1, h: 2 } },
  ],
}

/** 위젯 정의에 그리는 함수를 붙인다. 화면이 모든 위젯의 그리기를 주어야 한다 */
export function libraryDefs<K extends LibraryKind>(kind: K, render: Record<WidgetId<K>, WidgetDef['render']>): WidgetDef[] {
  const list: readonly LibraryWidget<K>[] = LIBRARY_WIDGETS[kind]
  return list.map((w) => ({ ...w, render: render[w.id] }))
}
