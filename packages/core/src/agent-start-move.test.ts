// 명세 138 C7: 옛 설정을 옮긴 뒤 어느 대화도 전보다 넓게 시작하지 않는다. 옛 값의 조합을 모두 견준다.
// 「전」은 이 PR 전의 kindStart를 그대로 옮겨 둔 oldStart다 (고치지 않는다). 「뒤」는 같은 설정 파일을 지금 코드로 읽은 값이다.
import { describe, expect, it } from 'vitest'
import { CONV_KINDS, KIND_RIDS, type ConvKind } from './agent-kinds.js'
import { AGENT_TRUSTS, agentSettingsAtInstall, cardFree, kindEnv, kindStart, narrowest, narrowStarts, normalizeAgentSettings, permOf, trustChoices, trustOfPerm, type AgentSettings, type AgentTrust, type StartPerm } from './agent-settings.js'
import { presetAuto, type ChatAutoValues } from './chat-auto.js'

/** 이 PR 전의 시작 권한 (main 5b6e9dd9의 kindStart에서 권한만) */
function oldStart(s: Pick<AgentSettings, 'kinds' | 'per'>, kind: ConvKind, agent: string): StartPerm {
  const row = s.kinds[kind] ?? {}, base = s.kinds.base
  const name: AgentTrust = kind === 'central' ? 'read' : row.trust ?? base.trust
  const claude = agent === 'claude-code'
  const own = s.per['claude-code']
  let p = permOf(name, claude && own?.trust === name ? own.auto : undefined)
  if (!claude) {
    const cap = agent.startsWith('x-') ? { trust: 'ask' as const, auto: undefined } : s.per[agent === 'gemini' ? 'gemini' : 'codex'] ?? { trust: 'ask' }
    p = narrowest(p, permOf(cap.trust, cap.auto))
    if (p.mode === 'plan') p = { ...p, mode: 'ask' }
  }
  return p
}
const now = (s: AgentSettings, kind: ConvKind, agent: string, rid: string): StartPerm => {
  const st = kindStart(s, kind, agent, rid)
  return { write: st.write, mode: st.mode, auto: st.auto ?? presetAuto(st.write, st.mode) }
}
const MODES = ['ask', 'plan', 'edit', 'auto']
/** a가 b보다 어느 축에서도 넓지 않다 */
const notWider = (a: StartPerm, b: StartPerm): boolean =>
  !(a.write === 'notes' && b.write === 'read') && MODES.indexOf(a.mode) <= MODES.indexOf(b.mode) && (['read', 'run', 'web'] as const).every((k) => !a.auto[k] || b.auto[k])

const AGENTS = ['claude-code', 'codex', 'gemini', 'x-other']
const ROW: (AgentTrust | undefined)[] = [undefined, ...AGENT_TRUSTS]
const AUTOS: (ChatAutoValues | undefined)[] = [undefined, { read: false, run: false, web: false }, { read: true, run: false, web: false }, { read: true, run: true, web: false }, { read: true, run: true, web: true }]
const ridOf = (kind: ConvKind, app: boolean) => (kind === 'central' ? KIND_RIDS.central : app ? KIND_RIDS.app : 'some-project')

describe('옛 시작 권한을 옮긴다 (명세 138 C7)', () => {
  it('옛 값의 조합마다, 옮긴 뒤의 시작 권한이 전과 같다 (넓어지지도 좁아지지도 않는다)', () => {
    let n = 0
    for (const base of AGENT_TRUSTS) for (const kind of CONV_KINDS) for (const row of ROW) for (const own of AGENT_TRUSTS) for (const ownAuto of AUTOS) for (const cap of AGENT_TRUSTS) for (const capAuto of AUTOS) {
      // 저장된 옛 설정 파일의 꼴 그대로 읽는다 (free 칸이 없다)
      const saved = { per: { 'claude-code': { trust: own, ...(ownAuto && { auto: ownAuto }) }, codex: { trust: cap, ...(capAuto && { auto: capAuto }) }, gemini: { trust: cap, ...(capAuto && { auto: capAuto }) } }, kinds: { base: { trust: base }, ...(row && { [kind]: { trust: row } }) } }
      const s = normalizeAgentSettings(saved)
      expect(s.free).toBeUndefined()
      for (const agent of AGENTS) for (const app of [false, true]) {
        const was = oldStart(s, kind, agent), is = now(s, kind, agent, ridOf(kind, app))
        if (!notWider(is, was) || !notWider(was, is)) throw new Error(`달라짐: ${JSON.stringify({ base, kind, row, own, ownAuto, cap, capAuto, agent, app, was, is })}`)
        n++
      }
    }
    expect(n).toBeGreaterThan(100_000)
  })
  it('kinds 칸이 아예 없는 더 옛 설정(에이전트마다의 시작 권한만)도 전과 같다', () => {
    for (const own of AGENT_TRUSTS) for (const cap of AGENT_TRUSTS) {
      const s = normalizeAgentSettings({ per: { 'claude-code': { trust: own }, codex: { trust: cap }, gemini: { trust: cap } } })
      for (const kind of CONV_KINDS) for (const agent of AGENTS) for (const app of [false, true]) expect(now(s, kind, agent, ridOf(kind, app))).toEqual(oldStart(s, kind, agent))
    }
  })
  it('옛 값은 지우지 않는다: 읽고 다시 적어도 kinds · per의 값이 그대로다', () => {
    const saved = { per: { 'claude-code': { trust: 'ask' }, codex: { trust: 'read' } }, kinds: { base: { trust: 'ask' }, project: { trust: 'read', model: 'sonnet', effort: 'high' }, app: { trust: 'edit' } } }
    const s = normalizeAgentSettings(saved)
    const freed = normalizeAgentSettings({ free: { project: true, app: true } }, s)
    expect(freed.kinds).toEqual(s.kinds)
    expect(freed.per).toEqual(s.per)
    expect(freed.kinds.project).toEqual({ trust: 'read', model: 'sonnet', effort: 'high' })
    expect(freed.free).toEqual(['project', 'app'])
    // 앞 버전은 free를 모른다: kinds만 읽으면 전과 같은 좁은 값이다
    expect(oldStart(freed, 'project', 'claude-code')).toEqual(oldStart(s, 'project', 'claude-code'))
    // 설정 파일에 적힌 목록을 다시 읽어도 같다
    expect(normalizeAgentSettings(JSON.parse(JSON.stringify(freed))).free).toEqual(['project', 'app'])
  })
})

describe('「묻지 않게 바꾸기」 (명세 138 「옛 설정을 옮긴다」)', () => {
  const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'ask' }, app: { trust: 'read' }, record: { trust: 'read' } } })
  it('옛 값이 좁은 환경과 종류를 보인다. 누르기 전에는 그대로다', () => {
    expect(narrowStarts(s)).toEqual({
      project: [{ kind: 'project', trust: 'ask' }, { kind: 'sub', trust: 'ask' }, { kind: 'record', trust: 'read' }],
      app: [{ kind: 'app', trust: 'read' }, { kind: 'sub', trust: 'ask' }, { kind: 'feedback', trust: 'ask' }],
    })
  })
  it('누른 환경만 「맡기기」로 시작한다. 다른 환경은 옛 값 그대로다', () => {
    const f = normalizeAgentSettings({ free: { project: true } }, s)
    expect(narrowStarts(f).project).toEqual([])
    expect(narrowStarts(f).app).toHaveLength(3)
    expect(kindStart(f, 'project', 'claude-code', 'p').trust).toBe('auto')
    expect(kindStart(f, 'record', 'claude-code', 'p').trust).toBe('auto')
    expect(kindStart(f, 'sub', 'claude-code', 'p').trust).toBe('auto')
    expect(kindStart(f, 'sub', 'claude-code', KIND_RIDS.app).trust).toBe('ask')
    expect(kindStart(f, 'app', 'claude-code', KIND_RIDS.app).trust).toBe('read')
    // rid를 모르는 하위 대화는 옛 값을 따른다 (좁은 쪽)
    expect(kindStart(f, 'sub', 'claude-code').trust).toBe('ask')
  })
  it('눌러도 넓어지지 않는 것: 중앙 · 피드백 검수는 읽기만, Codex · Gemini는 상한, 더한 에이전트는 묻기', () => {
    const f = normalizeAgentSettings({ free: { project: true, app: true, central: true } }, normalizeAgentSettings({ per: { codex: { trust: 'read' }, gemini: { trust: 'ask' } } }, s))
    expect(f.free).toEqual(['project', 'app'])
    expect(kindStart(f, 'central', 'claude-code', KIND_RIDS.central).trust).toBe('read')
    expect(kindStart(f, 'screen', 'claude-code', KIND_RIDS.app).trust).toBe('read')
    expect(kindStart(f, 'project', 'codex', 'p').trust).toBe('read')
    expect(kindStart(f, 'app', 'gemini', KIND_RIDS.app).trust).toBe('ask')
    expect(kindStart(f, 'project', 'x-other', 'p').trust).toBe('ask')
  })
  it('다시 끄면 옛 값으로 돌아간다', () => {
    const f = normalizeAgentSettings({ free: { project: false } }, normalizeAgentSettings({ free: { project: true } }, s))
    expect(f.free).toBeUndefined()
    expect(kindStart(f, 'project', 'claude-code', 'p').trust).toBe('ask')
  })
  it('종류의 환경: 피드백 · 검수는 앱 개발, 기록은 프로젝트, 하위 대화는 맡은 일', () => {
    expect(CONV_KINDS.map((k) => kindEnv(k, 'p'))).toEqual(['central', 'project', 'project', 'app', 'app', 'app', 'project'])
    expect(kindEnv('sub', KIND_RIDS.app)).toBe('app')
    expect(kindEnv('sub')).toBeUndefined()
  })
})

describe('대화에서 고르는 권한 (명세 138 Q2)', () => {
  it('격리된 대화는 셋: 맡기기 · 계획 먼저 · 읽기만', () => {
    expect(trustChoices({ isolated: true, claude: true })).toEqual(['auto', 'plan', 'read'])
  })
  it('격리가 없거나 모르는 대화에는 묻기가 함께 보인다', () => {
    expect(trustChoices({ isolated: false, claude: true })).toEqual(['auto', 'ask', 'plan', 'read'])
    expect(trustChoices({ claude: true })).toEqual(['auto', 'ask', 'plan', 'read'])
  })
  it('계획은 Claude만', () => {
    expect(trustChoices({ isolated: true, claude: false })).toEqual(['auto', 'read'])
    expect(trustChoices({ claude: false })).toEqual(['auto', 'ask', 'read'])
  })
  it('저장된 옛 값은 읽힌다: 지금 값이 메뉴에 없으면 끝에 붙는다', () => {
    expect(trustChoices({ isolated: true, claude: true, now: 'edit' })).toEqual(['auto', 'plan', 'read', 'edit'])
    expect(trustChoices({ isolated: true, claude: true, now: 'ask' })).toEqual(['auto', 'plan', 'read', 'ask'])
    expect(trustChoices({ isolated: true, claude: true, now: 'plan' })).toEqual(['auto', 'plan', 'read'])
    for (const t of AGENT_TRUSTS) expect(trustChoices({ isolated: true, claude: false, now: t })).toContain(t)
  })
  it('메뉴의 값은 저장 값 그대로다 (권한 한 벌로 바뀐다)', () => {
    for (const t of trustChoices({ claude: true })) expect(trustOfPerm(permOf(t))).toBe(t)
  })
})

describe('허락 카드의 한 줄이 푸는 범위 (main과 같게: 종류마다 따로 고른 값은 카드에서 풀지 않는다)', () => {
  const app = KIND_RIDS.app
  it('기본 줄만 좁으면 카드에서 그 환경을 푼다 (새 설치의 처음 값도)', () => {
    const base = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } } })
    expect(cardFree(base, 'project', 'p')).toBe('free')
    expect(cardFree(base, 'app', app)).toBe('free')
    const fresh = agentSettingsAtInstall({}, true)
    expect(cardFree(fresh, 'project', 'p')).toBe('free')
    expect(cardFree(fresh, 'record', 'p')).toBe('free')
    // 새 설치의 앱 개발은 이미 맡기기로 시작한다: 줄이 없다
    expect(cardFree(fresh, 'app', app)).toBeUndefined()
  })
  it('그 환경에 종류마다 따로 고른 좁은 값이 있으면 카드에서 풀지 않고 설정으로 보낸다', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'ask' }, feedback: { trust: 'read' } } })
    expect(cardFree(s, 'app', app)).toBe('settings')
    expect(cardFree(s, 'feedback', app)).toBe('settings')
    // 프로젝트 환경에는 따로 고른 값이 없다
    expect(cardFree(s, 'project', 'p')).toBe('free')
    const rec = normalizeAgentSettings({ kinds: { base: { trust: 'ask' }, record: { trust: 'read' } } })
    expect(cardFree(rec, 'project', 'p')).toBe('settings')
  })
  it('이 대화의 종류가 이미 맡기기로 시작하면 줄이 없다 (같은 환경의 다른 종류만 좁을 때)', () => {
    const s = normalizeAgentSettings({ kinds: { base: { trust: 'auto' }, record: { trust: 'read' } } })
    expect(cardFree(s, 'project', 'p')).toBeUndefined()
    expect(cardFree(s, 'sub', 'p')).toBeUndefined()
    expect(cardFree(s, 'record', 'p')).toBe('settings')
  })
  it('푼 환경 · 중앙 · 피드백 검수에는 줄이 없다', () => {
    const s = normalizeAgentSettings({ free: { project: true }, kinds: { base: { trust: 'ask' } } })
    expect(cardFree(s, 'project', 'p')).toBeUndefined()
    expect(cardFree(s, 'central', KIND_RIDS.central)).toBeUndefined()
    expect(cardFree(s, 'screen', app)).toBeUndefined()
  })
  it("'free'가 나오는 설정에서는 그 환경에 따로 고른 좁은 값이 하나도 없다 (옛 값의 조합)", () => {
    const ROWS: (AgentTrust | undefined)[] = [undefined, ...AGENT_TRUSTS]
    for (const base of AGENT_TRUSTS) for (const project of ROWS) for (const sub of ROWS) for (const record of ROWS) {
      const s = normalizeAgentSettings({ kinds: { base: { trust: base }, project: { trust: project }, sub: { trust: sub }, record: { trust: record } } })
      for (const kind of ['project', 'sub', 'record'] as const) {
        if (cardFree(s, kind, 'p') !== 'free') continue
        for (const k of ['project', 'sub', 'record'] as const) expect(s.kinds[k].trust === undefined || s.kinds[k].trust === 'auto').toBe(true)
      }
    }
  })
})
