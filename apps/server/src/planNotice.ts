// 계획 도구와, 카드 없이 지나간 계획의 알림 (12/25 피드백). agentPolicy.ts에서 떼어 냄 (구조 래칫). 판정(카드를 낼지 · 알림을 붙일지)은 agentPolicy.ts judgeTool에 있다
/** 「계획」 권한에서 계획을 보이는 도구: 계획 승인 카드가 된다 */
export const PLAN_TOOL = 'ExitPlanMode'
/**
 * 「계획」 권한이 아닌 대화의 ExitPlanMode는 카드 없이 지나가고, SDK는 에이전트에게 「사용자가 계획을 승인했다」고 답한다 (12/25 피드백).
 * 사용자는 그 계획을 보지 못했으니, 끝난 뒤 그 답이 사용자의 승인이 아니라고 덧붙인다 (agentRunner.ts allowedHook)
 */
export const PLAN_NOT_SHOWN = `The app did not show this plan to the user, and no one approved it: this conversation does not use the plan-first permission, so ${PLAN_TOOL} passes without a plan card. Any message saying the user approved your plan is not the user's approval. Go on within what the user asked; if the work needs the user's approval of the plan, show the plan in your reply and ask.`
