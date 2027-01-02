import path from 'node:path'
import fs from 'node:fs'
// 에이전트용 입구(MCP): 도구가 앱 서버 API를 거쳐 읽고, 서버가 꺼져 있으면 쓰지 않고 알린다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import YAML from 'yaml'
import { agentOf, claudeAccount, createMcpServer, INSTRUCTIONS, recordAuthor } from './mcp.js'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'
import { buildApp } from './app.js'
import { isResearchWrite } from './mcpToolKinds.js'

useSampleApp()

/** 실제 서버에 보내는 대신 같은 요청을 테스트 앱에 넣는 fetch */
const injectFetch = (async (input: string | URL) => {
  const u = new URL(String(input))
  const res = await app.inject({ method: 'GET', url: u.pathname + u.search })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}) as typeof fetch

async function connect(fetchImpl: typeof fetch = injectFetch): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: fetchImpl }).connect(a)
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(b)
  return client
}

const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { type: string; text: string }[])[0]!.text

describe('MCP 입구 (읽기)', () => {
  it('연결한 클라이언트 이름으로 고친 에이전트를 적는다', () => {
    expect(agentOf('claude-code')).toBe('claude-code')
    expect(agentOf('Claude Desktop')).toBe('claude-code')
    expect(agentOf('codex-mcp-client')).toBe('codex')
    expect(agentOf('cursor')).toBe('cursor')
    expect(agentOf(undefined)).toBe('mcp')
  })

  it('during을 주면 도구를 부르는 동안 그것으로 감싸 돌린다 (도는 앱 도구 세기, 명세 162)', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair(), log: string[] = []
    const f = (async (...x: Parameters<typeof fetch>) => { log.push('fetch'); return injectFetch(...x) }) as typeof fetch
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, during: async (run) => { log.push('start'); try { return await run() } finally { log.push('end') } } }).connect(a)
    const client = new Client({ name: 'test', version: '0' })
    await client.connect(b)
    expect(textOf(await client.callTool({ name: 'project_list', arguments: {} }))).toContain('sample-research')
    expect([log[0], log.includes('fetch'), log.at(-1)]).toEqual(['start', true, 'end'])
  })

  it('note_new는 프로젝트에 빈 노트를 만들고 그 경로를 돌려준다 (친구도 에이전트에게 노트 만들기를 맡긴다, 11/8)', async () => {
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const out = textOf(await (await connect(f)).callTool({ name: 'note_new', arguments: { project: 'sample-research', name: '친구의 첫 노트' } }))
    expect(out).toMatch(/^Created: /)
    const made: { path: string; kind: string } = JSON.parse(out.slice('Created: '.length))
    expect(made.kind).toBe('note')
    expect(fs.existsSync(path.join(repo, made.path))).toBe(true)
  })

  it('topic_new로 주제를 만들고, note_new topics와 note_topics로 노트를 그 주제에 넣는다 (12/14 피드백 14:38 「하위 항목은 프로젝트 에이전트가」)', async () => {
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(f)
    const made = textOf(await c.callTool({ name: 'topic_new', arguments: { project: 'sample-research', title: '새 주제', description: '한 줄' } }))
    expect(made).toMatch(/^Created topic: /)
    const topic: { id: string } = JSON.parse(made.slice('Created topic: '.length))
    const note = textOf(await c.callTool({ name: 'note_new', arguments: { project: 'sample-research', name: '주제 안 노트', topics: [topic.id] } }))
    expect(note).toContain(`in topics ${topic.id}`)
    const file = (JSON.parse(note.slice('Created: '.length, note.indexOf(' in topics'))) as { path: string }).path
    const topicsOf = async () => ((await app.inject({ url: '/api/researches/sample-research/notes' })).json() as { notes: { file: string; topics: string[] }[] }).notes.find((n) => n.file === file)?.topics
    expect(await topicsOf()).toEqual([topic.id])
    expect(textOf(await c.callTool({ name: 'note_topics', arguments: { project: 'sample-research', file, topics: [] } }))).toContain('(none)')
    expect(await topicsOf()).toEqual([])
    expect(textOf(await c.callTool({ name: 'note_topics', arguments: { project: 'sample-research', file: 'no/such.md', topics: [] } }))).toContain('No note with file')
  })

  it('note_info는 빈 성격 · 설명만 채우고, 적힌 값과 잠긴 노트 · 해결한 노트는 거절한다 (12/28)', async () => {
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(f)
    const yamlOf = (file: string) => path.join(repo, path.dirname(file), 'note.yaml')
    const put = (name: string, yaml: string) => {
      const file = `workbench/notes/${name}/note.md`
      fs.mkdirSync(path.join(repo, path.dirname(file)), { recursive: true })
      if (yaml) fs.writeFileSync(yamlOf(file), yaml)
      fs.writeFileSync(path.join(repo, file), '# 노트\n\n본문.\n')
      return file
    }
    const fill = async (args: Record<string, unknown>) => textOf(await c.callTool({ name: 'note_info', arguments: { project: 'sample-research', ...args } }))
    const empty = put('info-empty', ''), locked = put('info-locked', 'locked: true\n'), solved = put('info-solved', 'state: done\n')
    // 목록은 파일 감시가 바뀐 것을 알린 뒤 새로 읽는다
    await vi.waitFor(async () => {
      const files = ((await app.inject({ url: '/api/researches/sample-research/notes' })).json() as { notes: { file: string }[] }).notes.map((n) => n.file)
      expect(files).toEqual(expect.arrayContaining([empty, locked, solved]))
    }, { timeout: 5000 })
    expect(await fill({ file: empty })).toContain('Send kind, description or both')
    expect(await fill({ file: empty, kind: 'theory', description: '무엇을 다루는지' })).toBe(`Filled kind: theory, description of ${empty}`)
    // 노트 폴더의 정보는 note.yaml에 들어가고 본문은 그대로다
    const info = () => fs.readFileSync(yamlOf(empty), 'utf8'), made = info()
    expect(made).toContain('kind: theory'); expect(made).toContain('무엇을 다루는지')
    expect(await fill({ file: empty, description: '다른 설명' })).toContain('already written by someone: description')
    expect(info()).toBe(made)
    expect(fs.readFileSync(path.join(repo, empty), 'utf8')).toBe('# 노트\n\n본문.\n')
    for (const file of [locked, solved]) {
      const was = fs.readFileSync(yamlOf(file), 'utf8')
      expect(await fill({ file, description: '설명' }), file).toContain('Not changed: this note is')
      expect(fs.readFileSync(yamlOf(file), 'utf8')).toBe(was)
    }
    expect(await fill({ file: 'no/such.md', kind: 'theory' })).toContain('No note with file')
  })

  it('concept_link는 개념노트 여러 개를 한 번에 잇고, 하나라도 없으면 아무것도 잇지 않는다 (12/28 피드백 21:39)', async () => {
    // 예제 앱에는 라이브러리가 없어, 같은 저장소를 라이브러리와 함께 등록한 앱을 따로 띄운다
    const lib = path.join(tmp, 'link-library'), configDir = path.join(tmp, 'link-config')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.mkdirSync(configDir)
    fs.writeFileSync(path.join(configDir, 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    const own = buildApp({ configDir })
    onTestFinished(() => own.close())
    expect((await own.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await own.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(f)
    const link = async (...ids: string[]) => textOf(await c.callTool({ name: 'concept_link', arguments: { project: 'sample-research', ids } }))
    const make = async (title: string) => ((await own.inject({ method: 'POST', url: '/api/library/concepts', payload: { title } })).json() as { id: string }).id
    const a = await make('Link alpha'), b = await make('Link beta')
    const yaml = path.join(repo, 'workbench/research.yaml')
    fs.appendFileSync(yaml, '# 남길 주석\n')
    const before = fs.readFileSync(yaml, 'utf8')
    const concepts = () => (YAML.parse(fs.readFileSync(yaml, 'utf8')) as { concepts?: string[] }).concepts ?? []
    const was = concepts()

    // 없는 것이 섞이면 있는 것도 잇지 않는다. 대소문자만 다른 이름도 없는 것이다
    for (const bad of ['no-such-note', a.toLowerCase()]) {
      const out = await link(a, bad)
      expect(out).toContain(bad)
      expect(fs.readFileSync(yaml, 'utf8')).toBe(before)
    }
    expect(await link(a, a)).toBe('Linked to the project: Link alpha')
    expect(await link(a, b)).toBe('Linked to the project: Link beta\nAlready linked: Link alpha')
    expect(concepts()).toEqual([...was, a, b])
    const after = fs.readFileSync(yaml, 'utf8')
    expect(after).toContain('# 남길 주석')
    const rest = (s: string) => ({ ...(YAML.parse(s) as object), concepts: null })
    expect(rest(after)).toEqual(rest(before))
    // 이미 모두 이어져 있으면 파일을 쓰지 않는다
    expect(await link(b)).toBe('Linked to the project: (none)\nAlready linked: Link beta')
    expect(fs.readFileSync(yaml, 'utf8')).toBe(after)
    const { uses } = (await own.inject({ url: `/api/concepts/${encodeURIComponent(b)}/usage` })).json() as { uses: { rid: string; linked: boolean }[] }
    expect(uses).toEqual([expect.objectContaining({ rid: 'sample-research', linked: true })])
  })

  it('주제에 넣어 폴더가 옮겨 가면 note_new · note_topics는 옮긴 뒤 경로를 주고, 옛 경로로 부른 note_read · note_edit는 지금 경로를 알린다 (피드백 12/28 02:22)', async () => {
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(f)
    const call = async (name: string, args: Record<string, unknown>) => textOf(await c.callTool({ name, arguments: { project: 'sample-research', ...args } }))
    const topic = (JSON.parse((await call('topic_new', { title: '옮길 주제' })).slice('Created topic: '.length)) as { id: string }).id
    // 주제 폴더를 쓰는 프로젝트에서만 노트 폴더가 옮겨 간다
    fs.mkdirSync(path.join(repo, 'workbench/topics', topic), { recursive: true })
    const out = await call('note_new', { name: 'moved note', topics: [topic] })
    const now = (JSON.parse(out.slice('Created: '.length, out.indexOf(' in topics'))) as { path: string }).path
    expect(now.startsWith(`workbench/topics/${topic}/`)).toBe(true)
    expect(fs.existsSync(path.join(repo, now))).toBe(true)

    const old = now.replace(`workbench/topics/${topic}/`, 'workbench/notes/')
    const moved = `This note has moved to ${now}.`
    const read = await call('note_read', { file: old })
    expect(read).toContain(`file: ${now}\n`)
    expect(read).toContain(moved)
    expect(await call('note_read', { file: now })).not.toContain('has moved')
    const body = fs.readFileSync(path.join(repo, now), 'utf8')
    const edit = { baseHash: /^hash: (\S+)$/m.exec(read)![1]!, summary: '첫 글', edits: [{ old: body, new: `${body}\n첫 글\n`, reason: '첫 글' }] }
    expect(await call('note_edit', { file: old, ...edit })).toContain(moved)

    const back = await call('note_topics', { file: now, topics: [] })
    expect(back).toContain(`Topics of ${old}: (none)`)
    expect(back).toContain(`This note has moved to ${old}.`)
    expect(fs.existsSync(path.join(repo, old))).toBe(true)
  })

  it('쓰기 도구는 note_edit · note_new · concept_edit · concept_new · record_answer · record_add, 맡긴 일 task_add · task_report · task_checkpoint, 시도 task_attempt_start · task_attempt_end, 일지 journal_add, 달력 메모 day_memo_add · day_memo_edit, 작업물 output_add, 공부 문제 study_problems_add, 변경사항 기준을 옮기는 changes_since뿐이다 (피드백 도구는 앱 밖 입구 outside에만: mcpFeedback.test.ts)', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(['about', 'app_version', 'changes_since', 'concept_edit', 'concept_link', 'concept_new', 'concept_read', 'day_memo_add', 'day_memo_edit', 'day_memo_list', 'edit_review_list', 'journal_add', 'library_check', 'library_search', 'note_edit', 'note_info', 'note_list', 'note_new', 'note_read', 'note_search', 'note_topics', 'output_add', 'output_list', 'overview', 'paper_read', 'problem_brief', 'problem_exceptions', 'problem_read', 'problems', 'project_list', 'project_status', 'record_add', 'record_answer', 'record_list', 'record_read', 'rules', 'study_chapter', 'study_problems_add', 'task_add', 'task_attempt_end', 'task_attempt_start', 'task_checkpoint', 'task_list', 'task_read', 'task_report', 'task_run_add', 'topic_new'])
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(!['note_edit', 'note_new', 'topic_new', 'note_topics', 'note_info', 'concept_link', 'concept_edit', 'concept_new', 'record_answer', 'record_add', 'output_add', 'study_problems_add', 'task_add', 'task_report', 'task_run_add', 'task_attempt_start', 'task_attempt_end', 'task_checkpoint', 'journal_add', 'day_memo_add', 'day_memo_edit', 'changes_since', 'feedback_report'].includes(t.name))
  })

  it('output_add는 그림을 고치기 쉬운 tikz 원본으로 건네라고 알리고, output_list는 마지막 판을 누가 만들었는지 보인다 (명세 92 PR 3)', async () => {
    const { tools } = await (await connect()).listTools()
    const add = tools.find((t) => t.name === 'output_add')!.description!
    for (const s of ['tikz source (a .tikz file)', '\\tikzset', '\\colorlet', '\\def', 'one tikzpicture per file and no \\documentclass', 'lastBy me']) expect(add).toContain(s)
    expect(tools.find((t) => t.name === 'output_list')!.description).toContain('lastBy')
    const body = { outputs: [{ id: 'o', folder: 'f/', name: 'g.tikz', versions: [{ n: 1, by: 'c1' }, { n: 2, by: 'me' }], uses: [] }] }
    const c = await connect((async () => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })) as typeof fetch)
    const out = JSON.parse(textOf(await c.callTool({ name: 'output_list', arguments: { project: 'p' } }))) as { outputs: { versions: number; lastBy: string }[] }
    expect(out.outputs[0]).toMatchObject({ versions: 2, lastBy: 'me' })
  })

  it('changes_since는 Claude 계정 id를 붙여 받고, 화면 이름으로 한 줄씩 돌려준다', async () => {
    const seen: { url: string; headers: Record<string, string> }[] = []
    const f = (async (input: string | URL, init?: RequestInit) => {
      seen.push({ url: `${init?.method} ${new URL(String(input)).pathname}`, headers: init?.headers as Record<string, string> })
      return new Response(JSON.stringify({ machine: 'mini', since: '2026-10-26T00:00:00.000Z', agents: { claude: null, codex: null }, items: [
        { kind: 'note', id: 'n1', name: '첫 노트', action: 'edited', authors: ['Kim'], first: '2026-10-27T01:00:00.000Z', last: '2026-10-27T02:00:00.000Z', uncommitted: true, files: [] },
      ] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, account: 'acc-1' }).connect(a)
    const client = new Client({ name: 'claude-code', version: '0' })
    await client.connect(b)
    const out = textOf(await client.callTool({ name: 'changes_since', arguments: { project: 'p' } }))
    expect(seen[0]!.url).toBe('POST /api/researches/p/changes/read')
    expect(seen[0]!.headers).toMatchObject({ 'x-rw-agent': 'claude-code', 'x-rw-account': 'acc-1' })
    expect(out.split('\n')[0]).toMatch(/^변경사항 1 · since .* · this computer: mini/)
    expect(out).toMatch(/- 노트 첫 노트 \(n1\) · 고침 · Kim · .* · 커밋 안 됨/)
  })

  it('Claude 계정 id는 .claude.json의 oauthAccount에서 읽는다 (CLAUDE_CONFIG_DIR가 있으면 거기)', () => {
    const dir = fs.mkdtempSync(path.join(repo, '.acc-'))
    fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: 'abc-123', emailAddress: 'x' } }))
    expect(claudeAccount({ CLAUDE_CONFIG_DIR: dir }, '/nowhere')).toBe('abc-123')
    expect(claudeAccount({}, dir)).toBe('abc-123')
    expect(claudeAccount({}, '/nowhere')).toBeUndefined()
  })

  // 12/25 피드백 「app_submit」: 이미 있는 PR에 올리면 「Updated PR」이라고만 해 제목과 설명도 바뀐 것으로 읽혔다
  it('app_submit은 이미 있는 PR에 올리면 제목과 설명을 바꿨는지, 못 바꿨으면 그 까닭을 답한다', async () => {
    let body: Record<string, unknown> = { number: 5, url: 'u', created: false }
    const f = (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, appChat: 'c-1' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    expect(textOf(await c.callTool({ name: 'app_submit', arguments: { title: '고침', body: 'b' } }))).toContain('Pushed to PR #5 and replaced its title and body')
    body = { number: 5, url: 'u', created: false, kept: 'The title and body could not be updated: HTTP 502' }
    const out = textOf(await c.callTool({ name: 'app_submit', arguments: { title: '고침', body: 'b' } }))
    expect(out).toContain('NOT changed')
    expect(out).toContain('HTTP 502')
  })

  // 1/2 피드백 「app_submit」
  it('app_submit은 draft를 앱에 넘기고, PR이 초안인지 · app_merge가 그 초안을 푸는지 · 초안으로 바꾸지 못했는지 답한다', async () => {
    let body: Record<string, unknown> = { number: 5, url: 'u', created: true }
    const sent: unknown[] = []
    const f = (async (_u: unknown, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, appChat: 'c-1' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const call = async (more: object) => textOf(await c.callTool({ name: 'app_submit', arguments: { title: '고침', body: 'b', ...more } }))
    expect(await call({})).not.toContain('draft')
    body = { ...body, draft: 'hold' }
    expect(await call({ draft: true })).toContain('until the user marks it ready on GitHub')
    body = { ...body, draft: 'app' }
    expect(await call({ draft: true })).toContain('app_merge takes it out of draft')
    body = { ...body, draft: 'theirs' }
    const theirs = await call({ draft: true })
    expect(theirs).toContain('Do not call app_merge unless the user asks')
    expect(theirs).not.toContain('takes it out of draft')
    body = { number: 5, url: 'u', created: false, notDraft: 'HTTP 502' }
    expect(await call({ draft: true })).toContain('NOT a draft, because it could not be made one (HTTP 502)')
    expect(sent).toEqual([{ title: '고침', body: 'b' }, ...Array(4).fill({ title: '고침', body: 'b', draft: true })])
  })

  it('앱 고치기 대화 안에서만 app_submit · app_checks · app_merge · feedback_answer가 붙고, 그 대화의 앱 API를 부른다', async () => {
    const urls: string[] = []
    const f = (async (input: string | URL, init?: RequestInit) => {
      urls.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`)
      return new Response(JSON.stringify(init?.method === 'POST' ? { number: 5, url: 'u', created: true } : { checks: [], done: false, ok: false }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, appChat: 'c-1' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const names = (await c.listTools()).tools.map((t) => t.name)
    expect(names).toContain('app_submit')
    expect(names).toContain('app_checks')
    expect(names).toEqual(expect.arrayContaining(['app_sync', 'github_read']))
    expect(textOf(await c.callTool({ name: 'app_submit', arguments: { title: '고침', body: 'b' } }))).toContain('Opened PR #5')
    await c.callTool({ name: 'app_checks', arguments: {} })
    expect(names).toContain('app_merge')
    await c.callTool({ name: 'app_merge', arguments: {} })
    expect(names).toContain('feedback_answer')
    // 피드백 대화도 한 항목을 잘림 없이 읽고(12/1), 차례 목록을 본다(12/8 #926). 맡기 · 풀기는 앱 밖 에이전트에게만 (mcpFeedback.test.ts)
    expect(names).toContain('feedback_read')
    expect(names).toContain('feedback_list')
    expect(names).not.toContain('feedback_release')
    await c.callTool({ name: 'feedback_answer', arguments: { state: '답변', note: '답변: 있음' } })
    expect(urls).toEqual(['POST /api/agent-chats/c-1/app/submit', 'GET /api/agent-chats/c-1/app/checks', 'POST /api/agent-chats/c-1/app/merge', 'POST /api/agent-chats/c-1/feedback/answer'])
  })

  it('app_version은 도는 앱의 버전 한 줄을 답하고, 앱 고치기 대화는 자기 작업 사본을 함께 묻는다 (11/29)', async () => {
    const urls: string[] = []
    const line = '[App version] Running app = 1a2b3c4 (#7), 2 commits behind main (5d6e7f8, #9).'
    const f = (async (input: string | URL) => {
      const u = new URL(String(input))
      urls.push(u.pathname + u.search)
      return new Response(JSON.stringify({ enabled: true, version: { running: { commit: '1a2b3c4', pr: 7 }, main: { commit: '5d6e7f8', pr: 9 }, behind: 2, line } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    expect(textOf(await (await connect(f)).callTool({ name: 'app_version', arguments: {} }))).toBe(line)
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, appChat: 'c-1' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    await c.callTool({ name: 'app_version', arguments: {} })
    // 서버가 켜진 때는 따로 묻는다 (12/1, 답 모양이 다르면 그 줄만 뺀다)
    expect(urls).toEqual(['/api/app/version', '/api/app/server', '/api/app/version?chat=c-1', '/api/app/server'])
    // 앱 저장소가 없는 모드(테스트 앱)에서는 견줄 버전이 없다고 답한다
    expect(textOf(await (await connect()).callTool({ name: 'app_version', arguments: {} }))).toContain('without an app repository')
  })

  it('app_merge의 답은 합친 커밋이 아직 도는 앱에 없다는 것을 알린다 (11/29)', async () => {
    const reply = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch
    const merge = async (body: unknown) => {
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: reply(body), appChat: 'c-1' }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      return textOf(await c.callTool({ name: 'app_merge', arguments: {} }))
    }
    const notYet = await merge({ number: 5, sha: 'abcdef0123', inApp: false, running: '[App version] Running app = 1a2b3c4 (#4).' })
    expect(notYet).toContain('Merged PR #5 by squash (abcdef0)')
    expect(notYet).toContain('NOT in the running app yet')
    expect(notYet).toContain('Running app = 1a2b3c4 (#4)')
    expect(await merge({ number: 5, sha: 'abcdef0123', inApp: true })).toContain('already includes it')
    // 다른 앱을 고친 대화는 도는 앱과 상관없다
    expect(await merge({ number: 5, sha: 'abcdef0123' })).toBe('Merged PR #5 by squash (abcdef0).')
  })

  it('app_submit은 검사가 막지 않고 알린 것(살펴볼 소개 절)을 에이전트에게 돌려준다 (11/27)', async () => {
    const f = (async () => new Response(JSON.stringify({ number: 5, url: 'u', created: true, notes: ['소개 확인: about/project/flow.tsx'] }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, appChat: 'c-1' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const out = textOf(await c.callTool({ name: 'app_submit', arguments: { title: '고침', body: 'b' } }))
    expect(out).toContain('Opened PR #5')
    expect(out).toContain('- 소개 확인: about/project/flow.tsx')
  })

  it('연결 안내의 순서에 적은 도구 이름은 모두 실제 도구다', async () => {
    const c = await connect()
    const names = new Set((await c.listTools()).tools.map((t) => t.name))
    expect(c.getInstructions()).toBe(INSTRUCTIONS)
    const used = [...INSTRUCTIONS.matchAll(/\b[a-z]+(?:_[a-z]+)+\b|\b(?:rules|overview)\b/g)].map((m) => m[0]).filter((w) => w !== 'unanswered')
    expect(used.length).toBeGreaterThan(8)
    for (const w of used) expect(names, w).toContain(w)
  })

  it('overview는 진행 중인 프로젝트를 한 표로 돌려준다 (사용자 차례 = 홈의 확인 필요)', async () => {
    const issues = JSON.parse((await app.inject({ method: 'GET', url: '/api/research-issues' })).body) as { counts: Record<string, number> }
    const out = textOf(await (await connect()).callTool({ name: 'overview', arguments: {} }))
    expect(out).toContain('# 프로젝트 한눈에')
    expect(out).toContain('| 프로젝트 | 폴더 | 사용자 차례 | 에이전트 차례 | 저장소 | 최근 기록 |')
    const rid = R.split('/').pop()!
    expect(issues.counts[rid]).toBeGreaterThanOrEqual(0)
  })

  it('record_list는 프로젝트의 모든 기록을 종류 · 상태 · 대상으로 거른다', async () => {
    await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '질문', title: '프로젝트', text: '답을 기다리는 질문', part: '흐름 화면 › 시도 나무', partText: '시도 A' } })
    await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '메모', title: '프로젝트', text: '그냥 메모' } })
    await app.inject({ method: 'POST', url: `${R}/comments/topic-kempe`, payload: { kind: '메모', title: '주제 Kempe', text: '주제 메모' } })
    const c = await connect()
    const rid = R.split('/').pop()!
    const all = JSON.parse(textOf(await c.callTool({ name: 'record_list', arguments: { project: rid } }))).records as { target: string; kind: string; body: string }[]
    expect(all.map((r) => r.body)).toEqual(expect.arrayContaining(['답을 기다리는 질문', '그냥 메모', '주제 메모']))
    const waiting = JSON.parse(textOf(await c.callTool({ name: 'record_list', arguments: { project: rid, unanswered: true } }))).records
    expect(waiting).toEqual([expect.objectContaining({ target: 'project', kind: '질문', state: '대기', part: '흐름 화면 › 시도 나무', partText: '시도 A', body: '답을 기다리는 질문' })])
    const topics = JSON.parse(textOf(await c.callTool({ name: 'record_list', arguments: { project: rid, target: 'topic-' } }))).records
    expect(topics.map((r: { body: string }) => r.body)).toEqual(['주제 메모'])
  })

  it('record_answer는 연결한 에이전트 이름으로 답을 보낸다', async () => {
    const sent: unknown[] = []
    const fake = (async (input: string | URL, init?: RequestInit) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ hash: 'h3' }), { status: 200 })
    }) as typeof fetch
    const r = await (await connect(fake)).callTool({ name: 'record_answer', arguments: { project: 'p1', target: 'topic-a b', id: 'c-1', answer: '식 (3) 때문입니다.' } })
    expect(textOf(r)).toContain('h3')
    expect(sent).toEqual([{ url: 'http://127.0.0.1:1/api/researches/p1/comments/topic-a%20b/c-1/answers', body: { by: 'test', body: '식 (3) 때문입니다.' } }])
  })

  it('기록의 쓴 이(by)는 영어 소문자 · 숫자 · - 20자까지로 줄인다', () => {
    expect(recordAuthor('claude-code')).toBe('claude-code')
    expect(recordAuthor('codex-mcp-client')).toBe('codex')
    expect(recordAuthor('My Agent 2!')).toBe('my-agent-2')
    expect(recordAuthor('123')).toBe('agent')
    expect(recordAuthor('a'.repeat(40))).toHaveLength(20)
  })

  it('record_add는 노트 파일의 기록 대상에 에이전트 이름으로 질문을 남기고, 그 질문은 사용자 차례다', async () => {
    const full = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST', url: u.pathname + u.search, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(full)
    const rid = R.split('/').pop()!
    const md = path.join(repo, 'workbench/notes/mcp-record')
    fs.mkdirSync(md, { recursive: true })
    fs.writeFileSync(path.join(md, 'note.yaml'), 'name: 기록 노트\n')
    fs.writeFileSync(path.join(md, 'note.md'), '# 기록 노트\n\n$\\sum_i x_i = 1$ 이 식을 확인한다.\n')
    const notes = (await app.inject({ method: 'GET', url: `${R}/notes` })).json().notes as { id: string; file: string; type: string }[]
    const note = notes.find((n) => n.id === 'mcp-record')!
    const body = (await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent(note.file)}` })).json().content as string
    const quote = body.split('\n').find((l) => l.trim().length > 12 && !l.startsWith('%') && !l.startsWith('\\'))!.trim().slice(0, 12)
    const r = await c.callTool({ name: 'record_add', arguments: { project: rid, file: note.file, kind: '질문', text: '이 식이 맞는지 봐 주세요', quote } })
    expect(r.isError, textOf(r)).toBeFalsy()
    expect(textOf(r)).toContain('user\'s turn')
    const records = JSON.parse(textOf(await c.callTool({ name: 'record_list', arguments: { project: rid, kind: '질문' } }))).records as { by?: string; body: string; quote?: string }[]
    expect(records).toEqual(expect.arrayContaining([expect.objectContaining({ by: 'test', body: '이 식이 맞는지 봐 주세요', quote })]))
    const waiting = JSON.parse(textOf(await c.callTool({ name: 'record_list', arguments: { project: rid, unanswered: true } }))).records as { body: string }[]
    expect(waiting.map((x) => x.body)).not.toContain('이 식이 맞는지 봐 주세요')
    const issues = (await app.inject({ method: 'GET', url: '/api/research-issues' })).json()
    expect(issues.records[rid]).toBeGreaterThanOrEqual(1)
    expect((await c.callTool({ name: 'record_add', arguments: { project: rid, target: 'note-x', kind: '메모', text: 'x' } })).isError).toBe(true)
    expect((await c.callTool({ name: 'record_add', arguments: { project: rid, kind: '메모', text: 'x' } })).isError).toBe(true)
  })

  it('note_edit는 앱 서버의 에이전트 쓰기로 보내고, 작은 고침 · 제안의 수와 서버의 거절을 전한다', async () => {
    const sent: unknown[] = []
    const fake = (async (input: string | URL, init?: RequestInit) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return sent.length === 1
        ? new Response(JSON.stringify({ ok: true, hash: 'h2', changes: 1, fixed: 1, suggested: 1 }), { status: 200 })
        : new Response(JSON.stringify({ error: 'changed elsewhere' }), { status: 409 })
    }) as typeof fetch
    const c = await connect(fake)
    const ok = await c.callTool({ name: 'note_edit', arguments: { project: 'p1', file: 'workbench/notes/a/note.md', baseHash: 'h1', edits: [{ old: 'a', new: 'b', reason: '오타', small: true }], summary: 'fix' } })
    expect(textOf(ok)).toContain('New hash: h2')
    expect(textOf(ok)).toMatch(/1 small fix\(es\) written.*do not mention them.*1 edit\(s\) were NOT written.*once, at the end/)
    expect(textOf(ok)).toContain('a small fix went beyond one paragraph or the small fixes in one paragraph changed more than 30 characters in total. Do not send them again')
    expect(sent[0]).toEqual({ url: 'http://127.0.0.1:1/api/agent-edits/write', body: { target: { kind: 'note', rid: 'p1', file: 'workbench/notes/a/note.md' }, baseHash: 'h1', edits: [{ old: 'a', new: 'b', reason: '오타', small: true }], summary: 'fix', agent: 'test' } })
    const refused = await c.callTool({ name: 'concept_edit', arguments: { id: 'x', baseHash: 'h', edits: [{ old: 'a', new: 'b', reason: '오타' }] } })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('409')
  })

  it('concept_edit의 info는 칸과 이유를 나눠 보내고, 빈 부름과 title과 함께 온 것은 보내지 않는다', async () => {
    const sent: { body: object }[] = []
    const c = await connect((async (_: string | URL, init?: RequestInit) => { sent.push({ body: JSON.parse(String(init?.body)) }); return new Response(JSON.stringify({ ok: true, hash: 'h2', changes: 1 }), { status: 200 }) }) as typeof fetch)
    const call = (more: object) => c.callTool({ name: 'concept_edit', arguments: { id: 'x', baseHash: 'h1', ...more } })
    await call({ info: { reason: '이유만' } })
    await call({ title: 'New', info: { aliases: ['a'], reason: '함께' } })
    expect((await call({ info: { aliases: ['a'] } })).isError).toBe(true)
    expect(sent).toEqual([])
    expect(textOf(await call({ info: { aliases: ['a'], reason: '비어 있음' } }))).toContain('New hash: h2')
    expect(sent[0]!.body).toMatchObject({ target: { kind: 'concept', id: 'x' }, edits: [], info: { aliases: ['a'] }, infoReason: '비어 있음' })
  })

  it('concept_new는 제목과 쓰는 에이전트를 보내고, 겹친 이름의 거절(409)은 그 노트를 알리는 말 그대로 돌려준다 (12/25)', async () => {
    const sent: { url: string; body: object }[] = []
    const c = await connect((async (input: string | URL, init?: RequestInit) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return sent.length === 1
        ? new Response(JSON.stringify({ ok: true, id: 'Loss function', hash: 'h1', changes: 4, key: 'concept:Loss function' }), { status: 200 })
        : new Response(JSON.stringify({ error: 'Not created: "Loss" is already the name of the concept note "Loss function" (id Loss function)' }), { status: 409 })
    }) as typeof fetch)
    const ok = await c.callTool({ name: 'concept_new', arguments: { title: 'Loss function' } })
    expect(textOf(ok)).toContain('Created concept note Loss function (hash h1)')
    expect(sent[0]).toEqual({ url: 'http://127.0.0.1:1/api/agent-edits/new-concept', body: { title: 'Loss function', agent: 'test' } })
    const taken = await c.callTool({ name: 'concept_new', arguments: { title: 'Loss' } })
    expect(taken.isError).toBe(true)
    expect(textOf(taken)).toContain('id Loss function')
    expect((await c.callTool({ name: 'concept_new', arguments: { title: '  ' } })).isError).toBe(true)
    expect(sent).toHaveLength(2)
  })

  it('바꾼 곳마다 reason이 없으면 보내지 않는다', async () => {
    const sent: unknown[] = []
    const c = await connect((async () => { sent.push(1); return new Response('{}') }) as typeof fetch)
    for (const edit of [{ old: 'a', new: 'b' }, { old: 'a', new: 'b', reason: '  ' }]) {
      const r = await c.callTool({ name: 'note_edit', arguments: { project: 'p', file: 'workbench/notes/a/note.md', baseHash: 'h', edits: [edit] } })
      expect(r.isError).toBe(true)
      expect(textOf(r)).toContain('reason')
    }
    expect(sent).toEqual([])
  })

  it('rules는 안전 규칙을 주고, 맡긴 일 · 개념노트 규칙은 이름과 크기만 적었다가 part로 준다', async () => {
    const c = await connect()
    const t = textOf(await c.callTool({ name: 'rules', arguments: {} }))
    expect(t).not.toContain('# 맡긴 일의 규칙')
    expect(t).toMatch(/- part: "tasks" · .* · \d+\.\dKB/)
    expect(t).toMatch(/- part: "concepts" · .* · \d+\.\dKB/)
    expect(textOf(await c.callTool({ name: 'rules', arguments: { part: 'tasks' } }))).toContain('# 맡긴 일의 규칙')
    expect(t).toContain('baseHash')
    expect(t).toContain('project_status instead of workbench/STATUS.md')
    expect(t).toContain('task_add / task_report')
    expect(t).toContain('docs/repo-format.md')
    expect(t).toContain('agent:check')
    expect(t).toContain('only when the user asks')
    expect(t).not.toContain('# Common research rules')
  })

  it('rules는 노트 교정 지침을 이름과 크기만 적었다가 part: "proofread"로 준다 (화면 말을 따라 한국어 · 영어)', async () => {
    const c = await connect()
    const list = textOf(await c.callTool({ name: 'rules', arguments: {} }))
    expect(list).toMatch(/- part: "proofread" · .* · \d+\.\dKB/)
    expect(list).not.toContain('# 노트 교정')
    const ko = textOf(await c.callTool({ name: 'rules', arguments: { part: 'proofread' } }))
    expect(ko).toMatch(/^# 노트 교정/)
    const lang = process.env.RW_LANG
    process.env.RW_LANG = 'en'
    let en: string
    try { en = textOf(await c.callTool({ name: 'rules', arguments: { part: 'proofread' } })) } finally { process.env.RW_LANG = lang }
    expect(en).toMatch(/^# Note proofreading/)
    // 두 판 모두: 고침은 앱 도구로 · 판단은 질문 기록으로 · 끝에 보고 · 하지 않을 것. 적은 도구는 모두 실제 도구
    const tools = new Set((await c.listTools()).tools.map((x) => x.name))
    for (const doc of [ko, en]) {
      for (const name of ['note_read', 'concept_read', 'record_read', 'library_search', 'note_edit', 'concept_edit', 'record_add']) {
        expect(doc).toContain(`\`${name}\``)
        expect(tools.has(name)).toBe(true)
      }
      expect(doc).toContain('git diff @{upstream}')
      expect(doc).toContain('## 보고')
      expect(doc).toContain('small: true')
      expect(doc).not.toContain('approved: true')
      expect(doc).toContain('concept-<id>')
      // 근거 검사 (명세 144 C3): 견주는 도구와 그 칸 · 연결을 적는 꼴 · 논문을 받지 않음
      for (const s of ['`paper_read`', '`find`', 'p. 3]`', '\\cite[p.~3]{', '#claim=C-05&mark=']) expect(doc).toContain(s)
    }
    expect(ko).toMatch(/## 5\. 근거 검사[^]*스무 곳[^]*\*\*맞음\.\*\*[^]*\*\*다름\.\*\*[^]*\*\*확인 못 함\.\*\*/)
    expect(en).toMatch(/## 5\. Source check[^]*twenty[^]*\*\*Agrees\.\*\*[^]*\*\*Differs\.\*\*[^]*\*\*Could not check\.\*\*/)
    // 지침에 적은 도구 꼴의 이름(밑줄이 든 소문자)은 하나도 빠짐없이 실제 도구다
    for (const doc of [ko, en]) for (const [, name] of doc.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) expect(tools).toContain(name)
    const paperTool = (await c.listTools()).tools.find((x) => x.name === 'paper_read')!
    expect(Object.keys(paperTool.inputSchema.properties ?? {})).toContain('find')
    // 연결할 때의 안내에도 한 줄
    expect(INSTRUCTIONS).toContain('part: "proofread"')
  })

  it('rules에 project를 주면 그 연구 저장소의 AGENTS.md · CLAUDE.md와 개념노트 규칙도 모아 준다', async () => {
    const files = [{ file: 'AGENTS.md', text: '# AGENTS.md\n\n- Plan first.' }]
    const fake = (async (input: string | URL) => {
      const u = String(input)
      if (u.endsWith('/api/concepts/rules')) return new Response(JSON.stringify({ rules: { file: 'README.md', text: '## concepts/\n\nOne concept per note.' } }), { status: 200 })
      if (u.endsWith('/api/researches/p1/agent-rules')) return new Response(JSON.stringify({ files }), { status: 200 })
      if (u.endsWith('/api/rules/common')) return new Response(JSON.stringify({ rules: { file: '~/rules/research.md', text: '# 연구 공통 규칙\n\n1. 지어내지 않는다.' } }), { status: 200 })
      return new Response(JSON.stringify({ error: 'no' }), { status: 404 })
    }) as typeof fetch
    const fc = await connect(fake)
    const t = textOf(await fc.callTool({ name: 'rules', arguments: { project: 'p1' } }))
    expect(t).toContain('# Project rules (AGENTS.md)\n\n# AGENTS.md\n\n- Plan first.')
    expect(t).toContain('# Common research rules (~/rules/research.md)\n\n# 연구 공통 규칙\n\n1. 지어내지 않는다.')
    expect(t.indexOf('# Common research rules')).toBeLessThan(t.indexOf('# Project rules'))
    expect(t).not.toContain('One concept per note.')
    expect(textOf(await fc.callTool({ name: 'rules', arguments: { part: 'concepts' } }))).toBe('# Concept note rules (shared library README.md)\n\n## concepts/\n\nOne concept per note.')
    // 실제 서버 경로도 있다 (예제 연구에는 AGENTS.md가 없을 수 있다)
    const real = await (await connect()).callTool({ name: 'rules', arguments: { project: 'sample-research' } })
    expect(real.isError).toBeFalsy()
    expect(textOf(real)).toContain('# Project rules')
  })

  it('앱 안 대화가 부르는 rules는 프롬프트에 이미 넣은 사용자 원칙을 다시 주지 않는다 (12/4 D1)', async () => {
    const asked: string[] = []
    const fake = (async (input: string | URL) => {
      const u = String(input)
      asked.push(u)
      if (u.endsWith('/api/rules/common')) return new Response(JSON.stringify({ rules: { file: '~/rules/research.md', text: '# 연구 공통 규칙' } }), { status: 200 })
      if (u.endsWith('/api/researches/p2/agent-rules')) return new Response(JSON.stringify({ files: [{ file: 'AGENTS.md', text: '- other project' }] }), { status: 200 })
      return new Response(JSON.stringify({ error: 'no' }), { status: 404 })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: fake, chat: 'c-9' }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const t = textOf(await c.callTool({ name: 'rules', arguments: { project: 'p2' } }))
    expect(t).not.toContain('# Common research rules')
    expect(t).toContain('# Your principles')
    expect(t).toContain('- other project')
    expect(asked.some((u) => u.endsWith('/api/rules/common'))).toBe(false)
    expect(c.getInstructions()).toContain('your standing guidance is already in your instructions')
     // 받는 지침을 받지 않은 대화(다른 앱을 고치는 대화 등)는 전처럼 사용자 원칙을 받는다 (12/4 D1 독립 검토)
    const [a2, b2] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: fake, appChat: 'c-8', guided: false }).connect(a2)
    const c2 = new Client({ name: 'test', version: '0' })
    await c2.connect(b2)
    const t2 = textOf(await c2.callTool({ name: 'rules', arguments: {} }))
    expect(t2).toContain('# 연구 공통 규칙')
    expect(t2).not.toContain('# Your principles')
    expect(c2.getInstructions()).not.toContain('your standing guidance is already in your instructions')
  })

  it('프로젝트 목록 → 요약 → 노트 → 본문과 hash', async () => {
    const c = await connect()
    const projects = JSON.parse(textOf(await c.callTool({ name: 'project_list', arguments: {} }))) as { id: string }[]
    expect(projects.map((p) => p.id)).toContain('sample-research')

    // 기본은 짧은 요약, section은 그 절만, full은 전부 (10/15)
    const status = textOf(await c.callTool({ name: 'project_status', arguments: { project: 'sample-research' } }))
    const full = textOf(await c.callTool({ name: 'project_status', arguments: { project: 'sample-research', full: true } }))
    expect(status).toContain('## 다른 절 (필요할 때만 읽는다)')
    expect(status.length).toBeLessThan(full.length)
    // 인용이 없으면 정리하지 않은 인용 줄도 없다 (명세 87 PR 4)
    expect(status).not.toContain('정리하지 않은 인용')
    const notesPart = textOf(await c.callTool({ name: 'project_status', arguments: { project: 'sample-research', section: '노트' } }))
    expect(notesPart).toMatch(/^## 노트 \d+/)
    expect(full).toContain(notesPart)
    const missing = await c.callTool({ name: 'project_status', arguments: { project: 'sample-research', section: '없는 절' } })
    expect(missing.isError).toBe(true)
    expect(textOf(missing)).toContain('노트')

    const notes = JSON.parse(textOf(await c.callTool({ name: 'note_list', arguments: { project: 'sample-research' } }))) as { file: string; status: string }[]
    expect(notes.length).toBeGreaterThan(0)
    const note = notes[0]!
    const read = textOf(await c.callTool({ name: 'note_read', arguments: { project: 'sample-research', file: note.file } }))
    const part = (await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent(note.file)}` })).json() as { content: string; hash: string }
    expect(part.hash).toBeTruthy()
    expect(read).toBe(`file: ${note.file}\nhash: ${part.hash}\n\n${part.content}`)

    const only = JSON.parse(textOf(await c.callTool({ name: 'note_list', arguments: { project: 'sample-research', status: note.status } }))) as { status: string }[]
    expect(only.every((n) => n.status === note.status)).toBe(true)
  })

  it('note_list의 target은 STATUS와 같은 slug이고 main.tex에는 없다', async () => {
    const rows = [
      { id: '한..글', type: 'note', file: 'workbench/notes/한..글/note.md', status: 'solved' },
      { id: 'calc name', type: 'calc', file: 'workbench/calc/calc name/note.md', status: 'in-progress' },
      { id: 'old', type: 'note', file: 'workbench/notes/old/main.tex', status: 'in-progress' },
    ]
    const fake = (async () => new Response(JSON.stringify({ notes: rows }), { status: 200 })) as typeof fetch
    const c = await connect(fake)
    const list = JSON.parse(textOf(await c.callTool({ name: 'note_list', arguments: { project: 'p' } })))
    expect(list.map((n: { target?: string }) => n.target)).toEqual(['note-___', 'calc-calc_name', undefined])
  })

  it('edit_review_list는 선택한 프로젝트 또는 전체 대기 목록을 읽는다', async () => {
    const urls: string[] = []
    const body = { reviews: [{ key: 'note:p:f', changes: 1, agents: ['codex'] }], attempts: [{ key: 'note:p:g', agent: 'claude-code' }] }
    const fake = (async (input: string | URL) => {
      urls.push(String(input))
      return new Response(JSON.stringify(body), { status: 200 })
    }) as typeof fetch
    const c = await connect(fake)
    for (const args of [{}, { project: 'p / q' }]) expect(JSON.parse(textOf(await c.callTool({ name: 'edit_review_list', arguments: args })))).toEqual(body)
    expect(urls).toEqual(['http://127.0.0.1:1/api/agent-edits', 'http://127.0.0.1:1/api/agent-edits?scope=p%20%2F%20q'])
  })

  it('맡긴 일 목록과 하나 읽기', async () => {
    const made = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: '검산', task: '식 3을 확인', endCondition: '식 3이 식 2와 같음' } })
    expect(made.statusCode).toBe(200)
    const id = made.json().task.id as string
    const c = await connect()
    const list = JSON.parse(textOf(await c.callTool({ name: 'task_list', arguments: { project: 'sample-research' } }))) as { tasks: { id: string; state: string }[] }
    expect(list.tasks.find((t) => t.id === id)?.state).toBe('working')
    const task = JSON.parse(textOf(await c.callTool({ name: 'task_read', arguments: { project: 'sample-research', id } }))) as { endCondition: string }
    expect(task.endCondition).toBe('식 3이 식 2와 같음')
  })

  it('맡긴 일: task_add로 만들고, task_report로 제안 → 결과를 쓰며 done은 쓰지 못한다 (10/21)', async () => {
    const full = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST', url: u.pathname + u.search, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await connect(full)
    const rid = 'sample-research'
    expect(textOf(await c.callTool({ name: 'task_add', arguments: { project: rid, title: 'MCP 검산', task: '식 3을 확인' } }))).toMatch(/Added task \S+ \(workbench\/tasks\/.+\.md, working\)/)
    const id = (JSON.parse(textOf(await c.callTool({ name: 'task_list', arguments: { project: rid } }))) as { tasks: { id: string; title: string }[] }).tasks.find((t) => t.title === 'MCP 검산')!.id
    const read = async () => JSON.parse(textOf(await c.callTool({ name: 'task_read', arguments: { project: rid, id } }))) as { hash: string; state: string; proposal?: unknown; conclusion?: string; asks: unknown[]; issues: unknown[]; body: string }
    const missing = await c.callTool({ name: 'task_report', arguments: { project: rid, id, baseHash: (await read()).hash, kind: 'result', conclusion: '같다' } })
    expect(missing.isError).toBe(true)
    expect(textOf(await c.callTool({ name: 'task_report', arguments: { project: rid, id, baseHash: (await read()).hash, kind: 'proposal', endCondition: ['식 3이 식 2와 같음, 부호까지'], reason: '비어 있어서' } }))).toContain('proposed')
    expect((await read()).proposal).toEqual({ endCondition: ['식 3이 식 2와 같음, 부호까지'], reason: '비어 있어서' })
    const notWorking = await c.callTool({ name: 'task_report', arguments: { project: rid, id, baseHash: (await read()).hash, kind: 'proposal', endCondition: ['다시'] } })
    expect(textOf(notWorking)).toContain('409')
    const t0 = await read()
    expect((await app.inject({ method: 'POST', url: `${R}/tasks/${id}/judge`, payload: { verdict: 'approve', baseHash: t0.hash } })).statusCode).toBe(200)
    // 일하는 도중 지금 상태 한 줄 (10/30): 덮어쓰고, STATUS에 보이고, 결과를 보고하면 지운다
    expect(textOf(await c.callTool({ name: 'task_checkpoint', arguments: { project: rid, id, baseHash: (await read()).hash, text: '식 2 전개 끝남,\n  다음 식 3' } }))).toContain('Checkpoint saved')
    expect(textOf(await c.callTool({ name: 'task_checkpoint', arguments: { project: rid, id, baseHash: (await read()).hash, text: '식 3 전개 중 · 부호 확인' } }))).toContain('Checkpoint saved')
    expect(await read()).toMatchObject({ checkpoint: '식 3 전개 중 · 부호 확인', checkpointAt: expect.stringMatching(/^\d{4}-\d\d-\d\d \d\d:\d\d$/) })
    expect(textOf(await c.callTool({ name: 'task_checkpoint', arguments: { project: rid, id, baseHash: 'old', text: 'x' } }))).toContain('409')
    expect(textOf(await c.callTool({ name: 'project_status', arguments: { project: rid, section: '맡긴 일' } }))).toContain('지금: 식 3 전개 중 · 부호 확인')
    expect(textOf(await c.callTool({ name: 'task_report', arguments: {
      project: rid, id, baseHash: (await read()).hash, kind: 'result', conclusion: '식 3은 식 2와 같다: 부호, 계수 모두.', endCheck: 'pass',
      summary: '두 식이 같다.', evidence: '전개해 비교했다.', ask: ['노트에 반영할까요?', { q: '어디에?', options: ['결론 절', '부록'] }],
      issues: [{ text: 'L=48: 아직', impact: '결론과 따로' }], outputs: ['data/a.csv'], checkMachine: 'pytest 3 passed',
    } }))).toContain('result')
    const t1 = await read()
    expect(t1).toMatchObject({ state: 'result', conclusion: '식 3은 식 2와 같다: 부호, 계수 모두.', asks: [{ q: '노트에 반영할까요?', options: [] }, { q: '어디에?', options: ['결론 절', '부록'] }], issues: [{ text: 'L=48: 아직', impact: '결론과 따로' }] })
    expect(t1.body).toMatch(/## 요약과 결론\n\n두 식이 같다\.\n\n## 근거\n\n전개해 비교했다\.\n/)
    expect(t1).not.toHaveProperty('checkpoint')
    expect(textOf(await c.callTool({ name: 'task_checkpoint', arguments: { project: rid, id, baseHash: t1.hash, text: '더' } }))).toContain('409')
    expect((await app.inject({ method: 'GET', url: `${R}/tasks` })).json().diagnostics).toEqual([])
  })

  it('journal_add는 오늘 일지에 메모 한 줄을 더한다', async () => {
    const full = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST', url: u.pathname + u.search, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    expect(textOf(await (await connect(full)).callTool({ name: 'journal_add', arguments: { project: 'sample-research', text: 'MCP로 남긴 일지' } }))).toContain('Added to the journal')
    const entries = (await app.inject({ method: 'GET', url: `${R}/journal?days=1` })).json().entries as { kind: string; text: string }[]
    expect(entries.some((e) => e.kind === 'memo' && e.text === 'MCP로 남긴 일지')).toBe(true)
  })

  it('기록 읽기와 없는 프로젝트는 오류로', async () => {
    const c = await connect()
    const rec = await c.callTool({ name: 'record_read', arguments: { project: 'sample-research', target: 'project' } })
    expect(rec.isError).toBeFalsy()
    const bad = await c.callTool({ name: 'project_status', arguments: { project: 'nope' } })
    expect(bad.isError).toBe(true)
    expect(textOf(bad)).toContain('404')
  })

  it('library_search는 개념노트·논문만, 낱말이 모두 든 것만', async () => {
    const items = [
      { kind: 'concept', id: 'euler-characteristic', title: 'Euler characteristic', also: 'discharging rules' },
      { kind: 'paper', id: 'exampleDischargingRules2022', title: 'Discharging rules for planar graphs of minimum degree five', also: 'Example 2022' },
      { kind: 'note', id: 'x', title: 'discharging rules note' },
    ]
    // 본문 찾기: 이름으로도 찾은 노트에는 맞은 줄을 붙이고, 본문으로만 찾은 노트는 뒤에 더한다
    const body = [
      { id: 'euler-characteristic', title: 'Euler characteristic', hits: [{ line: 12, heading: 'Properties', text: 'discharging rules' }] },
      { id: 'fct', title: 'Four color theorem', hits: [{ line: 3, heading: 'Definition', text: 'related to the discharging rules' }] },
    ]
    const rows = [{ id: 'euler-characteristic', checked: 'ok' }, { id: 'fct', checked: 'none' }]
    const urls: string[] = []
    const fake = (async (input: string | URL) => {
      urls.push(String(input))
      return new Response(JSON.stringify({ items: String(input).includes('/api/concepts/search') ? body : String(input).includes('/api/concepts/rows') ? rows : items }), { status: 200 })
    }) as typeof fetch
    const c = await connect(fake)
    const all = JSON.parse(textOf(await c.callTool({ name: 'library_search', arguments: { query: 'discharging rules' } }))) as { id: string; hits?: unknown[]; checked?: string }[]
    // 개념노트가 먼저: 논문이 많아도 50개에서 밀려나지 않는다
    expect(all.map((i) => i.id)).toEqual(['euler-characteristic', 'fct', 'exampleDischargingRules2022'])
    expect(all[0]!.hits).toEqual(body[0]!.hits)
    expect(all[1]).toEqual({ kind: 'concept', ...body[1], checked: 'none' })
    // the user's review comes with each concept note, asked for once and only for the notes that are shown; a paper has none
    expect(all.map((i) => i.checked)).toEqual(['ok', 'none', undefined])
    expect(urls.filter((u) => u.includes('/api/concepts/rows')).map((u) => decodeURIComponent(u.split('ids=')[1]!))).toEqual(['euler-characteristic,fct'])
    urls.length = 0
    const papers = JSON.parse(textOf(await c.callTool({ name: 'library_search', arguments: { query: 'discharging 2022', kind: 'paper' } }))) as { id: string }[]
    expect(papers.map((i) => i.id)).toEqual(['exampleDischargingRules2022'])
    // 논문만 찾을 때는 본문 찾기도 확인 상태도 부르지 않는다
    expect(urls.some((u) => u.includes('/api/concepts/search') || u.includes('/api/concepts/rows'))).toBe(false)
  })

  it('library_search는 50개에서 자르면 빠진 수와 좁히는 길을 끝줄에 알린다', async () => {
    const items = Array.from({ length: 53 }, (_, n) => ({ kind: 'paper', id: `p${n}`, title: `Planar graph ${n}` }))
    const c = await connect((async () => new Response(JSON.stringify({ items }), { status: 200 })) as typeof fetch)
    const out = textOf(await c.callTool({ name: 'library_search', arguments: { query: 'planar', kind: 'paper' } }))
    expect(out).toMatch(/\]\n… at least 3 more \(add words to query, or pass kind, to narrow\)$/)
    expect(JSON.parse(out.slice(0, out.lastIndexOf('\n')))).toHaveLength(50)
  })

  it('note_search는 모든 프로젝트의 노트 본문 줄을 파일 · 줄 번호와 앞뒤 줄로 돌려준다 (명세 87 PR 3)', async () => {
    const c = await connect()
    const hit = textOf(await c.callTool({ name: 'note_search', arguments: { query: '아직 확인하지' } }))
    expect(hit).toContain('1 matching line(s).')
    expect(hit).toContain('(sample-research) · workbench/notes/kempe-chains/main.tex:22')
    expect(hit).toContain('> 식 \\eqref{eq:recolor}의')
    expect(textOf(await c.callTool({ name: 'note_search', arguments: { query: 'nothing-like-this' } }))).toBe('No line matches "nothing-like-this".')
  })

  it('앱 서버가 꺼지면 GET·POST 모두 직접 수정의 형식·검사·허락을 알린다', async () => {
    const down = (async () => { throw new TypeError('fetch failed') }) as typeof fetch
    const r = await (await connect(down)).callTool({ name: 'project_list', arguments: {} })
    expect(r.isError).toBe(true)
    expect(textOf(r)).toContain('Tell the user')
    expect(textOf(r)).toContain('docs/repo-format.md')
    expect(textOf(r)).toContain('agent:check')
    expect(textOf(r)).toContain('still need permission')
    const post = await (await connect(down)).callTool({ name: 'note_edit', arguments: { project: 'p', file: 'workbench/notes/a/note.md', baseHash: 'h', edits: [{ old: 'a', new: 'b', reason: '오타' }] } })
    expect(post.isError).toBe(true)
    expect(textOf(post)).toBe(textOf(r))
  })
})

describe('중앙 대화의 피드백 도구 (11/30)', () => {
  it('feedback_read는 한 항목을 잘림 없이 읽고, 새 피드백의 옛 유형은 서버가 400으로 막는다', async () => {
    const fb = buildApp({ configDir: path.join(tmp, 'config-mcp-fb'), feedbackDir: path.join(tmp, 'feedback-mcp'), agentRunner: async function* () { yield { type: 'session', id: 's1' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } } })
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await fb.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, central: true }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const long = `${'긴 글 '.repeat(120)}끝`
    const added = (await fb.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '수정', target: '에이전트 › 대화 입력란', text: long } })).json().entry
    const key = `${added.date} ${added.time} ${added.target}`
    // 옛 유형은 새로 남기지 못한다 (11/30, 중앙이 API를 직접 불러 버그 · 기능으로 남겼다)
    expect((await fb.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '기능', target: 'x', text: 'y' } })).statusCode).toBe(400)
    const read = JSON.parse(textOf(await c.callTool({ name: 'feedback_read', arguments: { key: key! } })))
    expect(read).toMatchObject({ key, kind: '수정', target: '에이전트 › 대화 입력란', text: long })
    expect((await c.callTool({ name: 'feedback_read', arguments: { key: '2000-01-01 00:00 없음' } })).isError).toBe(true)
    // feedback_add (12/1 사용자 결정): 피드백 파일에 쓰지 않고 중앙 대화에 카드를 연다. 사용자가 카드에서 올리기를 눌러야 적힌다 (agentFeedbackCard.test.ts)
    const files = () => fs.readdirSync(path.join(tmp, 'feedback-mcp')).filter((x) => x.endsWith('.md')).map((x) => fs.readFileSync(path.join(tmp, 'feedback-mcp', x), 'utf8')).join('\n')
    const before = files()
    // 중앙 대화가 없으면 카드를 열 곳이 없다
    expect((await c.callTool({ name: 'feedback_add', arguments: { kind: '질문', target: '계정', text: '한도가 왜 비어 있나요?' } })).isError).toBe(true)
    const central = (await fb.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json().chat.id as string
    await vi.waitFor(async () => expect((await fb.inject({ method: 'GET', url: `/api/agent-chats/${central}` })).json().chat.state).toBe('idle'))
    const left = textOf(await c.callTool({ name: 'feedback_add', arguments: { kind: '질문', target: '계정', text: '한도가 왜 비어 있나요?' } }))
    expect(left).toMatch(/^Card [0-9a-f]{12} is open in this conversation for the user \(질문 · 계정\)\. Nothing is filed yet/)
    const card = (await fb.inject({ method: 'GET', url: `/api/agent-chats/${central}` })).json().chat.items.find((x: { kind: string }) => x.kind === 'feedback')
    expect(card).toMatchObject({ fb: { kind: '질문', target: '계정', text: '한도가 왜 비어 있나요?' } })
    expect(card.answer).toBeUndefined()
    expect(files()).toBe(before)
    // 이 MCP 입구로 온 요청(x-rw-agent)은 카드에 답하지 못한다: 중앙에게는 답하는 도구가 없고, 길을 직접 불러도 거절된다
    expect((await fb.inject({ method: 'POST', url: `/api/agent-chats/${central}/feedback-card`, payload: { card: card.id, answer: 'file' }, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(403)
    expect(files()).toBe(before)
    // 에이전트 제안의 보고 · 결과 읽기도 중앙에 (12/2 피드백 「중앙 대화」: 되풀이되는 문제를 보고만)
    expect((await c.listTools()).tools.map((x) => x.name).filter((n) => /feedback/.test(n)).sort()).toEqual(['feedback_add', 'feedback_list', 'feedback_read', 'feedback_report', 'feedback_report_results', 'feedback_revise'])
    expect((await c.callTool({ name: 'feedback_add', arguments: { kind: '버그', target: 'x', text: 'y' } })).isError).toBe(true)
    // 판정 표: 연구 쓰기가 아니라 중앙이 부를 수 있다 (고위험 영역: 사용자가 합친다)
    expect(isResearchWrite('feedback_add')).toBe(false)
    await fb.close()
  })
})
