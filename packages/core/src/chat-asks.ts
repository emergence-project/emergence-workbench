/**
 * 에이전트가 사용자에게 묻고 차례를 끝낸 대화 (11/24 피드백 「답해야 하는 대화가 읽기만 했는데 종료 처리된다」).
 * 마지막 내 말 뒤에 에이전트가 쓴 마지막 글이 물음이면, 사용자가 답할 때까지 「내 차례 · 답 기다림」으로 둔다.
 * 읽기만 해서는 풀리지 않고, 저절로 보관하지도 않는다.
 */
import type { ChatItem } from './contract/agentChats.js'

/** 보고 절의 머리 줄: 「## 보고」 (굵게 · 쌍점도 받는다) */
export const REPORT_HEAD = /^\s*(#{1,4}\s*|\*\*)(보고|Report)[:：]?(\*\*)?\s*$/

const parasOf = (text: string) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
/** 어디에 있어도 묻는 말: 물음표, 정하거나 알려 달라는 말 (주세요 · 주시고 · 주시면 …. 이미 한 일인 「주신 · 주셨」은 아니다) */
const CLEAR = /[?？]|(정해|골라|선택해|결정해|답해|알려)\s*주(세요|십시오|시|실)|please (choose|pick|select|decide|confirm|tell me)|let me know/i
/** 문장의 끝에 있으면 묻는 말 */
const ENDING = /(주세요|주십시오|주시겠어요|할까요|될까요|드릴까요|갈까요|볼까요)[.!。]?\s*$/
/** 답할 것이 없는 당부: 「…하지 말아 주세요」 */
const DONT = /말아\s*(주세요|주십시오)[.!。]?\s*$/
/** 당부를 뺀 나머지에 남은 부탁 */
const ASKED = /주(세요|십시오|시|실)|[할될릴갈볼]까요/

/** 문단이 묻는 말인가. 당부로 끝나면 「말아 주…」를 모두 빼고 남은 글에 부탁이 있는지 본다 (한 문장에 함께 있어도) */
const asksIn = (para: string) => CLEAR.test(para)
  || (DONT.test(para) ? ASKED.test(para.replace(/말아\s*주(세요|십시오|시|실)/g, '')) : ENDING.test(para))

/**
 * 사용자에게 묻는 문단이나 줄. 없으면 undefined. 헷갈리면 물음으로 본다: 물음을 놓치면 그 대화가 저절로 보관된다 (12/27).
 * 「## 보고」 절(머리 줄과 이어진 문단)은 중앙에 내는 것이라 끝말(「…주세요」)로는 보지 않고, 물음표나 정하거나 알려 달라는 말(CLEAR)이 있는 줄만 본다.
 * 보고 앞의 끝 문단과, 보고 뒤에 빈 줄을 두고 쓴 끝 문단은 여느 글처럼 본다.
 * clearOnly = 끝말로는 보지 않는다 (다른 PR을 기다리는 차례)
 */
export function askedText(text: string, clearOnly = false): string | undefined {
  const asks = clearOnly ? (p: string) => CLEAR.test(p) : asksIn
  const lines = text.split('\n')
  const head = lines.reduce((h, l, i) => (REPORT_HEAD.test(l) ? i : h), -1)
  const before = parasOf((head < 0 ? lines : lines.slice(0, head)).join('\n')).at(-1)
  if (head < 0) return before && asks(before) ? before : undefined
  const after = parasOf(lines.slice(head + 1).join('\n'))
  const own = after.slice(1).at(-1)
  return [own, before].find((p) => p && asks(p)) ?? after.join('\n').split('\n').filter((l) => CLEAR.test(l)).at(-1)?.trim()
}

export const isQuestion = (text: string): boolean => askedText(text) !== undefined

/** 지금 차례를 시작한 말의 시각 (줄 선 말은 아직 읽지 않아 뺀다) */
export function turnStart(items: readonly ChatItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user' && !it.queued) return it.at
  }
  return undefined
}

/**
 * 마지막 내 말 뒤에 에이전트가 쓴 마지막 글이 물음인가.
 * prWait = 다른 PR을 기다린다고 처리 기록에 적은 차례(turnStart). 그 차례는 누구의 차례도 아니라 끝말(「…주세요」)로는 물음으로 보지 않고, 물음표나 정하거나 알려 달라는 말이 있을 때만 본다 (명세 145, 12/27)
 */
export function agentAsks(items: readonly ChatItem[], prWait?: string): boolean {
  const waits = !!prWait && prWait === turnStart(items)
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return false
    if (it.kind === 'text' && !it.sub) return askedText(it.text, waits) !== undefined
  }
  return false
}
