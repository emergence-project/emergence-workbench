/**
 * 자동 요약 뒤 다시 붙이는 과제 · 결정 (12/1 피드백 「하위 대화」): 맥락을 요약하면 처음 지시와 그 뒤에 정한 세부가 흐려진다.
 * Claude Code가 요약을 마치면(SessionStart source compact, agentRunner.ts) 이 글을 맥락에 덧붙인다.
 * 대화 파일의 원문에서 뽑는다: 첫 지시(과제), 그 뒤의 지시, 허락 카드에 남긴 말 · 계획 승인 · 시안에서 고른 안(결정).
 * 앱이 스스로 넣은 줄(auto · 보고 부탁 · 다시 켜져 이은 말)은 빼고, 길면 첫 지시와 최근 것을 남긴다.
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { speaker } from './agentRelay.js'

/** 한 줄의 최대 글자 수 (첫 지시는 더 길게) */
const LINE_MAX = 1500
const TASK_MAX = 6000
/** 첫 지시를 뺀 나머지의 합 */
const REST_MAX = 8000

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)} …(cut)` : s)

/** 결정 한 줄 (사용자 · 중앙이 정한 것만) */
function decisionOf(it: ChatItem): string | undefined {
  if (it.kind === 'user') return it.auto || it.nudge || it.resumed ? undefined : `${speaker(it)}: ${it.text.trim()}`
  if (it.kind !== 'ask' || !it.answer || it.expired) return undefined
  const who = it.by === 'central' ? 'Central' : 'User'
  const said = it.note ? `: ${it.note}` : ''
  if (it.mockup) {
    if (it.answer === 'deny') return `${who} rejected the mockups "${it.summary}"${said}`
    const n = it.choice ?? 0
    return `${who} chose option ${n + 1}${it.mockup.options[n] ? ` (${it.mockup.options[n]})` : ''} of the mockups "${it.summary}"${said}`
  }
  if (it.plan !== undefined) return it.answer === 'deny' ? `${who} did not approve a plan${said}` : `${who} approved the plan:\n${it.plan.trim()}`
  return it.note ? `${who} ${it.answer === 'deny' ? 'declined' : 'allowed'} "${it.summary}" and said: ${it.note}` : undefined
}

/** 다시 붙일 글. 지시가 하나도 없으면 undefined */
export function anchorOf(items: readonly ChatItem[]): string | undefined {
  const words = wordsOf(items)
  return words && `The conversation was just summarized. These are the original words of this conversation, kept by the app so the task and the agreed details survive the summary. They take precedence over the summary where the two differ.\n\n${words}`
}

/** 과제 · 결정의 원문. 다른 에이전트에게 일을 넘길 때도 이 글을 준다 (agentHandOver.ts) */
export function wordsOf(items: readonly ChatItem[]): string | undefined {
  const lines = items.flatMap((it) => { const d = decisionOf(it); return d ? [d] : [] })
  if (!lines.length) return undefined
  const [task, ...rest] = lines
  // 최근 것부터 담는다: 길면 오래된 중간 것을 뺀다
  const kept: string[] = []
  let size = 0
  for (const l of [...rest].reverse()) {
    const x = cut(l, LINE_MAX)
    if (size + x.length > REST_MAX) break
    kept.unshift(x)
    size += x.length
  }
  const dropped = rest.length - kept.length
  return [
    '## Task (first instruction)',
    cut(task!, TASK_MAX),
    ...(rest.length ? ['## Later instructions and decisions (oldest first)', ...(dropped ? [`(${dropped} older lines left out)`] : []), ...kept.map((l) => `- ${l}`)] : []),
  ].join('\n\n')
}
