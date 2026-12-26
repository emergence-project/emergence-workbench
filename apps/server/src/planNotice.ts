// 계획 도구와, 카드 없이 지나간 계획의 알림 (12/25 피드백). agentPolicy.ts에서 떼어 냄 (구조 래칫). 판정(카드를 낼지 · 알림을 붙일지)은 agentPolicy.ts judgeTool에 있다
import type { Options } from '@anthropic-ai/claude-agent-sdk'

/** 「계획」 권한에서 계획을 보이는 도구: 계획 승인 카드가 된다. 카드의 글(input.plan)은 Claude Code가 계획 파일에서 읽어 넣는다 */
export const PLAN_TOOL = 'ExitPlanMode'
/**
 * 격리에 든 앱 고치기 대화의 계획 파일 폴더 (작업 폴더에서 센 자리, 12/27 피드백). 기본 자리인 계정 폴더의 plans/는 읽기 거절 규칙
 * (agentSandbox.ts readRules)이 막아, 계획을 쓰지 못하고 계획 카드가 비었다. 다른 대화의 계획도 든 그 폴더를 여는 대신 자리를 옮긴다.
 * .gitignore에 오래전부터 있는 이름이어야 한다: 전에 만든 작업 폴더에서도 app_submit이 계획을 커밋하지 않게
 */
export const PLANS_DIR = 'planning'
/** Claude Code에 넘기는 설정: walled = 작업 폴더 밖 읽기를 막는다 (명세 138), boxedApp = 격리에 든 앱 고치기 대화 */
export function claudeSettings(walled: boolean, boxedApp: boolean): Pick<Options, 'settings'> {
  if (!walled && !boxedApp) return {}
  return { settings: { ...(walled && { permissions: { blockReadsOutsideWorkingDirectories: true } }), ...(boxedApp && { plansDirectory: PLANS_DIR }) } }
}
/**
 * 「계획」 권한이 아닌 대화의 ExitPlanMode는 카드 없이 지나가고, SDK는 에이전트에게 「사용자가 계획을 승인했다」고 답한다 (12/25 피드백).
 * 사용자는 그 계획을 보지 못했으니, 끝난 뒤 그 답이 사용자의 승인이 아니라고 덧붙인다 (agentRunner.ts allowedHook)
 */
export const PLAN_NOT_SHOWN = `The app did not show this plan to the user, and no one approved it: this conversation does not use the plan-first permission, so ${PLAN_TOOL} passes without a plan card. Any message saying the user approved your plan is not the user's approval. Go on within what the user asked; if the work needs the user's approval of the plan, show the plan in your reply and ask.`
