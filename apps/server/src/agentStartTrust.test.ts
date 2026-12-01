// 새 대화의 시작 권한 · 모델 · 노력 (12/1 「설정 값이 모든 종류 대화의 기본, 직접 고른 것만 예외」, 대화 종류별 설정):
// 대화 종류 × (직접 고름 · 종류 값 · 기본 줄) × 에이전트(Claude · Codex 상한)
import { describe, expect, it } from 'vitest'
import { CONV_KINDS, DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings, type ConvKind } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'
import { startOf } from './agentStartTrust.js'

/** 만드는 쪽이 보내는 몸 (agentCentral.ts · agentFeedbackTick.ts · agentChats.ts의 기록 대화 · 입력란과 같은 모양) */
const BODY: Record<ConvKind, NewChatBody> = {
  central: { rid: '_central', text: 'x', write: 'read', mode: 'edit' },
  project: { rid: 'p', text: 'x', scope: { kind: 'project' } },
  sub: { rid: 'p', text: 'x', scope: { kind: 'project' }, write: 'notes' },
  feedback: { rid: '_app', text: 'x' },
  app: { rid: '_app', text: 'x' },
  record: { rid: 'p', text: 'x', write: 'notes' },
}
/** 옛 설정 파일 (kinds 없음)을 읽은 값 */
const old = (claude: string, codex = 'ask'): AgentSettings => normalizeAgentSettings({ per: { 'claude-code': { trust: claude }, codex: { trust: codex } } })
const withKinds = (kinds: unknown, base = DEFAULT_AGENT_SETTINGS): AgentSettings => normalizeAgentSettings({ kinds }, base)
const codex = (b: NewChatBody): NewChatBody => ({ ...b, agent: 'codex' })

describe('시작 권한 · 모델 · 노력의 표', () => {
  it('처음 설정: 중앙은 고정 읽기만, 나머지 Claude 자동 · 중앙 · 피드백은 Opus, 노력 보통 (main과 같음)', () => {
    const got = Object.fromEntries(CONV_KINDS.map((k) => [k, startOf(BODY[k], k, DEFAULT_AGENT_SETTINGS)]))
    expect(got.central).toEqual({ write: 'read', mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    for (const k of ['project', 'sub', 'feedback', 'app', 'record'] as const) expect(got[k], k).toMatchObject({ write: 'notes', mode: 'auto', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
  })
  it('종류 값 > 기본 줄: 고르지 않은 종류는 기본 줄을 따른다', () => {
    const s = withKinds({ base: { trust: 'edit', model: 'sonnet', effort: 'low' }, project: { trust: 'ask' }, app: { model: 'haiku', effort: 'high' } })
    expect(startOf(BODY.project, 'project', s)).toMatchObject({ mode: 'ask', model: 'sonnet', effort: 'low' })
    expect(startOf(BODY.app, 'app', s)).toMatchObject({ mode: 'edit', model: 'haiku', effort: 'high' })
    expect(startOf(BODY.sub, 'sub', s)).toMatchObject({ mode: 'edit', model: 'sonnet', effort: 'low' })
    // 중앙 · 피드백은 처음 값이 Opus라 기본 줄의 모델을 따르지 않는다. 노력은 그 줄의 노력이 없으면 기본 줄
    expect(startOf(BODY.feedback, 'feedback', s)).toMatchObject({ mode: 'edit', model: 'opus', effort: 'low' })
    expect(startOf(BODY.central, 'central', s)).toMatchObject({ write: 'read', mode: 'edit', model: 'opus' })
  })
  it('직접 고른 칸만 앞선다 (보내지 않은 칸은 종류 값)', () => {
    const s = withKinds({ base: { trust: 'ask', model: 'sonnet' } })
    expect(startOf({ ...BODY.project, write: 'notes', mode: 'plan' }, 'project', s)).toMatchObject({ mode: 'plan', modeBy: 'pick', model: 'sonnet', modelBy: 'kind' })
    expect(startOf({ ...BODY.project, model: 'haiku' }, 'project', s)).toMatchObject({ mode: 'ask', modeBy: 'kind', model: 'haiku', modelBy: 'pick' })
    expect(startOf({ ...BODY.project, effort: 'high' }, 'project', s)).toMatchObject({ model: 'sonnet', effort: 'high', modelBy: 'pick' })
    // 입력란의 「읽기만」은 write만 보낸다: 직접 고름. 중앙은 늘 고정
    expect(startOf({ ...BODY.project, write: 'read' }, 'project', s)).toMatchObject({ write: 'read', mode: 'ask', modeBy: 'pick' })
    expect(startOf({ ...BODY.central, model: 'haiku' }, 'central', s)).toMatchObject({ write: 'read', mode: 'edit', modeBy: 'kind', model: 'haiku', modelBy: 'pick' })
  })
  it('기록의 질문은 늘 읽기만 (넓히지 않고 자동 허용도 넣지 않음, 계획은 고치기 자동 수락으로)', () => {
    const q: NewChatBody = { rid: 'p', text: 'x', write: 'read' }
    expect(startOf(q, 'record', withKinds({ record: { trust: 'auto' } }))).toEqual({ write: 'read', mode: 'auto', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    expect(startOf(q, 'record', withKinds({ record: { trust: 'plan' } }))).toMatchObject({ write: 'read', mode: 'edit' })
    expect(startOf(q, 'record', withKinds({ record: { trust: 'read' } }))).toMatchObject({ write: 'read', mode: 'edit' })
  })
  it('Codex는 에이전트 상한보다 넓게 시작하지 않고(축마다 좁은 쪽), 계획은 묻기로, 모델 · 노력은 종류 값을 쓰지 않는다', () => {
    const s = withKinds({ base: { trust: 'auto', model: 'sonnet', effort: 'high' }, app: { trust: 'plan' }, record: { trust: 'read' } })
    for (const k of ['project', 'sub', 'feedback'] as const) expect(startOf(codex(BODY[k]), k, s), k).toMatchObject({ write: 'notes', mode: 'ask', model: 'default', effort: 'medium', modelBy: 'kind' })
    expect(startOf(codex(BODY.app), 'app', s)).toMatchObject({ mode: 'ask' })
    expect(startOf(codex(BODY.record), 'record', s)).toMatchObject({ write: 'read', mode: 'edit' })
    const wide = normalizeAgentSettings({ per: { codex: { trust: 'auto' } }, kinds: { base: { trust: 'edit' } } })
    expect(startOf(codex(BODY.project), 'project', wide)).toMatchObject({ mode: 'edit' })
    // 직접 고른 것은 상한과 상관없이 그대로
    expect(startOf(codex({ ...BODY.project, mode: 'auto' }), 'project', s)).toMatchObject({ mode: 'auto', modeBy: 'pick' })
  })
  it('에이전트 자동 허용은 시작 권한이 그 에이전트 권한과 같을 때만', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'edit', auto: { read: true, run: true, web: false } } } })
    expect(startOf(BODY.project, 'project', s)).toMatchObject({ mode: 'edit', auto: { read: true, run: true, web: false } })
    expect(startOf(BODY.project, 'project', withKinds({ project: { trust: 'ask' } }, s)).auto).toBeUndefined()
  })
  it('설정을 받지 않는 곳(시험)은 예전 기본: 고치기 자동 수락', () => {
    expect(startOf({ rid: 'p', text: 'x' }, 'project')).toEqual({ mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
  })
})

describe('옛 설정 옮기기: 권한이 넓어지는 대화가 없다', () => {
  // main에서의 시작 권한 (agentStartTrust.ts의 옛 startTrust): 입력란 · 중앙 밖의 새 대화는 per[에이전트].trust
  const ORDER = ['read', 'ask', 'plan', 'edit', 'auto']
  const width = (st: { write?: string; mode?: string }) => (st.write === 'read' ? 0 : ORDER.indexOf(st.mode ?? 'edit'))
  it.each(['read', 'ask', 'plan', 'edit', 'auto'])('옛 Claude 시작 권한 %s', (claude) => {
    for (const cx of ['read', 'ask', 'edit', 'auto']) {
      const s = old(claude, cx)
      expect(s.kinds.base.trust).toBe(claude)
      for (const k of CONV_KINDS) {
        if (k === 'central') continue
        const was = claude === 'read' ? 0 : ORDER.indexOf(claude)
        expect(width(startOf(BODY[k], k, s)), `${k} claude`).toBeLessThanOrEqual(was)
        const wasCx = cx === 'read' ? 0 : ORDER.indexOf(cx)
        expect(width(startOf(codex(BODY[k]), k, s)), `${k} codex ${cx}`).toBeLessThanOrEqual(wasCx)
      }
    }
  })
  it('중앙 · 피드백은 Opus로, 다른 줄은 기본을 따르는 처음 값', () => {
    expect(old('ask').kinds).toEqual({ base: { trust: 'ask' }, central: { model: 'opus' }, project: {}, sub: {}, feedback: { model: 'opus' }, app: {}, record: {} })
  })
})
