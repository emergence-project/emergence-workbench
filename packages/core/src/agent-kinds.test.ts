// 대화 종류 판별 (12/1): 겹치는 경우의 차례 중앙 > 피드백 처리 > 기록 > 하위 > 앱 고치기 > 프로젝트
import { describe, expect, it } from 'vitest'
import { convKindOf, KIND_RIDS, kindVia } from './agent-kinds.js'
import { CHAT_PICK_MAX, KIND_EFFORTS, normalizeAgentSettings } from './agent-settings.js'
import { APP_RID, CENTRAL_RID, CHAT_EFFORTS } from './contract/agentChatsItems.js'

const rec = { target: 'records', id: 'r1' }

describe('대화 종류', () => {
  it('rid · 노력 목록은 contract와 같다 (화면이 zod 없이 쓰려고 따로 둔 값)', () => {
    expect(KIND_RIDS).toEqual({ app: APP_RID, central: CENTRAL_RID })
    expect([...KIND_EFFORTS]).toEqual([...CHAT_EFFORTS])
  })
  it('하나뿐이면 그 종류', () => {
    expect(convKindOf({ rid: CENTRAL_RID })).toBe('central')
    expect(convKindOf({ rid: APP_RID })).toBe('app')
    expect(convKindOf({ rid: 'p' })).toBe('project')
    expect(convKindOf({ rid: APP_RID, feedback: 'f' })).toBe('feedback')
    expect(convKindOf({ rid: 'p', record: rec })).toBe('record')
    expect(convKindOf({ rid: 'p', parent: 'c' })).toBe('sub')
    expect(convKindOf({ rid: APP_RID, parent: 'c' })).toBe('sub')
  })
  it('겹치면 차례대로: 피드백이면서 하위는 피드백, 기록이면서 하위는 기록, 기록이면서 프로젝트는 기록', () => {
    expect(convKindOf({ rid: APP_RID, feedback: 'f', parent: 'c' })).toBe('feedback')
    expect(convKindOf({ rid: 'p', record: rec, parent: 'c' })).toBe('record')
    expect(convKindOf({ rid: CENTRAL_RID, parent: 'c', feedback: 'f' })).toBe('central')
  })
  it('계정을 고르지 않은 하위는 맡은 일, 기록은 프로젝트 대화를 따른다', () => {
    expect(kindVia('sub', { rid: APP_RID })).toBe('app')
    expect(kindVia('sub', { rid: 'p' })).toBe('project')
    expect(kindVia('record', { rid: 'p' })).toBe('project')
    expect(kindVia('project', { rid: 'p' })).toBeUndefined()
  })
})

describe('앱이 정하는 값 (limits, 12/2)', () => {
  it('고를 수 있는 값만 남기고, null은 지워 앱이 정하게, 없는 칸은 지금 값', () => {
    // 자동 압축 기준은 대화 종류별 % (12/2, 옛 토큰 창 compact는 agent-limits.test.ts)
    const s = normalizeAgentSettings({ limits: { chats: 2, compactCentralPct: 10, compactOtherPct: 50 } })
    expect(s.limits).toEqual({ chats: 2, compactCentralPct: 10, compactOtherPct: 50 })
    expect(normalizeAgentSettings({ limits: { compactCentralPct: null, compactOtherPct: null } }, s).limits).toEqual({ chats: 2 })
    expect(normalizeAgentSettings({ limits: { chats: null, compactCentralPct: null, compactOtherPct: null } }, s).limits).toBeUndefined()
    expect(normalizeAgentSettings({ limits: { chats: 0, compactCentralPct: 123 } }).limits).toBeUndefined()
    // 8보다 큰 수도 고른다 (12/26). 컴퓨터마다의 상한은 서버가 지킨다
    expect(normalizeAgentSettings({ limits: { chats: CHAT_PICK_MAX } }).limits).toEqual({ chats: 32 })
    expect(normalizeAgentSettings({ limits: { chats: CHAT_PICK_MAX + 1 } }).limits).toBeUndefined()
    expect(normalizeAgentSettings({}, s).limits).toEqual(s.limits)
  })
})

describe('대화 종류별 설정 (kinds)', () => {
  it('옛 설정은 기본 줄이 옛 Claude 시작 권한, 바꾸면 줄 · 칸만', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'edit' } } })
    expect(s.kinds.base).toEqual({ trust: 'edit' })
    const t = normalizeAgentSettings({ kinds: { project: { trust: 'ask', model: 'sonnet', effort: 'high' } } }, s)
    expect(t.kinds.project).toEqual({ trust: 'ask', model: 'sonnet', effort: 'high' })
    expect(t.kinds.base).toEqual({ trust: 'edit' })
    // null은 지워 기본을 따름, 모델을 지우면 노력도
    expect(normalizeAgentSettings({ kinds: { project: { model: null } } }, t).kinds.project).toEqual({ trust: 'ask' })
    expect(normalizeAgentSettings({ kinds: { project: { trust: null } } }, t).kinds.project).toEqual({ model: 'sonnet', effort: 'high' })
  })
  it('고를 수 없는 값은 버린다: 중앙의 시작 권한 · 모델 없는 줄의 노력 · 모르는 값 · 기본 줄의 권한 지우기', () => {
    const s = normalizeAgentSettings({ kinds: { central: { trust: 'auto' }, app: { effort: 'high' }, sub: { trust: 'nope', model: 'bad model' }, base: { trust: null } } })
    // 저장된 kinds를 읽을 때는 처음 값(중앙 Opus)을 되살리지 않는다 (12/1 검토)
    expect(s.kinds.central).toEqual({})
    expect(s.kinds.app).toEqual({})
    expect(s.kinds.sub).toEqual({})
    expect(s.kinds.base.trust).toBe('auto')
  })
})
