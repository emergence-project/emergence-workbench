/** goal-parts.mjs의 타입. 설명은 그 파일에 있다 */
export const GOAL_WHY: readonly string[]
export const GOAL_ENDED: readonly string[]
export const GOAL_CONDITIONS: string
export interface GoalCondition { id: string; text: string; /** 확인하는 방법. 적지 않았으면 null */ how: string | null }
export function goalParts(body: string): { parts: Record<string, string>; before: string; after: string }
export function goalConditions(section: string | null | undefined): { list: GoalCondition[]; rest: string }
export function goalIds(v: string | null | undefined): string[]
