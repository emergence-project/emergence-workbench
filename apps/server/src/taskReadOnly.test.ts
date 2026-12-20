// 명세 105 (M0): 모르는 형식 · 머리말 오류가 있는 작업 파일은 목록에 읽기 전용으로 남고, 서버는 그 파일에 쓰지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import * as C from '@rw/core/contract/tasks'
import { generateStatus } from './agentStatus.js'
import { createMcpServer } from './mcp.js'
import { checkpointTask, listTasks, nextTask, readTask, reportTask, saveTask } from './tasks.js'
import { app, R, repo, useSampleApp } from './testkit.js'
import { ConflictError, Workbench, WorkbenchError } from './workbench.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const file = (id: string) => path.join(dir(), `${id}.md`)
const write = (id: string, content: string) => fs.writeFileSync(file(id), content)
const bytes = (id: string) => fs.readFileSync(file(id))
const wb = () => new Workbench(path.join(repo, 'workbench'))
beforeEach(() => { fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true }) })

/** 옛 형식의 정상 작업 */
const old = (extra = '', state = 'working') => `---\ntitle: 점검\ntask: 대조\nstate: ${state}\n${extra}---\n\n## 요약과 결론\n\n## 근거\n`
/** 이 앱이 모르는 형식 (형식 2는 명세 106부터 읽는다): 내용을 풀지 않는다 */
const UNKNOWN = '---\nformat: 3\ntitle: 새 형식 작업\nplan-by: user\nclaims:\n  - { id: C-01, text: 주장 하나 }\n---\n\n## 1. 계획\n\n본문\n'
/** 형식 2인데 주장의 모양이 틀린 파일 (statement가 없음): 머리말 오류라 읽기 전용이다 */
const FORMAT2 = '---\nformat: 2\ntitle: 새 형식 작업\nplan-by: user\nclaims:\n  - { id: C-01, text: 주장 하나 }\n---\n\n## 1. 계획\n\n본문\n'
const YAML_ERROR = old('conclusion: 결론: 대조 통과\n')
const RESULT = 'result-at: 2026-10-06 12:59\nconclusion: 같다\nend-check: pass\nask: [반영할까요?]\nnext: [{ task: 한 점 더 }]\n'

/** 읽기 전용이 되는 파일들: 모르는 형식 · YAML 오류 · 모르는 상태 값 (실제 저장소에서 본 셋: review · in-progress · in-review) */
const READ_ONLY: Record<string, { content: string; reason: 'format' | 'invalid'; code: string; line: number }> = {
  '2026-12-18-format3': { content: UNKNOWN, reason: 'format', code: 'format', line: 2 },
  '2026-12-18-format2-bad': { content: FORMAT2, reason: 'invalid', code: 'schema', line: 5 },
  '2026-12-18-format-text': { content: old('format: next\n'), reason: 'format', code: 'format', line: 5 },
  '2026-12-18-yaml': { content: YAML_ERROR, reason: 'invalid', code: 'yaml', line: 5 },
  '2026-12-18-review': { content: old(RESULT, 'review'), reason: 'invalid', code: 'schema', line: 4 },
  '2026-12-18-in-progress': { content: old('', 'in-progress'), reason: 'invalid', code: 'schema', line: 4 },
  '2026-12-18-in-review': { content: old(RESULT, 'in-review'), reason: 'invalid', code: 'schema', line: 4 },
}
const writeAll = () => { for (const [id, f] of Object.entries(READ_ONLY)) write(id, f.content) }
const unchanged = () => { for (const [id, f] of Object.entries(READ_ONLY)) expect(bytes(id).equals(Buffer.from(f.content)), id).toBe(true) }

describe('C1 · C5 · C6: 읽기 전용 작업이 목록에 남는다', () => {
  it('모르는 형식 · YAML 오류 · 모르는 상태 값의 파일이 목록에 읽기 전용으로 나오고 오류 위치가 있다', async () => {
    writeAll()
    write('2026-12-18-good', old())
    const res = await app.inject({ method: 'GET', url: `${R}/tasks` })
    expect(res.statusCode).toBe(200)
    const scan = C.TaskScan.parse(res.json())
    expect(scan.tasks.map((t) => t.id).sort()).toEqual([...Object.keys(READ_ONLY), '2026-12-18-good'].sort())
    for (const [id, f] of Object.entries(READ_ONLY)) {
      const t = scan.tasks.find((x) => x.id === id)!
      expect(t.readOnly?.reason, id).toBe(f.reason)
      expect(t.readOnly?.errors, id).toEqual([expect.objectContaining({ file: `workbench/tasks/${id}.md`, code: f.code, line: f.line, message: expect.any(String) })])
      // 하나 읽기도 422가 아니라 읽기 전용 작업을 돌려준다
      const one = await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })
      expect(one.statusCode, id).toBe(200)
      expect(C.TaskOne.parse(one.json()).task.readOnly?.reason, id).toBe(f.reason)
    }
    expect(scan.tasks.find((x) => x.id === '2026-12-18-good')!.readOnly).toBeUndefined()
    // 오류는 진단에도 그대로 남는다 (agent:check · STATUS가 쓴다)
    expect(scan.diagnostics.map((d) => d.file).sort()).toEqual(Object.keys(READ_ONLY).map((id) => `workbench/tasks/${id}.md`).sort())
    unchanged()
  })

  it('모르는 형식의 파일은 읽기 전용 표시만 하고 내용을 풀지 않는다', async () => {
    write('2026-12-18-format3', UNKNOWN)
    const t = (await app.inject({ method: 'GET', url: `${R}/tasks/2026-12-18-format3` })).json().task
    expect(t).toMatchObject({ title: '새 형식 작업', task: '', body: '', agent: '', created: '', asks: [], issues: [], next: [], outputs: [], answers: [], judged: [], check: {} })
    expect(t.readOnly.errors[0].message).toContain('format: 3')
    expect(JSON.stringify(t)).not.toContain('C-01')
    expect(JSON.stringify(t)).not.toContain('plan-by')
  })

  it('읽기 전용 작업은 쓸 수 있는 목록 · STATUS의 맡긴 일 · 에이전트 차례에 들지 않는다', async () => {
    writeAll()
    write('2026-12-18-good', old())
    expect(listTasks(wb()).map((t) => t.id)).toEqual(['2026-12-18-good'])
    const status = await generateStatus(wb())
    expect(status).toContain('## 맡긴 일 1')
    expect(status).toContain(`## 작업 파일 오류 ${Object.keys(READ_ONLY).length}`)
    unchanged()
  })

  it('옛 형식에 format: 1을 적은 파일은 옛 형식으로 읽는다', async () => {
    write('2026-12-18-one', old('format: 1\n'))
    expect((await app.inject({ method: 'GET', url: `${R}/tasks/2026-12-18-one` })).json().task).toMatchObject({ state: 'working', task: '대조' })
  })
})

describe('C2: 서버가 읽기 전용 작업의 모든 쓰기를 거절한다', () => {
  /** HTTP 쓰기 길: 보고 · 체크포인트 · 판정 · 다음 일 · 머리말 고치기(답) · 닫기(폐기 · 멈춤) */
  const ROUTES: [string, string, object][] = [
    ['보고(결과)', 'report', { kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거' }],
    ['보고(제안)', 'report', { kind: 'proposal', endCondition: ['조건'] }],
    ['체크포인트', 'checkpoint', { text: '지금' }],
    ['판정(승인)', 'judge', { verdict: 'approve' }],
    ['판정(의견 보내기)', 'judge', { verdict: 'send-back', note: '다시' }],
    ['다음 일(시작)', 'next', { i: 1, action: 'start' }],
    ['다음 일(빼기)', 'next', { i: 1, action: 'drop' }],
    ['머리말 고치기(답)', 'answer', { n: 1, answer: '예' }],
    ['닫기(폐기)', 'judge', { verdict: 'discard' }],
    ['닫기(멈춤)', 'judge', { verdict: 'pause' }],
  ]
  it.each(ROUTES)('HTTP %s', async (_name, what, payload) => {
    writeAll()
    for (const id of Object.keys(READ_ONLY)) {
      // 맞는 해시를 보내도 거절한다: 해시 검사 앞에서 형식을 본다
      const hash = (await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task.hash
      const res = await app.inject({ method: 'POST', url: `${R}/tasks/${id}/${what}`, payload: { ...payload, baseHash: hash } })
      expect(res.statusCode, id).toBe(422)
      expect(res.json().error, id).toContain(`workbench/tasks/${id}.md:${READ_ONLY[id]!.line}`)
    }
    unchanged()
    // 「다음 일(시작)」이 새 작업 파일을 만들지도 않는다
    expect(fs.readdirSync(dir()).sort()).toEqual(Object.keys(READ_ONLY).map((id) => `${id}.md`).sort())
  })

  it('MCP report_task · checkpoint_task도 거절하고, list_tasks · read_task는 읽기 전용이라고 알린다', async () => {
    writeAll()
    const inject = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST', url: u.pathname + u.search, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: inject }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { type: string; text: string }[])[0]!.text
    const project = 'sample-research'
    const list = JSON.parse(textOf(await c.callTool({ name: 'list_tasks', arguments: { project } }))) as { tasks: { id: string; state?: string; readOnly?: { reason: string } }[] }
    for (const [id, f] of Object.entries(READ_ONLY)) {
      const row = list.tasks.find((t) => t.id === id)!
      expect(row.readOnly?.reason, id).toBe(f.reason)
      expect(row.state, id).toBeUndefined()
      const read = JSON.parse(textOf(await c.callTool({ name: 'read_task', arguments: { project, id } }))) as { hash: string; state?: string; readOnly: { errors: { line: number }[] } }
      expect(read.readOnly.errors[0]!.line, id).toBe(f.line)
      expect(read.state, id).toBeUndefined()
      const calls = [
        { name: 'report_task', arguments: { project, id, baseHash: read.hash, kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거' } },
        { name: 'report_task', arguments: { project, id, baseHash: read.hash, kind: 'proposal', endCondition: ['조건'] } },
        { name: 'checkpoint_task', arguments: { project, id, baseHash: read.hash, text: '지금' } },
      ]
      for (const call of calls) {
        const r = await c.callTool(call)
        expect(r.isError, `${id} ${call.name}`).toBe(true)
        expect(textOf(r), `${id} ${call.name}`).toContain('422')
      }
    }
    unchanged()
  })
})

describe('C3: 검사한 뒤 저장하기 전에 파일이 바뀌면 쓰지 않는다', () => {
  const id = '2026-12-18-race'
  /** 이 파일을 n번째로 읽기 직전에 디스크의 내용을 바꾼다. 읽기 1 = readTask, 2 = 만들기 전 검사, 3 = 저장 직전 검사 */
  const swapBeforeRead = (n: number, content: string) => {
    const original = fs.readFileSync
    let reads = 0
    return vi.spyOn(fs, 'readFileSync').mockImplementation(((p: Parameters<typeof original>[0], ...args: unknown[]) => {
      if (String(p) === file(id) && ++reads === n) fs.writeFileSync(file(id), content)
      return Reflect.apply(original, fs, [p, ...args])
    }) as typeof original)
  }
  const refused = (run: () => unknown, status: number) => {
    let error: unknown
    try { run() } catch (e) { error = e }
    expect(error).toBeInstanceOf(WorkbenchError)
    expect((error as WorkbenchError).status).toBe(status)
  }

  it.each([2, 3])('보고(결과): %i번째 읽기 직전에 형식 2로 바뀌면 거절하고 그 파일을 덮지 않는다', (n) => {
    write(id, old())
    const hash = readTask(wb(), id).hash
    const spy = swapBeforeRead(n, FORMAT2)
    try { refused(() => reportTask(wb(), id, { kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거', baseHash: hash }), 422) } finally { spy.mockRestore() }
    expect(fs.readFileSync(file(id), 'utf8')).toBe(FORMAT2)
  })

  it.each([2, 3])('머리말 고치기(체크포인트): %i번째 읽기 직전에 형식 2로 바뀌면 거절한다', (n) => {
    write(id, old())
    const hash = readTask(wb(), id).hash
    const spy = swapBeforeRead(n, FORMAT2)
    try { refused(() => checkpointTask(wb(), id, { text: '지금', baseHash: hash }), 422) } finally { spy.mockRestore() }
    expect(fs.readFileSync(file(id), 'utf8')).toBe(FORMAT2)
  })

  it('다음 일: 새 작업을 만드는 사이에 원래 파일이 형식 2로 바뀌면 원래 파일에 쓰지 않는다', () => {
    write(id, old(RESULT, 'result'))
    const hash = readTask(wb(), id).hash
    refused(() => nextTask(wb(), id, { i: 1, action: 'start', baseHash: hash }, new Date(), () => { fs.writeFileSync(file(id), FORMAT2); return readTask(wb(), id) }), 422)
    expect(fs.readFileSync(file(id), 'utf8')).toBe(FORMAT2)
  })

  it('형식은 그대로인데 내용만 바뀌면 충돌(409)로 거절하고 지금 해시를 알린다', () => {
    write(id, old())
    const t = readTask(wb(), id)
    const changed = old('checkpoint: 에이전트가 그새 적음\n')
    let error: unknown
    try { saveTask(wb(), t, (content) => { fs.writeFileSync(file(id), changed); return content.replace('대조', '다른 일') }) } catch (e) { error = e }
    expect(error).toBeInstanceOf(ConflictError)
    expect((error as ConflictError).currentHash).toBe(readTask(wb(), id).hash)
    expect(fs.readFileSync(file(id), 'utf8')).toBe(changed)
  })
})

describe('C4: 옛 형식 파일의 모르는 선택 칸', () => {
  const id = '2026-12-18-extra'
  const EXTRA = 'x-lab: { run: 7, tags: [a, b] } # 앱이 모르는 칸\nreviewer: 김\n'
  const kept = () => {
    // 값과 주석이 남는다 (YAML 라이브러리가 목록 안 띄어쓰기는 바꿀 수 있다)
    const text = fs.readFileSync(file(id), 'utf8')
    const front = YAML.parse(/^---\n([\s\S]*?)\n---/.exec(text)![1]!) as Record<string, unknown>
    expect(front['x-lab']).toEqual({ run: 7, tags: ['a', 'b'] })
    expect(front.reviewer).toBe('김')
    expect(text).toContain('# 앱이 모르는 칸')
  }
  const post = async (what: string, payload: object) => {
    const hash = (await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task.hash
    const res = await app.inject({ method: 'POST', url: `${R}/tasks/${id}/${what}`, payload: { ...payload, baseHash: hash } })
    expect(res.statusCode, what).toBe(200)
    kept()
  }

  it('쓰기(체크포인트 · 보고 · 답 · 다음 일 · 판정) 뒤에도 그대로 남는다', async () => {
    write(id, old(`end-condition: 같다\n${EXTRA}`))
    expect((await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task.readOnly).toBeUndefined()
    await post('checkpoint', { text: '지금' })
    await post('report', { kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거', ask: ['반영할까요?'], next: [{ task: '한 점 더' }] })
    await post('answer', { n: 1, answer: '예' })
    await post('next', { i: 1, action: 'drop' })
    await post('judge', { verdict: 'approve' })
    expect((await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task.state).toBe('done')
  })

  it('새 내용이 모르는 칸을 그대로 두지 못하면 쓰지 않는다', () => {
    const content = old(EXTRA)
    write(id, content)
    const t = readTask(wb(), id)
    for (const build of [(c: string) => c.replace('reviewer: 김\n', ''), (c: string) => c.replace('run: 7', 'run: 8')]) {
      let error: unknown
      try { saveTask(wb(), t, build) } catch (e) { error = e }
      expect((error as WorkbenchError).status).toBe(409)
      expect(fs.readFileSync(file(id), 'utf8')).toBe(content)
    }
    // 아는 칸만 바꾸면 쓴다
    expect(saveTask(wb(), t, (c) => c.replace('task: 대조', 'task: 다시 대조')).task).toBe('다시 대조')
    kept()
  })
})
