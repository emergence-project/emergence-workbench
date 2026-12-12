/** 대화 목록에 들 대화인가 (agentChats.ts list · agentShare.ts listAll): 이 프로젝트의 대화, also면 이 프로젝트를 함께 보는 대화(scope.also)도 (에이전트 칸, 명세 59) */
export function inList(c: { rid: string; scope: { also?: string[] } }, rid: string | undefined, also = false): boolean {
  return !rid || c.rid === rid || (also && !!c.scope.also?.includes(rid))
}
