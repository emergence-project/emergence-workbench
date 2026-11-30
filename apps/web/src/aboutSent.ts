import { feedbackBucket } from './feedbackBuckets'
import type { FeedbackItem } from './api'

/**
 * 소개 이력 카드에서 보낸 의견 (11/30 피드백 10:12 「보낸 코멘트를 어디서 보나」, 시안 1절 안 B):
 * 보낸 뒤 그 화면에만 잠시 보이던 것을 피드백 기록에서 다시 읽어, 새로 열어도 카드 아래에 처리 상태와 함께 남긴다.
 * 보낼 때 쓴 대상(`소개 › 쪽 › 절 › 이력`)과 글 머리(`소개 이력의 업데이트 #번호(`)로 카드를 찾는다 (AboutHistorySide의 send).
 */
export interface SentNote {
  /** 피드백 항목 키 (피드백 화면에서 그 항목을 연다) */
  key: string
  /** 요약의 한 문장에 보낸 것이면 그 문장 */
  line?: string
  /** 보낸 의견 */
  text: string
  /** 처리 상태 (저장 값: 대기 · 답변 · 반영 · 확인 필요 …) */
  state: string
  /** 사용자 차례 (답이 와서 볼 것) */
  mine: boolean
}

export const sentTarget = (part: string, sec: string) => `소개 › ${part} › ${sec} › 이력`

const HEAD = /^소개 이력의 업데이트 #(\d+)\(/
const LINE = /\n\n문장: ([^\n]*)\n\n고칠 점: ([\s\S]*)$/
const WHOLE = /\n\n답: ([\s\S]*)$/

/** 이 카드(그 절의 업데이트 n)로 보낸 의견들, 보낸 차례대로 */
export function sentNotes(entries: readonly FeedbackItem[], target: string, n: number, now = Date.now()): SentNote[] {
  const out: SentNote[] = []
  for (const e of entries) {
    if (e.target !== target || Number(HEAD.exec(e.text)?.[1]) !== n) continue
    const line = LINE.exec(e.text)
    const text = line ? line[2]! : WHOLE.exec(e.text)?.[1]
    if (text === undefined) continue
    out.push({ key: e.key, ...(line && { line: line[1]! }), text: text.trim(), state: e.status?.state ?? '대기', mine: feedbackBucket(e, now) === '확인 필요' })
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}
