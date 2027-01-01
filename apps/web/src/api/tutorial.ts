// ---------- 시작하기 (12/2 공개 배포 준비 PR C, 서버 routes/tutorial.ts) ----------
import type { ChatOne } from '@rw/core/contract/agentChats'
import type { TutorialView } from '@rw/core/contract/tutorial'
import { json, req, send } from './http'

export type { TutorialView } from '@rw/core/contract/tutorial'

export const tutorialApi = {
  get: () => req('/api/tutorial').then((r) => json<TutorialView>(r)),
  /** ② 등록한(또는 이미 등록된) 프로젝트를 적는다. 노트가 없으면 예제 노트 하나를 만든다 */
  folder: (rid: string) => req('/api/tutorial/folder', send('POST', { rid })).then((r) => json<TutorialView>(r)),
  /** ③ 시작: 이 때부터 남긴 @ 질문을 시작하기의 질문으로 본다 */
  ask: () => req('/api/tutorial/ask', send('POST', {})).then((r) => json<TutorialView>(r)),
  /** 마친 뒤 중앙에 이어서 안내를 부탁한다 (한 번만 보내고, 다시 부르면 그 중앙을 돌려준다) */
  central: () => req('/api/tutorial/central', send('POST', {})).then((r) => json<ChatOne>(r)),
  /** 마침 · 건너뜀 · 다시 보기(open) */
  state: (state: 'open' | 'done' | 'skipped') => req('/api/tutorial', send('PUT', { state })).then((r) => json<TutorialView>(r)),
}
