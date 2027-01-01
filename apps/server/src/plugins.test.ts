import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { installedPlugins, isPluginOn, SERVER_PLUGINS, type ServerPlugin } from './plugins/index.js'
import { instructionsFor } from './mcp.js'
import { fixture } from './testkit.js'

// 설정 › 기능 (11/27 사용자 결정 "실험 기능을 플러그인으로, 컴퓨터마다"): 설치 상태는 이 컴퓨터의 config.yaml plugins:에만
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-plugins-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const text = { ko: '가', en: 'a' }
const plugins: ServerPlugin[] = [
  { manifest: { id: 'group-room', name: text, summary: text, version: '0.1.0', stage: 'experiment', rule: 'group-room', installedByDefault: true } },
  { manifest: { id: 'debate', name: text, summary: text, version: '0.1.0', stage: 'experiment', installedByDefault: true, requires: ['group-room'], keeps: ['workbench/problems/'] } },
]

describe('내장 플러그인 API', () => {
  it('옛 설치(새 설치 표식 없음)에서 흐름은 켜져 있고, 제거하면 그 API가 다시 시작 없이 막히며 MCP 안내 · 도구에서도 빠진다', async () => {
    expect(SERVER_PLUGINS.map((p) => p.manifest.id)).toEqual(['flow', 'proposals', 'verification', 'dictation', 'app-view'])
    const app = buildApp({ configDir: path.join(tmp, 'flow') })
    const list = (await app.inject({ method: 'GET', url: '/api/plugins' })).json()
    expect(list.plugins).toMatchObject([{ id: 'flow', installed: true, stage: 'experiment', rule: 'flow', keeps: ['workbench/problems/'] }, { id: 'proposals', installed: true, stage: 'experiment', rule: 'agent-proposals' }, { id: 'verification', installed: false, stage: 'experiment' }, { id: 'dictation', installed: false, stage: 'experiment' }, { id: 'app-view', installed: false, stage: 'experiment' }])
    const problems = () => app.inject({ method: 'GET', url: '/api/researches/nope/problems' })
    expect((await problems()).json().error).toMatch(/등록되지 않은 프로젝트|not registered/)
    expect(instructionsFor(installedPlugins())).toMatch(/problem_brief/)
    await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { 'x-rw-screen': '1' }, payload: { installed: false } })
    const off = await problems()
    expect(off.statusCode).toBe(404)
    expect(off.json().error).toMatch(/제거|removed/)
    expect(installedPlugins().map((p) => p.manifest.id)).toEqual(['proposals'])
    expect(instructionsFor(installedPlugins())).not.toMatch(/problem_brief/)
    await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
    expect((await problems()).json().error).toMatch(/등록되지 않은 프로젝트|not registered/)
    await app.close()
  })

  it('제거 · 설치하면 agent-status 프로젝트의 STATUS.md 흐름 절도 바로 맞춘다 (파일이 바뀔 때까지 기다리지 않고)', async () => {
    const repo = path.join(tmp, 'status-repo')
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    // 흐름은 예제 모드의 덧붙임(sandbox-extra)에만 있다
    fs.cpSync(path.join(fixture, '../sandbox-extra/workbench/problems'), path.join(repo, 'workbench/problems'), { recursive: true })
    fs.appendFileSync(path.join(repo, 'workbench/research.yaml'), '\nagent-status: true\n')
    const app = buildApp({ configDir: path.join(tmp, 'status') })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
    const file = path.join(repo, 'workbench/STATUS.md')
    const flow = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').includes('## 흐름')
    const until = async (want: boolean) => { for (let i = 0; i < 50 && flow() !== want; i++) await new Promise((r) => setTimeout(r, 40)); return flow() }
    await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { 'x-rw-screen': '1' }, payload: { installed: false } })
    expect(await until(false)).toBe(false)
    await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
    expect(await until(true)).toBe(true)
    await app.close()
  })

  it('상세 화면이 쓰는 것: 이름표의 선언과, 등록에서 읽은 에이전트 도구(이름 · 읽기만 하는지)를 함께 준다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'detail') })
    const flow = (await app.inject({ method: 'GET', url: '/api/plugins' })).json().plugins.find((p: { id: string }) => p.id === 'flow')
    expect(flow).toMatchObject({ version: '0.1.0', keeps: ['workbench/problems/'], settings: [], about: { part: 'project', anchor: 'flow' } })
    expect(flow.places.map((p: { where: string }) => p.where)).toEqual(['sidebar-row'])
    // 흐름은 읽기만 한다 (명세 113)
    expect(flow.writes).toEqual([])
    const tools = new Map<string, boolean>(flow.tools.map((x: { name: string; readOnly: boolean }) => [x.name, x.readOnly]))
    // 도구 목록은 이름표에 적지 않고 플러그인의 등록에서 읽는다: 읽기 도구와 고치는 도구가 표시대로 갈린다
    expect(tools.get('problems')).toBe(true)
    expect(tools.get('problem_brief')).toBe(true)
    expect(tools.has('attempt_report')).toBe(false)
    expect(tools.size).toBe(4)
    await app.close()
  })

  it('제거 · 설치를 저장하고 다시 켜도 남으며, 쓰는 것이 있으면 막는다', async () => {
    const dir = path.join(tmp, 'a')
    let app = buildApp({ configDir: dir, plugins })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/plugins' })).json()
    const put = (id: string, installed: unknown) => app.inject({ method: 'PUT', url: `/api/plugins/${id}`, headers: { 'x-rw-screen': '1' }, payload: { installed } })
    expect((await get()).plugins.map((p: { id: string; installed: boolean; requiredBy: string[] }) => [p.id, p.installed, p.requiredBy])).toEqual([['group-room', true, ['debate']], ['debate', true, []]])
    expect((await put('group-room', false)).statusCode).toBe(409)
    expect((await put('nope', false)).statusCode).toBe(404)
    expect((await put('debate', 'no')).statusCode).toBe(400)
    const off = (await put('debate', false)).json()
    expect(off.plugins[1]).toMatchObject({ id: 'debate', installed: false, keeps: ['workbench/problems/'] })
    expect(off.plugins[1].at).toMatch(/^\d{4}-/)
    expect(fs.readFileSync(path.join(dir, 'config.yaml'), 'utf8')).toMatch(/plugins:\n {2}debate:\n {4}installed: false/)
    await app.close()

    app = buildApp({ configDir: dir, plugins })
    expect((await get()).plugins[1].installed).toBe(false)
    expect((await put('group-room', false)).statusCode).toBe(200)
    const on = (await put('debate', true)).json()
    expect(on.plugins.map((p: { installed: boolean }) => p.installed)).toEqual([true, true])
    await app.close()
  })

  it('isPluginOn: 모르는 id는 꺼짐', () => {
    expect(isPluginOn(plugins, {}, 'debate')).toBe(true)
    expect(isPluginOn(plugins, { debate: { installed: false, at: '2026-11-27T00:00:00Z' } }, 'debate')).toBe(false)
    expect(isPluginOn(plugins, {}, 'nope')).toBe(false)
  })
})

it('받아쓰기는 로컬 화면에서만 준비하고 꺼졌을 때 인식을 거부한다', async () => {
  const app = buildApp({ configDir: path.join(tmp, 'dictation') })
  const headers = { host: '127.0.0.1:5174', origin: 'http://127.0.0.1:5174', 'x-rw-screen': '1' }
  const setup = { method: 'GET' as const, url: '/api/dictation/setup', headers, remoteAddress: '127.0.0.1' }
  const audio = { ...setup, method: 'POST' as const, url: '/api/dictation/transcribe',
    headers: { ...headers, 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(16) }
  try {
    expect((await app.inject(setup)).json()).toMatchObject({ ready: false })
    expect((await app.inject({ ...setup, headers: { ...headers, 'x-forwarded-for': '192.0.2.2' } })).statusCode).toBe(403)
    expect((await app.inject(audio)).statusCode).toBe(404)
    await app.inject({ method: 'PUT', url: '/api/plugins/dictation', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
    expect((await app.inject({ ...audio, headers: { ...audio.headers, origin: 'https://example.org' } })).statusCode).toBe(403)
    expect((await app.inject(audio)).statusCode).toBe(409)
  } finally { await app.close() }
})
