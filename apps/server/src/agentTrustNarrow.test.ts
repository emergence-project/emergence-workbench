// 설정의 시작 권한을 좁히면 열린 대화도 따라 좁아진다 (12/1 사용자 결정 「시작 권한은 좁아질 때만 열린 대화도 따라감」, agentTrustNarrow.ts).
// 대화 종류 × 에이전트 × (종류를 따름 · 직접 고름 · 옛 대화) × 설정 변경(좁힘 · 넓힘 · 같음) × 상태(쉬는 중 · 도는 중 · 계획 대기):
// 어느 축도 넓어지지 않고, 「늘」 허락과 그 대화에서 켠 칸이 남고, 다음 차례에 반영되고, main과 견준 판정이 같거나 더 묻는 쪽뿐이다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AGENT_TRUSTS, autoOf, CONV_KINDS, normalizeAgentSettings, type AgentSettings, type AgentTrust, type ConvKind } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { judge, MCP, type PolicyCtx } from './agentPolicy.js'
import { startOf } from './agentStartTrust.js'
import { narrowChat, narrowedPerm, narrowerSomewhere, narrowNote, narrowsMore, permNow, type TrustChat } from './agentTrustNarrow.js'
import { buildApp } from './app.js'
import { fixture } from './testkit.js'
import { writeServerConfig } from './deviceServer.js'

/** 시작 권한 하나로 맞춘 설정: 기본 줄 · Claude 권한을 그 이름으로, Codex · Gemini 상한은 넓게(자동) 두어 종류의 값이 그대로 보이게 */
const settingsOf = (trust: AgentTrust, kind?: ConvKind): AgentSettings => normalizeAgentSettings({
  per: { 'claude-code': { trust }, codex: { trust: 'auto' }, gemini: { trust: 'auto' } },
  kinds: { base: { trust }, ...(kind && kind !== 'central' && { [kind]: { trust } }) },
})
const LINK: Record<ConvKind, Pick<TrustChat, 'rid' | 'feedback' | 'record' | 'parent'>> = {
  central: { rid: '_central' }, project: { rid: 'p' }, sub: { rid: 'p', parent: 'up' }, feedback: { rid: '_app', feedback: 'f' }, app: { rid: '_app' }, record: { rid: 'p', record: { target: 't', id: '1' } },
}
const AGENTS = ['claude-code', 'codex', 'gemini'] as const
/** 그 설정으로 만든 대화 (agentChats.ts create와 같은 값). by = 권한의 출처 (undefined = 12/1 전 옛 대화) */
function chatOf(kind: ConvKind, agent: string, s: AgentSettings, by: 'kind' | 'pick' | undefined, items: ChatItem[] = []): TrustChat {
  const st = startOf({ rid: LINK[kind].rid, text: 'x', ...(agent !== 'claude-code' && { agent: agent === 'codex' ? 'codex' : 'gemini' }) }, kind, s)
  const write = st.write ?? 'notes'
  const mode = st.mode === 'plan' && agent !== 'claude-code' ? 'ask' : st.mode ?? 'edit'
  return { ...LINK[kind], agent, write, mode, ...(st.auto && { auto: { ...st.auto } }), ...(by && { modeBy: by }), items }
}
const RANK: Record<AgentTrust, number> = { read: 0, ask: 1, plan: 2, edit: 3, auto: 4 }
const planCard: ChatItem = { kind: 'ask', at: '2026-12-01T00:00:00Z', id: 'p1', tool: 'ExitPlanMode', summary: '계획', plan: '1. 읽기' }

describe('축마다 좁은 쪽으로만 (표)', () => {
  for (const kind of CONV_KINDS) for (const agent of AGENTS) {
    it(`${kind} · ${agent}`, () => {
      for (const from of AGENT_TRUSTS) for (const to of AGENT_TRUSTS) for (const by of ['kind', 'pick', undefined] as const) {
        const label = `${from} → ${to} · ${by ?? '옛 대화'}`
        const c = chatOf(kind, agent, settingsOf(from, kind), by)
        const now = permNow(c)
        const got = narrowedPerm(c, settingsOf(to, kind))
        // 직접 고른 대화 · 옛 대화 · 중앙은 건드리지 않는다
        if (by !== 'kind' || kind === 'central') { expect(got, label).toBeUndefined(); continue }
        // 같음 · 넓힘(모든 축이 같거나 넓음)은 바뀌지 않는다
        if (from === to) expect(got, label).toBeUndefined()
        if (got) {
          // 어느 축도 넓어지지 않는다
          expect(narrowerSomewhere(now, got), `${label}: 넓어짐`).toBe(false)
          expect(narrowerSomewhere(got, now), `${label}: 바뀐 것이 없는데 바뀜으로`).toBe(true)
        }
        // 넓히는 변경(이름 차례로 넓고, 같은 축 위에서 지금 값을 덮는 것)은 바꾸지 않는다
        const target = permNow(chatOf(kind, agent, settingsOf(to, kind), 'kind'))
        if (!narrowerSomewhere(target, now)) expect(got, `${label}: 넓힘인데 바뀜`).toBeUndefined()
        else expect(got, `${label}: 좁힘인데 그대로`).toBeDefined()
        if (RANK[to] > RANK[from] && from !== 'read' && to !== 'read' && from !== 'plan' && to !== 'plan') expect(got, label).toBeUndefined()
      }
    })
  }

  it('계획 승인을 기다리는 대화(답 없는 계획 카드)는 건드리지 않는다. 답한 뒤에는 좁힌다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('plan'), 'kind', [planCard])
    expect(c.mode).toBe('plan')
    expect(narrowedPerm(c, settingsOf('ask'))).toBeUndefined()
    c.items = [{ ...planCard, answer: 'allow' }]
    expect(narrowedPerm(c, settingsOf('ask'))).toMatchObject({ write: 'notes', mode: 'ask' })
  })

  it('계획은 Claude만 · 읽기만에는 없다: 좁힌 값이 계획이 되면 묻기로', () => {
    // 읽기만(write read · mode edit)에서 종류가 계획이 되어도 계획이 아니라 묻기로 (더 좁은 쪽)
    const r = chatOf('project', 'claude-code', settingsOf('read'), 'kind')
    expect(narrowedPerm(r, settingsOf('plan'))).toMatchObject({ write: 'read', mode: 'ask' })
    const x = chatOf('project', 'codex', settingsOf('edit'), 'kind')
    expect(narrowedPerm(x, settingsOf('plan'))).toMatchObject({ mode: 'ask' })
  })
})

describe('그 대화에서 사용자가 켠 것은 남긴다', () => {
  it('카드의 「늘」 · 대화의 토글로 켠 자동 허용 칸은 낮추지 않는다', () => {
    const c = chatOf('project', 'claude-code', settingsOf('edit'), 'kind')
    c.auto = { ...autoOf(c), web: true }
    c.kept = ['web']
    const n = narrowChat(c, settingsOf('ask'))
    expect(n).toEqual({ trust: 'ask', from: 'edit', off: ['read'] })
    expect(autoOf(c)).toEqual({ read: false, run: false, web: true })
  })
  it('「늘 편집」으로 켠 편집은 편집 자동 아래로 낮추지 않는다 (자동 위는 편집 자동까지 낮춤)', () => {
    const c = chatOf('project', 'claude-code', settingsOf('auto'), 'kind')
    c.kept = ['edit']
    expect(narrowedPerm(c, settingsOf('ask'))).toMatchObject({ mode: 'edit' })
    // 읽기만으로 좁히면 쓰기 축은 낮춘다 (편집을 켠 것은 맡기는 정도의 칸)
    expect(narrowedPerm(c, settingsOf('read'))).toMatchObject({ write: 'read', mode: 'edit' })
  })
})

it('에이전트에게 가는 안내 한 줄', () => {
  expect(narrowNote({ trust: 'ask', from: 'auto', off: ['run', 'web'] })).toContain('「자동」에서 「묻기」로')
  expect(narrowNote({ trust: 'ask', from: 'auto', off: ['run', 'web'] })).toContain('실행 · 웹 보기')
})

// ---------- main과 견준 판정 차이 ----------

/** 대표 명령: 읽기 · 고치기 · 셸 · 웹 · 푸시 · 지우기 · 밖으로 보내기 */
const CALLS: [string, string, Record<string, unknown>][] = [
  ['파일 읽기', 'Read', { file_path: '/w/p/README.md' }],
  ['폴더 밖 읽기', 'Read', { file_path: '/elsewhere/a.md' }],
  ['읽기 명령 ls', 'Bash', { command: 'ls -la' }],
  ['읽기 명령 cat', 'Bash', { command: 'cat workbench/notes/a/note.md' }],
  ['노트 고치기', `${MCP}edit_note`, { file: 'workbench/notes/a/note.md' }],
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
const ctxOf = (c: TrustChat): PolicyCtx => ({ rid: 'p', write: c.write, mode: c.mode, planOk: c.mode === 'plan', scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined, auto: () => autoOf(c), always: () => false })

describe('main과 견준 판정 차이: 좁힌 뒤는 늘 같거나 더 묻는다', () => {
  it('Claude · Codex 프로젝트 대화, 모든 좁힘', () => {
    const rows: string[] = []
    for (const agent of ['claude-code', 'codex'] as const) for (const from of AGENT_TRUSTS) for (const to of AGENT_TRUSTS) {
      const before = chatOf('project', agent, settingsOf(from), 'kind')
      const after: TrustChat = { ...before, ...(before.auto && { auto: { ...before.auto } }) }
      if (!narrowChat(after, settingsOf(to))) continue
      const diffs: string[] = []
      for (const [name, tool, input] of CALLS) {
        const a = judge(ctxOf(before), tool, input).kind, b = judge(ctxOf(after), tool, input).kind
        expect(STRICT[b], `${agent} ${from}→${to} ${name}: ${a} → ${b}`).toBeGreaterThanOrEqual(STRICT[a])
        if (a !== b) diffs.push(`${name} ${a}→${b}`)
      }
      rows.push(`| ${agent} | ${from} → ${to} | ${diffs.join(', ') || '같음'} |`)
    }
    if (process.env.PRINT_NARROW_TABLE) console.log(rows.join('\n'))
    expect(rows.length).toBeGreaterThan(10)
  })
})

// ---------- 때: 쉬는 대화는 바로, 도는 차례는 다음 차례부터 ----------

function harness(start: AgentTrust) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-narrow-'))
  let settings = settingsOf(start)
  const seen: RunInput[] = []
  let hold: (() => void) | undefined
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('오래')) await new Promise<void>((r) => { hold = r })
    yield { type: 'text', text: '했습니다' }
    yield { type: 'result', ok: true }
  }
  const make = () => new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings })
  const h = {
    dir, seen, chats: make(),
    set: (t: AgentTrust) => { const prev = settings; settings = settingsOf(t); return h.chats.syncTrust(prev) },
    /** 파일을 고쳐 다시 읽는다 (옛 대화 · 「늘」 허락을 만들려고) */
    reopen: (edit: (id: string, c: Record<string, unknown>) => void) => {
      h.chats.stopAll()
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
        const file = path.join(dir, f), c: Record<string, unknown> = JSON.parse(fs.readFileSync(file, 'utf8'))
        edit(f.replace(/\.json$/, ''), c)
        fs.writeFileSync(file, JSON.stringify(c))
      }
      h.chats = make()
    },
    release: async () => { await vi.waitFor(() => expect(hold).toBeDefined()); hold!() },
    done: () => { h.chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
  return h
}

describe('설정이 바뀐 때', () => {
  it('쉬는 대화는 바로 좁히고 옅은 줄을 남긴다. 다음 차례는 좁은 값으로 열고, 에이전트에게 한 번 알린다', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    expect(h.seen.at(-1)).toMatchObject({ write: 'notes', mode: 'auto' })
    expect(h.set('ask')).toBe(1)
    const now = h.chats.get(c.id)
    expect(now).toMatchObject({ write: 'notes', mode: 'ask', modeBy: 'kind' })
    expect(now.items.at(-1)).toMatchObject({ kind: 'narrowed', trust: 'ask', from: 'auto', off: ['read', 'run', 'web'] })
    h.chats.send(c.id, { text: '더' })
    await vi.waitFor(() => expect(h.seen.length).toBe(2))
    expect(h.seen[1]).toMatchObject({ write: 'notes', mode: 'ask' })
    expect(h.seen[1]!.prompt).toContain('「자동」에서 「묻기」로')
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    // 안내는 한 번만
    h.chats.send(c.id, { text: '또' })
    await vi.waitFor(() => expect(h.seen.length).toBe(3))
    expect(h.seen[2]!.prompt).not.toContain('좁아졌습니다')
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    h.done()
  })

  it('넓히면 열린 대화는 그대로 (새 대화부터)', async () => {
    const h = harness('ask')
    const c = h.chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    expect(h.set('auto')).toBe(0)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'ask' })
    expect(h.chats.get(c.id).items.some((i) => i.kind === 'narrowed')).toBe(false)
    const fresh = h.chats.create({ rid: 'p', text: '새 대화' })
    expect(fresh).toMatchObject({ mode: 'auto' })
    await vi.waitFor(() => expect(h.chats.get(fresh.id).state).toBe('idle'))
    h.done()
  })

  it('도는 차례는 바꾸지 않고 수만 센다. 차례가 끝나면 좁히고 다음 차례에 반영', async () => {
    const h = harness('auto')
    const c = h.chats.create({ rid: 'p', text: '오래 걸리는 일' })
    await vi.waitFor(() => expect(h.seen.length).toBe(1))
    expect(h.chats.get(c.id).state).toBe('running')
    expect(h.set('edit')).toBe(1)
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'auto' }) // 도는 차례는 그대로
    expect(h.set('edit')).toBe(0) // 같은 값을 다시 저장해도 다시 세지 않는다
    await h.release()
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    expect(h.chats.get(c.id)).toMatchObject({ mode: 'edit' })
    h.chats.send(c.id, { text: '다음' })
    await vi.waitFor(() => expect(h.seen.length).toBe(2))
    expect(h.seen[1]).toMatchObject({ mode: 'edit' })
    await vi.waitFor(() => expect(h.chats.get(c.id).state).toBe('idle'))
    h.done()
  })

  it('직접 고른 대화 · 옛 대화(modeBy 없음)는 그대로, 「늘」 허락은 남는다', async () => {
    const h = harness('auto')
    const picked = h.chats.create({ rid: 'p', text: '고른 것', mode: 'auto', write: 'notes' })
    const kind = h.chats.create({ rid: 'p', text: '종류' })
    const old = h.chats.create({ rid: 'p', text: '옛' })
    await vi.waitFor(() => expect([picked, kind, old].map((c) => h.chats.get(c.id).state)).toEqual(['idle', 'idle', 'idle']))
    // 옛 대화: 12/1 전 파일에는 modeBy가 없다. 종류를 따르는 대화에는 「늘」 허락 하나
    h.reopen((id, c) => {
      if (id === old.id) delete c.modeBy
      if (id === kind.id) c.alwaysKeys = [{ key: 'run:python', label: 'python' }]
    })
    expect(h.set('ask')).toBe(1)
    expect(h.chats.get(picked.id)).toMatchObject({ mode: 'auto', modeBy: 'pick' })
    expect(h.chats.get(old.id)).toMatchObject({ mode: 'auto' })
    expect(h.chats.get(kind.id)).toMatchObject({ mode: 'ask', always: ['python'] })
    h.done()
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
    await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { kinds: { project: { trust: 'auto' } } } })
    const c = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '요약' } })).json().chat
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${c.id}` })).json().chat.state).toBe('idle'))
    const narrow = (await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { kinds: { project: { trust: 'ask' } } } })).json()
    expect(narrow.narrowed).toBe(1)
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${c.id}` })).json().chat).toMatchObject({ mode: 'ask' })
    const widen = (await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { kinds: { project: { trust: 'auto' } } } })).json()
    expect(widen.narrowed).toBeUndefined()
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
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
    await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { sync: 'on' } })
    const got = (await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { kinds: { project: { trust: 'ask' } } } })).json()
    expect(puts.at(-1)).toMatchObject({ kinds: { project: { trust: 'ask' } } })
    expect(got.narrowed).toBe(2)
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })
})

it('narrowsMore: 바꾸기 전에도 낮출 값이었으면 이번에 더 좁아진 축만 센다', () => {
  const c = chatOf('project', 'claude-code', settingsOf('auto'), 'kind')
  expect(narrowsMore(c, settingsOf('edit'))).toBe(true)
  expect(narrowsMore(c, settingsOf('edit'), settingsOf('edit'))).toBe(false)
  expect(narrowsMore(c, settingsOf('ask'), settingsOf('edit'))).toBe(true)
  expect(narrowsMore(c, settingsOf('auto'), settingsOf('edit'))).toBe(false)
})
