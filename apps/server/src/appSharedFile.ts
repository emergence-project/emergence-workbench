/**
 * 다른 앱 고치기 대화가 고쳤고 그 PR이 아직 합쳐지지 않은 파일 (agentPolicy.ts judgeApp).
 * 격리 밖의 대화는 막는다. 격리가 실제로 걸린 대화는 고치게 두고 에이전트에게 알린다 (12/25 사용자 결정, 명세 134 Q2):
 * 저마다 제 clone에서 고치므로 서로 덮어쓰지 않고, 부딪힘은 합칠 때 git이 잡는다
 */
import type { Verdict } from './agentPolicy.js'
import { t } from './i18n.js'

/** 막는 답 */
export const sharedDeny = (other: string, file: string): Verdict => ({
  kind: 'deny',
  reason: t(`다른 앱 고치기 대화(「${other}」)가 고친 파일이라 합칠 때 부딪힙니다: ${file}`, `Another app conversation ("${other}") changed ${file}; both would collide when merging`),
  message: `Another app conversation ("${other}") has changed ${file} and its pull request is not merged yet. Do not change this file now: finish without it, or tell the user that it has to wait until that pull request merges.`,
})

/** 보통 판정에 붙이는 알림. 막힌 판정에는 붙이지 않는다 */
export function withSharedNote(v: Verdict, other: string, file: string): Verdict {
  if (v.kind === 'deny') return v
  return { ...v, note: `Another app conversation ("${other}") has also changed ${file}, and its pull request is not merged yet. Your edit was made in this conversation's own copy. Keep your change to this file small, and tell the user about the overlap in your report. If the other pull request merges first, call mcp__workbench__app_sync, merge origin/main into your branch and resolve the conflict before you merge yours.` }
}
