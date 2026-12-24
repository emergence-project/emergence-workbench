// 형식 2 작업의 1절(목표 · 완료 조건 · 계획)을 소제목(###)마다 나누고 다시 잇는다. 「새 대화에 맡기기」 카드가 칸마다 고치고, 서버가 완료 조건이 있는지 본다.

export type PlanKind = 'goal' | 'end' | 'plan'
/** 1절의 한 토막. head = 파일에 적힌 소제목 그대로(소제목 앞의 글은 빈 글), kind = 앱이 아는 소제목 */
export interface PlanPart { head: string; text: string; kind?: PlanKind }

/** 앞이 지금 이름이고, 뒤는 전에 쓴 이름이다: 옛 작업 문서도 전처럼 읽는다 (명세 133 C37) */
const HEADS: Record<PlanKind, readonly string[]> = { goal: ['목표', 'Goal'], end: ['완료 조건', 'Done condition', '끝낼 조건', 'End condition'], plan: ['계획', 'Plan'] }
const KINDS = ['goal', 'end', 'plan'] as const
const kindOf = (head: string): PlanKind | undefined => KINDS.find((k) => HEADS[k].includes(head))

/** 소제목마다 나눈다. 코드 울타리 안의 ###는 소제목이 아니다 */
export function planParts(plan: string): PlanPart[] {
  const parts: { head: string; lines: string[] }[] = [{ head: '', lines: [] }]
  let fence: string | undefined
  for (const line of plan.replace(/\r\n/g, '\n').split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (mark?.[1]) {
      if (!fence) fence = mark[1]
      else if (mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2]?.trim()) fence = undefined
    }
    const head = fence ? undefined : /^### +(.+?)[ \t]*$/.exec(line)?.[1]
    if (head) parts.push({ head, lines: [] })
    else parts.at(-1)?.lines.push(line)
  }
  return parts.map(({ head, lines }) => {
    const kind = kindOf(head)
    return { head, text: lines.join('\n').replace(/^(?:[ \t]*\n)+|\s+$/g, ''), ...(kind && { kind }) }
  }).filter((p) => p.head || p.text)
}

/** 고칠 칸: 있는 토막은 차례 그대로 두고, 없는 목표 · 완료 조건 · 계획은 빈 칸으로 더한다. 소제목 없는 글이 있으면 그것이 목표라 빈 목표 칸은 더하지 않는다 */
export function planFields(plan: string, nameOf: (k: PlanKind) => string): PlanPart[] {
  const out = planParts(plan)
  let at = out[0] && !out[0].head ? 1 : 0
  for (const kind of KINDS) {
    const i = out.findIndex((p) => p.kind === kind)
    if (i >= 0) { at = i + 1; continue }
    if (kind === 'goal' && out[0] && !out[0].head) continue
    out.splice(at++, 0, { head: nameOf(kind), text: '', kind })
  }
  return out
}

/** 다시 잇는다. 빈 토막은 소제목도 적지 않는다 */
export const joinPlan = (parts: readonly PlanPart[]): string =>
  parts.filter((p) => p.text.trim()).map((p) => (p.head ? `### ${p.head}\n\n${p.text.trim()}` : p.text.trim())).join('\n\n')

/** 완료 조건을 적었나 */
export const planHasEnd = (plan: string): boolean => planParts(plan).some((p) => p.kind === 'end' && !!p.text)
