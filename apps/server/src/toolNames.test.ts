// 도구의 화면 이름 (packages/core/src/tool-names.ts)이 등록된 앱 MCP 도구와 어긋나지 않는지
import { describe, expect, it } from 'vitest'
import { isReadTool, namedTools, toolLabel } from '@rw/core'
import { mcpToolKinds } from './mcpToolKinds.js'

describe('도구의 화면 이름', () => {
  const kinds = mcpToolKinds()

  it('등록된 앱 MCP 도구마다 이름이 있다 (도구를 더하면 tool-names.ts에 이름도 더한다)', () => {
    expect([...kinds.keys()].filter((n) => !toolLabel(n))).toEqual([])
  })

  it('없어진 도구의 이름이 남지 않는다', () => {
    expect(namedTools().filter((n) => /^[a-z_]+$/.test(n) && !kinds.has(n))).toEqual([])
  })

  it('앱 MCP 도구끼리 같은 이름을 쓰지 않는다', () => {
    const of = (l: 'ko' | 'en') => [...kinds.keys()].map((n) => toolLabel(n)?.[l])
    for (const names of [of('ko'), of('en')]) expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
  })

  it('읽기만 하는 도구는 읽기로 센다', () => {
    // 읽으면서 본 때나 맡음을 적는 도구는 등록은 write지만, 사용자에게는 읽기다
    const marks = ['changes_since', 'feedback_read']
    expect([...kinds].filter(([n, k]) => isReadTool(n) !== (k === 'read' || marks.includes(n))).map(([n]) => n)).toEqual([])
  })
})
