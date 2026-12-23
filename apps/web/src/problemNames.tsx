import type { AttemptState, ClaimSide, FlowAnswer, FlowException } from './api/problems'
import { t } from './i18n'
import { Tag } from './parts/Tag'

// 흐름 화면이 함께 쓰는 이름 (Problems.tsx · ProblemChart.tsx · ProblemExceptions.tsx)

/** 시도의 상태 */
export const ATTEMPT_NAME: Record<AttemptState, string> = { candidate: t('후보', 'Candidate'), active: t('진행', 'Working'), reported: t('판정 대기', 'To judge'), holds: t('성립', 'Holds'), dropped: t('폐기', 'Dropped') }

/** 흐름을 닫을 때의 답 */
export const ANSWER_NAME: Record<FlowAnswer, string> = { yes: t('예', 'Yes'), no: t('아니오', 'No') }
/** 주장이 질문의 어느 쪽을 받치나. 방향 보고의 칸 이름과 같은 말 */
export const SIDE_NAME: Record<ClaimSide, string> = { for_yes: t('예 근거', 'For yes'), for_no: t('아니오 근거', 'For no'), neither: t('무관', 'For neither') }
/** 예외 기록의 종류 */
export const EXCEPTION_NAME: Record<FlowException['kind'], string> = {
  refused: t('거절', 'Refused'), warned: t('경고', 'Warned'), 'no-claim': t('진술 불가', 'No claim'), 'no-verdict': t('판정 불가', 'No verdict'),
  'needs-user': t('결정 필요', 'Needs a decision'), workaround: t('우회', 'Workaround'), other: t('기타', 'Other'),
}

/** 진술 뒤에 붙는 태그: 예 근거 · 아니오 근거 · 무관 */
export function SideTag({ side }: { side?: ClaimSide }) {
  return side ? <Tag className="pb-side">{SIDE_NAME[side]}</Tag> : null
}

/** 흐름은 읽기만 한다 (명세 113): 새 질문은 작업에서 */
export function ReadOnlyNote() {
  return <p className="pb-gate" data-ui="흐름 안내">{t('흐름은 읽기만 합니다. 새 질문은 「작업」에서 시작합니다.', 'Flows are read-only. Start new questions in "Tasks".')}</p>
}
