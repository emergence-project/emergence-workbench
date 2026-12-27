// 앱 고치기 대화의 보호 경로 묻기 (12/4 D3): 이 시험은 고위험 목록(highRisk.ts 「판정에서 나눈 파일」)에 들어 있다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { judge, type AgentRunner, type PolicyCtx, type ToolDecision } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'
import { buildApp } from './app.js'
import { allowedHook } from './agentRunner.js'
import { criticalCard, PROTECTED_WHY } from './critical.js'
import { prLanded, protectedNote } from './protectedList.js'

const repo = '/w/app-1'
const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo, readable: [], claimedBy: () => undefined, ...o })

describe('보호 경로', () => {
// 12/4 D3: 소개 › 개발 원칙 「허락 없이 고치지 않는 것」 (protectedList.ts가 도는 앱의 폴더에서 읽는다)
  it('보호 경로는 어느 맡기는 정도든 사용자만 답하는 카드로 한 번 묻고, 목록을 읽지 못하면 모든 고치기를 묻는다', () => {
    const paths = () => ['goals/', 'AGENTS.md', 'apps/web/src/about/principles/']
    for (const mode of ['edit', 'auto', 'ask'] as const) {
      for (const f of ['goals/a.md', 'AGENTS.md', 'apps/web/src/about/principles/x.md']) {
        const v = judge(ctx({ mode, protectedPaths: paths }), 'Edit', { file_path: `${repo}/${f}` })
        expect(v, `${mode} · ${f}`).toMatchObject({ kind: 'ask', once: true, does: 'edit', critical: 'delete', key: `protected:${f}`, claim: f })
        expect(criticalCard({ tool: 'Edit', summary: v.kind === 'ask' ? v.summary : '', does: 'edit', once: true, critical: 'delete' }, '_app')).toBe(PROTECTED_WHY)
      }
      expect(judge(ctx({ mode: 'plan', planOk: true, protectedPaths: paths }), 'Write', { file_path: `${repo}/goals/b.md` }).kind).toBe('ask')
    }
    expect(judge(ctx({ protectedPaths: paths }), 'Edit', { file_path: `${repo}/apps/web/src/App.tsx` })).toEqual({ kind: 'allow', claim: 'apps/web/src/App.tsx' })
    expect(judge(ctx({ protectedPaths: () => null }), 'Edit', { file_path: `${repo}/apps/web/src/App.tsx` })).toMatchObject({ kind: 'ask', once: true, critical: 'delete' })
    // 목록이 없는 대화(다른 앱 · 시험)는 보지 않고, 읽기만 · 계획 전 · 폴더 밖은 전처럼 막는다
    expect(judge(ctx(), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('allow')
    expect(judge(ctx({ write: 'read', protectedPaths: paths }), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('deny')
    expect(judge(ctx({ mode: 'plan', protectedPaths: paths }), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('deny')
    // 보통 고치기 카드(수동)는 크리티컬이 아니다
    expect(criticalCard({ tool: 'Edit', summary: 'x', does: 'edit' }, '_app')).toBeUndefined()
  })

  it('호환 글자로 쓴 경로와 작업 폴더 안의 링크를 거친 경로도 묻는다 (12/4 D3 독립 검토)', () => {
    const paths = () => ['goals/', '.github/']
    expect(judge(ctx({ protectedPaths: paths }), 'Edit', { file_path: `${repo}/goal\u017f/x.md` })).toMatchObject({ kind: 'ask', critical: 'delete' })
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-protected-'))
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true })
    fs.symlinkSync(path.join(dir, '.github'), path.join(dir, 'gh'))
    const c = ctx({ repo: dir, protectedPaths: paths })
    expect(judge(c, 'Edit', { file_path: path.join(dir, 'gh', 'workflows', 'ci.yml') })).toMatchObject({ kind: 'ask', critical: 'delete' })
    expect(judge(c, 'Write', { file_path: path.join(dir, 'gh', 'new', 'x.yml') })).toMatchObject({ kind: 'ask', critical: 'delete' })
    expect(judge(c, 'Edit', { file_path: path.join(dir, 'src', 'a.ts') }).kind).toBe('allow')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('카드 글은 같은 말을 두 번 쓰지 않는다 (12/5)', () => {
    const ask = (protectedPaths: () => readonly string[] | null) => { const v = judge(ctx({ protectedPaths }), 'Edit', { file_path: `${repo}/goals/a.md` }); return v.kind === 'ask' ? v.summary : '' }
    expect(ask(() => ['goals/'])).toBe('보호 경로 고치기: goals/a.md')
    expect(ask(() => null)).toBe('보호 목록을 읽지 못해 묻는 고치기: goals/a.md')
  })

  it('허락한 보호 경로 고치기는 끝난 뒤 한 번, 허락받았다고 에이전트에게 알린다 (12/5)', async () => {
    expect(protectedNote({ protectedPaths: () => ['goals/'] }, 'edit:apps/x.ts')).toEqual({})
    const { note } = protectedNote({ protectedPaths: () => ['goals/'] }, 'protected:goals/a.md')
    expect(note).toContain('goals/a.md')
    expect(note).toContain('허락:')
    expect(protectedNote({ protectedPaths: () => null }, 'protected:apps/x.ts').note).not.toContain('허락:')
    const allowed = new Map([['call-1', note ?? '']])
    const hook = allowedHook(allowed)
    const base = { session_id: 's', transcript_path: '', cwd: repo, hook_event_name: 'PostToolUse' as const, tool_name: 'Edit', tool_input: {}, tool_response: {} }
    const call = (id: string) => hook({ ...base, tool_use_id: id }, id, { signal: new AbortController().signal })
    expect(await call('other')).toEqual({})
    expect(await call('call-1')).toEqual({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: note } })
    expect(await call('call-1')).toEqual({})
  })

  it('앱 고치기 대화: 사용자가 카드에서 허락하면 그 말이 허락 결과에 실리고, 보통 고치기와 거절에는 없다 (12/5)', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-protected-chat-'))
    const got: ToolDecision[] = []
    const runner: AgentRunner = async function* (input) {
      yield { type: 'session', id: 's1' }
      for (const f of ['.agents/goals/x.md', 'apps/web/src/a.css', '.agents/goals/y.md']) got.push(await input.canUseTool('Edit', { file_path: `${input.cwd}/${f}`, old_string: 'a', new_string: 'b' }))
      yield { type: 'result', ok: true }
    }
    const app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    try {
      const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text: '목표를 고친다' } })).json().chat.id as string
      const answer = async (file: string, a: 'allow' | 'deny') => {
        const ask = await vi.waitFor(async () => {
          const items = (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.items as { kind: string; id?: string; summary?: string }[]
          const x = items.find((i) => i.kind === 'ask' && i.summary === `보호 경로 고치기: ${file}`)
          expect(x).toBeDefined()
          return x
        })
        await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/answer`, payload: { ask: ask?.id, answer: a } })
      }
      await answer('.agents/goals/x.md', 'allow')
      await answer('.agents/goals/y.md', 'deny')
      await vi.waitFor(() => expect(got).toHaveLength(3))
      expect(got[0]).toMatchObject({ allow: true, note: expect.stringContaining('.agents/goals/x.md') })
      expect(got[1]).toEqual({ allow: true })
      expect(got[2]).toMatchObject({ allow: false })
      expect(got[2]).not.toHaveProperty('note')
    } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})

describe('보호 경로: PR을 합칠 때까지 그 파일은 묻지 않기 (12/27 사용자 결정)', () => {
  const X = '.agents/goals/x.md', Y = '.agents/goals/y.md'
  type Item = { kind: string; id: string; summary?: string; answer?: string; untilMerge?: boolean; since?: unknown }

  /** 지시 「EDIT a b」마다 그 파일들을 차례로 고친다. 앱이 다시 켜졌다는 글이면 resumed를 고친다 (text는 고친 내용, 기본은 앞과 같은 b) */
  function setup(resumed: { file: string; text?: string }[] = [{ file: X }]) {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-protected-keep-'))
    const got: ToolDecision[] = []
    const runner: AgentRunner = async function* (input) {
      if (!fs.existsSync(path.join(input.cwd, '.git'))) {
        const g = (...a: string[]) => execFileSync('git', a, { cwd: input.cwd, stdio: 'ignore' })
        g('init', '-q'); g('-c', 'user.email=a@b.c', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'first')
      }
      yield { type: 'session', id: 's1' }
      const edits: { file: string; text?: string }[] = input.prompt.includes('restarted') ? resumed : (/EDIT (.+)/.exec(input.prompt)?.[1]?.trim().split(' ') ?? []).map((file) => ({ file }))
      for (const e of edits) {
        const d = await input.canUseTool('Edit', { file_path: `${input.cwd}/${e.file}`, old_string: 'a', new_string: e.text ?? 'b' })
        if (input.signal.aborted) return
        got.push(d)
      }
      yield { type: 'result', ok: true }
    }
    const open = () => buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    let app = open()
    const post = async (url: string, payload: object = {}) => { const r = await app.inject({ method: 'POST', url: `/api/agent-chats${url}`, payload }); expect(r.statusCode, r.body).toBeLessThan(300); return r.json() }
    const chat = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat as { state: string; always: string[]; items: Item[] }
    const asks = async (id: string) => (await chat(id)).items.filter((i) => i.kind === 'ask')
    return {
      got, post, chat, asks,
      start: async (files: string[]) => (await post('', { rid: '_app', text: `EDIT ${files.join(' ')}` })).chat.id as string,
      say: (id: string, files: string[]) => post(`/${id}/messages`, { text: `EDIT ${files.join(' ')}` }),
      /** 답할 카드 하나가 뜨기를 기다린다 */
      card: (id: string) => vi.waitFor(async () => { const open = (await asks(id)).filter((i) => !i.answer); expect(open).toHaveLength(1); return open[0]! }),
      idle: (id: string) => vi.waitFor(async () => expect((await chat(id)).state).toBe('idle')),
      reopen: async () => { await app.close(); app = open() },
      done: async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) },
    }
  }

  it('판정: 보호 경로 카드만 이어질 수 있고, 목록을 읽지 못한 카드는 한 번뿐이다', () => {
    const edit = (protectedPaths: () => readonly string[] | null) => judge(ctx({ protectedPaths }), 'Edit', { file_path: `${repo}/goals/a.md` })
    expect(edit(() => ['goals/'])).toMatchObject({ once: true, untilMerge: true })
    expect(edit(() => null)).not.toHaveProperty('untilMerge')
  })

  it('고르면 그 파일만 묻지 않는다. 다른 보호 파일은 묻고, PR을 합치면 다시 묻는다', async () => {
    const s = setup()
    try {
      const id = await s.start([X, X, Y])
      const first = await s.card(id)
      expect(first).toMatchObject({ summary: `보호 경로 고치기: ${X}`, untilMerge: true })
      await s.post(`/${id}/answer`, { ask: first.id, answer: 'always' })
      const other = await s.card(id)
      expect(other.summary).toBe(`보호 경로 고치기: ${Y}`)
      await s.post(`/${id}/answer`, { ask: other.id, answer: 'allow' })
      await s.idle(id)
      expect(s.got.map((d) => d.allow)).toEqual([true, true, true])
      expect(s.got[0]).toMatchObject({ note: expect.stringContaining('until its pull request is merged') })
      expect(s.got[1]).toEqual({ allow: true })
      expect(s.got[2]).toMatchObject({ note: expect.stringContaining('this one edit') })
      expect((await s.chat(id)).always).toEqual([`보호 경로 · ${X}`])
      // 다음 차례에도 X는 묻지 않고, 한 번만 허락한 Y는 다시 묻는다
      await s.say(id, [X, Y])
      const again = await s.card(id)
      expect(again.summary).toBe(`보호 경로 고치기: ${Y}`)
      await s.post(`/${id}/answer`, { ask: again.id, answer: 'deny' })
      await s.idle(id)
      await s.post(`/${id}/app/submit`, { title: '제목', body: '본문' })
      await s.post(`/${id}/app/merge`)
      expect((await s.chat(id)).always).toEqual([])
      await s.say(id, [X])
      expect((await s.card(id)).summary).toBe(`보호 경로 고치기: ${X}`)
    } finally { await s.done() }
  })

  it('「이 대화의 권한」에서 거두면 다시 묻는다', async () => {
    const s = setup()
    try {
      const id = await s.start([X])
      await s.post(`/${id}/answer`, { ask: (await s.card(id)).id, answer: 'always' })
      await s.idle(id)
      await s.post(`/${id}/forget`, { label: `보호 경로 · ${X}` })
      await s.say(id, [X])
      expect((await s.card(id)).summary).toBe(`보호 경로 고치기: ${X}`)
    } finally { await s.done() }
  })

  it('허락한 뒤에 보호 목록을 읽지 못하게 되면 그 파일도 다시 묻는다', async () => {
    const s = setup(), stat = fs.statSync
    try {
      const id = await s.start([X])
      await s.post(`/${id}/answer`, { ask: (await s.card(id)).id, answer: 'always' })
      await s.idle(id)
      vi.spyOn(fs, 'statSync').mockImplementation(((p: fs.PathLike, o?: fs.StatSyncOptions) => { if (String(p).endsWith('.agents/rules/development.md')) throw new Error('unreadable'); return stat(p, o) }) as typeof fs.statSync)
      await s.say(id, [X])
      const ask = await s.card(id)
      expect(ask.summary).toBe(`보호 목록을 읽지 못해 묻는 고치기: ${X}`)
      expect(ask.untilMerge).toBeUndefined()
    } finally { vi.restoreAllMocks(); await s.done() }
  })

  it('앱이 다시 켜진 뒤의 카드에서 골라도 이어지고, 허락받은 말을 에이전트에게 건넨다', async () => {
    const s = setup()
    try {
      const id = await s.start([X])
      const ask = await s.card(id)
      await s.reopen()
      await vi.waitFor(async () => expect((await s.asks(id))[0]?.since).toBeDefined(), { timeout: 5000 })
      await s.post(`/${id}/answer`, { ask: ask.id, answer: 'always' })
      await s.idle(id)
      await s.say(id, [X])
      await s.idle(id)
      expect(await s.asks(id)).toHaveLength(1)
      expect(s.got).toEqual([{ allow: true, note: expect.stringContaining('허락:') }, { allow: true }])
    } finally { await s.done() }
  })

  it('다시 켜진 뒤 처음 통과하는 고치기의 내용이 달라도 허락받은 말을 한 번 건네고, 다른 보호 파일은 그대로 묻는다', async () => {
    const s = setup([{ file: X, text: 'c' }, { file: X }, { file: Y }])
    try {
      const id = await s.start([X])
      const ask = await s.card(id)
      await s.reopen()
      await vi.waitFor(async () => expect((await s.asks(id))[0]?.since).toBeDefined(), { timeout: 5000 })
      await s.post(`/${id}/answer`, { ask: ask.id, answer: 'always' })
      const other = await s.card(id)
      expect(other.summary).toBe(`보호 경로 고치기: ${Y}`)
      await s.post(`/${id}/answer`, { ask: other.id, answer: 'deny' })
      await s.idle(id)
      expect(s.got.slice(0, 2)).toEqual([{ allow: true, note: expect.stringMatching(/until its pull request is merged[^]*허락:/) }, { allow: true }])
      expect(s.got[2]).toMatchObject({ allow: false })
    } finally { await s.done() }
  })

  it('이어 간 차례에서 그 파일을 고치지 않으면, 다음 차례의 첫 고치기에 허락받은 말을 건넨다', async () => {
    const s = setup([])
    try {
      const id = await s.start([X])
      const ask = await s.card(id)
      await s.reopen()
      await vi.waitFor(async () => expect((await s.asks(id))[0]?.since).toBeDefined(), { timeout: 5000 })
      await s.post(`/${id}/answer`, { ask: ask.id, answer: 'always' })
      await s.idle(id)
      expect(s.got).toEqual([])
      await s.say(id, [X, X])
      await s.idle(id)
      expect(s.got).toEqual([{ allow: true, note: expect.stringContaining('허락:') }, { allow: true }])
    } finally { await s.done() }
  })

  it('합침은 prLanded로만 적는다: 다른 허락은 남기고 보호 경로 허락만 끝낸다', () => {
    const c: Parameters<typeof prLanded>[0] = { alwaysKeys: [{ key: 'protected:goals/a.md', label: 'a' }, { key: 'run:node', label: 'node' }] }
    prLanded(c, '')
    expect(c).toEqual({ merged: 'merged', alwaysKeys: [{ key: 'run:node', label: 'node' }] })
    const dir = path.dirname(fileURLToPath(import.meta.url))
    const direct = fs.readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'protectedList.ts')
      .filter((f) => /\.merged = (?!\[)/.test( // [ 로 시작하는 것은 피드백 답장의 목록 (feedback.ts)
fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(direct).toEqual([])
  })
})
