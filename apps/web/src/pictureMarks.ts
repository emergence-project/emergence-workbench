import type { Attach } from './api'
import type { GalleryPicture } from './PictureGallery'

/** 그림 + 대화(PictureChat)의 「위치 찍기」로 찍은 위치: 그림 크기 대비 0–1 (점은 w = h = 0), n은 ①② 번호 */
export interface PicMark { n: number; x: number; y: number; w: number; h: number }
export type PicSize = { w: number; h: number }

export const circled = (n: number) => (n >= 1 && n <= 20 ? String.fromCodePoint(0x2460 + n - 1) : `(${n})`)

/** 에이전트에게 갈 위치 한 줄 (영어: 에이전트가 읽는다). size는 그림의 원래 픽셀 크기 (시안 html · pdf는 없음) */
export function markText(m: PicMark, size?: PicSize): string {
  const pct = (v: number) => Math.round(v * 100)
  const px = (v: number, total: number) => Math.round(v * total)
  if (!m.w && !m.h) return `point at x ${pct(m.x)}%, y ${pct(m.y)}% from the top left${size ? ` (px ${px(m.x, size.w)}, ${px(m.y, size.h)} of ${size.w}x${size.h})` : ''}`
  return `box x ${pct(m.x)}-${pct(m.x + m.w)}%, y ${pct(m.y)}-${pct(m.y + m.h)}% from the top left`
    + (size ? ` (px ${px(m.x, size.w)}-${px(m.x + m.w, size.w)}, ${px(m.y, size.h)}-${px(m.y + m.h, size.h)} of ${size.w}x${size.h})` : '')
}

/** 글로만 보내는 답(피드백)에 붙일 찍은 위치: 빈 줄 뒤 한 줄에 하나 (없으면 빈 글) */
export const marksSuffix = (marks: Attach[]): string =>
  marks.length ? `\n\n${marks.map((a) => `- ${a.label}: ${a.text ?? ''}`).join('\n')}` : ''

/** 찍은 위치 하나를 입력란 붙임으로: 그림 경로 · 「이름 ①」 · 위치 글 */
export const markAttach = (p: GalleryPicture, m: PicMark, size?: PicSize): Attach =>
  ({ kind: 'file', ref: p.path ?? p.src, label: `${p.alt} ${circled(m.n)}`, text: markText(m, size) })
