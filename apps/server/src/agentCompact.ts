/**
 * 대화를 열 때 Claude Code에 넘길 자동 압축 창 (12/2 사용자 결정 「대화 종류별로, 모델 창의 %로」, 시안 i-pct).
 * 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값의 %(중앙 대화 · 그 밖의 대화)를 이 대화 모델의 창에 곱한다.
 * 모델 창은 지난 차례 결과(modelUsage.contextWindow → result 줄의 context.window)에서, 아직 없으면 100만으로 본다.
 */
import { compactPctOf, compactWindowFor, type AgentLimits } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'

/** 이 대화가 지난 차례에 쓴 모델의 창 (없으면 undefined) */
export function modelWindowOf(items: readonly ChatItem[]): number | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'result' && it.context?.window) return it.context.window
  }
  return undefined
}

/** central = 중앙 대화. 그 밖(프로젝트 · 하위 · 앱 고치기 · 피드백 등)은 모두 「그 밖의 대화」의 % */
export const compactWindowOfChat = (limits: AgentLimits | undefined, central: boolean, items: readonly ChatItem[]): number =>
  compactWindowFor(compactPctOf(limits, central), modelWindowOf(items))
