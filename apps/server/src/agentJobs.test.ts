// 대화의 백그라운드 일 (11/30 피드백 「백그라운드 작업이 무엇인지 보이게」, 안 A): SDK 메시지 → 일 목록 → 화면 모양, 하위 에이전트의 허락 · 멈추기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { applyJob, askOnJob, endJobs, JobTracker, jobsWire, MAX_JOBS, type StoredJob } from './agentJobs.js'
import type { AgentRunner, RunEvent } from './agentRun.js'
import { buildApp } from './app.js'
import { fixture } from './testkit.js'

const AT = '2026-11-30T10:14:00.000Z'
const LATER = '2026-11-30T10:20:00.000Z'
/** 사건들을 차례로 목록에 더한다 */
const fold = (events: { id: string; patch: Parameters<typeof applyJob>[2] }[], at = AT, from?: StoredJob[]) => events.reduce<StoredJob[] | undefined>((l, e) => applyJob(l, e.id, e.patch, at), from)

describe('SDK 메시지 → 백그라운드 일', () => {
  it('하위 에이전트: Agent 도구 호출과 task_started를 잇고, 진행 한 줄 · 끝 알림의 결과 한 줄을 받는다', () => {
    const tr = new JobTracker()
    expect(tr.see({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Agent', input: { description: '옛 계산 찾기', subagent_type: 'Explore', prompt: '…' } }] } })).toEqual([])
    const started = tr.see({ type: 'system', subtype: 'task_started', task_id: 't1', tool_use_id: 'tu1', description: '옛 계산 찾기', task_type: 'local_agent', is_backgrounded: false })
    expect(started).toEqual([{ id: 't1', patch: { kind: 'agent', title: '옛 계산 찾기', state: 'running', agentType: 'Explore', tool: 'tu1', bg: false } }])
    const progress = tr.see({ type: 'system', subtype: 'task_progress', task_id: 't1', description: 'x', usage: { total_tokens: 1, tool_uses: 1, duration_ms: 1 }, summary: '로그 폴더 읽는 중' })
    const end = tr.see({ type: 'system', subtype: 'task_notification', task_id: 't1', status: 'completed', output_file: '/x', summary: '옛 기록 2개\n자세히는 …' })
    const list = fold([...started, ...progress])
    expect(list).toEqual([{ id: 't1', kind: 'agent', title: '옛 계산 찾기', agentType: 'Explore', tool: 'tu1', bg: false, state: 'running', started: AT, summary: '로그 폴더 읽는 중' }])
    expect(fold(end, LATER, list)).toEqual([{ id: 't1', kind: 'agent', title: '옛 계산 찾기', agentType: 'Explore', tool: 'tu1', bg: false, state: 'done', started: AT, ended: LATER, summary: '옛 기록 2개' }])
  })

  it('뒤에서 도는 명령: 명령 줄은 도구 호출의 command 첫 줄, 끝은 task_updated의 killed · failed로도 온다', () => {
    const tr = new JobTracker()
    tr.see({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'tu3', name: 'Bash', input: { command: 'python3 code/sweep.py --max-degree 6\necho done', run_in_background: true } }] } })
    const started = tr.see({ type: 'system', subtype: 'task_started', task_id: 'b1', tool_use_id: 'tu3', description: '차수 6 탐색', task_type: 'local_bash', is_backgrounded: true })
    expect(started[0]!.patch).toMatchObject({ kind: 'shell', title: '차수 6 탐색', command: 'python3 code/sweep.py --max-degree 6', bg: true })
    expect(tr.see({ type: 'system', subtype: 'task_updated', task_id: 'b1', patch: { status: 'killed' } })).toEqual([{ id: 'b1', patch: { state: 'stopped' } }])
    expect(tr.see({ type: 'system', subtype: 'task_updated', task_id: 'b1', patch: { status: 'failed', error: 'exit 1' } })).toEqual([{ id: 'b1', patch: { state: 'failed', summary: 'exit 1' } }])
  })

  it('사용자가 볼 일이 아닌 것(ambient · skip_transcript)은 버리고, 살아 있다는 신호는 모르는 일만 더한다', () => {
    const tr = new JobTracker()
    expect(tr.see({ type: 'system', subtype: 'task_started', task_id: 'w', description: 'watch', ambient: true })).toEqual([])
    expect(tr.see({ type: 'system', subtype: 'task_notification', task_id: 'w', status: 'completed', summary: 's', skip_transcript: true })).toEqual([])
    const level = tr.see({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'm1', task_type: 'monitor_mcp', description: '빌드 지켜보기' }, { task_id: 'w', task_type: 'x', description: 'w', ambient: true }] })
    expect(level).toEqual([{ id: 'm1', patch: { seen: true, kind: 'monitor', title: '빌드 지켜보기', bg: true, state: 'running' } }])
    const list = fold(level)
    // 이미 아는 일은 살아 있다는 신호로 바꾸지 않는다 (끝난 일을 되살리지 않게)
    const ended = applyJob(list, 'm1', { state: 'done' }, LATER)
    expect(applyJob(ended, 'm1', { seen: true, kind: 'monitor', title: 'x', state: 'running' }, LATER)).toBe(ended)
    // 끝 알림만 온 모르는 일은 더하지 않는다
    expect(applyJob(undefined, 'zz', { state: 'done' }, AT)).toBeUndefined()
  })

  it('하위 에이전트 안의 허락: agentID가 아는 일이면 그것, 아니면 그 도구 호출을 낸 하위 에이전트를 띄운 호출로 찾는다', () => {
    const tr = new JobTracker()
    tr.see({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Agent', input: {} }] } })
    tr.see({ type: 'system', subtype: 'task_started', task_id: 't1', tool_use_id: 'tu1', description: '분석', task_type: 'local_agent' })
    tr.see({ type: 'assistant', parent_tool_use_id: 'tu1', message: { content: [{ type: 'tool_use', id: 'tu9', name: 'Bash', input: { command: 'ls' } }] } })
    expect(tr.jobFor('t1', 'whatever')).toBe('t1')
    expect(tr.jobFor('agent-abc', 'tu9')).toBe('t1')
    expect(tr.jobFor('agent-abc', 'unknown')).toBe('agent-abc')
    expect(tr.jobFor(undefined, 'tu9')).toBeUndefined()
  })
})

describe('일 목록', () => {
  const ask = (id: string, answer?: 'allow'): ChatItem => ({ kind: 'ask', at: AT, id, tool: 'Bash', summary: 'python3 analyze.py --all\nsecond', ...(answer && { answer }) })
  it('화면 모양: 앞에서 도는 명령은 빼고, 답하지 않은 카드를 기다리면 waiting과 그 카드, 열려 있으면 멈출 수 있음', () => {
    const jobs: StoredJob[] = [
      { id: 'fg', kind: 'shell', title: 'npm test', state: 'running', bg: false, started: AT },
      { id: 'a1', kind: 'agent', title: '분석', state: 'running', bg: false, started: AT, ask: 'k1' },
      { id: 'b1', kind: 'shell', title: '탐색', command: 'python3 sweep.py', state: 'running', bg: true, started: AT },
    ]
    expect(jobsWire(jobs, [ask('k1')], true)).toEqual([
      { id: 'a1', kind: 'agent', title: '분석', state: 'waiting', started: AT, ask: { id: 'k1', tool: 'Bash', text: 'python3 analyze.py --all' }, stoppable: true },
      { id: 'b1', kind: 'shell', title: '탐색', command: 'python3 sweep.py', state: 'running', started: AT, stoppable: true },
    ])
    // 카드에 답했으면 다시 도는 중, 에이전트가 닫혔으면 멈출 수 없음
    expect(jobsWire(jobs, [ask('k1', 'allow')], false)?.[0]).toEqual({ id: 'a1', kind: 'agent', title: '분석', state: 'running', started: AT })
    expect(jobsWire([], [], true)).toBeUndefined()
  })
  it('앞에서 도는 셸 명령은 담지 않는다 (30개 한도를 채우지 않게)', () => {
    const tr = new JobTracker()
    expect(tr.see({ type: 'system', subtype: 'task_started', task_id: 'fg1', description: 'npm test', task_type: 'local_bash', is_backgrounded: false })).toEqual([])
  })

  it('허락 카드는 그 일에만, 모르는 id면 어디에도 잇지 않는다', () => {
    const jobs: StoredJob[] = [{ id: 'a1', kind: 'agent', title: '분석', state: 'running', started: AT }, { id: 'b1', kind: 'shell', title: 's', state: 'running', started: AT }]
    expect(askOnJob(jobs, 'a1', 'k1')?.[0]?.ask).toBe('k1')
    expect(askOnJob(jobs, 'agent-raw', 'k2')?.[0]?.ask).toBeUndefined()
    expect(askOnJob([...jobs, { ...jobs[0]!, id: 'a2' }], 'agent-raw', 'k3')?.some((j) => j.ask === 'k3')).toBe(false)
  })
  it('프로세스가 닫히면 돌던 일은 멈춤, 목록은 오래 끝난 것부터 버린다', () => {
    const jobs: StoredJob[] = [{ id: 'a', kind: 'agent', title: 'a', state: 'running', started: AT }, { id: 'b', kind: 'agent', title: 'b', state: 'done', started: AT, ended: AT }]
    expect(endJobs(jobs, LATER)).toEqual([{ id: 'a', kind: 'agent', title: 'a', state: 'stopped', started: AT, ended: LATER }, jobs[1]])
    let list: StoredJob[] | undefined = [{ id: 'keep', kind: 'agent', title: 'k', state: 'running', started: AT }]
    for (let i = 0; i < MAX_JOBS + 5; i++) list = applyJob(list, `d${i}`, { kind: 'shell', title: `d${i}`, state: 'done' }, AT)
    expect(list).toHaveLength(MAX_JOBS)
    expect(list?.[0]?.id).toBe('keep')
    expect(list?.at(-1)?.id).toBe(`d${MAX_JOBS + 4}`)
  })
})

describe('대화 API: 백그라운드 일', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const stopped: string[] = []
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  // 하위 에이전트를 띄우고, 그 안에서 명령 허락을 묻고, 뒤에서 명령 하나를 돌려 둔 채 차례를 끝낸다 (에이전트는 열어 둔다)
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    input.control?.({ interrupt: async () => true, stopTask: async (id) => { stopped.push(id) } })
    yield { type: 'session', id: 's1' }
    yield { type: 'job', id: 't1', patch: { kind: 'agent', title: '분석', agentType: 'Explore', state: 'running', bg: false } }
    yield { type: 'job', id: 'b1', patch: { kind: 'shell', title: '탐색', command: 'python3 sweep.py', state: 'running', bg: true } }
    const d = await input.canUseTool('Bash', { command: 'python3 analyze.py' }, { job: 't1' })
    yield { type: 'job', id: 't1', patch: { state: 'done', summary: d.allow ? '두 경우 모두 맞음' : '돌리지 못함' } }
    yield { type: 'text', text: '끝' }
    yield { type: 'result', ok: true }
    await gate
  }
  const get = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-jobs-'))
    const dir = path.join(tmp, 'sample-research')
    fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(dir, '.git'))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
  })
  afterAll(async () => { release(); await app.close() })

  it('하위 에이전트의 허락은 그 줄에 「허락 기다림」과 카드로, 답하면 끝남과 결과 한 줄. 도는 명령은 ×로 그 일만 멈춘다', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '분석해 줘', mode: 'edit' } })
    expect(res.statusCode, res.body).toBe(200)
    const id: string = res.json().chat.id
    await vi.waitFor(async () => expect((await get(id)).state).toBe('waiting'))
    const chat = await get(id)
    const card = chat.items.find((i: ChatItem) => i.kind === 'ask')
    expect(chat.jobs).toEqual([
      { id: 't1', kind: 'agent', title: '분석', agentType: 'Explore', state: 'waiting', started: expect.any(String), ask: { id: card.id, tool: 'Bash', text: 'python3 analyze.py' }, stoppable: true },
      { id: 'b1', kind: 'shell', title: '탐색', command: 'python3 sweep.py', state: 'running', started: expect.any(String), stoppable: true },
    ])
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/answer`, payload: { ask: card.id, answer: 'allow' } })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await get(id)).state).toBe('idle'))
    expect((await get(id)).jobs[0]).toMatchObject({ id: 't1', state: 'done', summary: '두 경우 모두 맞음', ended: expect.any(String) })
    // 끝난 일 · 모르는 일은 멈출 수 없고, 도는 명령은 그 일만 멈춘다 (대화는 쉬는 그대로)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/jobs/t1/stop` })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/jobs/nope/stop` })).statusCode).toBe(404)
    const stop = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/jobs/b1/stop` })
    expect(stop.statusCode, stop.body).toBe(200)
    expect(stopped).toEqual(['b1'])
    expect(stop.json().chat.state).toBe('idle')
  })
})
