// 차례 계산은 pnpm agent:feedback과 같이 쓰려고 core에 있다 (packages/core/src/feedback-buckets.ts)
// 피드백 울타리(docs/rules/registry.json feedback-fence): 바깥 화면은 core 묶음(@rw/core) 대신 여기서 가져와 이음매가 보이게 한다
export { asksUser, feedbackBucket, needsAnswer, needsConfirm, railCount, stateOf, unansweredComments, userTurn, type FeedbackBucket } from '@rw/core'
