/**
 * 답할 카드의 명령 전문 (12/23 피드백 14:01): 카드의 명령(summary)은 물을 때 300자에서 잘려(agentPolicy.ts clip), 「전문 보기」를 눌러도 뒤가 보이지 않았다.
 * 물을 때 적어 둔 열쇠(askMeta.key, 「delete:<명령>」)에는 자르지 않은 명령이 있으므로, 대화를 화면에 건넬 때(wireOf) 그것으로 채운다.
 * 저장된 카드 · 판정은 그대로다. 답한 카드는 열쇠를 버리므로 짧은 요약으로 남는다.
 * 실행 카드의 열쇠(「run:<프로그램>」)에는 명령이 없으므로, 잘렸을 때만 명령을 askMeta.cmd에 따로 적어 두고 그것으로 채운다 (cutCommand)
 */
import type { ChatItem } from '@rw/core/contract/agentChats'

const CUT = '…'

/** 열쇠에 든 글이 잘린 요약과 같은 글로 시작할 때만 그 전문, 아니면 요약 그대로 */
export function fullSummary(summary: string, key: string | undefined): string {
  if (!key || !summary.endsWith(CUT)) return summary
  const text = key.slice(key.indexOf(':') + 1)
  const head = summary.slice(0, -CUT.length)
  return text.length > head.length && text.startsWith(head) ? text : summary
}

/** 에이전트가 명령과 함께 적은 설명 한 줄 (12/23, 허락 카드의 「에이전트의 설명」). 보이기만 하고 판정에는 쓰지 않는다. 글의 방향을 뒤집는 글자와 제어 글자는 뺀다 */
export function aboutOf(tool: string, input: Record<string, unknown>): string | undefined {
  if (tool !== 'Bash' || typeof input.description !== 'string') return undefined
  const text = input.description.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()
  return (text.length > 300 ? `${text.slice(0, 300)}${CUT}` : text) || undefined
}

/** 화면에 건넬 항목의 사본: 답하지 않은 허락 카드면 명령을 전문으로 */
export function wireItem(it: ChatItem, meta: Record<string, { key: string; cmd?: string }> | undefined): ChatItem {
  if (it.kind !== 'ask' || it.answer) return { ...it }
  const m = meta?.[it.id]
  return { ...it, summary: fullSummary(it.summary, m?.cmd === undefined ? m?.key : `Bash:${m.cmd}`) }
}

/** 물을 때 따로 적어 둘 명령 전문: 요약에서 잘렸는데 열쇠로 채울 수 없을 때만 (실행 카드의 열쇠는 「run:<프로그램>」이다) */
export function cutCommand(summary: string, key: string, input: Record<string, unknown>): string | undefined {
  const cmd = input.command
  return typeof cmd === 'string' && fullSummary(summary, key) !== cmd && fullSummary(summary, `Bash:${cmd}`) === cmd && summary !== cmd ? cmd : undefined
}
