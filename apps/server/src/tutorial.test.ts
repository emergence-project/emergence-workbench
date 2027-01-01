// 시작하기 (12/2 공개 배포 준비 PR C): 저절로 여는 규칙 · ② 폴더(예제 노트) · ③ 질문과 답 · 마침 / 건너뜀 / 다시 보기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { markFirstRun } from './registryConfig.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-tutorial-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const dir = (name: string) => path.join(tmp, name)
/** 답을 바로 주는 가짜 에이전트 (실제 claude를 띄우지 않는다) */
const runner: AgentRunner = async function* (input) {
  yield { type: 'text', text: '삼각형마다 귀퉁이가 셋이라 합이 3F입니다.' }
  yield { type: 'result', ok: true }
  for await (const _ of input.inbox!) yield { type: 'result', ok: true }
}
type App = ReturnType<typeof buildApp>
const view = async (a: App) => (await a.inject({ method: 'GET', url: '/api/tutorial' })).json()
const put = async (a: App, state: string) => (await a.inject({ method: 'PUT', url: '/api/tutorial', payload: { state } })).json()

/** 파일 하나(README)만 있는 폴더. vcs면 .git 폴더도 */
function folder(name: string, vcs = true): string {
  const d = dir(name)
  fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(d, 'README.md'), '# 내 폴더\n')
  if (vcs) fs.mkdirSync(path.join(d, '.git'))
  return d
}
async function register(a: App, p: string): Promise<string> {
  const r = await a.inject({ method: 'POST', url: '/api/researches', payload: { path: p, createWorkbench: true, title: path.basename(p) } })
  expect(r.statusCode).toBe(200)
  return r.json().id
}
/** 폴더의 workbench/ 밖 파일 (시작하기가 건드리면 안 되는 것) */
const outside = (d: string) => fs.readdirSync(d, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('workbench') && !f.startsWith('.git')).sort()

describe('저절로 여는 규칙', () => {
  it('표식 없는 옛 설치는 저절로 열지 않는다 (다시 보기로만)', async () => {
    const a = buildApp({ configDir: dir('old') })
    expect(await view(a)).toEqual({ auto: false, state: 'open' })
    // 다시 보기(open)를 눌러도 저절로 열지는 않는다
    expect((await put(a, 'open')).auto).toBe(false)
    await a.close()
  })

  it('새 설치는 마치거나 건너뛸 때까지 저절로 열고, 다시 보기는 진행을 지운다', async () => {
    const d = dir('fresh')
    markFirstRun(d)
    const a = buildApp({ configDir: d })
    expect(await view(a)).toEqual({ auto: true, state: 'open' })
    expect(await put(a, 'skipped')).toEqual({ auto: false, state: 'skipped' })
    expect(fs.readFileSync(path.join(d, 'config.yaml'), 'utf8')).toMatch(/tutorial:\n {2}state: skipped\n {2}at: /)
    // 앱을 다시 켜도 건너뛴 그대로
    await a.close()
    const b = buildApp({ configDir: d })
    expect((await view(b)).auto).toBe(false)
    expect(await put(b, 'open')).toEqual({ auto: true, state: 'open' })
    expect(fs.readFileSync(path.join(d, 'config.yaml'), 'utf8')).not.toMatch(/tutorial:/)
    expect(await put(b, 'done')).toMatchObject({ auto: false, state: 'done' })
    await b.close()
  })

  it('설정 파일의 tutorial 값이 틀린 모양이면 없는 것으로 본다', async () => {
    const d = dir('broken')
    markFirstRun(d)
    fs.appendFileSync(path.join(d, 'config.yaml'), 'tutorial:\n  state: maybe\n')
    const a = buildApp({ configDir: d })
    expect(await view(a)).toEqual({ auto: true, state: 'open' })
    await a.close()
  })
})

describe('② 폴더 고르기', () => {
  it('노트가 없는 폴더(git 아님)는 예제 노트 하나만 만들고 다른 파일은 그대로 둔다', async () => {
    const d = dir('fresh-folder')
    markFirstRun(d)
    const a = buildApp({ configDir: d })
    const p = folder('plain', false)
    const before = outside(p)
    const rid = await register(a, p)
    const v = (await a.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid } })).json()
    expect(v.folder).toEqual({ rid, title: 'plain', notes: 1, example: true })
    expect(v.note.file).toMatch(/^workbench\/notes\/[^/]+\/note\.md$/)
    expect(v.note.target).toMatch(/^note-/)
    expect(fs.readFileSync(path.join(p, v.note.file), 'utf8')).toMatch(/물어볼 문장/)
    expect(outside(p)).toEqual(before)
    // git 저장소로 만들지 않는다
    expect(fs.existsSync(path.join(p, '.git'))).toBe(false)
    // 다시 골라도 예제를 또 만들지 않는다 (노트가 이미 있다)
    const again = (await a.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid } })).json()
    expect(again.folder).toEqual({ rid, title: 'plain', notes: 1, example: false })
    await a.close()
  })

  it('노트가 있는 폴더는 만들지 않고 최근에 고친 Markdown 노트를 고른다', async () => {
    const a = buildApp({ configDir: dir('notes-cfg') })
    const p = folder('with-notes')
    for (const [name, at] of [['old-one', 1_000], ['new-one', 2_000]] as const) {
      const f = path.join(p, 'workbench/notes', name, 'note.md')
      fs.mkdirSync(path.dirname(f), { recursive: true })
      fs.writeFileSync(f, `## ${name}\n`)
      fs.writeFileSync(path.join(path.dirname(f), 'note.yaml'), `name: ${name}\n`)
      fs.utimesSync(f, at, at)
    }
    const rid = await register(a, p)
    const v = (await a.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid } })).json()
    expect(v.folder).toMatchObject({ notes: 2, example: false })
    expect(v.note.file).toBe('workbench/notes/new-one/note.md')
    expect((await a.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid: 'nope' } })).statusCode).toBe(404)
    await a.close()
  })
})

describe('③ 질문 남기기', () => {
  it('시작한 뒤 남긴 @claude 질문을 찾고, 에이전트의 답이 오면 함께 보인다', async () => {
    const a = buildApp({ configDir: dir('ask-cfg'), agentRunner: runner })
    expect((await a.inject({ method: 'POST', url: '/api/tutorial/ask' })).statusCode).toBe(409)
    const rid = await register(a, folder('ask'))
    const { note } = (await a.inject({ method: 'POST', url: '/api/tutorial/folder', payload: { rid } })).json()
    const R = `/api/researches/${rid}/comments/${note.target}`
    // 시작하기 전의 질문 · @ 없는 메모는 세지 않는다
    expect((await view(a)).ask).toBeUndefined()
    await a.inject({ method: 'POST', url: '/api/tutorial/ask' })
    await a.inject({ method: 'POST', url: R, payload: { kind: '메모', title: note.title, source: note.file, text: '그냥 메모' } })
    expect((await view(a)).ask).toBeUndefined()
    const id = (await a.inject({ method: 'POST', url: R, payload: { kind: '메모', title: note.title, source: note.file, text: '@claude 왜 그런가?', quote: '물어볼 문장', line: 3 } })).json().entry.id
    expect((await view(a)).ask).toMatchObject({ target: note.target, id, body: '@claude 왜 그런가?' })
    await vi.waitFor(async () => expect((await view(a)).ask.answer).toMatchObject({ body: expect.stringContaining('3F') }), { timeout: 5000 })
    expect((await put(a, 'done')).state).toBe('done')
    await a.close()
  })
})

it.each(['codex', 'gemini', 'x-Antigravity'])('a new project main conversation inherits %s after sign-in', async agent => {
  const configDir = dir('new-' + agent)
  markFirstRun(configDir)
  const app = buildApp({ configDir, agentRunner: runner })
  try {
    const saved = await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { agent } })
    expect(saved.json().agent).toBe(agent)
    const rid = await register(app, folder('sample-' + agent, false))
    const result = await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid } })
    expect(result.json().chat).toMatchObject({ agent, unopened: true })
  } finally { await app.close() }
})

it('continues the same Central after the tour and hands only approved context to a distinct main', async () => {
  const prompts: string[] = []
  const app = buildApp({ configDir: dir('tour'), agentRunner: async function* (input) {
    prompts.push(input.prompt)
    yield { type: 'text', text: '[공부](#/library/study)' }
    yield { type: 'result', ok: true }
  } })
  try {
    const headers = { 'x-rw-screen': '1' }
    const tour = { current: 'home', hasProject: false, available: false, practiced: false }
    const payload = { text: 'private-example', tour }
    const url = '/api/agent-central/messages'
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(403)
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers, payload: { agent: 'codex' } })
    const result = await app.inject({ method: 'POST', url, headers, payload })
    const first = result.json().chat
    expect(first).toMatchObject({ rid: '_central', agent: 'codex' })
    await vi.waitFor(() => expect(prompts[0]).toContain('THIS TURN ONLY'))
    expect((await view(app)).folder).toBeUndefined()
    expect((await app.inject({ method: 'POST', url, headers, payload: { text: 'stale', tour: { ...tour, id: 'stale' } } })).statusCode).toBe(409)
    await put(app, 'done')
    const next = (await app.inject({ method: 'POST', url: '/api/agent-chats/' + first.id + '/messages', headers, payload: { text: 'continue' } })).json().chat
    expect(next.id).toBe(first.id)
    expect(next.items.filter((i: { kind: string }) => i.kind === 'user')).toHaveLength(2)
    const rid = await register(app, folder('tour-goal', false))
    const main = (await app.inject({ method: 'POST', url: '/api/agent-chats/main', headers, payload: { rid, interview: true, context: 'chosen-goal' } })).json().chat
    expect(main.id).not.toBe(first.id)
    expect(main.agent).toBe('codex')
    expect(JSON.stringify(main.items)).toContain('chosen-goal')
    expect(JSON.stringify(main.items)).not.toContain('private-example')
    await vi.waitFor(() => expect(prompts.some(p => p.includes('chosen-goal') && !p.includes('private-example'))).toBe(true))
  } finally { await app.close() }
})
