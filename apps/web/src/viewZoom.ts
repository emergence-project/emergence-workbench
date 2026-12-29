import type { PillZoom } from './parts/PillBar'

/** 보는 것의 확대 단계 (알약 막대 · PDF가 같이 쓴다). 1 = 폭에 맞춤 */
export const ZOOMS: readonly number[] = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]
export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 3

/** 알약 막대의 확대/축소 자리: 배수만 바꾼다 */
export const pillZoom = (zoom: number, set: (z: number) => void): PillZoom =>
  ({ label: `${Math.round(zoom * 100)}%`, canOut: zoom > ZOOM_MIN, canIn: zoom < ZOOM_MAX, onStep: (d) => set(stepZoom(zoom, d)), onFit: () => set(1) })

/** 지금 배율에서 한 단계 (끝이면 그 끝) */
export function stepZoom(zoom: number, dir: 1 | -1): number {
  return dir > 0 ? ZOOMS.find((z) => z > zoom + 1e-6) ?? ZOOM_MAX : [...ZOOMS].reverse().find((z) => z < zoom - 1e-6) ?? ZOOM_MIN
}
