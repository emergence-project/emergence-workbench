/**
 * 프로젝트의 내 차례 수 (11/26 "수가 서로 다른 곳"): 한 가지는 사이드바의 한 줄에서만 센다.
 * 「기록」 = 에이전트가 물은 기록 + 판단할 작업(+ 검토 문서), flow = 확장이 내는 차례(지금은 0),「수정 검토」 = 정할 제안(노트에 들어간 고침 · 아직 넣지 않은 제안 · 옛 수정 요청)마다 하나 (12/27, 그 전에는 노트마다 하나).
 * 줄의 합(total)이 레일의 프로젝트 배지(서버 research-issues의 counts, 검토할 문서 포함 12/12) · 기록 화면의 탭 「내 차례」와 같다. 남은 할 일은 내가 적은 일이라 여기에 넣지 않는다
 */
import type { EditList } from '@rw/core/contract/agentEdits'
import { plural, t } from './i18n'

/**
 * 「내 차례」 한 셈 (명세 59): 에이전트가 물은 기록 + 판단할 지시 + 검토할 문서. 결정할 흐름과 확인만 남은 지시는 넣지 않는다.
 * 사이드바 기록 줄 · 현황 화면 · 기록 화면 · 오른쪽 기록 칸이 이 함수로 센다
 */
export function myTurnCount({ ask, task, review = 0 }: { ask: number; task: number; review?: number }): number {
  return ask + task + review
}

/** 검토할 것이 있는 노트를 하나씩: 고친 곳 · 수정 요청 · 내 문단에 대한 제안이 함께 있어도 한 줄 (홈의 위젯) */
export function editNotes(list: Pick<EditList, 'reviews' | 'attempts' | 'suggestions'> | undefined) {
  const notes = new Map<string, { key: string; title: string; changes: number; attempts: number; suggestions: number; summary?: string }>()
  const at = (x: { key: string; title: string }) => {
    const found = notes.get(x.key) ?? { key: x.key, title: x.title, changes: 0, attempts: 0, suggestions: 0 }
    notes.set(x.key, found)
    return found
  }
  for (const r of list?.reviews ?? []) at(r).changes += r.changes
  for (const a of list?.attempts ?? []) { const n = at(a); n.attempts++; n.summary = a.summary ?? n.summary }
  for (const s of list?.suggestions ?? []) at(s).suggestions++
  return [...notes.values()]
}
export type EditNote = ReturnType<typeof editNotes>[number]
/** 노트 줄의 둘째 줄: 「제안 5 · 수정 요청 · <에이전트가 적은 요약>」 */
export const editNoteSub = (n: EditNote) => [
  n.changes + n.suggestions ? t(`제안 ${n.changes + n.suggestions}`, plural(n.changes + n.suggestions, 'suggestion')) : '',
  n.attempts ? n.summary ? t(`수정 요청 · ${n.summary}`, `Edit request: ${n.summary}`) : t('수정 요청', 'Edit request') : '',
].filter(Boolean).join(' · ')
/** 「수정 검토」의 수: 정할 제안의 수 (서버 research-issues와 같은 셈, agentEditsStore.ts byProject) */
export function editReviewCount(list: Parameters<typeof editNotes>[0]): number {
  return editNotes(list).reduce((n, x) => n + x.changes + x.suggestions + x.attempts, 0)
}

/** tasks · memo: 「기록」의 하위 줄 「작업」 · 「메모 · 할 일 · 질문」의 배지 (명세 108). 접으면 부모 줄이 합계 records를 보인다. 검토할 문서는 메모 화면 맨 위에 있어 memo에 든다 */
export interface TurnParts { records: number; tasks: number; memo: number; flow: number; edit: number; total: number }
export function turnParts({ ask, task, flow, edit, review = 0 }: { ask: number; task: number; flow: number; edit: number; review?: number }): TurnParts {
  const records = myTurnCount({ ask, task, review })
  return { records, tasks: task, memo: myTurnCount({ ask, task: 0, review }), flow, edit, total: records + flow + edit }
}

/**
 * 탭 머리 「내 차례」 수의 툴팁. flow = 확장이 내는 차례(usePluginTurns)의 합: 흐름이 읽기 전용이 된 뒤(명세 113) 내는 확장이 없어 늘 0이므로, 0이면 그 조각을 보이지 않는다
 */
export function turnTip({ ask, task, flow, edit, review = 0 }: { ask: number; task: number; flow: number; edit: number; review?: number }): string {
  return t(
    `내 차례: 에이전트가 물은 기록 ${ask} · 작업 결과 ${task}${review ? ` · 검토할 문서 ${review}` : ''}${flow ? ` · 흐름 결정 ${flow}` : ''} · 수정 검토 ${edit}`,
    `Your turn: ${plural(ask, 'agent question')}, ${plural(task, 'task result')}${review ? `, ${plural(review, 'document to review')}` : ''}${flow ? `, ${plural(flow, 'flow decision')}` : ''}, ${plural(edit, 'edit review')}`,
  )
}
