import { BRIEF_PARTS, okKey, readSpecDoc, type PressedOn } from '@rw/core'
import type { AppDocs } from '../api'

/** 시험에 함께 쓰는 것: 승인을 청할 수 있는 명세의 네 칸과 견준 줄, 고친 것이 없는 목록의 칸 */
export const OWN = `**내가 읽을 것.**\n${BRIEF_PARTS.map((n, i) => `- **${n}.** ${i ? '없음' : '가'}.\n`).join('')}\n`
export const COMPARED = '\n견줌: 2026-01-01 · aaaaaaa · 맞음\n'
/** 글에 적힌 「맞음」을 모두 앱이 연 확인 대화가 적은 때의 기록 */
export const okOn = (text: string, file: string): PressedOn => Object.fromEntries(readSpecDoc(text, { file }).conditions.list.flatMap((c) => (c.review?.claimed ? [[okKey(c.id), { sum: c.sum, date: c.review.text.slice(0, 10) }]] : [])))
export const CALM: Pick<AppDocs, 'editable' | 'writes' | 'checks'> = { editable: true, writes: [], checks: [] }
export const PLAIN: { risk: string[]; chars: number; highRisk: boolean; course: AppDocs['docs'][number]['course'] } = { risk: [], chars: 100, highRisk: false, course: null }
