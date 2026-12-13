import { describe, expect, it } from 'vitest'
import { svgSizePt, svgToPdf } from './svgPdf.js'

describe('SVG → PDF (명세 73)', () => {
  it('맨 바깥 svg의 크기를 단위와 viewBox로 pt로 잰다', () => {
    expect(svgSizePt('<svg width="100" height="40">')).toEqual({ width: 75, height: 30 })
    expect(svgSizePt('<svg width="72pt" height="1in">')).toEqual({ width: 72, height: 72 })
    expect(svgSizePt('<svg width="10cm" viewBox="0 0 200 100">').height).toBeCloseTo(72 / 2.54 * 5)
    expect(svgSizePt('<svg width="100%" viewBox="0,0,40,20">')).toEqual({ width: 30, height: 15 })
    expect(svgSizePt('<svg xmlns="http://www.w3.org/2000/svg"/>')).toEqual({ width: 225, height: 112.5 })
    expect(() => svgSizePt('<html/>')).toThrow()
  })

  it('PDF 한 쪽을 동기로 만들고, 읽지 못하는 SVG는 던진다', () => {
    const pdf = svgToPdf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#36c"/><text x="2" y="15">Hi</text></svg>'))
    const text = pdf.toString('latin1')
    expect(text.startsWith('%PDF-')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toMatch(/\/MediaBox \[0 0 30 15\]/)
    expect(() => svgToPdf('not svg')).toThrow()
    expect(() => svgToPdf('<svg><g></svg>')).toThrow(/tag not matching/)
  })
})
