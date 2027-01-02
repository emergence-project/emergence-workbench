// 프로젝트 안 화면의 이름. 위치 표시(appCrumbs.ts)와 폰의 프로젝트 ⋯(phone/PhoneProjects.tsx)가 함께 쓴다
import { t } from './i18n'

export const PROJECT_PAGE_LABEL = {
  overview: t('첫 화면', 'Start'), info: t('프로젝트 정보', 'Project info'), 'agent-home': t('에이전트', 'Agent'), 'agent-chats': t('대화 목록', 'Conversations'), agents: t('규칙과 운영', 'Rules and operations'), status: t('현황', 'Status'), changes: t('변경사항', 'Changes'), repo: t('저장소', 'Repository'), files: t('파일', 'Files'), notes: t('원고', 'Manuscript'), concepts: t('개념노트', 'Concept notes'), papers: t('문헌노트', 'Literature notes'), todo: t('기록', 'Records'), records: t('기록', 'Records'), tasks: t('작업', 'Tasks'), log: t('기록', 'Records'), map: t('지도', 'Map'), edits: t('수정 검토', 'Edit review'), problems: t('흐름', 'Flow'), verification: t('기계 검증', 'Machine verification'), outputs: t('작업물', 'Outputs'),
} as const
