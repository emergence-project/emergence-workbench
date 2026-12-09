// 앱 고치기 대화의 보호 경로 묻기 (12/4 D3): 이 시험은 고위험 목록(highRisk.ts 「판정에서 나눈 파일」)에 들어 있다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { judge, type AgentRunner, type PolicyCtx, type ToolDecision } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'
import { buildApp } from './app.js'
import { allowedHook } from './agentRunner.js'
import { criticalCard, PROTECTED_WHY } from './critical.js'
import { protectedNote } from './protectedList.js'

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
