/**
 * chat_open에서 사용자가 지시한 에이전트 · 모델 · 노력 (12/28 피드백 「에이전트 › 도구 › chat_read #2」).
 * 비운 칸은 설정의 기본이다. 적은 이름을 쓸 수 없으면 다른 것으로 바꾸지 않고 거절하며, 고를 수 있는 이름을 알린다.
 */
import { z } from 'zod'
import { AgentId, CHAT_EFFORTS, ChatModel, type ChatAgents, type ModelChoice } from '@rw/core/contract/agentChats'
import type { OpenPick } from '@rw/core/contract/openPick'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const ONLY = 'Only when the user named one for this conversation; otherwise leave it out and the app\'s defaults apply.'
/** 두 chat_open(중앙 · 주 대화)의 칸. 값은 서버가 확인한다 */
export const PICK_INPUT = {
  agent: z.string().optional().describe(`Agent that runs it: claude-code (default), codex, gemini or an x- agent of this computer. ${ONLY}`),
  model: z.string().max(80).optional().describe(`Model of that agent, by id or by the name the app shows. An unknown one is refused with the names you can pick. ${ONLY}`),
  effort: z.enum(CHAT_EFFORTS).optional().describe(`Effort, claude-code only (codex has it in the model name). ${ONLY}`),
}

/** 대화를 만들 때 넣는 값 */
const Picked = z.object({ agent: AgentId.optional(), model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional() })
export type Picked = z.infer<typeof Picked>
/** 적은 칸만 (비운 칸은 넣지 않는다). 확인을 마친 값에 쓴다 */
export function pickOf(b: OpenPick): Picked {
  const got = Picked.safeParse({ ...(b.agent && { agent: b.agent }), ...(b.model && { model: b.model }), ...(b.effort && { effort: b.effort }) })
  if (!got.success) throw new WorkbenchError(400, t('에이전트 · 모델 · 노력의 값이 맞지 않습니다', 'Invalid agent, model or effort'))
  return got.data
}

export interface PickHost {
  agents(): ChatAgents['agents']
  models(agent?: string): Promise<ModelChoice[]>
  /** 모델을 적지 않은 Claude 대화가 설정에 따라 시작할 모델 */
  startModel(): string
}

/** 쓸 수 있으면 대화에 넣을 값(모델은 목록의 id)을, 아니면 409 */
export async function checkPick(b: OpenPick, host: PickHost): Promise<Picked> {
  const agent = b.agent ?? 'claude-code', claude = agent === 'claude-code'
  if (!claude) {
    const all = host.agents(), ready = all.filter((a) => a.installed && a.login !== false && !a.existingOnly)
    if (!ready.some((a) => a.id === agent)) {
      const can = ready.map((a) => a.id).join(', ') || '-'
      if (all.find((a) => a.id === agent)?.existingOnly) throw new WorkbenchError(409, t(`Gemini CLI는 Gemini API 키가 있을 때만 새 대화를 엽니다. 쓸 수 있는 에이전트: ${can}`, `Not opened: Gemini CLI opens new conversations only with a Gemini API key. Agents you can use: ${can}`))
      throw new WorkbenchError(409, all.find((a) => a.id === agent)?.installed
        ? t(`${agent}에 로그인하지 않아 열지 않았습니다. 쓸 수 있는 에이전트: ${can}`, `Not opened: ${agent} is not signed in. Agents you can use: ${can}`)
        : t(`이 컴퓨터에 ${agent} 에이전트가 없어 열지 않았습니다. 쓸 수 있는 에이전트: ${can}`, `Not opened: there is no agent ${agent} on this computer. Agents you can use: ${can}`))
    }
    if (b.effort) throw new WorkbenchError(409, t(`${agent} 대화는 노력을 따로 정하지 않아 열지 않았습니다. effort를 빼고, 필요하면 model로 고르세요`, `Not opened: a ${agent} conversation takes no separate effort. Leave effort out; pick a model instead if needed`))
  }
  if (!b.model && !b.effort) return pickOf(b)
  const list = await host.models(claude ? undefined : agent)
  let model: string | undefined
  if (b.model) {
    const want = b.model.trim().toLowerCase()
    const hit = list.find((m) => m.value.toLowerCase() === want) ?? list.find((m) => m.name.toLowerCase() === want) ?? list.find((m) => m.value !== 'default' && m.resolved?.toLowerCase() === want)
    if (!hit) {
      throw new WorkbenchError(409, list.length
        ? t(`${agent}에 「${b.model}」 모델이 없어 열지 않았습니다. 고를 수 있는 모델: ${names(list)}`, `Not opened: ${agent} has no model "${b.model}". Models you can pick: ${names(list)}`)
        : t(`${agent}의 모델 목록을 읽지 못해 「${b.model}」 모델이 있는지 확인하지 못했고, 열지 않았습니다. 다시 해 보거나 사용자에게 알리세요`, `Not opened: the models of ${agent} could not be read, so "${b.model}" was not checked. Try again or tell the user`))
    }
    model = hit.value
  }
  const used = model ?? host.startModel(), efforts = list.find((m) => m.value === used)?.efforts
  if (b.effort && efforts && !efforts.some((e) => e === b.effort)) throw new WorkbenchError(409, t(`${used} 모델은 노력 ${b.effort}를 받지 않아 열지 않았습니다. 고를 수 있는 노력: ${efforts.join(', ')}`, `Not opened: ${used} does not take effort ${b.effort}. Efforts you can pick: ${efforts.join(', ')}`))
  return pickOf({ ...b, model })
}

const names = (list: ModelChoice[]): string => list.map((m) => (m.name && m.name !== m.value ? `${m.value} (${m.name})` : m.value)).join(', ')
