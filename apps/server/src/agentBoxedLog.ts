/**
 * 격리에 든 대화의 셸 명령 기록 (12/25, 명세 134 C6). 허락 카드가 없으므로 무엇이 돌았고 어떻게 끝났는지를 단계 줄에 남긴다.
 * 요약(describeStep)은 300자에서 자르고 결과는 적지 않았다. 대화 파일이 커지지 않게 명령과 결과의 길이에 한도를 둔다.
 * 열쇠 · 토큰 꼴은 가려서 적는다. 다른 컴퓨터로 올리는 대화(agentShare.ts shareItems)에는 단계 줄이 들지 않아 결과도 나가지 않는다
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { maskSecrets } from './mcpCentralRead.js'

type Step = Extract<ChatItem, { kind: 'step' }>

/** 명령은 앞쪽을, 결과는 끝쪽(오류가 있는 곳)을 남긴다 */
export const COMMAND_MAX = 4000
export const OUTPUT_MAX = 1500
/** 한 대화에 남기는 명령과 결과를 모두 더한 글자 수. 넘으면 오래된 줄의 것부터 버린다 (단계 줄과 요약은 남는다) */
export const LOG_MAX = 300_000

export function trimBoxed(items: ChatItem[]): void {
  let left = LOG_MAX
  for (const i of [...items].reverse()) {
    if (i.kind !== 'step' || !(i.command || i.output)) continue
    left -= (i.command?.length ?? 0) + (i.output?.length ?? 0)
    if (left < 0) { delete i.command; delete i.output }
  }
}

/** 단계 줄을 적을 때: 요약이 줄인 명령이면 전체 글 */
export function boxedCommand(summary: string, command: string): Pick<Step, 'command'> {
  if (command === summary) return {}
  const all = maskSecrets(command)
  return { command: all.length > COMMAND_MAX ? `${all.slice(0, COMMAND_MAX)}…` : all }
}

/** 결과가 돌아왔을 때 */
export function boxedResult(e: { text?: string; failed?: boolean }): Pick<Step, 'output' | 'failed'> {
  const text = maskSecrets(e.text?.trim() ?? '')
  return { ...(text && { output: text.length > OUTPUT_MAX ? `…${text.slice(-OUTPUT_MAX)}` : text }), ...(e.failed && { failed: true }) }
}
