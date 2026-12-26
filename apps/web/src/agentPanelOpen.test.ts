import { LIBRARY_RID } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openChatInSidebar } from './agentPanelOpen'

describe('대화 보기: 오른쪽 에이전트 칸에서 열기', () => {
  const events: string[] = []
  const at = (hash: string) => { location.hash = hash; events.length = 0 }
  beforeEach(() => {
    vi.stubGlobal('location', { hash: '' })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined })
    vi.stubGlobal('CustomEvent', class { constructor(readonly type: string) {} })
    vi.stubGlobal('window', { dispatchEvent: (e: { type: string }) => events.push(e.type), addEventListener: () => undefined, location })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('라이브러리의 개념노트에서는 옆 칸에서 연다', () => {
    at('#/library/t/planar-graph'); openChatInSidebar(LIBRARY_RID, 'c1')
    expect(events).toContain('rw:agent-panel-open')
    expect(location.hash).toBe('#/library/t/planar-graph')
  })
  it('프로젝트에서 연 개념노트에서는 지식의 대화를 에이전트 화면에서 연다 (12/26: 옆 칸은 프로젝트의 대화)', () => {
    at('#/r/p/c/planar-graph'); openChatInSidebar(LIBRARY_RID, 'c1')
    expect(events).not.toContain('rw:agent-panel-open')
    expect(location.hash).toBe('#/agent/c1')
  })
  it('그 화면에서도 프로젝트의 대화는 옆 칸에서 연다', () => {
    at('#/r/p/c/planar-graph'); openChatInSidebar('p', 'c2')
    expect(events).toContain('rw:agent-panel-open')
  })
})
