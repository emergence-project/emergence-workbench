// 설정의 시작 권한을 좁히면 열린 대화도 따라 좁아진다 (12/1 사용자 결정 「시작 권한은 좁아질 때만 열린 대화도 따라감」, agentTrustNarrow.ts).
// 낮추기는 설정이 좁아졌을 때만(이전 → 새 설정에서 좁아진 칸을 대기로 적음), 쉬는 대화는 바로 · 도는 대화는 다음 차례를 열 때, 낮추면 열린 세션을 닫는다.
// 대화 종류 × 에이전트 × (종류를 따름 · 직접 고름 · 옛 대화) × 설정 변경(좁힘 · 넓힘 · 같음) × 상태(쉬는 중 · 도는 중 · 계획 대기 · 보관)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AGENT_TRUSTS, autoOf, CONV_KINDS, normalizeAgentSettings, type AgentSettings, type AgentTrust, type ConvKind } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { judge, MCP, type PolicyCtx } from './agentPolicy.js'
import { startOf } from './agentStartTrust.js'
import { applyNarrow, narrowerSomewhere, narrowNote, noteChange, pendingAfter, permNow, preview, type TrustChat } from './agentTrustNarrow.js'
import { buildApp } from './app.js'
import { fixture } from './testkit.js'
import { writeServerConfig } from './deviceServer.js'

/** 시작 권한 하나로 맞춘 설정: 기본 줄 · Claude 권한을 그 이름으로, Codex · Gemini 상한은 넓게(자동) 두어 종류의 값이 그대로 보이게 */
const settingsOf = (trust: AgentTrust, kind?: ConvKind): AgentSettings => normalizeAgentSettings({
  per: { 'claude-code': { trust }, codex: { trust: 'auto' }, gemini: { trust: 'auto' } },
  kinds: { base: { trust }, ...(kind && kind !== 'central' && { [kind]: { trust } }) },
})
const LINK: Record<ConvKind, Pick<TrustChat, 'rid' | 'feedback' | 'record' | 'parent' | 'screen'>> = {
  central: { rid: '_central' }, project: { rid: 'p' }, sub: { rid: 'p', parent: 'up' }, feedback: { rid: '_app', feedback: 'f' }, screen: { rid: '_app', screen: true }, app: { rid: '_app' }, record: { rid: 'p', record: { target: 't', id: '1' } },
}
const AGENTS = ['claude-code', 'codex', 'gemini'] as const
/** 그 설정으로 만든 대화 (agentChats.ts create와 같은 값). by = 권한의 출처 (undefined = 12/1 전 옛 대화) */
function chatOf(kind: ConvKind, agent: string, s: AgentSettings, by: 'kind' | 'pick' | undefined, items: ChatItem[] = []): TrustChat {
  const st = startOf({ rid: LINK[kind].rid, text: 'x', ...(agent !== 'claude-code' && { agent: agent === 'codex' ? 'codex' : 'gemini' }) }, kind, s)
  const write = st.write ?? 'notes'
  const mode = st.mode === 'plan' && agent !== 'claude-code' ? 'ask' : st.mode ?? 'edit'
  return { ...LINK[kind], agent, write, mode, ...(st.auto && { auto: { ...st.auto } }), ...(by && { modeBy: by }), items }
}
/** 설정 from → to 저장 뒤 그 대화가 적용할 값 (noteChange로 대기를 적고 preview) */
const after = (c: TrustChat, from: AgentTrust, to: AgentTrust, kind?: ConvKind) => { noteChange(c, settingsOf(from, kind), settingsOf(to, kind)); return preview(c) }
const LIVE_STATES = new Set(['running', 'queued', 'waiting'])
const planCard: ChatItem = { kind: 'ask', at: '2026-12-01T00:00:00Z', id: 'p1', tool: 'ExitPlanMode', summary: '계획', plan: '1. 읽기' }

describe('축마다 좁아진 칸만, 넓히지 않는다 (표)', () => {
  for (const kind of CONV_KINDS) for (const agent of AGENTS) {
    it(`${kind} · ${agent}`, () => {
      for (const from of AGENT_TRUSTS) for (const to of AGENT_TRUSTS) for (const by of ['kind', 'pick', undefined] as const) {
        const label = `${from} → ${to} · ${by ?? '옛 대화'}`
        const c = chatOf(kind, agent, settingsOf(from, kind), by)
        const now = permNow(c)
        const got = after(c, from, to, kind)
        // 직접 고른 대화 · 옛 대화 · 중앙은 대기도 적지 않는다
        if (by !== 'kind' || kind === 'central') { expect(c.narrowTo, label).toBeUndefined(); expect(got, label).toBeUndefined(); continue }
        if (from === to) expect(c.narrowTo, `${label}: 같은 값인데 대기`).toBeUndefined()
        if (got) expect(narrowerSomewhere(now, got), `${label}: 넓어짐`).toBe(false)
        // 새 목표가 어느 축에서라도 좁아졌을 때만 바뀐다 (넓힘 · 같음은 그대로)
        const target = permNow(chatOf(kind, agent, settingsOf(to, kind), 'kind'))
        expect(!!got, `${label}: 좁힘 ${narrowerSomewhere(target, now)}`).toBe(narrowerSomewhere(target, now))
      }
    })
  }

  it('설정이 바뀌지 않으면 아무것도 하지 않는다: 대화 값이 설정보다 넓어도(계획 승인 · 대화에서 넓힘) 되돌리지 않는다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('ask'), 'kind')
    c.mode = 'auto' // 대화 안에서 넓어진 값
    expect(noteChange(c, settingsOf('ask'), settingsOf('ask'))).toBe(false)
    expect(c.narrowTo).toBeUndefined()
    expect(applyNarrow(c)).toBeUndefined()
    expect(c.mode).toBe('auto')
    // 설정을 좁히면 좁아진 칸만 (auto → ask가 아니라 이번 변경 edit → ask)
    noteChange(c, settingsOf('edit'), settingsOf('ask'))
    expect(c.narrowTo).toEqual({ mode: 'ask', off: ['read'] })
  })

  it('넓혔다 다시 좁히면 대기는 마지막 값까지만, 다시 넓히면 대기를 푼다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('auto'), 'kind')
    noteChange(c, settingsOf('auto'), settingsOf('ask'))
    expect(c.narrowTo).toMatchObject({ mode: 'ask' })
    noteChange(c, settingsOf('ask'), settingsOf('edit'))
    expect(c.narrowTo).toMatchObject({ mode: 'edit', off: ['run', 'web'] })
    noteChange(c, settingsOf('edit'), settingsOf('auto'))
    expect(c.narrowTo).toBeUndefined()
  })

  it('계획 승인을 기다리는 대화는 대기로 두고, 카드가 닫힌 뒤 적용한다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('plan'), 'kind', [planCard])
    noteChange(c, settingsOf('plan'), settingsOf('ask'))
    expect(applyNarrow(c)).toBeUndefined()
    expect(c.narrowTo).toMatchObject({ mode: 'ask' })
    c.items = [{ ...planCard, answer: 'deny' }]
    expect(applyNarrow(c)).toMatchObject({ trust: 'ask', from: 'plan' })
    expect(c.narrowTo).toBeUndefined()
  })

  it('계획은 Claude만 · 읽기만에는 없다: 적용한 값이 계획이 되면 묻기로', () => {
    expect(after(chatOf('project', 'claude-code', settingsOf('read'), 'kind'), 'read', 'plan')).toMatchObject({ write: 'read', mode: 'ask' })
    expect(after(chatOf('project', 'codex', settingsOf('edit'), 'kind'), 'edit', 'plan')).toMatchObject({ mode: 'ask' })
  })

  it('에이전트에게 가는 안내 한 줄', () => {
    expect(pendingAfter(chatOf('central', 'claude-code', settingsOf('auto'), 'kind'), settingsOf('auto'), settingsOf('ask'))).toBeUndefined()
    expect(narrowNote({ trust: 'ask', from: 'auto', off: ['run', 'web'] })).toContain('「자동」에서 「묻기」로')
    expect(narrowNote({ trust: 'ask', from: 'auto', off: ['run', 'web'] })).toContain('실행 · 웹 보기')
  })
})

describe('그 대화에서 사용자가 켠 것은 남긴다', () => {
  it('카드의 「늘」 · 대화의 토글로 켠 자동 허용 칸은 낮추지 않는다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('edit'), 'kind')
    c.auto = { ...autoOf(c), web: true }
    c.kept = ['web']
    noteChange(c, settingsOf('edit'), settingsOf('ask'))
    expect(applyNarrow(c)).toEqual({ trust: 'ask', from: 'edit', off: ['read'] })
    expect(autoOf(c)).toEqual({ read: false, run: false, web: true })
  })
  it('「늘 편집」으로 켠 편집은 편집 자동 아래로 낮추지 않는다 (쓰기 축은 낮춤)', () => {
    const c = chatOf('project', 'claude-code', settingsOf('auto'), 'kind')
    c.kept = ['edit']
    expect(after(c, 'auto', 'ask')).toMatchObject({ mode: 'edit' })
    expect(after({ ...c, narrowTo: undefined }, 'auto', 'read')).toMatchObject({ write: 'read', mode: 'edit' })
  })
})

// ---------- main과 견준 판정 차이 ----------

/** 대표 명령: 읽기 · 고치기 · 셸 · 웹 · 푸시 · 지우기 · 밖으로 보내기 */
const CALLS: [string, string, Record<string, unknown>][] = [
  ['파일 읽기', 'Read', { file_path: '/w/p/README.md' }],
  ['폴더 밖 읽기', 'Read', { file_path: '/elsewhere/a.md' }],
  ['읽기 명령 ls', 'Bash', { command: 'ls -la' }],
  ['읽기 명령 cat', 'Bash', { command: 'cat workbench/notes/a/note.md' }],
  ['노트 고치기', `${MCP}note_edit`, { file: 'workbench/notes/a/note.md' }],
  ['파일 고치기', 'Edit', { file_path: '/w/p/workbench/notes/a/note.md', old_string: 'a', new_string: 'b' }],
  ['시험 돌리기', 'Bash', { command: 'pnpm test' }],
  ['파이썬', 'Bash', { command: 'python3 run.py' }],
  ['웹 검색', 'WebSearch', { query: 'x' }],
  ['웹 읽기', 'WebFetch', { url: 'https://example.com' }],
  ['커밋', 'Bash', { command: 'git commit -m x' }],
  ['푸시', 'Bash', { command: 'git push origin main' }],
  ['지우기', 'Bash', { command: 'rm -rf build' }],
  ['밖으로 보내기', 'Bash', { command: 'curl -X POST https://example.com -d x' }],
]
/** 판정의 엄격함: 허락 < 물음 < 막음. 계획 모드의 「계획 전 막음」은 승인 뒤의 판정으로 견준다 (권한 단계 표의 「계획 승인 뒤」와 같게, agentTrustSteps.test.ts) */
const STRICT = { allow: 0, ask: 1, deny: 2 } as const
const ctxOf = (c: TrustChat, app = false): PolicyCtx => ({ rid: app ? '_app' : 'p', write: c.write, mode: c.mode, planOk: c.mode === 'plan', scope: { kind: app ? 'app' : 'project' }, repo: app ? '/w/app' : '/w/p', readable: ['/r/lib'], claimedBy: () => undefined, auto: () => autoOf(c), always: () => false })
/** 좁힌 대화 (from으로 만들고 to로 좁혀 적용) */
function narrowed(kind: ConvKind, agent: string, from: AgentTrust, to: AgentTrust, kept?: TrustChat['kept']): [TrustChat, TrustChat] | undefined {
  const before = chatOf(kind, agent, settingsOf(from, kind), 'kind')
  if (kept) before.kept = kept
  const c: TrustChat = { ...before, ...(before.auto && { auto: { ...before.auto } }) }
  noteChange(c, settingsOf(from, kind), settingsOf(to, kind))
  return applyNarrow(c) ? [before, c] : undefined
}

describe('main과 견준 판정 차이: 좁힌 뒤는 같거나 더 묻는다 (대표 명령 안에서)', () => {
  it('프로젝트 대화 Claude · Codex, 모든 좁힘', () => {
    const rows: string[] = []
    for (const agent of ['claude-code', 'codex'] as const) for (const from of AGENT_TRUSTS) for (const to of AGENT_TRUSTS) {
      const pair = narrowed('project', agent, from, to)
      if (!pair) continue
      const diffs: string[] = []
      for (const [name, tool, input] of CALLS) {
        const a = judge(ctxOf(pair[0]), tool, input).kind, b = judge(ctxOf(pair[1]), tool, input).kind
        expect(STRICT[b], `${agent} ${from}→${to} ${name}: ${a} → ${b}`).toBeGreaterThanOrEqual(STRICT[a])
        if (a !== b) diffs.push(`${name} ${a}→${b}`)
      }
      rows.push(`| ${agent} | ${from} → ${to} | ${diffs.join(', ') || '같음'} |`)
    }
    if (process.env.PRINT_NARROW_TABLE) console.log(rows.join('\n'))
    expect(rows.length).toBe(24)
  })

  it('앱 고치기 대화(judgeApp)와 「늘」로 켠 칸이 있는 대화도', () => {
    const app = narrowed('app', 'claude-code', 'auto', 'ask')!
    const APP: [string, Record<string, unknown>][] = [['Bash', { command: 'pnpm test' }], ['Edit', { file_path: '/w/app/a.ts', old_string: 'a', new_string: 'b' }], ['WebFetch', { url: 'https://example.com' }], ['Read', { file_path: '/elsewhere/a.md' }], ['Bash', { command: 'git push origin main' }]]
    expect(APP.map(([tool, input]) => `${judge(ctxOf(app[0], true), tool, input).kind}→${judge(ctxOf(app[1], true), tool, input).kind}`)).toEqual(['allow→ask', 'allow→ask', 'allow→ask', 'allow→ask', 'deny→deny'])
    // 웹을 「늘」로 켠 대화를 묻기로: 웹은 그대로 허락, 나머지는 더 묻는다
    const kept = narrowed('project', 'claude-code', 'auto', 'ask', ['web'])!
    expect(CALLS.map(([, tool, input]) => STRICT[judge(ctxOf(kept[1]), tool, input).kind] - STRICT[judge(ctxOf(kept[0]), tool, input).kind]).every((d) => d >= 0)).toBe(true)
    expect(judge(ctxOf(kept[1]), 'WebSearch', { query: 'x' }).kind).toBe('allow')
  })

  it('판정이 맡기는 정도 축에서 단조가 아닌 사례 (새 대화를 그 권한으로 연 것과 같은 판정이라 이 PR의 구멍은 아님)', () => {
    // 자동은 비밀이 든 곳 · 함께 읽는 폴더의 고치기를 묻고, 편집 자동은 범위 안 읽기 · 고치기로 묻지 않는다
    const [before, after2] = narrowed('project', 'claude-code', 'auto', 'edit')!
    const odd: [string, string, Record<string, unknown>][] = [
      ['프로젝트 안 비밀 경로 Read', 'Read', { file_path: '/w/p/.env' }],
      ['함께 읽는 폴더의 셸 편집', 'Bash', { command: 'sed -i s/a/b/ /r/lib/x.md' }],
    ]
    expect(odd.map(([, tool, input]) => `${judge(ctxOf(before), tool, input).kind}→${judge(ctxOf(after2), tool, input).kind}`)).toEqual(['ask→allow', 'ask→allow'])
    // 같은 판정: 편집 자동으로 새로 연 대화
    const fresh = chatOf('project', 'claude-code', settingsOf('edit'), 'kind')
    expect(odd.map(([, tool, input]) => judge(ctxOf(fresh), tool, input).kind)).toEqual(['allow', 'allow'])
  })
})

// ---------- 때: 쉬는 대화는 바로, 도는 차례는 다음 차례부터, 낮추면 세션을 닫는다 ----------

function harness(start: AgentTrust, o: { notify?: () => void } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-narrow-'))
  let settings = settingsOf(start)
  const seen: RunInput[] = []
  const turns: string[] = []
  let hold: (() => void) | undefined
  // 열어 두는 실행기: 첫 지시 뒤 inbox의 지시마다 한 차례 (닫히면 끝남). 「계획」이면 계획 카드를 묻는다
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('오래')) await new Promise<void>((r) => { hold = r })
    if (input.prompt.includes('계획')) await input.canUseTool('ExitPlanMode', { plan: '1. 고치기' })
    yield { type: 'text', text: '했습니다' }
    yield { type: 'result', ok: true }
    for await (const x of input.inbox ?? []) { turns.push(x.prompt); yield { type: 'text', text: '또 했습니다' }; yield { type: 'result', ok: true } }
  }
  const make = () => new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => o.notify?.(), settings: () => settings })
  const h = {
    dir, seen, turns, chats: make(),
    set: (t: AgentTrust) => { const prev = settings; settings = settingsOf(t); return h.chats.syncTrust(prev) },
    /** 설정만 바꾼다 (저장 경로를 거치지 않음: 앱을 껐다 켠 것과 같은) */
    quietly: (t: AgentTrust) => { settings = settingsOf(t) },
    reopen: async (edit: (id: string, c: Record<string, unknown>) => void) => {
      await h.settle()
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
        const file = path.join(dir, f), c: Record<string, unknown> = JSON.parse(fs.readFileSync(file, 'utf8'))
        edit(f.replace(/\.json$/, ''), c)
        fs.writeFileSync(file, JSON.stringify(c))
      }
      h.chats = make()
    },
    release: async () => { await vi.waitFor(() => expect(hold).toBeDefined()); hold!() },
    idle: (id: string) => vi.waitFor(() => expect(h.chats.get(id).state).toBe('idle')),
    /** 멈추고, 닫힌 세션이 남기는 늦은 쓰기(finish → touch)가 끝날 때까지 기다린다 (그 뒤에 파일을 고치거나 지워야 ENOENT · 덮어쓰기가 없다) */
    settle: async () => {
      h.chats.stopAll()
      const writes = () => fs.readdirSync(dir).map((f) => `${f}:${fs.statSync(path.join(dir, f)).mtimeMs}`).join('|')
      let last = ''
      for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 25)); const now = writes(); if (now === last) break; last = now }
    },
    /** 폴더는 실행마다의 임시 폴더(test-tmp.mjs)가 끝에 통째로 지운다: 여기서 지우면 늦은 쓰기가 ENOENT로 실행을 실패시킨다 */
    done: () => h.settle(),
  }
  return h
}

describe('설정이 바뀐 때', () => {
  it('쉬는 대화는 바로 좁히고 열린 세션을 닫는다: 다음 지시는 옛 세션이 아니라 새 값으로 연 에이전트로, 안내는 한 번', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await h.idle(c.id)
    expect(h.seen).toHaveLength(1)
    // 좁히지 않으면 같은 세션으로 이어 간다
    h.chats.send(c.id, { text: '이어서' })
    await vi.waitFor(() => expect(h.turns).toHaveLength(1))
    await h.idle(c.id)
    expect(h.seen).toHaveLength(1)
    expect(h.set('ask')).toBe(1)
    expect(h.chats.get(c.id)).toMatchObject({ write: 'notes', mode: 'ask', modeBy: 'kind' })
    expect(h.chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'narrowed', trust: 'ask', from: 'auto', off: ['read', 'run', 'web'] })
    h.chats.send(c.id, { text: '더' })
    await vi.waitFor(() => expect(h.seen).toHaveLength(2))
    expect(h.turns).toHaveLength(1) // 옛 세션은 이 지시를 받지 않았다
    expect(h.seen[1]).toMatchObject({ write: 'notes', mode: 'ask' })
    expect(h.seen[1]!.prompt).toContain('「자동」에서 「묻기」로')
    await h.idle(c.id)
    h.chats.send(c.id, { text: '또' })
    await vi.waitFor(() => expect(h.turns).toHaveLength(2))
    expect(h.turns[1]).not.toContain('좁아졌습니다')
    await h.idle(c.id)
    await h.done()
  })

  it('Claude 자동에서 실행 · 웹을 꺼 둔 대화를 편집 자동으로 좁혀도 실행 · 웹이 켜지지 않는다 (새 세션이 새 값으로 읽음)', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘', mode: 'auto', write: 'notes', auto: { read: true, run: false, web: false } })
    await h.idle(c.id)
    await h.reopen((id, x) => { if (id === c.id) x.modeBy = 'kind' })
    h.set('edit')
    const now = h.chats.get(c.id)
    expect(now.mode).toBe('edit')
    expect(autoOf({ write: now.write, mode: now.mode, ...(now.auto && { auto: now.auto }) })).toEqual({ read: true, run: false, web: false })
    await h.done()
  })

  it('설정이 바뀌지 않으면 쉬는 대화 · 다음 차례 모두 그대로 (앱을 켜거나 설정을 저장 경로 밖에서 바꿔도)', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await h.idle(c.id)
    h.quietly('ask')
    await h.reopen(() => {})
    h.chats.send(c.id, { text: '더' })
    await vi.waitFor(() => expect(h.seen).toHaveLength(2))
    expect(h.seen[1]).toMatchObject({ mode: 'auto' })
    expect(h.chats.get(c.id).items.some((i) => i.kind === 'narrowed')).toBe(false)
    await h.idle(c.id)
    await h.done()
  })

  it('계획 승인 때 고른 단계는 직접 고른 것: 차례 끝 · 다음 지시 · 설정 좁힘에도 되돌리지 않는다', async () => {
    const h = harness('plan')
    const c = h.chats.create({ rid: 'p', text: '계획부터' })
    await vi.waitFor(() => expect(h.chats.get(c.id).items.some((i) => i.kind === 'ask' && i.plan !== undefined)).toBe(true))
    const card = h.chats.get(c.id).items.find((i) => i.kind === 'ask')
    h.chats.answer(c.id, card!.kind === 'ask' ? card!.id : '', 'allow', { mode: 'edit' })
    await h.idle(c.id)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'edit', modeBy: 'pick' })
    expect(h.set('ask')).toBe(0)
    h.chats.send(c.id, { text: '이어서' })
    await vi.waitFor(() => expect(h.seen.length + h.turns.length).toBe(2))
    await h.idle(c.id)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'edit', modeBy: 'pick' })
    expect(h.chats.get(c.id).items.some((i) => i.kind === 'narrowed')).toBe(false)
    await h.done()
  })

  it('도는 중에 좁히고 그 차례에 보낸 지시(SDK가 가져갔지만 아직 읽지 않음)가 같은 세션에서 돌아도 판정이 넓어지지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-narrow-mid-'))
    // 자동 · 실행과 웹은 끔 (Claude 에이전트 값의 자동 허용): 종류를 따르는 대화가 이 값으로 시작한다
    const wide = normalizeAgentSettings({ per: { 'claude-code': { trust: 'auto', auto: { read: true, run: false, web: false } } }, kinds: { base: { trust: 'auto' } } })
    let settings = wide
    let hold: (() => void) | undefined
    const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's1' }
      const taken: { prompt: string }[] = []
      input.control?.({ interrupt: async () => false, unread: () => [...taken] })
      await new Promise<void>((r) => { hold = r })
      // 실제 SDK처럼 일하는 중에 받은 지시를 inbox에서 가져가 제 줄에 둔다 (이 차례에는 섞이지 않음)
      const it = input.inbox![Symbol.asyncIterator]()
      const got = await it.next()
      if (!got.done) taken.push(got.value)
      yield { type: 'result', ok: true }
      // 가져간 지시로 같은 세션에서 새 차례: 웹 검색을 판정에 묻는다
      taken.length = 0
      yield { type: 'tool', tool: 'WebSearch', input: { query: 'x' } }
      await input.canUseTool('WebSearch', { query: 'x' })
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings })
    const c = chats.create({ rid: 'p', text: '오래 걸리는 일' })
    expect(chats.get(c.id)).toMatchObject({ mode: 'auto', modeBy: 'kind', auto: { read: true, run: false, web: false } })
    await vi.waitFor(() => expect(hold).toBeDefined())
    const prev = settings
    settings = settingsOf('edit')
    expect(chats.syncTrust(prev)).toBe(1)
    chats.send(c.id, { text: '웹에서 찾아 줘' })
    hold!()
    // 웹 검색은 허락되지 않고 묻는다 (넓어졌다면 묻지 않고 지나간다)
    await vi.waitFor(() => expect(chats.get(c.id).items.some((i) => i.kind === 'ask' && i.tool === 'WebSearch')).toBe(true))
    chats.stopAll()
    await new Promise((r) => setTimeout(r, 100))
  })

  it('넓히면 열린 대화는 그대로 (새 대화부터)', async () => {
    const h = harness('ask')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await h.idle(c.id)
    expect(h.set('auto')).toBe(0)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'ask' })
    expect(h.chats.get(c.id).items.some((i) => i.kind === 'narrowed')).toBe(false)
    const fresh = h.chats.create({ rid: 'p', text: '새 대화' })
    expect(fresh).toMatchObject({ mode: 'auto' })
    await h.idle(fresh.id)
    await h.done()
  })

  it('도는 차례는 바꾸지 않고 수만 센다. 차례가 끝나면 좁히고 다음 차례에 반영', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '오래 걸리는 일' })
    await vi.waitFor(() => expect(h.seen).toHaveLength(1))
    expect(h.chats.get(c.id).state).toBe('running')
    expect(h.set('edit')).toBe(1)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'auto' }) // 도는 차례는 그대로
    expect(h.set('edit')).toBe(0) // 같은 값을 다시 저장해도 다시 세지 않는다
    await h.release()
    await h.idle(c.id)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'edit' })
    h.chats.send(c.id, { text: '다음' })
    await vi.waitFor(() => expect(h.seen).toHaveLength(2))
    expect(h.seen[1]).toMatchObject({ mode: 'edit' })
    await h.idle(c.id)
    await h.done()
  })

  it('보관한 대화는 저장 때 바로 적용하지 않고 세지도 않는다. 다시 열 때(send) 적용한다', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await h.idle(c.id)
    h.chats.archive(c.id, true)
    expect(h.set('ask')).toBe(0)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'auto' })
    h.chats.archive(c.id, false)
    h.chats.send(c.id, { text: '다시' })
    await vi.waitFor(() => expect(h.seen).toHaveLength(2))
    expect(h.seen[1]).toMatchObject({ mode: 'ask' })
    await h.idle(c.id)
    await h.done()
  })

  it('보내다 던져도 안내는 사라지지 않는다: 에이전트에게 닿는 말에 꼭 한 번', async () => {
    let boom = false
    const h = harness('auto', { notify: () => { if (boom) throw new Error('알림 실패') } })
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await h.idle(c.id)
    h.set('ask')
    boom = true
    expect(() => h.chats.send(c.id, { text: '더' })).toThrow('알림 실패')
    boom = false
    await vi.waitFor(() => expect(LIVE_STATES.has(h.chats.get(c.id).state)).toBe(false))
    h.chats.send(c.id, { text: '다시' })
    await vi.waitFor(() => expect([...h.seen.map((x) => x.prompt), ...h.turns].join('\n')).toContain('다시'))
    await h.idle(c.id)
    expect([...h.seen.map((x) => x.prompt), ...h.turns].filter((x) => x.includes('「자동」에서 「묻기」로'))).toHaveLength(1)
    await h.done()
  })

  it('직접 고른 대화 · 옛 대화(modeBy 없음)는 그대로, 「늘」 허락은 남는다', async () => {
    const h = harness('auto')
    const picked = h.chats.create({ rid: 'p', text: '고른 것', mode: 'auto', write: 'notes' })
    const kind = h.chats.create({ rid: 'p', text: '종류' })
    const old = h.chats.create({ rid: 'p', text: '옛' })
    await vi.waitFor(() => expect([picked, kind, old].map((c) => h.chats.get(c.id).state)).toEqual(['idle', 'idle', 'idle']))
    await h.reopen((id, c) => {
      if (id === old.id) delete c.modeBy
      if (id === kind.id) c.alwaysKeys = [{ key: 'run:python', label: 'python' }]
    })
    expect(h.set('ask')).toBe(1)
    expect(h.chats.get(picked.id)).toMatchObject({ mode: 'auto', modeBy: 'pick' })
    expect(h.chats.get(old.id)).toMatchObject({ mode: 'auto' })
    expect(h.chats.get(kind.id)).toMatchObject({ mode: 'ask', always: ['python'] })
    await h.done()
  })
})

describe('설정 저장의 결과 (화면의 「열린 대화 n개가 다음 차례부터 좁아집니다」)', () => {
  it('이 컴퓨터: 좁히면 수, 넓히면 없음', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-narrow-app-'))
    const dir = path.join(tmp, 'sample-research')
    fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(dir, '.git'))
    const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'session', id: 's' }; yield { type: 'result', ok: true } }
    const app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'auto' } } } })
    const c = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '요약' } })).json().chat
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${c.id}` })).json().chat.state).toBe('idle'))
    const narrow = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'ask' } } } })).json()
    expect(narrow.narrowed).toBe(1)
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${c.id}` })).json().chat).toMatchObject({ mode: 'ask' })
    const widen = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'auto' } } } })).json()
    expect(widen.narrowed).toBeUndefined()
    await app.close()
  })

  it('서버를 쓰는 맥: 서버가 센 수를 그대로 알린다 (서버에서 도는 대화는 서버의 설정 변경이 좁힌다)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-narrow-relay-'))
    const backup = path.join(tmp, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const server: Record<string, unknown> = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, per: { 'claude-code': { trust: 'auto', role: 'write' } }, review: 'off', kinds: { base: { trust: 'auto' } } }
    const puts: unknown[] = []
    const fake: typeof fetch = async (_input, init) => {
      if (init?.method === 'PUT') { puts.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ ...server, narrowed: 2 }), { status: 200, headers: { 'content-type': 'application/json' } }) }
      return new Response(JSON.stringify(server), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(tmp, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: () => ({ on: () => {}, close: () => {} }) } })
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'on' } })
    const got = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'ask' } } } })).json()
    expect(puts.at(-1)).toMatchObject({ kinds: { project: { trust: 'ask' } } })
    expect(got.narrowed).toBe(2)
    await app.close()
  })
})
