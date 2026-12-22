import type { CommentEntry } from './contract/comments.js'

/**
 * 기록을 작업으로 전환한 표시 (명세 108 C8). 새 저장 칸을 두지 않는다: 앱이 기록 아래에 적는 답 한 줄(`### 답 · 앱 · …`)에 작업 파일 경로를 적고,
 * 읽을 때 그 경로에서 작업 id를 찾는다. 상태는 답함이라 에이전트가 할 · 답할 목록에서 빠진다.
 */
export const convertedText = (taskId: string) => `작업으로 전환했습니다: workbench/tasks/${taskId}.md`
const CONVERTED_RE = /^작업으로 전환했습니다: workbench\/tasks\/([^\s/]+)\.md$/

type Answers = Pick<CommentEntry, 'answers'>
const taskIn = (a: CommentEntry['answers'][number] | undefined) => (a?.by === '앱' ? CONVERTED_RE.exec(a.body.trim())?.[1] : undefined)
/** 이 기록을 전환한 작업 id (마지막 것). 전환하지 않았으면 undefined */
export const convertedTask = (c: Answers): string | undefined => c.answers.map(taskIn).filter((id) => id !== undefined).at(-1)
/** 전환이 마지막 글인가: 그 앞의 답은 사용자 차례로 세지 않는다. 그 뒤로 이어 쓰면 보통 기록과 같다 */
export const endsConverted = (c: Answers): boolean => taskIn(c.answers.at(-1)) !== undefined
