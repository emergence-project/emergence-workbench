// 지식 · 논문 화면의 오른쪽 에이전트 칸 (12/25 사용자 결정 「지식 주 대화 하나가 문헌도 맡는다」): 모든 대화 대신 지식 라이브러리의 대화 목록을 보인다.
// 맨 위에 지식 주 대화가 있다 (projectMain.ts useLibraryMain이 만들어 둔다)
import { LIBRARY_RID } from '@rw/core'
import { AgentPanel } from './AgentChats'

export function LibraryAgent({ onSaved }: { onSaved(m: string): void }) {
  return <AgentPanel rid={LIBRARY_RID} onSaved={onSaved} />
}
