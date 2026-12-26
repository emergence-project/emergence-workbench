import { t } from './i18n'

/** 「합치기」의 툴팁: 저장소 표의 줄(ProjectInfoPage.tsx SyncButton)과 라이브러리의 Git 줄(LibraryGitRow.tsx)이 함께 쓴다 */
export const MERGE_TIP = () => t('합치기: 이 컴퓨터의 커밋과 GitHub의 커밋을 합쳐 올립니다. 양쪽이 같은 파일을 다르게 고쳤으면 아무것도 바꾸지 않고 그 파일을 알립니다', 'Merge: combine this computer\'s commits with the GitHub commits and push. If the two sides changed the same file differently, nothing changes and those files are listed')
