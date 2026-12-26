import { describe, expect, it } from 'vitest'
import { sameSpec, specLine, specLinkOf, withSpecLine } from './agentWork.js'

const SPEC = '.agents/specs/133-dev-docs-screen.md'

describe('PR의 명세 줄 (명세 133 PR 4)', () => {
  it('경로와 단위를 읽는다: 목록 줄 · 코드 표시 · 단위가 없는 줄도', () => {
    expect(specLinkOf(`바꾼 것\n\n명세: ${SPEC} · PR 4\r\nNot done: 없음`)).toEqual({ spec: SPEC, unit: 'PR 4' })
    expect(specLinkOf(`- 명세: \`${SPEC}\` · PR 4 · 서버`)).toEqual({ spec: SPEC, unit: 'PR 4 · 서버' })
    expect(specLinkOf(`명세: ${SPEC}`)).toEqual({ spec: SPEC })
    expect(specLinkOf('명세: .agents/specs/archive/26-about.md · PR 1')).toEqual({ spec: '.agents/specs/archive/26-about.md', unit: 'PR 1' })
  })
  it('양식의 빈 자리 · 주석 · 명세가 아닌 경로는 지나친다', () => {
    for (const body of ['', '명세: <경로> · <단위>', `<!-- 명세: ${SPEC} · PR 4 -->`, '명세: .agents/specs/README.md', '명세: .agents/specs/../rules/working.md', `이 명세: ${SPEC}`]) expect(specLinkOf(body), body).toBeUndefined()
    expect(specLinkOf(`명세: <경로>\n명세: ${SPEC} · PR 4`)).toEqual({ spec: SPEC, unit: 'PR 4' })
  })
  it('줄을 하나로 맞춘다: 같으면 그대로, 다르면 바꾸고, 없으면 맨 위에', () => {
    const l = { spec: SPEC, unit: 'PR 4' }, body = `바꾼 것\n\n${specLine(l)}`
    expect(withSpecLine(body, l)).toBe(body)
    expect(withSpecLine(`명세: ${SPEC} · PR 9\n바꾼 것`, l)).toBe(`${specLine(l)}\n\n바꾼 것`)
    expect(withSpecLine('', l)).toBe(specLine(l))
    // 맡은 기록에 단위가 없으면 에이전트가 적은 단위를 지우지 않는다. 다른 명세의 줄은 바꾼다
    expect(withSpecLine(body, { spec: SPEC })).toBe(body)
    expect(withSpecLine('명세: .agents/specs/9-other.md · PR 1\n바꾼 것', { spec: SPEC })).toBe(`명세: ${SPEC}\n\n바꾼 것`)
  })
  it('archive로 옮겨도 같은 명세다', () => {
    expect(sameSpec(SPEC, SPEC.replace('specs/', 'specs/archive/'))).toBe(true)
    expect(sameSpec(SPEC, '.agents/specs/13-x.md')).toBe(false)
  })
})
