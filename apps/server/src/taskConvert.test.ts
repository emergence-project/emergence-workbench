// 옛 형식 작업 옮기기 (명세 113 C1–C4의 서버 쪽): 글이 빠지지 않음, 판정을 지어내지 않음, 옮기지 않는 것, 사용자가 연 대화만.
// 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import type { Task } from '@rw/core/contract/tasks'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { userZoneChanges } from './taskChangeCheck.js'
import { convertedTaskText, fitText, withoutHint } from './taskConvert.js'
import { readSections } from './taskFormat2.js'
import { BODY_HINT, parseTask, readTask, saveTask } from './tasks.js'
import { fixture } from './testkit.js'
import { Workbench } from './workbench.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

const RID = 'sample-research', R = `/api/researches/${RID}`, AGENT = { 'x-rw-agent': 'claude-code' }
let tmp: string, repo: string, yaml: string, app: ReturnType<typeof buildApp>
const prompts = new Map<string, string>(), holds = new Map<string, () => void>()
const runner: AgentRunner = async function* (input) {
  prompts.set(input.chat!, input.prompt)
  await new Promise<void>((r) => { holds.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
  yield { type: 'text' as const, text: '네.' }
  yield { type: 'result' as const, ok: true }
}
const post = (url: string, payload: Record<string, unknown>, headers = {}) => app.inject({ method: 'POST', url: `${R}${url}`, headers, payload })
const ok = async (p: ReturnType<typeof post>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() }
const task = async (id: string) => (await ok(app.inject({ method: 'GET', url: `${R}/tasks/${id}` }))).task as Task
const file = (id: string) => path.join(repo, `workbench/tasks/${id}.md`), kept = (id: string) => path.join(repo, `workbench/tasks/archive/${id}.md`)
const read = (p: string) => fs.readFileSync(p, 'utf8')
const free = async () => { for (const [chat, done] of holds) { done(); await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.state).toBe('idle')) } holds.clear() }
const open = async (...tasks: string[]) => {
  const chat = (await ok(post('/task-converts', { tasks, start: {} }))).chat as string
  await vi.waitFor(() => expect(prompts.has(chat)).toBe(true))
  return { chat, prompt: prompts.get(chat)! }
}
const convert = (id: string, chat: string) => post(`/tasks/${id}/convert`, { chat }, AGENT)

const BODY = '<!-- 안내 -->\n\n## 요약과 결론\n\n기울기는 0.23이다.\n\n## 1. 방법\n\n| L | 값 |\n|---|---|\n| 32 | 0.23 |\n\n```py\n## 2. 코드 안의 줄\n```\n\n### 근거\n\n끝 줄'
const FULL = {
  title: '임계 지수 "대조"', topic: 'critical', agent: 'codex', created: '2026-10-05 09:10', priority: 1, state: 'result', task: '지수를 구한다\n\n## 3. 붙여 넣은 제목\n둘째 줄', 'end-condition': '오차 0.01 안',
  references: ['notes/a.md'], avoid: '새 자료를 받지 않는다', 'result-at': '2026-10-06 10:00', conclusion: '지수는 0.23이다', 'end-check': 'pass', checkpoint: 'L=32 끝', 'checkpoint-at': '2026-10-06 09:00',
  ask: [{ q: '범위를 넓힐까?', options: ['그대로', '넓힘'] }, '표를 옮길까?'], issues: [{ text: 'L=64 없음', impact: '외삽이 약함', next: 1 }, '여러 줄\n## 4. 문제\n```\n열린 울타리'],
  next: [{ task: 'L=64를 돌린다', 'end-condition': '오차 0.005', started: '2026-10-07-l64' }, { task: '뺀 일', dropped: true }], outputs: ['figures/a.png'],
  check: { machine: '시험 통과', repro: '두 번 같음', human: '승인 · 2026-10-06 11:00' }, answers: [{ n: 1, answer: '그대로', note: '지금은', at: '2026-10-06 11:01' }],
  judged: [{ at: '2026-10-06 11:02', verdict: 'send-back', note: '오차를 다시', seconds: 40 }], updated: '2026-10-08', scope: { area: '격자' },
}
const old = (front: Record<string, unknown>, body = BODY) => `---\n${YAML.stringify(front, { lineWidth: 0 })}---\n\n${body}\n`
const CASES: Record<string, Record<string, unknown>> = {
  'full-result': FULL,
  'bare-working': { title: '짧은 일', state: 'working', task: '한다' },
  paused: { ...FULL, state: 'paused', judged: [{ at: '2026-10-06', verdict: 'pause' }] },
  proposed: { title: '제안', agent: 'codex', created: '2026-10-05', state: 'proposed', task: '증명한다', proposal: { 'end-condition': ['식이 닫힌다', '반례를\n본다'], reason: '둘이면 충분' } },
  clash: { ...FULL, claims: [{ id: 'C-01', statement: '지어낸 주장', evidence: [], verdict: 'approve' }], closed: { kind: 'done', at: '2026-10-09' }, 'plan-by': 'none', chat: 'c-old', 'end-confirmed-at': '2026-10-09' },
}
/** 값 속의 글 줄 전부. 상태와 판정은 이름표로 바뀌므로 뺀다 */
const leaves = (v: unknown, key = ''): string[] => key === 'state' || key === 'verdict' || key === 'format' || key === 'plan-by' ? [] : Array.isArray(v) ? v.flatMap((x) => leaves(x, key)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => leaves(x, k)) : String(v).split('\n').map((x) => x.replace(/^#+ /, '').trim()).filter(Boolean)
const convertText = (content: string, chat?: string) => convertedTaskText(parseTask('2026-10-05-x', 'workbench/tasks/2026-10-05-x.md', content), content, chat)

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-convert-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  yaml = path.join(repo, 'workbench/research.yaml')
  fs.writeFileSync(yaml, `${read(yaml).trimEnd()}\ntask-format: 2\n`)
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
beforeEach(() => {
  fs.rmSync(path.join(repo, 'workbench/tasks'), { recursive: true, force: true })
  fs.mkdirSync(path.join(repo, 'workbench/tasks'), { recursive: true })
  for (const [name, front] of Object.entries(CASES)) fs.writeFileSync(file(`2026-10-05-${name}`), old(front))
  for (const state of ['done', 'stopped']) fs.writeFileSync(file(`2026-10-05-${state}`), old({ ...FULL, state }))
  fs.writeFileSync(file('2026-10-05-broken'), old({ ...FULL, state: 'review' }))
})
afterEach(free)
afterAll(async () => { for (const r of holds.values()) r(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('글 옮기기 (C1 · C2)', () => {
  for (const [name, front] of Object.entries(CASES)) for (const eol of ['\n', '\r\n']) it(`${name}: 칸의 값과 본문의 줄이 모두 새 글에 있고 형식 2로 읽힌다${eol === '\n' ? '' : ' (CRLF)'}`, () => {
    const from = old(front).split('\n').join(eol), next = convertText(from)
    if (eol === '\r\n') expect(next.split('\r\n').join('')).not.toContain('\n')
    const flat = next.replace(/\\"/g, '"')
    for (const x of [...leaves(front), ...leaves(BODY)]) expect(flat, x).toContain(x)
    const t = parseTask('2026-10-05-x', 'x.md', next)
    expect(t.readOnly).toBeUndefined()
    expect(t.v2?.claims).toEqual([])
    expect(t.v2?.closed).toBeUndefined()
    expect(t.v2?.planBy).toBe(name === 'proposed' ? 'agent' : 'user')
    expect(t.v2?.sections?.opinion).toBe('')
    if (name !== 'proposed') expect(t.v2?.status).toMatchObject({ mine: false, reasons: [] })
    const head = frontMatter(next)!.yaml
    for (const k of ['state', 'task', 'verdict', 'judged', 'claims', 'closed', 'result-at']) expect(head).not.toMatch(new RegExp(`^${k}:`, 'm'))
  })

  it('다음 일의 시작 · 뺌과 모르는 칸, 머리말의 주석은 머리말에 그대로 남는다', () => {
    const next = convertText(old(FULL).replace('topic: critical', '# 손으로 적은 말\ntopic: critical')), front = YAML.parse(frontMatter(next)!.yaml)
    for (const k of ['title', 'topic', 'agent', 'created', 'priority', 'references', 'outputs', 'checkpoint', 'next', 'updated', 'scope'] as const) expect(front[k]).toEqual(FULL[k])
    expect(next).toContain('# 손으로 적은 말')
    expect(front.format).toBe(2)
  })

  it('제목을 내려 절 머리와 섞이지 않고, 닫지 않은 울타리가 다음 절을 삼키지 않는다', () => {
    expect(fitText('## 1. 가\n### 나\n```\n## 2. 코드\n```')).toBe('### 1. 가\n#### 나\n```\n## 2. 코드\n```')
    expect(fitText('# 1. 가\n## 나')).toBe('### 1. 가\n#### 나')
    expect(fitText('####### 아님\n###### 끝')).toBe('####### 아님\n###### 끝')
    expect(fitText('~~~~\n열림\n~~~')).toBe('~~~~\n열림\n~~~\n~~~~')
    const s = readSections(frontMatter(convertText(old(FULL, '# 큰 제목\n\n```\n끝나지 않음\n## 5. 사용자 의견')))!.body).sections
    expect(s?.process).toContain('## 5. 사용자 의견')
    expect(s?.process).toContain('옮기기 전 기록')
    expect(s?.opinion).toBe('')
  })

  // The one exception to C1: text the app itself put in the body when it made the old task (the original stays in archive/)
  it('앱이 넣은 옛 형식 안내 주석과 글이 없는 두 제목은 3절에 넣지 않는다. 글이 있는 제목과 다른 주석은 그대로 둔다', () => {
    const process = (body: string) => parseTask('2026-10-05-x', 'x.md', convertText(old({ title: '짧은 일', state: 'working', task: '한다' }, body))).v2?.sections?.process ?? ''
    for (const body of [BODY_HINT, BODY_HINT.split('\n').join('\r\n')]) {
      const made = process(body)
      for (const x of ['결과는 머리말', '요약과 결론', '근거']) expect(made).not.toContain(x)
      expect(made).toMatch(/^### 옮기기 전 기록/)
    }
    const filled = process(BODY_HINT.replace('## 요약과 결론\n', '## 요약과 결론\n\n기울기는 0.23이다.\n'))
    expect(filled).toMatch(/^### 요약과 결론\n\n기울기는 0.23이다\.\n\n### 옮기기 전 기록/)
    expect(process(`${BODY_HINT}\n### 표\n\n끝 줄`)).toMatch(/^### 근거\n\n#### 표\n\n끝 줄/)
    expect(process(`${BODY_HINT}\n\`\`\`\n## 근거\n\`\`\``)).toMatch(/^### 근거\n\n```\n## 근거\n```/)
    // not the app's text, or not where the app puts it: nothing is left out
    expect(withoutHint(BODY)).toBe(BODY)
    expect(process(`<!-- 내 메모 -->\n\n${BODY_HINT}`)).toContain('결과는 머리말')
    expect(process('## 요약과 결론\n\n## 근거')).toMatch(/^### 요약과 결론\n\n### 근거/)
  })
})

describe('옮기는 길 (C1 · C3 · C4)', () => {
  it('원문을 바이트 그대로 보관하고, 하나만 골랐으면 그 대화가 맡는다. 두 번째 부름은 고치지 않는다', async () => {
    const id = '2026-10-05-full-result', before = fs.readFileSync(file(id)), { chat } = await open(id)
    const done = await ok(convert(id, chat))
    expect(done).toMatchObject({ taskId: id, archived: `workbench/tasks/archive/${id}.md`, task: { format: 2, v2: { chat, claims: [] } } })
    expect(fs.readFileSync(kept(id)).equals(before)).toBe(true)
    const after = read(file(id))
    expect((await ok(convert(id, chat))).archived).toBe(done.archived)
    expect(read(file(id))).toBe(after)
    expect((await ok(app.inject({ method: 'GET', url: `${R}/tasks` }))).tasks.filter((t: Task) => t.id === id)).toHaveLength(1)
  })

  it('옮긴 뒤 에이전트는 주장을 더하고, 사용자가 쓴 1절은 고치지 못한다. 제안이던 작업은 1절 확인을 기다린다', async () => {
    const id = '2026-10-05-full-result', { chat } = await open(id)
    await ok(convert(id, chat))
    const say = (more: Record<string, unknown>) => post('/task-reports', { taskId: id, chat, ...more }, AGENT)
    expect((await say({ plan: { goal: '바꿈', endCondition: ['x'], plan: 'y' } })).statusCode).toBeGreaterThanOrEqual(400)
    await ok(say({ claims: { add: [{ statement: '지수는 0.23이다', evidence: [] }] } }))
    const t = await task(id)
    expect(t.v2?.sections?.plan).toContain('지수를 구한다')
    expect(t.v2?.claims).toMatchObject([{ id: 'C-01', statement: '지수는 0.23이다' }])
    expect(t.v2?.claims[0]).not.toHaveProperty('verdict')
    expect(t.v2?.status.reasons).toMatchObject([{ kind: 'judge', count: 1 }])
    const p = '2026-10-05-proposed', b = await open(p)
    await ok(convert(p, b.chat))
    expect((await task(p)).v2?.status.reasons).toMatchObject([{ kind: 'plan-confirm' }])
    expect((await task(p)).v2?.sections?.plan).toContain('식이 닫힌다')
  })

  it('여럿이면 대화 하나가 열리고 첫 말에 고른 작업만 있으며, 맡은 대화는 비운다', async () => {
    const a = '2026-10-05-full-result', b = '2026-10-05-paused', { chat, prompt } = await open(a, b)
    for (const x of [a, b]) expect(prompt).toContain(x)
    for (const x of ['bare-working', 'proposed', 'clash']) expect(prompt).not.toContain(x)
    for (const x of [a, b]) expect((await ok(convert(x, chat))).task.v2.chat).toBeUndefined()
    expect(prompt).not.toContain('Go on with the work')
    await free()
    // The moving step sends no sections; a multi-task conversation does not go on with the work, so it gets no report rule
    expect(prompt).toContain('During the conversion, do not send summary, process, issues or plan')
    expect(prompt).not.toContain('옮기기 전 기록')
    await free()
    const goOn = (await open('2026-10-05-bare-working')).prompt
    expect(goOn).toContain('Go on with the work')
    // task_report replaces a whole section: the conversation that goes on must keep the moved text and the record block of section 3
    for (const x of ['replaces the whole body of each section you send', 'send all of section 3 as it is', '"### 옮기기 전 기록" or "### Record from before the conversion", by the language of the file) unchanged', 'add your new text below that block']) expect(goOn).toContain(x)
    // task_convert can write the file in the other language than the first message: the message names the block of either file
    const lang = process.env.RW_LANG
    for (const l of ['ko', 'en']) {
      process.env.RW_LANG = l
      try {
        const head = /^### .+$/m.exec(parseTask('2026-10-05-x', 'x.md', convertText(old({ title: '짧은 일', state: 'working', task: '한다' }, ''))).v2?.sections?.process ?? '')?.[0]
        expect(head).toBeTruthy()
        expect(goOn).toContain(`"${head}"`)
      } finally { process.env.RW_LANG = lang }
    }
  })

  it('여럿을 옮기면 멈춘 작업은 멈춤을 이어받고, 옮기는 대화의 주장 보고로 풀리지 않는다', async () => {
    const id = '2026-10-05-paused', other = '2026-10-05-full-result'
    fs.writeFileSync(file(id), old({ ...FULL, state: 'paused', judged: [{ at: '2026-10-06 11:02', verdict: 'pause', note: '자료를 기다림' }] }))
    const before = fs.readFileSync(file(id)), { chat, prompt } = await open(other, id)
    expect(prompt).toContain('stays paused')
    const held = { kind: 'pause', at: '2026-10-06 11:02', note: '자료를 기다림' }
    expect((await ok(convert(id, chat))).task).toMatchObject({ state: 'paused', v2: { closed: held, claims: [], status: { top: 'closed', note: 'pause', mine: false } } })
    expect((await ok(convert(other, chat))).task.v2.closed).toBeUndefined()
    expect(fs.readFileSync(kept(id)).equals(before)).toBe(true)
    // 앱이 이어받은 멈춤은 바뀐 것 검사에서 사용자 구역을 고친 것으로 보지 않는다. 지어낸 닫음은 본다
    expect(userZoneChanges(String(before), read(file(id)))).toEqual([])
    expect(userZoneChanges(old(FULL), read(file(id)))).toEqual(['closed'])
    const add = { claims: { add: [{ statement: '지수는 0.23이다', evidence: [] }] } }
    const say = (c: string, more: Record<string, unknown>) => post('/task-reports', { taskId: id, chat: c, ...more }, AGENT)
    await ok(say(chat, add))
    expect(await task(id)).toMatchObject({ state: 'paused', v2: { closed: held, claims: [{ id: 'C-01' }], status: { top: 'closed', mine: false } } })
    // 주장을 더하는 것만 받고, 다른 대화는 받지 않는다
    expect((await say(chat, { ...add, summary: '새 요약' })).statusCode).toBe(409)
    expect((await say('someone', add)).statusCode).toBe(409)
    // 다시 열면 그 주장이 판정 대기다. 사용자가 버린 작업에는 옮긴 대화도 보고하지 못한다
    await ok(post(`/tasks/${id}/reopen`, {}))
    expect((await task(id)).v2?.status).toMatchObject({ top: 'judge', mine: true })
    await ok(post(`/tasks/${id}/close`, { kind: 'drop' }))
    expect((await say(chat, add)).statusCode).toBe(409)
  })

  it('멈춘 작업 하나만 옮기면 그 대화가 이어서 하므로 멈춤이 풀린다. 멈춘 때를 모르면 옮긴 때를 적는다', async () => {
    const id = '2026-10-05-paused', { chat } = await open(id)
    expect((await ok(convert(id, chat))).task).toMatchObject({ state: 'working', v2: { chat } })
    expect((await task(id)).v2?.closed).toBeUndefined()
    fs.writeFileSync(file('2026-10-05-bare-working'), old({ title: '짧은 일', state: 'paused', task: '한다' }))
    await free()
    const many = await open('2026-10-05-bare-working', '2026-10-05-proposed')
    expect((await ok(convert('2026-10-05-bare-working', many.chat))).task.v2.closed).toMatchObject({ kind: 'pause', at: expect.stringMatching(/^\d{4}-\d\d-\d\d/) })
  })

  it('형식 2의 칸(chat · claims · closed · plan-by)이 든 옛 작업도 옮기고, 그 칸은 3절의 기록에 남는다', async () => {
    const id = '2026-10-05-clash', before = fs.readFileSync(file(id)), { chat } = await open(id)
    const done = await ok(convert(id, chat))
    expect(done.task).toMatchObject({ format: 2, v2: { chat, claims: [], planBy: 'user' } })
    expect(done.task.v2.closed).toBeUndefined()
    const process = (await task(id)).v2?.sections?.process ?? ''
    expect(process).toContain('#### 그 밖의 칸')
    for (const x of ['지어낸 주장', 'c-old', 'plan-by: none', 'end-confirmed-at: 2026-10-09']) expect(process, x).toContain(x)
    expect(fs.readFileSync(kept(id)).equals(before)).toBe(true)
  })

  it('쓰기 검사가 거절하면 보관 사본을 남기지 않는다: 원문 보관은 새 글의 검사가 모두 끝난 뒤다', () => {
    const id = '2026-10-05-full-result', wb = new Workbench(path.join(repo, 'workbench')), before = read(file(id))
    const drop = (content: string) => content.replace(/^updated:.*\n/m, ''), keep = vi.fn()
    // an unknown field that the new text does not keep: refused before beforeWrite runs
    expect(() => saveTask(wb, readTask(wb, id), drop, { beforeWrite: keep })).toThrow(/updated/)
    expect(keep).not.toHaveBeenCalled()
    expect(read(file(id))).toBe(before)
    // only the fields named in moved may go, and beforeWrite sees the original while the file is still unchanged
    expect(() => saveTask(wb, readTask(wb, id), (c) => drop(c).replace(/^scope:.*\n(?: .*\n)*/m, ''), { moved: ['updated'], beforeWrite: keep })).toThrow(/scope/)
    saveTask(wb, readTask(wb, id), drop, { moved: ['updated'], beforeWrite: (content) => { keep(content, read(file(id))) } })
    expect(keep.mock.calls).toEqual([[before, before]])
    expect(read(file(id))).toBe(drop(before))
  })

  it('사용자만 연다. 다른 대화와 고르지 않은 작업은 거절하고, 옮기는 중이면 또 열지 않는다', async () => {
    const id = '2026-10-05-full-result', other = '2026-10-05-paused', before = read(other && file(other))
    expect((await post('/task-converts', { tasks: [id], start: {} }, AGENT)).statusCode).toBe(403)
    const { chat } = await open(id)
    expect((await post('/task-converts', { tasks: [other, id], start: {} })).statusCode).toBe(409)
    const plain = (await ok(app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text: 'hi' } }))).chat.id as string
    await vi.waitFor(() => expect(prompts.has(plain)).toBe(true))
    for (const [x, c] of [[other, chat], [id, plain], [id, 'nobody']] as const) expect((await convert(x, c)).statusCode).toBe(403)
    expect(read(file(other))).toBe(before)
    const tools = async (c: string) => {
      const [a, b] = InMemoryTransport.createLinkedPair()
      await got.make!(undefined, undefined, c).connect(a)
      const client = new Client({ name: 'claude-code', version: '0' })
      await client.connect(b)
      return { client, names: (await client.listTools()).tools.map((t) => t.name) }
    }
    expect((await tools(plain)).names).not.toContain('task_convert')
    const mine = await tools(chat)
    for (const x of ['task_convert', 'task_read', 'task_report']) expect(mine.names).toContain(x)
    const converted = JSON.stringify((await mine.client.callTool({ name: 'task_convert', arguments: { project: RID, taskId: id } })).content)
    expect(converted).toContain('is format 2')
    expect(converted).toContain(`#/r/${RID}/k/${id}`)
  })

  it('끝남 · 중단 · 읽기 전용 · 형식 2를 켜지 않은 저장소는 옮기지 않고 파일이 그대로다', async () => {
    const same = async (id: string, code: number) => {
      const before = read(file(id))
      expect((await post('/task-converts', { tasks: ['2026-10-05-paused', id], start: {} })).statusCode, id).toBe(code)
      expect(read(file(id))).toBe(before)
      expect(fs.existsSync(kept(id))).toBe(false)
    }
    await same('2026-10-05-done', 409)
    await same('2026-10-05-stopped', 409)
    await same('2026-10-05-broken', 422)
    const { chat } = await open('2026-10-05-paused'), on = read(yaml)
    fs.writeFileSync(yaml, on.replace('task-format: 2\n', ''))
    try {
      await same('2026-10-05-full-result', 409)
      expect((await convert('2026-10-05-paused', chat)).statusCode).toBe(409)
      expect(fs.existsSync(kept('2026-10-05-paused'))).toBe(false)
    } finally { fs.writeFileSync(yaml, on) }
    // 고른 뒤 사용자가 끝낸 작업도 옮기지 않는다
    fs.writeFileSync(file('2026-10-05-paused'), old({ ...FULL, state: 'done' }))
    expect((await convert('2026-10-05-paused', chat)).statusCode).toBe(409)
  })

  it('보관 자리에 다른 글이 있거나 옮기는 사이 파일이 바뀌면 쓰지 않는다. 같은 원문이 있으면 이어서 옮긴다', async () => {
    const id = '2026-10-05-full-result', before = read(file(id)), { chat } = await open(id)
    fs.mkdirSync(path.dirname(kept(id)), { recursive: true })
    fs.writeFileSync(kept(id), '다른 글')
    expect((await convert(id, chat)).statusCode).toBe(409)
    expect([read(file(id)), read(kept(id))]).toEqual([before, '다른 글'])
    fs.writeFileSync(kept(id), before)
    // 원문을 보관하려고 보는 사이 다른 앱이 원래 파일을 고친다
    const real = fs.existsSync.bind(fs), spy = vi.spyOn(fs, 'existsSync').mockImplementation((p) => { if (p === kept(id)) fs.writeFileSync(file(id), `${before}\n더함\n`); return real(p) })
    try { expect((await convert(id, chat)).statusCode).toBe(409) } finally { spy.mockRestore() }
    expect(read(file(id))).toBe(`${before}\n더함\n`)
    fs.writeFileSync(file(id), before)
    await ok(convert(id, chat))
    expect(read(kept(id))).toBe(before)
  })

  it('앱이 켜지거나 목록을 읽을 때 저절로 옮기지 않는다', async () => {
    const before = fs.readdirSync(path.join(repo, 'workbench/tasks')).map((n) => read(path.join(repo, 'workbench/tasks', n)))
    const again = buildApp({ configDir: path.join(tmp, 'config2'), agentRunner: runner, agentCommits: false })
    await again.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })
    expect((await again.inject({ method: 'GET', url: `${R}/tasks` })).json().tasks.length).toBeGreaterThan(5)
    await again.close()
    expect(fs.readdirSync(path.join(repo, 'workbench/tasks')).map((n) => read(path.join(repo, 'workbench/tasks', n)))).toEqual(before)
  })
})
