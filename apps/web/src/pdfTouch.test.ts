import { describe, expect, it } from 'vitest'
import { bigEnough, draftBox, pinchZoom } from './pdfTouch'

describe('PDF gestures on the phone', () => {
  it('reads an area dragged in any direction', () => {
    const box = draftBox({ page: 1, x0: 0.75, y0: 0.5, x: 0.25, y: 0.25 })
    expect(box).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.25 })
    expect(bigEnough(box)).toBe(true)
  })
  it('does not take a press without a drag as an area', () => {
    expect(bigEnough(draftBox({ page: 1, x0: 0.5, y0: 0.5, x: 0.505, y: 0.5 }))).toBe(false)
  })
  it('keeps the pinch between the page width and three times that', () => {
    expect([pinchZoom(1, 1.5), pinchZoom(2, 4), pinchZoom(1.5, 0.2)]).toEqual([1.5, 3, 1])
  })
})
