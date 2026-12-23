import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { SVG_FRAME, SVG_FRAME_CSP } from './svgFrame.js'

describe('svg를 끄는 가둔 틀', () => {
  it('이 쪽의 스크립트 하나만 돌고, 바깥과 앱에는 닿지 못한다', () => {
    const scripts = [...SVG_FRAME.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
    expect(scripts).toHaveLength(1)
    expect(SVG_FRAME_CSP).toContain(`script-src 'sha256-${crypto.createHash('sha256').update(scripts[0]!).digest('base64')}'`)
    expect(SVG_FRAME_CSP).toContain("default-src 'none'")
    expect(SVG_FRAME_CSP).toMatch(/sandbox allow-scripts$/)
    expect(SVG_FRAME_CSP).not.toMatch(/script-src[^;]*unsafe|https?:|allow-same-origin/)
    expect(() => new Function(scripts[0]!)).not.toThrow()
  })
})
