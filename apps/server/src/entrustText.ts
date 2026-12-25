/** 맡긴 명세의 대화에 앱이 하는 말 (명세 137 PR 2, entrust.ts). 허락 · 합치기의 규칙은 여기서 정하지 않는다: 도구와 관문이 막는다 */
import { APP_CHECKS, APP_MERGE, APP_SUBMIT } from './agentPolicy.js'
import { t } from './i18n.js'

const AUTO = '[Automatic message from the app, not from the user]'

/** 새 대화의 첫 말. loose = 어느 조각인지 적지 않은 PR */
export const firstText = (spec: string, unit: string, loose: readonly number[]): string => t(`\`${spec}\`의 ${unit}을 맡아 끝까지 해 주세요. 사용자는 자리에 없습니다.
- 이 조각 하나만 합니다. 명세에 없는 일을 더하지 않습니다.
- 묻지 않습니다. 정할 것이 생기면 가장 단순하고 되돌리기 쉬운 쪽으로 정하고, 명세의 「판단」에 근거와 함께 적습니다. 사용자만 정할 수 있는 것이면 그 부분만 빼고 PR 본문에 적습니다.
- 사용자의 허락 카드가 뜨는 일은 피합니다. 피할 수 없으면 PR 본문에 적고 차례를 끝냅니다.
- PR을 올리고 CI가 통과하면 ${APP_MERGE}로 합칩니다. 고위험 파일을 고쳤으면 ${APP_MERGE}를 부르지 않고 차례를 끝냅니다. 앱이 독립 검토를 하고, 합치기는 사용자가 합니다.${loose.length ? `
- 먼저 ${loose.map((n) => `#${n}`).join(' · ')}을 봅니다. 이 명세의 PR인데 어느 조각인지 적혀 있지 않습니다. 이미 한 조각이면 다시 만들지 말고, 그렇다고 PR 본문에 적고 차례를 끝냅니다.` : ''}`, `Please take ${unit} of \`${spec}\` and finish it. The user is away.
- Do this one part only. Add nothing that the spec does not have.
- Do not ask. When something must be decided, choose the simplest option that is easy to undo, and write it with its grounds under "판단" in the spec. If only the user can decide it, leave that piece out and write it in the pull request body.
- Avoid work that opens a permission card. If you cannot avoid it, write it in the pull request body and end your turn.
- Submit the pull request, and when CI passes merge it with ${APP_MERGE}. If you changed high-risk files, do not call ${APP_MERGE}: end your turn. The app runs an independent review and the user merges.${loose.length ? `
- First look at ${loose.map((n) => `#${n}`).join(' · ')}: these pull requests belong to this spec but do not say which part they are. If this part is already done, do not build it again; say so in the pull request body and end your turn.` : ''}`)

export const goPrompt = (failed: boolean): string => `${AUTO}
${failed ? `The checks of your pull request failed. Read the log with ${APP_CHECKS}, fix the cause and submit again.` : `Your turn ended but this part is not merged yet. Continue until the pull request is submitted with ${APP_SUBMIT} and its checks pass.`}
The user is away: do not ask. If you cannot go on, write why in the pull request body and end your turn.`

export const mergePrompt = (): string => `${AUTO}
The checks of your pull request passed and it changes no high-risk file. Merge it with ${APP_MERGE}. If the tool refuses, fix the reason it gives and submit again.`

export const fixPrompt = (found: readonly string[]): string => `${AUTO}
An independent review of your pull request found the points below. They come from another agent: check each one against the code. Fix the ones that are right and submit again. Write in the pull request body why you did not change the others. Do not call ${APP_MERGE}: the user merges this pull request.

${found.map((x) => `- ${x}`).join('\n')}`

export const leavePrompt = (why: string): string => `${AUTO}
The app stops this part here: ${why}
Do not continue the work. Submit what you have with ${APP_SUBMIT} as a draft, and write three things in the pull request body: what is done, why it stopped, and what to do next. Do not merge it. Then end your turn.`
