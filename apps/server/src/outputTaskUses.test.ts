// 명세 114 C8: 작업의 outputs와 실행 기록의 out은 쓰임 목록에 보이지만 「기다림」을 지우지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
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

let n = 0
async function hand(): Promise<string> {
  const name = `made-${++n}.csv`
  fs.writeFileSync(path.join(repo, name), 'a,b\n1,2\n')
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: name, chat: 'chat-x' } })
  expect(r.statusCode).toBe(200)
  return r.json().output.id
}
const one = async (id: string) => (await app.inject({ method: 'GET', url: `${R}/outputs/${id}` })).json().output as { name: string; hash: string; state: string; uses: { kind: string; ref: string; task?: string; label: string }[] }
const archive = async (id: string) => (await app.inject({ method: 'PATCH', url: `${R}/outputs/${id}`, payload: { baseHash: (await one(id)).hash, state: 'archived' } })).statusCode
const remove = async (id: string) => (await app.inject({ method: 'DELETE', url: `${R}/outputs/${id}`, payload: { baseHash: (await one(id)).hash } })).statusCode
async function task(title: string, outputs: string[]): Promise<string> {
  const r = await app.inject({ method: 'POST', url: `${R}/task-reports`, headers: AGENT, payload: { title, summary: '요약', outputs } })
  expect(r.statusCode).toBe(200)
  return r.json().taskId
}
const file = (id: string) => path.join(tasks(), `${id}.md`)
const front = (id: string, line: string) => fs.writeFileSync(file(id), fs.readFileSync(file(id), 'utf8').replace(/\n---\n/, `\n${line}\n---\n`))

describe('새 판 알림: 노트가 쓰는 작업물에 새 판이 오면', () => {
  const noteDir = (x: string) => path.join(repo, 'workbench/notes', x)
  const note = (x: string, text: string) => { fs.mkdirSync(noteDir(x), { recursive: true }); fs.writeFileSync(path.join(noteDir(x), 'note.md'), `# ${x}\n\n${text}\n`) }
  const again = async (name: string, body: string) => {
    fs.writeFileSync(path.join(repo, name), body)
    expect((await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: name, chat: 'chat-x' } })).statusCode).toBe(200)
  }
  const check = async (id: string, state = 'checked') => (await app.inject({ method: 'PATCH', url: `${R}/outputs/${id}`, payload: { baseHash: (await one(id)).hash, state } })).json().output as { state: string; changedNotes?: string[] }
  const changed = async (id: string) => { const o = await one(id) as { state: string; changedNotes?: string[] }; return [o.state, o.changedNotes] }

  it('기다림으로 돌아가 바뀐 노트를 알리고, 확인하면 쓰임이 된다. 보관 · 삭제는 계속 막는다', async () => {
    const id = await hand(), name = (await one(id)).name, link = `![표](../../outputs/${id}/${name})`
    note('nv-a', link)
    expect(await changed(id)).toEqual(['used', undefined])
    await again(name, 'a,b\n3,4\n')
    expect(await changed(id)).toEqual(['waiting', ['workbench/notes/nv-a/note.md']])
    expect(await archive(id)).toBe(400)
    expect(await remove(id)).toBe(400)
    // 새 판이 온 뒤에 넣은 노트는 바뀐 것이 아니다. 보지 않은 채 판이 하나 더 오면 그 노트도 바뀐다
    note('nv-b', link)
    expect((await changed(id))[1]).toEqual(['workbench/notes/nv-a/note.md'])
    await again(name, 'a,b\n5,6\n')
    expect((await changed(id))[1]).toEqual(['workbench/notes/nv-a/note.md', 'workbench/notes/nv-b/note.md'])
    // 노트에서 빼면 세지 않는다
    fs.rmSync(noteDir('nv-a'), { recursive: true })
    expect((await changed(id))[1]).toEqual(['workbench/notes/nv-b/note.md'])
    const seen = await check(id)
    expect([seen.state, seen.changedNotes]).toEqual(['used', undefined])
    // 「되돌리기」는 알림까지 되돌린다
    expect((await check(id, 'waiting')).changedNotes).toEqual(['workbench/notes/nv-b/note.md'])
    // 확인한 뒤에 온 판은 그때의 노트만 센다
    await check(id)
    fs.rmSync(noteDir('nv-b'), { recursive: true })
    await again(name, 'a,b\n7,8\n')
    note('nv-b', link)
    expect(await changed(id)).toEqual(['used', undefined])
    fs.rmSync(noteDir('nv-b'), { recursive: true })
  })

  it('노트가 쓰지 않으면 알리지 않는다', async () => {
    const id = await hand(), name = (await one(id)).name
    await again(name, 'a,b\n9,9\n')
    expect(await changed(id)).toEqual(['waiting', undefined])
  })
})

describe('작업이 가리키는 작업물', () => {
  it('쓰임 목록에 작업이 보이고 상태는 기다림 그대로다. 진행 중이면 보관 · 삭제를 거절한다', async () => {
    const id = await hand()
    const t = await task('Count swaps', [`workbench/outputs/${id}/${(await one(id)).name}`])
    const o = await one(id)
    expect(o.state).toBe('waiting')
    expect(o.uses).toEqual([{ kind: 'task', label: '작업 「Count swaps」', ref: t, task: 'open' }])
    expect(await archive(id)).toBe(400)
    expect(await remove(id)).toBe(400)
  })

  it('버린 작업만 가리키면 보관 · 삭제하고, 「이대로 끝냄」이면 보관만 한다', async () => {
    const id = await hand()
    const t = await task('Dropped one', [id])
    front(t, 'closed: { kind: done, at: 2026-12-23 10:00 }')
    expect((await one(id)).uses).toMatchObject([{ ref: t, task: 'done' }])
    expect(await archive(id)).toBe(200)
    expect(await remove(id)).toBe(400)
    fs.writeFileSync(file(t), fs.readFileSync(file(t), 'utf8').replace('kind: done', 'kind: drop'))
    expect((await one(id)).uses).toMatchObject([{ ref: t, task: 'closed' }])
    expect(await remove(id)).toBe(200)
  })

  it('실행 기록의 out도 센다. 한 작업은 한 번만, 최근에 고친 작업이 먼저', async () => {
    const id = await hand()
    const old = await task('Older', [id]), recent = await task('Newer', [])
    const line = (v: object) => JSON.stringify({ format: 1, id: 'R1', cmd: 'x', result: 'ok', ...v })
    fs.writeFileSync(path.join(tasks(), `${recent}.runs.jsonl`), [line({ out: [{ output: id, version: 1 }] }), '깨진 줄 "out"', line({ out: [{ path: `workbench/outputs/${id}/x.csv` }] })].join('\n'))
    fs.utimesSync(file(old), new Date('2026-12-01'), new Date('2026-12-01'))
    expect((await one(id)).uses.map((u) => u.ref)).toEqual([recent, old])
  })

  it('노트의 근거가 함께 있으면 쓰임이다. 노트에 파일 이름만 있으면 세지 않는다', async () => {
    const id = await hand(), name = (await one(id)).name
    await task('With a note', [id])
    const dir = path.join(repo, 'workbench/notes/task-use'); fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'note.md'), `# 이름만\n\n${name}을 보았다.\n`)
    expect(await one(id)).toMatchObject({ state: 'waiting', uses: [{ kind: 'task' }] })
    fs.writeFileSync(path.join(dir, 'note.md'), `# 근거\n\n[표](../../outputs/${id}/${name})\n`)
    expect(await one(id)).toMatchObject({ state: 'used', uses: [{ kind: 'note' }, { kind: 'task' }] })
    fs.rmSync(dir, { recursive: true })
  })
})
