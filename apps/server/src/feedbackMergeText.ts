/** 피드백 대화의 PR을 합치지 않았을 때 그 대화에 남기는 글 (agentFeedbackTick.ts가 길어 나눴다) */
import { t } from './i18n.js'

/** 승인한 처리의 결과가 다른 PR이다 */
export const otherResultText = (pr: number, other: string): string => t(
  `승인한 처리는 ${other}을 결과로 적어, 이 대화의 PR #${pr}은 합치지 않았습니다. 합치려면 이 대화에 반영을 #${pr}로 다시 적으라고 말하고, 그 답을 승인해 주세요.`,
  `The approved handling names ${other} as its result, so this conversation's PR #${pr} was not merged. To merge it, tell this conversation to record 반영 again with #${pr}, then approve that answer.`)

/** PR이 바꾼 파일을 잇달아 읽지 못했다 */
export const unreadText = (pr: number): string => t(
  `PR이 바꾼 파일을 읽지 못해 합치지 않았습니다 (#${pr}). 고위험 영역을 고쳤는지 알 수 없습니다. 1분마다 다시 읽는 중이고, 읽히면 이어 갑니다.`,
  `The files this pull request changes could not be read, so the app did not merge it (#${pr}). Whether it touches a high-risk area is unknown. The app reads again every minute and carries on once it can.`)

/** PR이 main과 부딪혔다 */
export const conflictText = (): string => t(
  'PR이 main과 부딪혀 합치지 못했습니다. `app_sync`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.',
  'The PR conflicts with main, so it was not merged. Call `app_sync` to merge main, resolve and commit the conflicts, check and submit again.')
