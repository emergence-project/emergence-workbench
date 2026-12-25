// 새 대화의 시작 권한 · 모델 · 노력 (12/1 「설정 값이 모든 종류 대화의 기본, 직접 고른 것만 예외」, 대화 종류별 설정):
// 대화 종류 × (직접 고름 · 종류 값 · 기본 줄) × 에이전트(Claude · Codex 상한)
import { describe, expect, it } from 'vitest'
import { agentSettingsAtInstall, autoOf, CONV_KINDS, DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings, type ConvKind } from '@rw/core'
import type { ChatEffort, NewChatBody } from '@rw/core/contract/agentChats'
import { fitKindEffort, startOf } from './agentStartTrust.js'

/** 만드는 쪽이 보내는 몸 (agentCentral.ts · agentFeedbackTick.ts · agentChats.ts의 기록 대화 · 입력란과 같은 모양) */
const BODY: Record<ConvKind, NewChatBody> = {
  central: { rid: '_central', text: 'x', write: 'read', mode: 'edit' },
  project: { rid: 'p', text: 'x', scope: { kind: 'project' } },
  sub: { rid: 'p', text: 'x', scope: { kind: 'project' }, write: 'notes' },
  feedback: { rid: '_app', text: 'x' },
  screen: { rid: '_app', text: 'x' },
  app: { rid: '_app', text: 'x' },
  record: { rid: 'p', text: 'x', write: 'notes' },
}
/** 옛 설정 파일 (kinds 없음)을 읽은 값 */
const old = (claude: string, codex = 'ask'): AgentSettings => normalizeAgentSettings({ per: { 'claude-code': { trust: claude }, codex: { trust: codex } } })
const withKinds = (kinds: unknown, base = DEFAULT_AGENT_SETTINGS): AgentSettings => normalizeAgentSettings({ kinds }, base)
const codex = (b: NewChatBody): NewChatBody => ({ ...b, agent: 'codex' })

describe('시작 권한 · 모델 · 노력의 표', () => {
  it('처음 설정: 중앙은 고정 읽기만, 나머지 Claude 자동 · 모두 Opus, 노력 보통 (main과 같음)', () => {
    const got = Object.fromEntries(CONV_KINDS.map((k) => [k, startOf(BODY[k], k, DEFAULT_AGENT_SETTINGS)]))
    expect(got.central).toEqual({ write: 'read', mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    for (const k of ['project', 'sub', 'feedback', 'app', 'record'] as const) expect(got[k], k).toMatchObject({ write: 'notes', mode: 'auto', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    // 피드백 검수(12/2)는 읽기만 · Opus
    expect(got.screen).toMatchObject({ write: 'read', modeBy: 'kind', model: 'opus', modelBy: 'kind' })
  })
  it('새 설치의 처음 설정 (12/13): 사용자가 여는 프로젝트 · 기록은 묻기, 앱이 여는 하위 · 앱 고치기 · 피드백 처리는 자동, 중앙 · 검수는 그대로', () => {
    const fresh = agentSettingsAtInstall(undefined, true)
    const got = Object.fromEntries(CONV_KINDS.map((k) => [k, startOf(BODY[k], k, fresh)]))
    expect(got.central).toEqual({ write: 'read', mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    for (const k of ['project', 'record'] as const) expect(got[k], k).toMatchObject({ write: 'notes', mode: 'ask', modeBy: 'kind' })
    for (const k of ['sub', 'feedback', 'app'] as const) expect(got[k], k).toMatchObject({ write: 'notes', mode: 'auto', modeBy: 'kind', model: 'opus' })
    expect(got.screen).toMatchObject({ write: 'read', model: 'opus' })
    // 옛 설치는 그 전 처음 값 그대로
    expect(agentSettingsAtInstall(undefined, false)).toEqual(DEFAULT_AGENT_SETTINGS)
  })
  it('모델 · 노력은 기본 하나, 시작 권한은 옛 종류 값 > 기본 (명세 138)', () => {
    const s = withKinds({ base: { trust: 'edit', model: 'sonnet', effort: 'low' }, project: { trust: 'ask' }, app: { model: 'haiku', effort: 'high' } })
    expect(startOf(BODY.project, 'project', s)).toMatchObject({ mode: 'ask', model: 'sonnet', effort: 'low' })
    expect(startOf(BODY.app, 'app', s)).toMatchObject({ mode: 'edit', model: 'sonnet', effort: 'low' })
    expect(startOf(BODY.sub, 'sub', s)).toMatchObject({ mode: 'edit', model: 'sonnet', effort: 'low' })
    expect(startOf(BODY.feedback, 'feedback', s)).toMatchObject({ mode: 'edit', model: 'sonnet', effort: 'low' })
    expect(startOf(BODY.central, 'central', s)).toMatchObject({ write: 'read', mode: 'edit', model: 'sonnet' })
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
    expect(startOf(codex(BODY.record), 'record', s)).toMatchObject({ write: 'read', mode: 'ask', auto: { read: false, run: false, web: false } })
    const wide = normalizeAgentSettings({ per: { codex: { trust: 'auto' }, gemini: { trust: 'auto' } }, kinds: { base: { trust: 'edit' } } })
    expect(startOf(codex(BODY.project), 'project', wide)).toMatchObject({ mode: 'edit' })
    // 격리가 없는 대화의 권한은 하나: 옛 두 칸이 다르면 좁은 쪽
    expect(startOf(codex(BODY.project), 'project', normalizeAgentSettings({ per: { codex: { trust: 'auto' } } }))).toMatchObject({ mode: 'ask' })
    // 직접 고른 것은 상한과 상관없이 그대로
    expect(startOf(codex({ ...BODY.project, mode: 'auto' }), 'project', s)).toMatchObject({ mode: 'auto', modeBy: 'pick' })
  })
  it('고친 자동 허용은 시작 권한이 그 에이전트 권한과 같을 때만, 기본값보다 좁은 칸만 듣는다', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'edit', auto: { read: false, run: true, web: false } } } })
    // 실행은 편집 자동의 기본값보다 넓다: 듣지 않는다. 읽기는 좁다: 듣는다
    expect(startOf(BODY.project, 'project', s)).toMatchObject({ mode: 'edit', auto: { read: false, run: false, web: false } })
    expect(startOf(BODY.project, 'project', withKinds({ project: { trust: 'ask' } }, s)).auto).toBeUndefined()
  })
  it('설정을 받지 않는 곳(시험)은 예전 기본: 고치기 자동 수락', () => {
    expect(startOf({ rid: 'p', text: 'x' }, 'project')).toEqual({ mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
  })
})

describe('옛 설정 옮기기: 권한이 넓어지는 대화가 없다 (쓰기 · 맡기는 정도 · 자동 허용 세 칸, 축마다 main과 견줌)', () => {
  type Auto = { read: boolean; run: boolean; web: boolean }
  /** main의 옛 startTrust + create의 계획 → 묻기 (Codex) */
  const mainStart = (b: NewChatBody, per: AgentSettings['per']) => {
    const pref = per[b.agent === 'codex' ? 'codex' : 'claude-code']
    let st: { write: 'read' | 'notes'; mode: string; auto?: Auto }
    if (pref.trust === 'read') st = { write: 'read', mode: 'edit' }
    else if (b.write === 'read') st = { write: 'read', mode: pref.trust === 'plan' ? 'edit' : pref.trust }
    else st = { write: b.write ?? 'notes', mode: pref.trust, ...(pref.auto && { auto: pref.auto }) }
    if (st.mode === 'plan' && b.agent === 'codex') st.mode = 'ask'
    return st
  }
  const MODES = ['ask', 'plan', 'edit', 'auto'] as const
  const modeOf = (m?: string) => MODES.find((x) => x === m) ?? 'edit'
  const eff = (st: { write?: string; mode?: string; auto?: Partial<Auto> }) => autoOf({ write: st.write === 'read' ? 'read' : 'notes', mode: modeOf(st.mode), auto: st.auto })
  const noWider = (now: ReturnType<typeof startOf>, was: ReturnType<typeof mainStart>, what: string) => {
    if (was.write === 'read') expect(now.write, `${what} 쓰기`).toBe('read')
    expect(MODES.indexOf(modeOf(now.mode)), `${what} 맡기는 정도`).toBeLessThanOrEqual(MODES.indexOf(modeOf(was.mode)))
    const a = eff(now), w = eff(was)
    for (const k of ['read', 'run', 'web'] as const) if (a[k]) expect(w[k], `${what} 자동 허용 ${k}`).toBe(true)
  }
  const AUTOS: (Auto | undefined)[] = [undefined, { read: false, run: false, web: false }, { read: true, run: true, web: true }, { read: true, run: false, web: true }]
  const QUESTION: NewChatBody = { rid: 'p', text: 'x', write: 'read' }
  it.each(['read', 'ask', 'plan', 'edit', 'auto'])('옛 Claude 시작 권한 %s', (claude) => {
    for (const cx of ['read', 'ask', 'edit', 'auto']) for (const ca of AUTOS) for (const cxa of AUTOS) {
      const s = normalizeAgentSettings({ per: { 'claude-code': { trust: claude, ...(ca && { auto: ca }) }, codex: { trust: cx, ...(cxa && { auto: cxa }) } } })
      expect(s.kinds.base.trust).toBe(claude)
      // 피드백 검수(12/2)는 main에 없던 종류라 견줄 값이 없다: 늘 읽기만인지만 본다 (앱이 혼자 여는 대화라 읽기 자동 허용은 그 종류의 몫)
      expect(startOf(BODY.screen, 'screen', s).write).toBe('read')
      expect(startOf(codex(BODY.screen), 'screen', s).write).toBe('read')
      for (const k of CONV_KINDS) {
        if (k === 'central' || k === 'screen') continue
        const what = `${k} · Claude ${claude} ${JSON.stringify(ca)} · Codex ${cx} ${JSON.stringify(cxa)}`
        noWider(startOf(BODY[k], k, s), mainStart(BODY[k], s.per), `${what} · Claude`)
        noWider(startOf(codex(BODY[k]), k, s), mainStart(codex(BODY[k]), s.per), `${what} · Codex`)
      }
      noWider(startOf(QUESTION, 'record', s), mainStart(QUESTION, s.per), '기록 질문')
      noWider(startOf(codex(QUESTION), 'record', s), mainStart(codex(QUESTION), s.per), '기록 질문 Codex')
    }
  })
  it('옛 Claude 읽기만 + Codex 상한 묻기: Codex 새 대화는 읽기만이면서 읽기도 묻는다 (한 줄 순서로 견주면 읽기 자동 허용이 붙었다)', () => {
    const s = old('read', 'ask')
    expect(startOf(codex(BODY.project), 'project', s)).toMatchObject({ write: 'read', mode: 'ask', auto: { read: false, run: false, web: false } })
  })
  it('피드백 검수는 저장된 kinds가 있어도, 줄 · 요청이 넓혀도 늘 읽기만이고, 모델은 기본을 따른다 (12/2 검토, 명세 138)', () => {
    const saved = normalizeAgentSettings({ per: { 'claude-code': { trust: 'auto' } }, kinds: { base: { trust: 'auto', model: 'sonnet' }, central: { model: 'opus' } } })
    expect(startOf(BODY.screen, 'screen', saved)).toMatchObject({ write: 'read', model: 'sonnet' })
    const widened = normalizeAgentSettings({ kinds: { base: { trust: 'auto' }, screen: { trust: 'auto', model: 'opus' } } })
    expect(startOf({ ...BODY.screen, write: 'notes', mode: 'auto' }, 'screen', widened)).toMatchObject({ write: 'read', model: 'opus' })
    expect(startOf(codex(BODY.screen), 'screen', widened).write).toBe('read')
  })
  it('모든 줄이 기본을 따르는 처음 값, 검수만 읽기만', () => {
    expect(old('ask').kinds).toEqual({ base: { trust: 'ask' }, central: {}, project: {}, sub: {}, feedback: {}, screen: { trust: 'read' }, app: {}, record: {} })
  })
  it('저장한 kinds를 다시 읽어도 지운 칸을 되살리지 않는다', () => {
    const saved = normalizeAgentSettings({ kinds: { central: { model: null }, feedback: { model: null } } }, old('auto'))
    expect(saved.kinds.central).toEqual({})
    const reread = normalizeAgentSettings(JSON.parse(JSON.stringify(saved)))
    expect(reread.kinds).toEqual(saved.kinds)
    expect(startOf(BODY.feedback, 'feedback', reread).model).toBe('opus') // 기본 줄도 비어 있으면 Claude 처음 모델
    expect(startOf(BODY.feedback, 'feedback', normalizeAgentSettings({ kinds: { base: { model: 'sonnet' } } }, reread)).model).toBe('sonnet')
  })
})

describe('중앙 대화는 늘 읽기만 · 고치기 자동 수락 (12/1 재검토)', () => {
  it('중앙 rid로 쓰기 · 자동을 보내도 만들기에서 굳힌다 (판정 코드가 아니라 처음 값에서)', () => {
    expect(startOf({ rid: '_central', text: 'x', write: 'notes', mode: 'auto', auto: { read: true, run: true, web: true } }, 'central', DEFAULT_AGENT_SETTINGS)).toEqual({ write: 'read', mode: 'edit', modeBy: 'kind', model: 'opus', effort: 'medium', modelBy: 'kind' })
    expect(startOf({ rid: '_central', text: 'x', write: 'notes' }, 'central')).toMatchObject({ write: 'read', mode: 'edit' })
  })
})

describe('읽기만에는 넓히는 자동 허용을 넣지 않는다 (직접 고름이든 아니든)', () => {
  it('입력란에서 고른 읽기만에 자동 허용이 와도 넣지 않는다', () => {
    const st = startOf({ ...BODY.project, write: 'read', auto: { read: true, run: true, web: true } }, 'project', DEFAULT_AGENT_SETTINGS)
    expect(st).toMatchObject({ write: 'read', modeBy: 'pick' })
    expect(st.auto).toBeUndefined()
  })
  it('기록 질문에도 넣지 않는다 (Claude 자동 허용을 넓게 고쳐 둔 때도)', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'edit', auto: { read: true, run: true, web: true } } } })
    expect(startOf({ rid: 'p', text: 'x', write: 'read' }, 'record', s).auto).toBeUndefined()
  })
})

describe('종류에서 온 노력은 그 모델이 받는 것으로', () => {
  const HAIKU: ChatEffort[] = ['low', 'medium'], OPUS: ChatEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']
  const efforts = (m: string) => (m === 'haiku' ? HAIKU : m === 'opus' ? OPUS : undefined)
  it('기본의 노력이 그 모델에 없으면 보통으로', () => {
    const s = withKinds({ base: { trust: 'auto', effort: 'max' } }), haiku = withKinds({ base: { trust: 'auto', model: 'haiku', effort: 'max' } })
    expect(startOf(BODY.app, 'app', haiku, efforts)).toMatchObject({ model: 'haiku', effort: 'medium' })
    expect(startOf(BODY.project, 'project', s, efforts)).toMatchObject({ model: 'opus', effort: 'max' })
    // 목록에 없는 모델은 기본 셋, 목록을 모르면 그대로
    expect(fitKindEffort('sonnet', 'xhigh', efforts)).toBe('medium')
    expect(fitKindEffort('sonnet', 'xhigh')).toBe('xhigh')
    // 직접 고른 노력은 그대로
    expect(startOf({ ...BODY.app, effort: 'max' }, 'app', s, efforts).effort).toBe('max')
  })
})

describe('「묻지 않게 바꾸기」를 누른 환경 (명세 138 PR 3)', () => {
  const narrow = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'ask' }, app: { trust: 'read' } } })
  const freed = normalizeAgentSettings({ free: { project: true } }, narrow)
  it('누르기 전에는 옛 값으로 시작한다', () => {
    expect(startOf(BODY.project, 'project', narrow)).toMatchObject({ write: 'notes', mode: 'ask', modeBy: 'kind' })
    expect(startOf(BODY.app, 'app', narrow)).toMatchObject({ write: 'read', modeBy: 'kind' })
  })
  it('누른 환경의 새 대화는 맡기기로 시작하고, 다른 환경은 옛 값 그대로다', () => {
    for (const k of ['project', 'sub', 'record'] as const) expect(startOf(BODY[k], k, freed), k).toMatchObject({ write: 'notes', mode: 'auto', modeBy: 'kind' })
    expect(startOf(BODY.app, 'app', freed)).toMatchObject({ write: 'read', modeBy: 'kind' })
    expect(startOf(BODY.feedback, 'feedback', freed)).toMatchObject({ write: 'notes', mode: 'ask' })
    // 앱 개발의 하위 대화는 앱 개발 환경이다
    expect(startOf({ ...BODY.sub, rid: '_app' }, 'sub', freed)).toMatchObject({ mode: 'ask' })
  })
  it('눌러도 그대로인 것: 중앙 · 피드백 검수 · 기록의 질문은 읽기만, Codex는 상한, 직접 고른 것은 고른 대로', () => {
    const all = normalizeAgentSettings({ free: { project: true, app: true } }, narrow)
    expect(startOf(BODY.central, 'central', all)).toMatchObject({ write: 'read', mode: 'edit' })
    expect(startOf(BODY.screen, 'screen', all)).toMatchObject({ write: 'read' })
    expect(startOf({ ...BODY.record, write: 'read' }, 'record', all)).toMatchObject({ write: 'read' })
    expect(startOf(codex(BODY.project), 'project', all)).toMatchObject({ mode: 'ask' })
    expect(startOf({ ...BODY.project, mode: 'plan' }, 'project', all)).toMatchObject({ mode: 'plan', modeBy: 'pick' })
    expect(startOf({ ...BODY.project, write: 'read' }, 'project', all)).toMatchObject({ write: 'read', modeBy: 'pick' })
  })
})
