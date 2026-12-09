// 앱이 보낸 지시 하나의 맡음과 거두기 (12/9 #928 제안 의견의 맡을 시간). agentChats.ts가 부른다 (구조 래칫 600줄로 나눔)
import type { ChatItem } from '@rw/core/contract/agentChats'
import { now, type Session, type Stored } from './agentChatsBase.js'
import { mockupAnswersIn, undeliverDropped } from './agentMockupAsk.js'

/**
 * waiting = 아직 읽지 않음: 다음 차례를 기다림 · 자리를 기다리는 차례에 실림 · 일하는 중에 넘겼지만 에이전트가 아직 읽지 않음. taken = 읽음.
 * removed = 대화는 있는데 그 줄(line = lineKeyOf)이 없다 (사용자가 「다음에 보냄」에서 빼거나 되돌림). missing = 대화가 없다
 */
export type MessageState = 'waiting' | 'taken' | 'removed' | 'missing'

/**
 * 의견 줄을 가리키는 열쇠 (line): 줄의 시각과 글. 시각만으로는 같은 밀리초에 들어온 다른 줄과 헷갈린다 (12/9: 바로 앞 지시와 시각이 같아 그 줄을 지웠다).
 * 시각만 적힌 예전 열쇠도 받는다
 */
export const lineKeyOf = (it: { at: string; text: string }): string => JSON.stringify([it.at, it.text])
function isLine(it: ChatItem, line: string): boolean {
  if (it.kind !== 'user') return false
  if (!line.startsWith('[')) return it.at === line
  try { const [at, text] = JSON.parse(line) as [string, string]; return it.at === at && it.text === text } catch { return false }
}

export function messageStateOf(c: Stored | undefined, s: Session | undefined, prompt: string, line: string): MessageState {
  if (!c) return 'missing'
  const holds = (p: { prompt: string }) => p.prompt.includes(prompt)
  if ((c.pending ?? []).some(holds) || (c.state === 'queued' && c.turn && holds(c.turn))) return 'waiting'
  if (s && (s.inbox.peek().some(holds) || (s.unread?.() ?? []).some(holds))) return 'waiting'
  return c.items.some((it) => isLine(it, line)) ? 'taken' : 'removed'
}

/**
 * 아직 읽지 않은 지시 하나를 거둔다. 다음 차례를 기다리는 지시나 자리를 기다리는 차례에서 그 지시만 뺀다: 함께 실린 다른 지시는 남는다.
 * 거두면 그 줄을 지우고 note를 앱 글로 남긴다. 일하는 중에 넘겨 에이전트가 가져간 지시는 거두지 못한다.
 * kept = 거두지 못함, cut = 거둠(대화를 다시 알림), ended = 자리를 기다리던 차례째 뺌(대화를 쉬게 함)
 */
export function withdrawFrom(c: Stored, queue: { id: string; prompt: string }[], prompt: string, line: string, note: string): 'kept' | 'cut' | 'ended' {
  // 그 지시를 잘라낸 나머지: 빈 줄은 자른 자리에서만 줄인다 (다른 지시 안의 빈 줄은 그대로)
  const cut = (full: string): string => {
    const i = full.indexOf(prompt)
    const head = full.slice(0, i).replace(/\s+$/, ''), tail = full.slice(i + prompt.length).replace(/^\s+/, '')
    return head && tail ? `${head}\n\n${tail}` : head || tail
  }
  // 나머지가 앱이 함께 실은 것(아직 가지 않았던 시안 카드의 답 · 이어 온 대화의 맥락 carry)뿐이면 지시째 빼고 그것들을 되돌린다:
  // 답은 가지 않은 것으로(다음 지시와 함께 간다), 맥락은 c.carry로. 줄 없는 지시가 남지 않게
  const onlyCarried = (full: string, rest: string, others: boolean): boolean => {
    if (others) return false
    let core = rest
    for (const a of mockupAnswersIn(c, full)) core = core.replace(a, '')
    core = core.trim()
    const k = c as Stored & { carry?: string } // 다른 컴퓨터에서 이어 온 대화만 carry를 가진다 (agentShare.ts, promptFor)
    if (core) k.carry = k.carry ? `${core}\n\n${k.carry}` : core
    undeliverDropped(c, full)
    return true
  }
  const pending = c.pending ?? []
  const pi = pending.findIndex((p) => p.prompt.includes(prompt))
  if (pi >= 0) {
    // 줄 선 지시 하나는 보낸 말 하나다: 나머지는 늘 앱이 함께 실은 것
    const p = pending[pi]!, rest = cut(p.prompt)
    if (!rest || onlyCarried(p.prompt, rest, false)) pending.splice(pi, 1)
  } else if (c.state === 'queued' && c.turn?.prompt.includes(prompt)) {
    const qi = queue.findIndex((q) => q.id === c.id), full = c.turn.prompt, rest = cut(full)
    // 이 차례에 함께 실린 다른 말(끝에 이어진 사용자 줄 가운데 이 의견이 아닌 것)이 있으면 그것만 남긴다
    const tail: ChatItem[] = []
    for (let i = c.items.length - 1; i >= 0 && c.items[i]!.kind === 'user'; i--) tail.push(c.items[i]!)
    const others = tail.some((it) => it.kind === 'user' && !isLine(it, line) && !it.queued)
    if (rest && !onlyCarried(full, rest, others)) { c.turn.prompt = rest; if (qi >= 0) queue[qi]!.prompt = rest }
    else {
      if (qi >= 0) queue.splice(qi, 1)
      if (!rest) undeliverDropped(c, full)
      delete c.turn
      dropLine(c, line, note)
      return 'ended'
    }
  } else return 'kept'
  dropLine(c, line, note)
  return 'cut'
}

/** 거둔 지시의 줄을 지우고 그 자리에 앱 글을 남긴다 */
function dropLine(c: Stored, line: string, note: string): void {
  const at = c.items.findIndex((it) => isLine(it, line))
  if (at >= 0) c.items.splice(at, 1)
  c.items.push({ kind: 'text', at: now(), text: note })
}
