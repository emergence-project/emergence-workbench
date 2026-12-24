// 격리가 실제로 걸린 앱 개발 대화 (명세 134): 다른 대화가 고친 파일은 알리기만 하고(C9), 묻지 않고 돈 명령을 기록에 남긴다(C6)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Chat } from '@rw/core/contract/agentChats'
import { boxedCommand, boxedResult, COMMAND_MAX, LOG_MAX, OUTPUT_MAX, trimBoxed } from './agentBoxedLog.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import type { AgentRunner, ToolDecision } from './agentRun.js'
import { eventsOf } from './agentRunner.js'
import { sampleAppWork } from './appWorktree.js'
import { buildApp } from './app.js'
import { useSampleApp } from './testkit.js'

const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: '/w/wt', readable: [], claimedBy: (f) => (f === 'src/a.ts' ? '앞 대화' : undefined), ...o })
const up = { sandboxed: () => true, sandboxUp: () => true }
const edit = (o: Partial<PolicyCtx>, file = 'src/a.ts') => judge(ctx(o), 'Edit', { file_path: file, old_string: 'a', new_string: 'b' })

describe('다른 대화가 고친 파일', () => {
  it('격리가 걸리고 못 띄우면 실패하게 넘긴 대화만 고치고, 누가 고치는지 듣는다', () => {
    expect(edit(up)).toEqual({ kind: 'allow', claim: 'src/a.ts', note: expect.stringMatching(/"앞 대화".*src\/a\.ts/) })
    for (const o of [{}, { sandboxed: () => true }, { sandboxUp: () => true }, { sandboxed: () => true, sandboxUp: () => false }, { sandboxed: () => false, sandboxUp: () => true }]) expect(edit(o).kind).toBe('deny')
    const odd = { claimedBy: () => `가"\n${'나'.repeat(200)}` }
    expect(edit({ ...up, ...odd })).toMatchObject({ note: expect.stringMatching(/^Another app conversation \("가 나{58}…"\) has/) })
    expect(edit(odd)).toMatchObject({ kind: 'deny', message: expect.stringMatching(/^Another app conversation \("가 나{58}…"\) has/) })
    expect(edit(up, 'src/b.ts')).toEqual({ kind: 'allow', claim: 'src/b.ts' })
  })
  it('다른 막힘과 물음은 그대로다: 읽기 전용 · 계획 승인 전 · 작업 폴더 밖 · git 내부 · 보호 경로 · 수동', () => {
    expect(edit({ ...up, write: 'read' }).kind).toBe('deny')
    expect(edit({ ...up, mode: 'plan' }).kind).toBe('deny')
    expect(edit(up, '/w/other/src/a.ts').kind).toBe('deny')
    expect(edit(up, '.git/config').kind).toBe('deny')
    expect(edit({ ...up, protectedPaths: () => ['src/'] })).toMatchObject({ kind: 'ask', once: true, key: 'protected:src/a.ts', note: expect.stringContaining('앞 대화') })
    expect(edit({ ...up, mode: 'ask' })).toMatchObject({ kind: 'ask', key: 'edit:src/a.ts', note: expect.stringContaining('앞 대화') })
  })
})

describe('묻지 않고 돈 명령의 기록', () => {
  it('줄인 명령은 전체를, 결과는 끝부분을 한도 안에서 남긴다', () => {
    expect(boxedCommand('ls', 'ls')).toEqual({})
    expect(boxedCommand('x…', 'x'.repeat(400))).toEqual({ command: 'x'.repeat(400) })
    expect(boxedCommand('x…', 'x'.repeat(COMMAND_MAX + 9)).command).toHaveLength(COMMAND_MAX + 1)
    expect(boxedResult({})).toEqual({})
    expect(boxedResult({ text: `${'a'.repeat(OUTPUT_MAX)}끝`, failed: true })).toEqual({ output: `…${'a'.repeat(OUTPUT_MAX - 1)}끝`, failed: true })
  })
  it('한 대화의 한도를 넘으면 오래된 줄의 명령과 결과부터 버리고 줄은 남긴다', () => {
    const items = [1, 2, 3].map((n) => ({ kind: 'step' as const, at: '', tool: 'Bash', summary: `${n}`, output: 'x'.repeat(LOG_MAX / 2) }))
    trimBoxed(items)
    expect(items.map((i) => [i.summary, i.output?.length])).toEqual([['1', undefined], ['2', LOG_MAX / 2], ['3', LOG_MAX / 2]])
  })
  it('열쇠 꼴은 가려서 적는다', () => {
    const key = `ghp_${'a1'.repeat(12)}`
    expect(boxedCommand('echo…', `echo ${key}`)).toEqual({ command: 'echo <secret>' })
    expect(boxedResult({ text: key })).toEqual({ output: '<secret>' })
    const jwt = ['eyJhbGciOiJI', 'eyJzdWIiOiIx', 'c2ln'].join('.'), pem = ['BEGIN', 'END'].map((w) => `-----${w} PRIVATE KEY-----`).join('\nabc\n')
    expect(boxedResult({ text: `${jwt} ${'AKIA'}${'A1'.repeat(8)}\n${pem}` })).toEqual({ output: '<secret> <secret>\n<secret>' })
  })
  it('도구 결과의 글과 실패를 읽는다', () => {
    const of = (content: unknown, is_error?: boolean) => eventsOf({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content, ...(is_error && { is_error }) }] } })
    expect(of('글', true)).toEqual([{ type: 'toolDone', id: 't', text: '글', failed: true }])
    expect(of([{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }])).toEqual([{ type: 'toolDone', id: 't', text: 'a\nb' }])
  })
})

useSampleApp()
describe('대화에서', () => {
  it('격리에 든 대화는 겹친 파일을 고치며 알림을 받고 명령의 결과를 남긴다. 격리 밖의 대화는 둘 다 전과 같다', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-dev-boxed-')), got: ToolDecision[] = []
    const long = `echo ${'가'.repeat(400)}`
    const runner: AgentRunner = async function* (input) {
      yield { type: 'session', id: 's1' }
      if (input.prompt.includes('[boxed]')) input.onSandbox?.(true, true)
      got.push(await input.canUseTool('Edit', { file_path: `${input.cwd}/src/a.ts`, old_string: 'a', new_string: 'b' }))
      if (got.length === 1) await app.inject({ method: 'POST', url: `/api/agent-chats/${input.appChat}/app/submit`, payload: { title: '고침', body: 'x' } })
      yield { type: 'tool', tool: 'Bash', input: { command: long }, id: 'c1' }
      yield { type: 'toolDone', id: 'c1', text: '결과 글', failed: true }
      yield { type: 'result', ok: true }
    }
    const app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    try {
      const turn = async (text: string): Promise<Chat> => {
        const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text } })).json().chat.id as string
        let chat: Chat | undefined
        await vi.waitFor(async () => { chat = (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat; expect(chat?.state).toBe('idle') }, { timeout: 10_000 })
        return chat!
      }
      const bash = (c: Chat) => c.items.find((i) => i.kind === 'step' && i.tool === 'Bash')
      await turn('먼저 고친 대화')
      const plain = await turn('격리 없음')
      expect(got[1]).toMatchObject({ allow: false })
      expect(bash(plain)).not.toHaveProperty('output')
      expect(bash(plain)).not.toHaveProperty('command')
      const boxed = await turn('[boxed] 겹침')
      expect(got[2]).toEqual({ allow: true, note: expect.stringContaining('먼저 고친 대화') })
      expect(boxed.items.some((i) => i.kind === 'blocked' || i.kind === 'ask')).toBe(false)
      expect(bash(boxed)).toMatchObject({ command: long, output: '결과 글', failed: true, done: true })
    } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
  }, 30_000)
})
