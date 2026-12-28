// 라이브러리와 GitHub의 상태: 알림 종(noticeCounts.ts) · 설정의 Git 줄(LibraryGitRow.tsx) · 라이브러리 대화의 띠(LibraryPushBar.tsx)가 함께 쓴다
import type { LibraryRepo } from '@rw/core/contract/library'
import { t } from './i18n'

/** 상태를 묻는 요청. 합치거나 올리면 다시 읽는다 */
export const LIBRARY_REPO_KEY = ['notice-counts', 'library-repo'] as const

/** 사용자가 누를 것이 있는 까닭: 양쪽에 새 커밋이 있음 · 합쳤지만 GitHub에 올리지 못함 · 올리지 않은 커밋만 있음 (12/28) */
export type LibraryStopped = 'diverged' | 'notPushed' | 'unpushed' | null
export const stoppedOf = (r: LibraryRepo): LibraryStopped => (r.diverged ? 'diverged' : r.notPushed ? 'notPushed' : r.unpushed ? 'unpushed' : null)

/** 앱이 합치지 못한 까닭을 에이전트에게 넘기는 글 (12/28 사용자 결정 「복잡한 깃 꼬임은 에이전트에게」). 에이전트는 이 컴퓨터에서 합치기만 하고, 올리기는 사용자가 누른다 */
export const untangleText = (reason: string) => t(
  `라이브러리의 git이 GitHub와 갈라졌는데 앱이 합치지 못했습니다. 풀어 주세요.\n\n앱이 알린 까닭: ${reason}\n\n- 앱이 GitHub의 최신을 origin에 받아 두었습니다. 라이브러리 폴더에서 양쪽 커밋을 합치기 커밋(merge)으로 이어 주세요.\n- 같은 파일이 부딪히면 양쪽 이력을 읽고 나중에 고친 뜻을 살려 주세요. 일부러 뺀 글을 되살리지 마세요. 어느 쪽이 맞는지 알 수 없으면 두 글을 보이고 물어봐 주세요.\n- 커밋하지 않은 변경은 버리거나 치우지 마세요. 이력을 지우거나 강제로 올리지 마세요.\n- 올리기는 하지 마세요. 합친 뒤 무엇을 어떻게 풀었는지 알려 주면 내가 「올리기」를 누릅니다.`,
  `The library's git has diverged from GitHub and the app could not merge it. Please sort it out.\n\nReason from the app: ${reason}\n\n- The app has already fetched the latest GitHub state into origin. In the library folder, join both sides with a merge commit.\n- Where the same file conflicts, read both histories and keep what the later edit meant. Do not bring back text that was removed on purpose. If you cannot tell which side is right, show me both and ask.\n- Do not discard or move away uncommitted changes. Do not erase history or force a push.\n- Do not push. After merging, tell me what you resolved and how, and I will press "Push".`)
