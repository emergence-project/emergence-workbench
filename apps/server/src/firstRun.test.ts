// 실험 기능은 새 설치에서 처음에 꺼 두기 (2026-12-02 공개 배포 준비 Q3): 흐름 · 에이전트 제안 · 단체방 · 토론.
// 「새 설치」 = 실사용 서버가 켤 때 설정 파일(config.yaml)도 대화 폴더(agent-chats/)도 없던 컴퓨터 (markFirstRun이 firstRun을 적는다).
// 그 표식이 없는 설정은 옛 설치라 적지 않은 실험을 지금처럼 켜진 것으로 본다(파일은 바꾸지 않는다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { convKindOf, type AgentSettings } from '@rw/core'
import { startOf } from './agentStartTrust.js'
import { buildApp } from './app.js'
import { Registry } from './registry.js'
import { markFirstRun } from './registryConfig.js'
import { installedPlugins } from './plugins/index.js'
import { createMcpServer, instructionsFor } from './mcp.js'
import { centralBrief } from './centralBrief.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-first-run-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const dir = (name: string) => path.join(tmp, name)
const config = (d: string) => fs.readFileSync(path.join(d, 'config.yaml'), 'utf8')
/** MCP 입구에 등록된 도구 이름 (mcpToolKinds.ts와 같은 칸) */
const toolsOf = (o: Parameters<typeof createMcpServer>[0]) => Object.keys(Reflect.get(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...o }), '_registeredTools') as object)

describe('새 설치 판별', () => {
  it('설정 파일도 대화 폴더도 없으면 새 설치: firstRun을 적고 흐름 · 에이전트 제안 · 단체방이 꺼져 있다', () => {
    const d = dir('fresh')
    expect(markFirstRun(d, new Date('2026-12-03T00:00:00Z'))).toBe(true)
    expect(config(d)).toMatch(/^firstRun: 2026-12-03T00:00:00.000Z$/m)
    const r = new Registry(d)
    expect(r.newInstall).toBe(true)
    expect(r.plugins).toEqual({})
    // 다시 켜도 표식은 그대로, 다시 적지 않는다
    expect(markFirstRun(d)).toBe(false)
    r.setUi({ theme: 'dark' })
    expect(new Registry(d).newInstall).toBe(true)
  })

  it('설정 파일이 있으면(plugins: 없음 · 일부만) 옛 설치: 적지 않은 실험은 켜짐, 끈 것은 꺼짐, 파일은 그대로', () => {
    const d = dir('old')
    fs.mkdirSync(d, { recursive: true })
    const before = 'researches: []\nplugins:\n  flow:\n    installed: false\n    at: 2026-11-28T00:00:00.000Z\n'
    fs.writeFileSync(path.join(d, 'config.yaml'), before)
    expect(markFirstRun(d)).toBe(false)
    expect(config(d)).toBe(before)
    const r = new Registry(d)
    expect(r.newInstall).toBe(false)
    expect(Object.fromEntries(Object.entries(r.plugins).map(([id, s]) => [id, s.installed]))).toEqual({ flow: false, proposals: true, 'group-room': true })
    expect(r.pluginsSaved).toEqual({ flow: { installed: false, at: '2026-11-28T00:00:00.000Z' } })
  })

  it('설정 파일이 없어도 대화 폴더가 있으면 옛 설치로 보고 아무것도 쓰지 않는다', () => {
    const d = dir('chats-only')
    fs.mkdirSync(path.join(d, 'agent-chats'), { recursive: true })
    expect(markFirstRun(d)).toBe(false)
    expect(fs.existsSync(path.join(d, 'config.yaml'))).toBe(false)
    expect(new Registry(d).newInstall).toBe(false)
  })
})

// 새 설치는 시스템 언어를 따른다 (2026-12-12 사용자 결정 「시스템 언어 따르기」, 그 전 12/2부터는 English): 새 설치는 언어를 적지 않았으면 system.
// 옛 설치(표식 없음)는 지금 그대로: 프로젝트가 있으면 한국어, 없으면 시스템 따름. 적은 값은 늘 그대로
describe('새 설치의 화면 언어', () => {
  const write = (d: string, text: string) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'config.yaml'), text) }
  const project = (d: string) => { const p = path.join(d, 'proj'); fs.mkdirSync(p, { recursive: true }); return p }

  it('새 설치는 시스템 언어를 따르고(설정 › 화면 › 언어도 시스템), 프로젝트를 더해도 그대로다', async () => {
    const d = dir('lang-fresh')
    markFirstRun(d)
    expect(new Registry(d).ui.language).toBe('system')
    const app = buildApp({ configDir: d })
    expect((await app.inject({ method: 'GET', url: '/api/settings' })).json().ui.language).toBe('system')
    await app.close()
    write(d, `${config(d)}researches:\n  - id: p\n    path: ${project(d)}\n`)
    expect(new Registry(d).ui.language).toBe('system')
  })

  it('새 설치에서 고른 언어(한국어 · 시스템 따름)는 그대로 따른다', () => {
    const d = dir('lang-fresh-chosen')
    markFirstRun(d)
    const r = new Registry(d)
    expect(r.setUi({ language: 'ko' }).language).toBe('ko')
    expect(new Registry(d).ui.language).toBe('ko')
    r.setUi({ language: 'system' })
    expect(new Registry(d).ui.language).toBe('system')
  })

  it('옛 설치는 지금 그대로: 언어를 적지 않았으면 프로젝트가 없을 때 시스템 따름, 있을 때 한국어. 파일은 바꾸지 않는다', () => {
    const none = dir('lang-old-empty')
    write(none, 'researches: []\n')
    expect(markFirstRun(none)).toBe(false)
    expect(new Registry(none).ui.language).toBe('system')
    expect(config(none)).toBe('researches: []\n')

    const used = dir('lang-old-used')
    const before = `researches:\n  - id: p\n    path: ${project(used)}\n`
    write(used, before)
    expect(new Registry(used).ui.language).toBe('ko')
    expect(config(used)).toBe(before)

    const chosen = dir('lang-old-en')
    write(chosen, 'ui:\n  language: en\n')
    expect(new Registry(chosen).ui.language).toBe('en')
  })
})

describe('새 설치에서 꺼진 실험은 흔적이 없다', () => {
  it('설정 › 기능 · 흐름 API · 중앙 방 · 토론 API · MCP 도구와 안내에서 빠지고, 켜면 돌아온다', async () => {
    const d = dir('fresh-app')
    markFirstRun(d)
    const app = buildApp({ configDir: d })
    const list = (await app.inject({ method: 'GET', url: '/api/plugins' })).json()
    expect(list.plugins.map((p: { id: string; installed: boolean; at?: string }) => [p.id, p.installed, p.at])).toEqual([['flow', false, undefined], ['proposals', false, undefined], ['verification', false, undefined], ['dictation', false, undefined], ['app-view', false, undefined]])
    expect((await app.inject({ method: 'GET', url: '/api/researches/nope/problems' })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: '/api/agent-room' })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: '/api/agent-debate', payload: { q: '맞나?' } })).statusCode).toBe(404)
    const central = (await app.inject({ method: 'GET', url: '/api/agent-central' })).json()
    expect(central.room).toBeUndefined()
    // 에이전트 안내: 흐름 · 제안 안내가 없고, 중앙에 방 도구 · feedback_report 언급이 없다
    expect(installedPlugins()).toEqual([])
    expect(instructionsFor(installedPlugins(), { chat: true })).not.toMatch(/problem_brief|feedback_report/)
    const tools = toolsOf({ central: true })
    expect(tools).toContain('chat_open')
    expect(tools.filter((x) => /^room_|^debate_|^problem|^feedback_report/.test(x))).toEqual([])
    // 12/2 (#976): 중앙의 feedback_report · feedback_report_results와 중앙 안내의 「되풀이되는 불편」 절도 제안이 꺼지면 없다
    expect(toolsOf({ appChat: 'c1', chat: 'c1' }).filter((x) => /^feedback_report/.test(x))).toEqual([])
    const add = Reflect.get(Reflect.get(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', central: true }), '_registeredTools') as object, 'feedback_add') as { description?: string }
    expect(add.description).not.toMatch(/feedback_report/)
    expect(centralBrief(false, false)).not.toMatch(/room_ask|debate_open|\/토론|feedback_report/)

    // 설정 › 기능에서 흐름을 켜면 그 줄만 파일에 적힌다
    expect((await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })).json().plugins[0]).toMatchObject({ id: 'flow', installed: true })
    expect(config(d)).toMatch(/plugins:\n {2}flow:\n {4}installed: true/)
    expect(config(d)).not.toMatch(/proposals|group-room/)
    expect(toolsOf({ central: true })).toContain('problem_brief')
    await app.close()
  })

  it('옛 설치는 지금처럼 모두 켜져 있고, 하나를 꺼도 다른 줄은 파일에 쓰지 않는다 (설정 › 기능은 「기본으로 켜짐」 그대로)', async () => {
    const d = dir('old-app')
    const app = buildApp({ configDir: d })
    const list = (await app.inject({ method: 'GET', url: '/api/plugins' })).json()
    expect(list.plugins.map((p: { id: string; installed: boolean; at?: string }) => [p.id, p.installed, p.at])).toEqual([['flow', true, undefined], ['proposals', true, undefined], ['verification', false, undefined], ['dictation', false, undefined], ['app-view', false, undefined]])
    expect((await app.inject({ method: 'GET', url: '/api/agent-central' })).json().room?.host).toBe('claude-code')
    expect((await app.inject({ method: 'GET', url: '/api/agent-room' })).statusCode).toBe(200)
    expect(toolsOf({ central: true })).toEqual(expect.arrayContaining(['room_ask', 'debate_open', 'problem_brief']))
    expect(toolsOf({ chat: 'c1' })).toContain('feedback_report')
    expect(toolsOf({ central: true })).toEqual(expect.arrayContaining(['feedback_report', 'feedback_report_results']))
    expect(centralBrief(false)).toMatch(/room_ask/)
    expect(centralBrief(false)).toMatch(/feedback_report_results/)
    await app.inject({ method: 'PUT', url: '/api/plugins/proposals', headers: { 'x-rw-screen': '1' }, payload: { installed: false } })
    expect(config(d)).toMatch(/plugins:\n {2}proposals:\n {4}installed: false/)
    expect(config(d)).not.toMatch(/flow:|group-room/)
    expect((await app.inject({ method: 'GET', url: '/api/plugins' })).json().plugins[0]).toMatchObject({ id: 'flow', installed: true })
    await app.close()
  })
})

// 새 설치의 Claude 시작 권한 (2026-12-26 사용자 결정): 격리되어 도는 대화는 「자동」, 아니면 「묻기」.
// 그 전 새 설치(12/13 ~ 12/25, start 표식 없음)와 옛 설치(firstRun 없음), 저장한 값은 그대로
describe('새 설치의 시작 권한', () => {
  const start = (a: AgentSettings, rid: string, isolated: boolean, agent: 'claude-code' | 'codex' = 'claude-code') =>
    startOf({ rid, text: 'x', agent }, convKindOf({ rid }), a, undefined, () => isolated).mode
  it('새 설치는 격리되어 도는 대화가 자동, 아니면 묻기, Codex · Gemini는 그대로 묻기', () => {
    const d = dir('agents-new')
    expect(markFirstRun(d)).toBe(true)
    const a = new Registry(d).agents
    expect(a).toMatchObject({ start: 'isolation', per: { 'claude-code': { trust: 'ask' }, codex: { trust: 'ask' }, gemini: { trust: 'ask' } }, kinds: { base: { trust: 'ask' }, screen: { trust: 'read' } } })
    expect([start(a, 'p', true), start(a, 'p', false), start(a, '_app', true), start(a, '_app', false)]).toEqual(['auto', 'ask', 'auto', 'ask'])
    expect(start(a, 'p', true, 'codex')).toBe('ask')
    // 직접 고른 것은 고른 대로
    expect(startOf({ rid: 'p', text: 'x', mode: 'plan' }, 'project', a, undefined, () => true)).toMatchObject({ mode: 'plan', modeBy: 'pick' })
  })
  it('새 설치에서 다른 설정을 저장해도 표식이 남고, 시작 권한을 저장하면 그 값대로다', () => {
    const d = dir('agents-new-saved')
    markFirstRun(d)
    new Registry(d).setAgents({ kinds: { base: { model: 'sonnet' } } })
    const a = new Registry(d).agents
    expect(start(a, 'p', true)).toBe('auto')
    new Registry(d).setAgents({ kinds: { base: { trust: 'ask' } } })
    const b = new Registry(d).agents
    expect(b.start).toBeUndefined()
    expect(start(b, 'p', true)).toBe('ask')
  })
  it('12/13 ~ 12/25에 처음 켠 설치는 격리와 상관없이 그대로다: 여는 대화는 묻기, 앱이 여는 대화는 자동', () => {
    const d = dir('agents-fresh')
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'config.yaml'), 'firstRun: 2026-12-20T00:00:00.000Z\n')
    const a = new Registry(d).agents
    expect(a.start).toBeUndefined()
    expect([start(a, 'p', true), start(a, '_app', false)]).toEqual(['ask', 'auto'])
    expect(a.per['claude-code'].trust).toBe('ask')
    expect(a.kinds).toMatchObject({ base: { trust: 'ask' }, project: {}, record: {}, sub: { trust: 'auto' }, app: { trust: 'auto' }, feedback: { trust: 'auto' }, screen: { trust: 'read' } })
    expect([a.per.codex.trust, a.per.gemini.trust]).toEqual(['ask', 'ask'])
  })
  it('새 설치라도 저장한 Claude 시작 권한은 그대로 읽는다 (허락 카드에서 자동으로 바꾼 뒤)', () => {
    const d = dir('agents-saved')
    markFirstRun(d)
    new Registry(d).setAgents({ per: { 'claude-code': { trust: 'auto' } }, kinds: { base: { trust: 'auto' } } })
    const a = new Registry(d).agents
    expect(a.per['claude-code'].trust).toBe('auto')
    expect(a.kinds.base.trust).toBe('auto')
  })
  it('옛 설치(표식 없음)는 그 전 처음 값 「자동」 그대로 (업데이트로 묻기로 바뀌지 않는다)', () => {
    const d = dir('agents-old')
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'config.yaml'), 'researches: []\n')
    const a = new Registry(d).agents
    expect(a.per['claude-code'].trust).toBe('auto')
    expect(a.kinds.base.trust).toBe('auto')
  })
})
