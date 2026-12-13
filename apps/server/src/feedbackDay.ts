// 피드백 날짜 파일(feedback/YYYY-MM-DD.md)을 항목으로 나누는 한 곳 (11/30 검토: 화면 목록 · 고치기 · 피드백 파일 묶기가 정보 줄을 서로 다르게 읽어,
// 빈 줄 뒤의 `- 남긴 이: 중앙 대화`를 화면은 읽고 보내기는 못 읽었다). feedback.ts와 feedbackHeld.ts가 이 파일만 부른다.
// 이 파일은 feedback.ts를 가져오지 않는다 (feedback.ts → feedbackBundle.ts → feedbackHeld.ts → 여기)
import { FEEDBACK_KINDS, type FeedbackKind } from '@rw/core/contract/feedback'

/** 항목 머리 아래 정보 줄의 이름 (appendFeedback이 쓰는 순서) */
export const META_LABELS = ['화면', '노트', '가리킨 글자', '창', '앱 버전', '그림', '남긴 이'] as const
export type MetaLabel = (typeof META_LABELS)[number]
export const HEADING = new RegExp(`^## (\\d{2}:\\d{2}) · (${FEEDBACK_KINDS.join('|')}) · (.+)$`)
export const META_LINE = new RegExp(`^- (${META_LABELS.join('|')}): (.*)$`)
/** 중앙 대화가 남긴 항목의 정보 줄 (서버만 적는다) */
export const CENTRAL_LINE = '- 남긴 이: 중앙 대화'
/** 중앙이 아닌 앱 안 대화가 사용자의 말로 남긴 항목 (12/2, 그 대화의 피드백 카드로 사용자가 올림). 차례 · 보내기는 중앙 대화의 글과 같게 다룬다 */
export const CHAT_LINE = '- 남긴 이: 대화'
/** 사용자가 받은 에이전트 제안의 정보 줄 (서버만 적는다, 12/2): `- 남긴 이: 에이전트 제안 <보고 id>` */
export const reportLine = (id: string) => `- 남긴 이: 에이전트 제안 ${id}`
const REPORT_BY = /^에이전트 제안 (r-[a-z0-9-]+)$/

export interface DayBlock {
  /** 머리 줄의 번호와 다음 머리 줄(없으면 파일 끝)의 번호 */
  start: number
  end: number
  time: string
  kind: FeedbackKind
  target: string
  /** 정보 줄: 본문 글이 나오기 전(빈 줄은 건너뜀)의 `- 이름: 값` 줄 */
  meta: { label: MetaLabel; value: string }[]
  /** 마지막 정보 줄 다음 줄의 번호 (정보 줄이 없으면 머리 다음 줄). 고치기는 여기부터 본문을 바꾼다 */
  metaEnd: number
  /** 본문 줄 (정보 줄을 뺀 나머지, 빈 줄 포함) */
  body: string[]
  /** 앱의 대화가 사용자의 말로 남긴 항목인가 (정보 줄 `- 남긴 이: 중앙 대화` · `- 남긴 이: 대화`) */
  central: boolean
  /** 그 가운데 중앙이 아닌 대화가 남긴 것 (`- 남긴 이: 대화`) */
  chat?: boolean
  /** 사용자가 받은 에이전트 제안이면 그 보고 id (정보 줄 `- 남긴 이: 에이전트 제안 <id>`) */
  report?: string
}

const isLabel = (s: string | undefined): s is MetaLabel => META_LABELS.some((l) => l === s)

/** 날짜 파일 글을 항목으로 나눈다. 첫 머리 줄 앞의 글(파일 제목)은 항목이 아니다 */
export function dayBlocks(md: string): DayBlock[] {
  const lines = md.split('\n')
  const out: DayBlock[] = []
  for (let i = 0; i < lines.length; i++) {
    const h = HEADING.exec(lines[i]!)
    if (!h) continue
    let end = i + 1
    while (end < lines.length && !HEADING.test(lines[end]!)) end++
    const meta: DayBlock['meta'] = []
    const body: string[] = []
    let metaEnd = i + 1
    for (let j = i + 1; j < end; j++) {
      const m = META_LINE.exec(lines[j]!)
      if (m && isLabel(m[1]) && body.every((l) => l.trim() === '')) { meta.push({ label: m[1], value: m[2]! }); metaEnd = j + 1 } else body.push(lines[j]!)
    }
    // 정보 줄 사이에 끼었던 빈 줄은 본문 앞의 빈 줄로 남는다 (본문은 읽을 때 trim)
    const kind = FEEDBACK_KINDS.find((k) => k === h[2])!
    const report = meta.map((x) => (x.label === '남긴 이' ? REPORT_BY.exec(x.value.trim())?.[1] : undefined)).find(Boolean)
    out.push({ start: i, end, time: h[1]!, kind, target: h[3]!, meta, metaEnd, body, central: meta.some((x) => x.label === '남긴 이' && (x.value.trim() === '중앙 대화' || x.value.trim() === '대화')), ...(meta.some((x) => x.label === '남긴 이' && x.value.trim() === '대화') && { chat: true }), ...(report && { report }) })
    i = end - 1
  }
  return out
}
