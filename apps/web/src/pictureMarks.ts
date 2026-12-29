import type { Attach } from './api'

/** 그림에 단 댓글의 자리 (MarkLayer): 그림 크기 대비 0–1 (점은 w = h = 0), n은 ①② 번호 */
export interface PicMark { n: number; x: number; y: number; w: number; h: number }
/** page: 시안 html의 쪽 전체 크기, text: 표시한 곳의 글 (markPage.ts) */
export type PicSize = { w: number; h: number; page?: true; text?: string }
/** 무엇에 대한 위치인지. part = 스크롤한 자리를 모르는 html이라 보이는 부분에 대한 위치 */
export type MarkOn = PicSize | 'part'

export const circled = (n: number) => (n >= 1 && n <= 20 ? String.fromCodePoint(0x2460 + n - 1) : `(${n})`)

/** 에이전트에게 갈 위치 한 줄 (영어: 에이전트가 읽는다). on은 그림의 원래 픽셀 크기나 시안 html의 쪽 전체 크기 (pdf는 없음) */
export function markText(m: PicMark, on?: MarkOn): string {
  if (on === 'part') return `${markText(m)} of the part in view (an html page; how far it was scrolled is unknown, so do not read this as a position in the whole picture)`
  if (on?.page) return `${markText(m, { w: on.w, h: on.h })} of the whole html page (the picture file may have another width)${on.text ? `, text there: "${on.text}"` : ''}`
  const size = on
  const pct = (v: number) => Math.round(v * 100)
  const px = (v: number, total: number) => Math.round(v * total)
  if (!m.w && !m.h) return `point at x ${pct(m.x)}%, y ${pct(m.y)}% from the top left${size ? ` (px ${px(m.x, size.w)}, ${px(m.y, size.h)} of ${size.w}x${size.h})` : ''}`
  return `box x ${pct(m.x)}-${pct(m.x + m.w)}%, y ${pct(m.y)}-${pct(m.y + m.h)}% from the top left`
    + (size ? ` (px ${px(m.x, size.w)}-${px(m.x + m.w, size.w)}, ${px(m.y, size.h)}-${px(m.y + m.h, size.h)} of ${size.w}x${size.h})` : '')
}

/** 글로만 보내는 답(피드백)에 붙일 댓글의 위치: 빈 줄 뒤 한 줄에 하나 (없으면 빈 글) */
export const marksSuffix = (marks: Attach[]): string =>
  marks.length ? `\n\n${marks.map((a) => `- ${a.label}: ${a.text ?? ''}`).join('\n')}` : ''
