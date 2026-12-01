// 사용자 차례인 대화가 무엇을 기다리는지 한 줄 (11/30 화면 결정 5 C): 대화 목록 줄 아래 옅은 한 줄에 기다리는 카드의 첫 줄을 그대로 보인다.
// 상태 이름은 「사용자 대기」 하나이고(11/30 사용자 결정), 무엇을 기다리는지는 이 줄(화면이 「허락: · 계획: · 질문:」 머리를 붙임)이 보인다
import type { ChatItem, ChatRow } from '@rw/core/contract/agentChats'

/** 목록 줄에는 한 줄만 보이므로 길게 보내지 않는다 (화면이 말줄임) */
export const WAITING_MAX = 160

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const cut = (s: string) => (s.length > WAITING_MAX ? `${s.slice(0, WAITING_MAX - 1)}…` : s)
/** 빈 줄 · 마크다운 머리 기호(#, -, *, 1.)를 빼고 처음 글이 있는 줄 */
const firstLine = (s: string) => s.split('\n').map((l) => l.replace(/^\s*(#{1,6}\s+|[-*]\s+|\d+[.)]\s+)/, '').trim()).find(Boolean) ?? ''

/**
 * wait = 행의 wait(보이는 허락 · 계획 카드가 있을 때), asks = 에이전트가 묻고 끝낸 대화.
 * 허락은 명령 · 요약의 첫 줄, 계획은 첫 줄, 물음은 마지막 에이전트 글의 끝 문단(물음이 있는 곳)
 */
export function waitingOf(items: readonly ChatItem[], { wait, asks }: { wait?: ChatRow['wait']; asks?: boolean }): ChatRow['waiting'] {
  if (wait === 'feedback') {
    // 피드백 카드 (12/1): 올리려는 글의 위치와 첫 줄
    const it = [...items].reverse().find((x) => x.kind === 'feedback' && !x.answer)
    const text = it?.kind === 'feedback' ? cut(oneLine(`${it.fb.target} · ${firstLine(it.fb.text)}`)) : ''
    return text ? { kind: 'feedback', text } : undefined
  }
  if (wait) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]!
      // 시안 카드와 허락 · 계획 카드가 함께 열려 있으면 행의 wait가 고른 쪽 (agentChatsBase.ts rowOf)
      if (it.kind !== 'ask' || it.answer || (wait === 'mockup') !== !!it.mockup) continue
      const text = cut(oneLine(it.plan !== undefined ? firstLine(it.plan) : it.mockup ? it.mockup.files.join(' · ') : firstLine(it.summary)))
      return text ? { kind: it.mockup ? 'mockup' : it.plan !== undefined ? 'plan' : 'ask', text } : undefined
    }
    return undefined
  }
  if (!asks) return undefined
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return undefined
    if (it.kind !== 'text' || it.sub) continue
    const paras = it.text.trim().split(/\n\s*\n/)
    const text = cut(oneLine(paras[paras.length - 1] ?? ''))
    return text ? { kind: 'question', text } : undefined
  }
  return undefined
}
