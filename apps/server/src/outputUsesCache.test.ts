// 작업물의 쓰임을 세는 길이 같은 파일을 되풀이해 읽지 않는다 (12/23 검토 outputs-1 · outputs-2 · perf-3).
// 목록 · 받은편지함은 노트 목록의 캐시와 작업 폴더의 도장을 쓰고, 보관 · 삭제의 잠금은 늘 새로 읽는다
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateProjects } from './projectReadCache.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const tasks = () => path.join(repo, 'workbench/tasks')
const yaml = () => path.join(repo, 'workbench/research.yaml')
let research = ''
beforeEach(() => {
  research ||= fs.readFileSync(yaml(), 'utf8')
  fs.writeFileSync(yaml(), `${research.trimEnd()}\ntask-format: 2\n`)
  fs.rmSync(tasks(), { recursive: true, force: true }); fs.mkdirSync(tasks(), { recursive: true })
})
afterEach(() => { vi.restoreAllMocks() })

type Row = { id: string; name: string; hash: string; state: string; uses: { kind: string; ref: string; task?: string }[] }
let n = 0
async function hand(name = `cache-${++n}.csv`): Promise<Row> {
  fs.writeFileSync(path.join(repo, name), `a,b\n1,${n}\n`)
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: name, chat: 'chat-cache' } })
  expect(r.statusCode).toBe(200)
  return r.json().output
}
const list = async () => (await app.inject({ method: 'GET', url: `${R}/outputs` })).json().outputs as Row[]
const inbox = async () => (await app.inject({ method: 'GET', url: '/api/outputs/inbox' })).json().waiting.map((w: { output: Row }) => w.output) as Row[]
const usesOf = async (id: string, from: () => Promise<Row[]> = list) => (await from()).find((o) => o.id === id)!.uses
async function task(title: string, outputs: string[]): Promise<string> {
  const r = await app.inject({ method: 'POST', url: `${R}/task-reports`, headers: AGENT, payload: { title, summary: '요약', outputs } })
  expect(r.statusCode).toBe(200)
  return r.json().taskId
}
const taskFile = (id: string) => path.join(tasks(), `${id}.md`)
const noteFile = (name: string) => path.join(repo, 'workbench/notes', name, 'note.md')
function note(name: string, body: string) {
  fs.mkdirSync(path.dirname(noteFile(name)), { recursive: true })
  fs.writeFileSync(noteFile(name), body)
}
/** 앱에서는 파일 알림이 프로젝트 캐시를 비운다. 시험은 파일을 바로 쓰므로 그 일을 대신 한다 */
const noticed = () => invalidateProjects(app.registry)
/** run 동안 그 파일을 읽은(readFileSync) 횟수 */
async function reads(files: string[], run: () => Promise<unknown>): Promise<number[]> {
  const spy = vi.spyOn(fs, 'readFileSync')
  await run()
  const seen = spy.mock.calls.map((c) => String(c[0]))
  spy.mockRestore()
  return files.map((f) => seen.filter((x) => x === f).length)
}

describe('작업물 쓰임의 캐시', () => {
  it('목록은 노트 본문을 한 번만 읽고, 바뀐 것이 없으면 노트 · 작업 · 실행 기록을 다시 읽지 않는다', async () => {
    const o = await hand()
    note('cache-warm', `# 근거\n\n[표](../../outputs/${o.id}/${o.name})\n`)
    const t = await task('Cache warm', [o.id])
    const runs = path.join(tasks(), `${t}.runs.jsonl`)
    fs.writeFileSync(runs, `${JSON.stringify({ format: 1, id: 'R1', cmd: 'x', result: 'ok', out: [{ output: o.id, version: 1 }] })}\n`)
    const files = [noteFile('cache-warm'), taskFile(t), runs]
    noticed()
    // 처음: 노트 본문은 한 번만 (노트 목록이 읽은 것을 쓰임이 그대로 쓴다)
    expect(await reads(files, list)).toEqual([1, 1, 1])
    expect((await usesOf(o.id)).map((u) => u.kind)).toEqual(['note', 'task'])
    // 다시: 아무것도 읽지 않는다. 받은편지함도 같은 캐시를 쓴다 (쓰임인 것은 기다림이 아니라 받은편지함에 없다: 그 쓰임은 아래 작업 시험이 본다)
    expect(await reads(files, list)).toEqual([0, 0, 0])
    expect(await reads(files, inbox)).toEqual([0, 0, 0])
  })

  it('노트에 작업물 경로를 더하거나 빼면 알림 뒤의 목록이 새 쓰임을 보인다', async () => {
    const o = await hand()
    note('cache-note', '# 아직 없음\n')
    noticed()
    expect(await usesOf(o.id)).toEqual([])
    note('cache-note', `# 근거\n\n[표](../../outputs/${o.id}/${o.name})\n`)
    noticed()
    expect(await usesOf(o.id)).toMatchObject([{ kind: 'note', ref: 'workbench/notes/cache-note/note.md' }])
    note('cache-note', '# 뺐음\n')
    noticed()
    expect(await usesOf(o.id)).toEqual([])
  })

  it('작업 파일이나 실행 기록이 바뀌면 다음 목록이 바로 새 쓰임을 보인다', async () => {
    const o = await hand()
    const t = await task('Cache task', [])
    expect(await usesOf(o.id)).toEqual([])
    // 실행 기록에 덧붙임
    const runs = path.join(tasks(), `${t}.runs.jsonl`)
    fs.writeFileSync(runs, `${JSON.stringify({ format: 1, id: 'R1', cmd: 'x', result: 'ok', out: [{ output: o.id, version: 1 }] })}\n`)
    expect(await usesOf(o.id)).toMatchObject([{ kind: 'task', ref: t, task: 'open' }])
    expect(await usesOf(o.id, inbox)).toMatchObject([{ kind: 'task', ref: t }])
    // 작업 파일을 고침 (닫음)
    fs.writeFileSync(taskFile(t), fs.readFileSync(taskFile(t), 'utf8').replace(/\n---\n/, '\nclosed: { kind: drop, at: 2026-12-23 10:00 }\n---\n'))
    expect(await usesOf(o.id)).toMatchObject([{ kind: 'task', ref: t, task: 'closed' }])
    // 실행 기록을 지움
    fs.rmSync(runs)
    expect(await usesOf(o.id)).toEqual([])
    // 새 작업이 생김
    const t2 = await task('Cache task 2', [o.id])
    expect(await usesOf(o.id)).toMatchObject([{ kind: 'task', ref: t2 }])
  })

  it('보관 · 삭제의 잠금은 캐시가 낡아도 새 쓰임을 본다', async () => {
    const o = await hand()
    await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: o.hash, state: 'checked' } })
    await list()
    // 알림 없이 노트에 근거를 넣는다: 목록의 캐시는 아직 모를 수 있다
    note('cache-lock', `# 근거\n\n[표](../../outputs/${o.id}/${o.name})\n`)
    const hash = (await app.inject({ method: 'GET', url: `${R}/outputs/${o.id}` })).json().output.hash
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: hash, state: 'archived' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'DELETE', url: `${R}/outputs/${o.id}`, payload: { baseHash: hash } })).statusCode).toBe(400)
  })

  it('상태를 바꾸거나 새 판을 건넬 때 쓰임을 한 번만 센다', async () => {
    const o = await hand('cache-once.csv')
    const t = await task('Cache once', [o.id])
    fs.writeFileSync(taskFile(t), fs.readFileSync(taskFile(t), 'utf8').replace(/\n---\n/, '\nclosed: { kind: done, at: 2026-12-23 10:00 }\n---\n'))
    // 끝난 작업만 가리키면 보관한다: 잠금과 돌려주는 줄이 같은 계산을 쓴다
    const patch = (state: string, hash: string) => app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: hash, state } })
    let hash = o.hash
    for (const state of ['checked', 'archived']) {
      let got: Row | undefined
      expect(await reads([taskFile(t)], async () => { const r = await patch(state, hash); expect(r.statusCode).toBe(200); got = r.json().output })).toEqual([1])
      expect(got!.uses).toMatchObject([{ kind: 'task', ref: t, task: 'done' }])
      hash = got!.hash
    }
    // 같은 대화 · 같은 이름의 새 판
    let next: Row | undefined
    expect(await reads([taskFile(t)], async () => { next = await hand('cache-once.csv') })).toEqual([1])
    expect(next).toMatchObject({ id: o.id, uses: [{ kind: 'task', ref: t }] })
  })

  it('시도의 끝에만 적은 작업물도 쓰는 것으로 센다', async () => {
    const o = await hand(), id = await task('Attempt', [])
    expect(await usesOf(o.id)).toEqual([])
    const say = async (payload: object) => { const r = await app.inject({ method: 'POST', url: `${R}/task-attempts`, headers: AGENT, payload }); expect(r.statusCode, r.body).toBe(200) }
    await say({ taskId: id, kind: 'start', requestId: 'a1', title: '재 본다', method: '격자', why: '기준' })
    await say({ taskId: id, kind: 'end', requestId: 'a2', of: 'A1', outcome: 'support', result: '맞는다', outputs: [o.id] })
    expect((await usesOf(o.id)).map((u) => u.ref)).toEqual([id])
  })
})
