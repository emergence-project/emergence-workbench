/**
 * 앱이 다시 켜지며 끊긴 명령 (2026-11-30 피드백 「앱 다시 시작 · 반영 대기」).
 * 차례가 도는 중에 앱이 다시 켜지면 그때 돌던 명령은 결과 없이 끝난다. 대화에는 「명령」 줄만 남아 끝났는지 모르고,
 * 다시 켜진 뒤 저절로 이어 간 에이전트가 같은 명령(push · 합치기 · 지우기)을 그대로 다시 돌릴 수 있었다.
 * 실행기는 도구 결과가 오면 그 단계 줄에 done을 적고(agentChatsRun.ts, Claude의 tool_result · ACP의 tool_call_update), 여기서는 저장된 대화 줄만 보고 끊긴 명령을 찾는다.
 * 줄을 다는 곳은 agentChatsBase.ts(앱이 켜질 때 대화를 읽는 곳), 이어 가는 말에 안내를 붙이는 곳은 agentChats.ts resumeRestarted다.
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'

/** 끊기면 결과를 확인해야 하는 도구: 셸 명령(모든 실행기의 셸은 Bash로 온다, agentAcp.ts)과 앱 고치기 대화의 올리기 · 합치기 */
const COMMAND_TOOLS = new Set(['Bash', 'app_submit', 'app_merge'])
/** 명령 머리의 길이 */
const HEAD = 80

/** 명령 머리: 첫 줄을 HEAD 글자까지 */
export function commandHead(summary: string): string {
  const line = summary.split('\n').find((l) => l.trim())?.trim() ?? ''
  return line.length > HEAD ? `${line.slice(0, HEAD)}…` : line
}

/** 여기서 거꾸로 읽기를 멈추는 줄: 주 에이전트의 글 · 생각 · 차례 끝 · 오류(멈춤) · 이미 단 끊긴 줄. 그 앞의 단계는 결과가 돌아왔거나 이미 다룬 것이다 */
const STOP = new Set<ChatItem['kind']>(['text', 'think', 'result', 'error', 'interrupted'])

/**
 * 돌던 차례의 끝에 결과 없이 남은 명령 (먼저 부른 것부터).
 * 대화의 끝에서 거꾸로 읽어 주 에이전트의 글 · 생각 · 차례 끝 · 오류 · 끊긴 줄이 나올 때까지의 단계 줄을 본다. 그 사이에 끼는 줄
 * (일하는 중에 보낸 지시 · 우회 실행 · 고침 · 곁 질문 · 사용량 · 요약 · 할 일 · 카드 · 하위 에이전트의 줄)은 건너뛴다.
 * - 단계 줄의 done (실행기가 호출 id를 주면 결과가 올 때 적는다, agentChatsRun.ts): true면 끝난 것, false면 결과 없이 끊긴 것이다.
 * - done이 없는 단계 (이 칸이 생기기 전에 적은 대화): 끝났는지 모르니 그 차례의 마지막 단계가 명령일 때 그 하나만 센다.
 * - 허락을 받지 못한 카드 · 앱이 막은 일이 가리키는 명령은 돌지 않았으니 뺀다 (하위 에이전트의 카드 · 막은 일은 주 에이전트의 명령을 빼지 않는다).
 */
export function interruptedCommands(items: readonly ChatItem[]): { tool: string; command: string }[] {
  const out: { tool: string; command: string }[] = []
  /** 돌지 않은 호출: 도구마다 아직 빼야 할 수 (카드 · 막은 일은 그 단계 줄 뒤에 온다) */
  const notRun = new Map<string, number>()
  /** 주 에이전트의 단계를 하나라도 지났나 (done이 없는 옛 단계는 마지막 하나만 본다) */
  let seenStep = false
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (STOP.has(it.kind) && !(it.kind === 'text' && it.sub)) break
    if ((it.kind === 'ask' || it.kind === 'blocked') && !it.sub) {
      if (it.kind === 'blocked' || (it.answer !== 'allow' && it.answer !== 'always')) notRun.set(it.tool, (notRun.get(it.tool) ?? 0) + 1)
      continue
    }
    if (it.kind !== 'step' || it.sub) continue
    const last = !seenStep
    seenStep = true
    const skip = notRun.get(it.tool) ?? 0
    if (skip > 0) { notRun.set(it.tool, skip - 1); continue }
    if (!COMMAND_TOOLS.has(it.tool) || it.done === true || (it.done === undefined && !last)) continue
    out.unshift({ tool: it.tool, command: commandHead(it.summary) || it.tool })
  }
  return out
}

/** 대화에 보이는 한 줄 (옅은 앱 줄) */
export const interruptedLine = () => t('앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름', 'This command was cut off when the app restarted · result unknown')

/**
 * 저절로 이어 가는 말에 붙이는 안내: 끊긴 명령의 결과를 모르니 먼저 지금 상태를 보고, 무언가를 바꾸는 명령은 그냥 다시 돌리지 않는다.
 * 새로 깨우는 길을 만들지 않고 resumeRestarted의 말에만 붙는다
 */
export function interruptedPrompt(cmds: readonly { tool: string; command: string }[]): string {
  if (!cmds.length) return ''
  const list = cmds.map((c) => `\n- ${c.tool === 'Bash' ? '' : `${c.tool} `}\`${c.command}\``).join('')
  return t(
    `\n\n앱이 다시 켜질 때 돌던 명령이 끊겼습니다. 그 결과는 모릅니다:${list}\n먼저 지금 상태를 확인하세요(git status · git log · gh pr view 등). 무언가를 바꾸는 명령(push · merge · gh pr merge · app_submit · app_merge · 지우기)은 그냥 다시 돌리지 마세요: 이미 되었는지 확인하고, 되지 않았을 때만 다시 합니다.`,
    `\n\nThese commands were running when the app restarted, and their result is unknown:${list}\nCheck the current state first (git status, git log, gh pr view and so on). Do not simply run commands that change things again (push, merge, gh pr merge, app_submit, app_merge, deletes): check whether they already took effect, and run them again only if they did not.`,
  )
}
