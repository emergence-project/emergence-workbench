import { describe, expect, it } from 'vitest'
import { moveSvg, setSvgText, svgTags } from './svgEdit'

const SRC = `<?xml version="1.0"?>\r\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [<!ENTITY a "b">]>\r\n<svg a="1 > 0"><!-- <g id="no"> -->\r\n<style><![CDATA[ a<b ]]></style>
<g id="legend_1"><text x='1'>감쇠 &amp; 진폭</text><path d="M 0 0"/></g><text transform="rotate(90)">y<tspan>2</tspan></text></svg>`

describe('svg 고치기', () => {
  it('시작 태그를 적힌 차례로 센다', () => {
    expect(svgTags(SRC).map((x) => x.name)).toEqual(['svg', 'style', 'g', 'text', 'path', 'text', 'tspan'])
  })
  it('옮기면 그 태그의 transform만 바뀌고, 다시 옮기면 더해진다', () => {
    const one = moveSvg(SRC, [2], 10.123, -5)
    expect(one).toBe(SRC.replace('<g id="legend_1">', '<g transform="translate(10.12 -5)" id="legend_1">'))
    expect(moveSvg(one, [2], 1, 5)).toBe(SRC.replace('<g id="legend_1">', '<g transform="translate(11.12 0)" id="legend_1">'))
    expect(moveSvg(SRC, [5, 4], 1, 2)).toBe(SRC.replace('<path d', '<path transform="translate(1 2)" d').replace('"rotate(90)"', '"translate(1 2) rotate(90)"'))
    for (const x of [moveSvg(SRC, [2], 0, 0), moveSvg(SRC, [99], 1, 1), moveSvg(SRC, [2], NaN, 1)]) expect(x).toBe(SRC)
  })
  it('글만 든 요소의 글을 바꾼다', () => {
    expect(setSvgText(SRC, 3, 'a < b & c')).toBe(SRC.replace('감쇠 &amp; 진폭', 'a &lt; b &amp; c'))
    for (const i of [2, 4, 5, 99]) expect(setSvgText(SRC, i, 'x')).toBe(SRC)
  })
})
