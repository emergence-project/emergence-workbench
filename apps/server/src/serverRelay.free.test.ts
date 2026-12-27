// 「묻지 않게 바꾸기」를 누른 환경(free, 명세 138 PR 3)도 서버와 맞춘 맥이 서버의 값을 쓴다: 서버에서 푼 것이 이 맥에 남지 않는다
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, sharedBody, sharedDiff } from '@rw/core'
import { splitFeedback } from './serverRelay.js'

describe('서버와 맞춤: 묻지 않게 바꾼 환경', () => {
  const mine = normalizeAgentSettings({ free: { project: true, app: true } }, DEFAULT_AGENT_SETTINGS)
  it('맞춘 맥은 free를 서버로 보내고, 맞추지 않은 맥은 이 맥에 둔다', () => {
    expect(splitFeedback({ free: { project: true } }, true)).toEqual({ shared: { free: { project: true } }, rest: {} })
    expect(splitFeedback({ free: { project: true } }, false)).toEqual({ shared: {}, rest: { free: { project: true } } })
  })
  it('맞춘 맥은 맞추는 칸을 모두 서버로 보낸다', () => {
    expect(splitFeedback(sharedBody(mine), true)).toEqual({ shared: sharedBody(mine), rest: {} })
  })
  it('서버 값과 다르면 다르다고 보고, 서버 값을 그대로 적으면 서버에 없는 환경은 지워진다 (넓은 값이 이 맥에 남지 않는다)', () => {
    const theirs = { per: mine.per, review: mine.review, kinds: mine.kinds, free: ['project' as const] }
    expect(sharedDiff(mine, theirs)).toEqual(['free'])
    const after = normalizeAgentSettings(sharedBody(theirs), mine)
    expect(after.free).toEqual(['project'])
    expect(sharedDiff(after, theirs)).toEqual([])
    // free를 모르는 옛 서버: 이 맥에서도 모두 지운다
    const old = { per: mine.per, review: mine.review, kinds: mine.kinds }
    expect(normalizeAgentSettings(sharedBody(old), mine).free).toBeUndefined()
  })
  it('새 설치의 시작 권한 표식(start)도 서버의 값이다: 서버에 없으면 이 맥에서도 지운다', () => {
    const fresh = normalizeAgentSettings({ start: 'isolation' }, DEFAULT_AGENT_SETTINGS)
    const theirs = { per: fresh.per, review: fresh.review, kinds: fresh.kinds }
    expect(sharedDiff(fresh, theirs)).toEqual(['start'])
    expect(normalizeAgentSettings(sharedBody(theirs), fresh).start).toBeUndefined()
    expect(normalizeAgentSettings(sharedBody({ ...theirs, start: 'isolation' }), DEFAULT_AGENT_SETTINGS).start).toBe('isolation')
    expect(splitFeedback({ start: null, mergeSeen: true }, true)).toEqual({ shared: { start: null }, rest: { mergeSeen: true } })
  })
})
