/**
 * 작업물의 쓰임이 상태 · 보관 · 삭제를 어떻게 막나 (명세 114 C8, docs/repo-format.md §17.5). 서버의 거절과 화면의 단추가 같은 규칙을 본다.
 * 노트와 흐름의 참조는 사용자가 볼 수 있는 근거라 「쓰임」이 된다. 작업의 참조는 에이전트가 적으므로 「기다림」을 지우지 않는다.
 */
/** 가리키는 작업이 어디까지 왔나: 진행 중 · 끝남(「이대로 끝냄」으로 닫은 것도) · 닫음(버림 · 멈춤) */
export type OutputTaskState = 'open' | 'done' | 'closed'
interface UseLike { kind: string; task?: OutputTaskState | undefined }

const evidence = (u: UseLike) => u.kind !== 'task'
/** 근거로 쓰인다: 상태가 「쓰임」이 된다 */
export const isUsed = (uses: readonly UseLike[]): boolean => uses.some(evidence)
/** 보관을 막는 까닭: 근거로 쓰임 · 진행 중인 작업이 가리킴 */
export const archiveLock = (uses: readonly UseLike[]): 'used' | 'task' | null =>
  isUsed(uses) ? 'used' : uses.some((u) => u.kind === 'task' && u.task !== 'done' && u.task !== 'closed') ? 'task' : null
/** 삭제를 막는 까닭: 근거로 쓰임 · 닫지 않은 작업(진행 중 · 끝남)이 가리킴 */
export const deleteLock = (uses: readonly UseLike[]): 'used' | 'task' | null =>
  isUsed(uses) ? 'used' : uses.some((u) => u.kind === 'task' && u.task !== 'closed') ? 'task' : null
