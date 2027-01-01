/** 대화 목록에 들 대화인가 (서버의 목록과 화면이 함께 쓴다): 이 프로젝트의 대화, also면 이 프로젝트를 함께 보는 대화(scope.also)도 (에이전트 칸, 명세 59). rid가 없으면 모두 */
export function inList(c: { rid: string; scope: { also?: string[] | undefined } }, rid: string | undefined, also = false): boolean {
  return !rid || c.rid === rid || (also && !!c.scope.also?.includes(rid))
}
