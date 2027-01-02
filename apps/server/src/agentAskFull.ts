/**
 * 답할 카드의 명령 전문 (12/23 피드백 14:01): 카드의 명령(summary)은 물을 때 300자에서 잘려(agentPolicy.ts clip), 「전문 보기」를 눌러도 뒤가 보이지 않았다.
 * 물을 때 적어 둔 열쇠(askMeta.key, 「delete:<명령>」)에는 자르지 않은 명령이 있으므로, 대화를 화면에 건넬 때(wireOf) 그것으로 채운다.
 * 저장된 카드 · 판정은 그대로다. 답한 카드는 열쇠를 버리므로 짧은 요약으로 남는다.
 * 실행 카드의 열쇠(「run:<프로그램>」)처럼 명령이 없는 것은 물을 때 명령을 따로 적어 두고(askMeta.cmd, cutCommand) 그것으로 채운다
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { canUndo } from './fileChanges.js'

const CUT = '…'

/** 열쇠에 든 글이 잘린 요약과 같은 글로 시작할 때만 그 전문, 아니면 요약 그대로 */
export function fullSummary(summary: string, key: string | undefined): string {
  if (!key || !summary.endsWith(CUT)) return summary
  const text = key.slice(key.indexOf(':') + 1)
  const head = summary.slice(0, -CUT.length)
  return text.length > head.length && text.startsWith(head) ? text : summary
}

/** 물을 때 따로 적어 둘 명령 전문: 요약이 그 명령을 자른 것이고 열쇠로는 채울 수 없을 때만 */
export function cutCommand(summary: string, key: string, input: Record<string, unknown>): string | undefined {
  const cmd = input.command
  if (typeof cmd !== 'string' || fullSummary(summary, key) !== summary) return undefined
  return fullSummary(summary, `Bash:${cmd}`) !== summary ? cmd : undefined
}

/**
 * 물을 때 따로 적어 둘 입력 전문: 따로 다루지 않는 도구(Workflow 등)의 요약은 「도구 · 입력 JSON의 앞부분」이라(agentPolicy.ts describeStep),
 * 잘렸으면 무엇을 시키는지 알 수 없다 (1/2 피드백: 중앙이 스크립트를 읽지 못하고 답했다).
 * 칸마다 「이름:」 아래에 값을 두 칸 들여 적는다. 줄바꿈은 살리고, 값 안의 글이 다른 칸이나 앱이 적은 줄로 보이지 않는다
 */
export function cutInput(summary: string, input: Record<string, unknown>): string | undefined {
  const at = summary.indexOf(' · ')
  if (at < 0 || !summary.endsWith(CUT)) return undefined
  const head = summary.slice(at + 3, -CUT.length)
  if (!head.startsWith('{') || !JSON.stringify(input).startsWith(head)) return undefined
  const fields = Object.entries(input).map(([k, v]) => `${k}:\n${(typeof v === 'string' ? v : JSON.stringify(v, null, 2) ?? '').split(/\r\n|\r|\n/).map((l) => `  ${l}`).join('\n')}`)
  return [summary.slice(0, at), ...fields].join('\n')
}

/** 화면과 읽기 도구(chat_read)에 건넬 항목의 사본: 답하지 않은 허락 카드면 명령 · 입력을 전문으로, 되돌릴 기록이 없어진 옮긴 줄이면 그 표시를 */
export function wireItem(it: ChatItem, meta: Record<string, { key: string; cmd?: string; full?: string }> | undefined): ChatItem {
  if (it.kind === 'moved' && !it.answer && !canUndo(it.undo)) return { ...it, stale: true }
  if (it.kind !== 'ask' || it.answer) return { ...it }
  const m = meta?.[it.id]
  if (m?.full !== undefined) return { ...it, summary: m.full }
  return { ...it, summary: fullSummary(it.summary, m?.cmd === undefined ? m?.key : `Bash:${m.cmd}`) }
}
