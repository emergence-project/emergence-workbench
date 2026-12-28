/** spec-revisit.mjs의 타입. 설명은 그 파일에 있다 */
/** when = 「다시 볼 때」의 글, due = 그때가 되었다 (날짜나 PR 번호로 시작하는 글만 안다) */
export interface SpecRevisit { when: string; due: boolean }
/** today = 이 컴퓨터의 날짜 (YYYY-MM-DD), merged = main에 합친 PR의 번호 */
export function revisitOf(text: string, o: { file: string; today: string; merged: ReadonlySet<number> }): SpecRevisit | null
