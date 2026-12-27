/**
 * 에이전트가 사용자에게 묻고 차례를 끝낸 대화 (11/24 피드백 「답해야 하는 대화가 읽기만 했는데 종료 처리된다」).
 * 마지막 내 말 뒤에 에이전트가 쓴 마지막 글이 물음이면, 사용자가 답할 때까지 「내 차례 · 답 기다림」으로 둔다.
 * 읽기만 해서는 풀리지 않고, 저절로 보관하지도 않는다.
 */
import type { ChatItem } from './contract/agentChats.js'

/** 보고 절의 머리 줄: 「## 보고」 (굵게 · 쌍점도 받는다) */
export const REPORT_HEAD = /^\s*(#{1,4}\s*|\*\*)(보고|Report)[:：]?(\*\*)?\s*$/

const endOf = (text: string) => (text.trim().split(/\n\s*\n/).at(-1) ?? '').trim()

/**
 * 물음인지 볼 문단: 마지막 「## 보고」 절을 뺀 글의 끝 문단. 보고는 중앙에 내는 것이라 사용자에게 묻는 말로 보지 않는다 (12/27).
 * 보고의 줄(목록) 뒤에 빈 줄을 두고 따로 쓴 문단은 보고가 아니라 사용자에게 하는 말이다
 */
export function lastParagraph(text: string): string {
  const lines = text.split('\n')
  const head = lines.reduce((h, l, i) => (REPORT_HEAD.test(l) ? i : h), -1)
  if (head < 0) return endOf(text)
  const last = endOf(text)
  const inReport = last.split('\n').some((l) => REPORT_HEAD.test(l)) || /^([-*•]|\d+[.)])\s/.test(last)
  return inReport ? endOf(lines.slice(0, head).join('\n')) : last
}

/** 끝 문단이 사용자에게 묻거나 정해 달라는 말인가. 「…하지 말아 주세요」는 답할 것이 없는 당부라 물음이 아니다 (12/27) */
export function isQuestion(text: string): boolean {
  const last = lastParagraph(text)
  if (!last) return false
  if (/[?？]/.test(last)) return true
  if (/말아\s*(주세요|주십시오)[.!。]?\s*$/.test(last)) return false
  return /(주세요|주십시오|주시겠어요|할까요|될까요|드릴까요|갈까요|볼까요|please (confirm|choose|decide|let me know)|let me know)[.!。]?\s*$/i.test(last)
}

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
 * prWait = 다른 PR을 기다린다고 처리 기록에 적은 차례(turnStart). 그 차례는 누구의 차례도 아니라 끝말(「…주세요」)로는 물음으로 보지 않고, 물음표가 있을 때만 본다 (명세 145, 12/27)
 */
export function agentAsks(items: readonly ChatItem[], prWait?: string): boolean {
  const waits = !!prWait && prWait === turnStart(items)
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return false
    if (it.kind === 'text' && !it.sub) return waits ? /[?？]/.test(lastParagraph(it.text)) : isQuestion(it.text)
  }
  return false
}
