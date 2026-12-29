// 에이전트 제안의 분야 · 유형 · 중요도 이름: 에이전트 제안 표(plugins/proposals/Proposals.tsx)와 대화의 받기 카드(AgentAcceptCard.tsx)가 함께 쓴다.
// 보고 칸의 값은 파일에 한국어로 남고, 영어 화면에서는 이름만 바꾼다. 빠진 이름은 표가 계약의 값으로 찾을 때 타입 검사가 알린다
import { t } from './i18n'

export const KIND_NAME = { 버그: t('버그', 'Bug'), '토큰 낭비': t('토큰 낭비', 'Token waste'), '작업 환경': t('작업 환경', 'Work setup'), 디자인: t('디자인', 'Design'), '도구 · 기능 필요': t('도구 · 기능 필요', 'Tool or feature') }
export const TYPE_NAME = { 수정: t('수정', 'Fix'), 제안: t('제안', 'Proposal'), 질문: t('질문', 'Question') }
export const LEVEL_NAME = { 높음: t('높음', 'High'), 중간: t('중간', 'Medium'), 낮음: t('낮음', 'Low') }
/** 카드에 적힌 값의 이름. 모르는 값은 그대로 */
export const nameIn = (names: Readonly<Record<string, string>>, v: string): string => names[v] ?? v
