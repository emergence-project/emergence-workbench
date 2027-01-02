// 계정 › 시작 준비: 커밋 이름 · 이메일, 개인 저장소 주소, 에이전트 연결, TeX
import { execFileSync } from 'node:child_process'
import { gitIdentityEnv, setAppIdentity } from './git.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { fixture } from './testkit.js'
import { useGithubFetch } from './personalRepo.js'
import { agentInstalled, installState, onPath } from './routes/setup.js'
import { agentRegistered, agentSeen, noteAgentCall } from './agentSeen.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-setup-'))
const gitConfig = path.join(tmp, 'gitconfig')
const before = { global: process.env.GIT_CONFIG_GLOBAL, remote: process.env.RW_PERSONAL_REMOTE, backup: process.env.RW_BACKUP_REMOTE, home: process.env.HOME }
let app: ReturnType<typeof buildApp>
beforeAll(() => {
  // 이 컴퓨터의 git 설정 대신 임시 파일
  process.env.GIT_CONFIG_GLOBAL = gitConfig
  // 이 컴퓨터의 홈(에이전트 설정 파일) 대신 빈 임시 홈: 개발자의 컴퓨터에서도 「처음」 상태로 본다 (안정성 검토 #29)
  fs.mkdirSync(path.join(tmp, 'home'))
  process.env.HOME = path.join(tmp, 'home')
  delete process.env.RW_PERSONAL_REMOTE
  delete process.env.RW_BACKUP_REMOTE
  fs.writeFileSync(gitConfig, '')
  useGithubFetch(async (url) => new Response(JSON.stringify({ private: !url.endsWith('/open') }), { status: url.endsWith('/hidden') ? 404 : 200 }))
  app = buildApp({ configDir: path.join(tmp, 'config') })
})
afterAll(async () => {
  await app.close()
  for (const [k, v] of [['GIT_CONFIG_GLOBAL', before.global], ['RW_PERSONAL_REMOTE', before.remote], ['RW_BACKUP_REMOTE', before.backup], ['HOME', before.home]] as const) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe('시작 준비', () => {
  it('처음에는 커밋 이름 · 개인 저장소 · 에이전트가 비어 있다', async () => {
    const v = (await app.inject({ method: 'GET', url: '/api/setup' })).json()
    expect(v).toMatchObject({ git: { name: '', email: '' }, projects: 0, personal: { remote: null, active: false } })
    expect(v.agents.map((a: { key: string; registered: boolean; at: string | null }) => [a.key, a.registered, a.at])).toEqual([['claude-desktop', false, null], ['claude-code', false, null], ['codex', false, null], ['antigravity', false, null], ['grok', false, null]])
    expect(v.agents[1].command).toMatch(/^claude mcp add --scope user emergence-workbench -- node .*scripts\/mcp\.mjs$/)
    // Codex가 깔린 컴퓨터에서는 찾은 경로를 따옴표로 감싸 적는다 (깔려 있지 않으면 codex)
    expect(v.agents[2].command).toMatch(/^(codex|"[^"]*codex[^"]*") mcp add emergence-workbench -- node .*scripts\/mcp\.mjs$/)
  })
  it('커밋 이름이 비어 있으면 이 컴퓨터의 GitHub 로그인으로 채울 값을 보인다', async () => {
    const io = { run: async (cmd: string) => { if (cmd !== 'gh') throw new Error('none'); return JSON.stringify({ login: 'kim', id: 42, name: 'Kim Researcher' }) }, getJson: async () => { throw new Error('none') }, exists: () => false }
    const a = buildApp({ configDir: path.join(tmp, 'config-gh'), repoIO: io })
    try {
      const v = (await a.inject({ method: 'GET', url: '/api/setup' })).json()
      expect(v.gitFromGitHub).toEqual({ name: 'Kim Researcher', email: '42+kim@users.noreply.github.com' })
    } finally { await a.close() }
  })
  it('커밋 이름 · 이메일은 앱 설정에 두고 이 앱의 git에만 쓴다 (git 전역 설정은 그대로, 11/19 피드백 22:11)', async () => {
    const bad = await app.inject({ method: 'PUT', url: '/api/setup/git', payload: { name: 'Kim', email: 'no-at' } })
    expect(bad.statusCode).toBe(400)
    const before = fs.existsSync(gitConfig) ? fs.readFileSync(gitConfig, 'utf8') : ''
    const v = (await app.inject({ method: 'PUT', url: '/api/setup/git', payload: { name: '  Kim  Researcher ', email: 'kim@example.com' } })).json()
    expect(v.git).toEqual({ name: 'Kim Researcher', email: 'kim@example.com' })
    expect(v.gitAuto).toBeUndefined()
    expect(fs.existsSync(gitConfig) ? fs.readFileSync(gitConfig, 'utf8') : '').toBe(before)
    expect(fs.readFileSync(path.join(tmp, 'config/config.yaml'), 'utf8')).toContain('email: kim@example.com')
    expect(gitIdentityEnv()).toMatchObject({ GIT_AUTHOR_NAME: 'Kim Researcher', GIT_COMMITTER_EMAIL: 'kim@example.com' })
    setAppIdentity(null)
  })
  it('개인 저장소는 비공개 GitHub 주소만 받고 설정에 저장한다', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/setup/personal', payload: { remote: 'not a url' } })).statusCode).toBe(400)
    const open = await app.inject({ method: 'PUT', url: '/api/setup/personal', payload: { remote: 'https://github.com/kim/open' } })
    expect(open.statusCode).toBe(400)
    expect(open.json().error).toMatch(/공개|public/)
    const v = (await app.inject({ method: 'PUT', url: '/api/setup/personal', payload: { remote: 'git@github.com:kim/hidden.git' } })).json()
    expect(v.personal).toEqual({ remote: 'git@github.com:kim/hidden.git', active: false })
    expect(fs.readFileSync(path.join(tmp, 'config/config.yaml'), 'utf8')).toContain('personalRepo: git@github.com:kim/hidden.git')
    const cleared = (await app.inject({ method: 'PUT', url: '/api/setup/personal', payload: { remote: '' } })).json()
    expect(cleared.personal.remote).toBeNull()
  })
  it('MCP 입구가 부르면 그 에이전트 줄에 부른 때가 보인다 (에이전트마다 따로)', async () => {
    await app.inject({ method: 'GET', url: '/api/researches', headers: { 'x-rw-agent': 'codex' } })
    await app.inject({ method: 'GET', url: '/api/researches', headers: { 'x-rw-agent': 'claude-code' } })
    const v = (await app.inject({ method: 'GET', url: '/api/setup' })).json()
    const called = (v: { agents: { key: string; at: string | null }[] }) => v.agents.filter((a) => a.at).map((a) => a.key)
    expect(called(v)).toEqual(['claude-code', 'codex'])
    // 앱 밖 입구는 밝힌 이름을 따로 보낸다: Claude 앱 · Antigravity · Grok도 제 줄에 (명세 195 C10)
    for (const name of ['claude-ai', 'antigravity-client', 'grok-cli']) await app.inject({ method: 'GET', url: '/api/researches', headers: { 'x-rw-agent': 'x', 'x-rw-outside': name } })
    expect(called((await app.inject({ method: 'GET', url: '/api/setup' })).json())).toEqual(['claude-desktop', 'claude-code', 'codex', 'antigravity', 'grok'])
  })
  it.skipIf(process.platform === 'win32')('「연결」: Claude 앱 설정 파일에 이 앱의 입구를 적는다 (앱을 켠 적 없으면 알린다)', async () => {
    const env = { home: process.env.HOME, xdg: process.env.XDG_CONFIG_HOME }
    const home = path.join(tmp, 'home')
    process.env.HOME = home
    process.env.XDG_CONFIG_HOME = path.join(home, '.config')
    try {
      expect((await app.inject({ method: 'POST', url: '/api/setup/agents/nobody/register' })).statusCode).toBe(404)
      const none = await app.inject({ method: 'POST', url: '/api/setup/agents/claude-desktop/register' })
      expect(none.statusCode).toBe(409)
      const dir = process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude') : path.join(home, '.config', 'Claude')
      fs.mkdirSync(dir, { recursive: true })
      const before = (await app.inject({ method: 'GET', url: '/api/setup' })).json()
      expect(before.agents[0]).toMatchObject({ key: 'claude-desktop', installed: true, registered: false })
      const r = await app.inject({ method: 'POST', url: '/api/setup/agents/claude-desktop/register' })
      expect(r.statusCode).toBe(200)
      expect(r.json().agents[0]).toMatchObject({ key: 'claude-desktop', registered: true })
      const written = JSON.parse(fs.readFileSync(path.join(dir, 'claude_desktop_config.json'), 'utf8'))
      expect(written.mcpServers['emergence-workbench'].command).toBe(process.execPath)
      expect(written.mcpServers['emergence-workbench'].args[0]).toMatch(/scripts[\\/]mcp\.mjs$/)
    } finally {
      for (const [k, v] of [['HOME', env.home], ['XDG_CONFIG_HOME', env.xdg]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
    }
  })
  it('옛 agent-seen.json(마지막 하나만)도 읽는다', () => {
    const dir = path.join(tmp, 'seen-old')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'agent-seen.json'), JSON.stringify({ at: '2026-10-21T01:00:00.000Z', name: 'claude-code' }))
    expect(agentSeen(dir)).toEqual({ 'claude-code': '2026-10-21T01:00:00.000Z' })
    noteAgentCall(dir, 'codex', Date.parse('2026-10-21T02:00:00Z'))
    expect(agentSeen(dir)).toEqual({ 'claude-code': '2026-10-21T01:00:00.000Z', codex: '2026-10-21T02:00:00.000Z' })
  })
  it('Claude Code · Codex에 이 앱의 MCP 입구가 등록됐는지 본다 (부름과 따로)', () => {
    const home = path.join(tmp, 'home')
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true })
    expect(agentRegistered(home)).toEqual([])
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { other: { command: 'node', args: ['x.js'] } } }))
    expect(agentRegistered(home)).toEqual([])
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 'emergence-workbench': { command: 'node', args: ['/a/scripts/mcp.mjs'] } } }))
    expect(agentRegistered(home)).toEqual(['Claude Code'])
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ projects: { '/p': { mcpServers: { wb: { command: 'node', args: ['/a/scripts/mcp.mjs'] } } } } }))
    fs.writeFileSync(path.join(home, '.codex', 'config.toml'), '[mcp_servers.emergence-workbench]\ncommand = "node"\n')
    expect(agentRegistered(home)).toEqual(['Claude Code', 'Codex'])
    fs.writeFileSync(path.join(home, '.claude.json'), '{ broken')
    expect(agentRegistered(home)).toEqual(['Codex'])
  })
  it('PATH에서 실행 파일을 찾는다', () => {
    const bin = path.join(tmp, 'bin')
    fs.mkdirSync(bin)
    fs.writeFileSync(path.join(bin, 'latexmk'), '#!/bin/sh\n', { mode: 0o755 })
    expect(onPath('latexmk', `/nowhere${path.delimiter}${bin}`)).toBe(true)
    expect(onPath('latexmk', '/nowhere')).toBe(false)
  })

  it('Codex는 PATH에 없어도 ChatGPT 앱 안의 것을 찾는다 (10/22 맥미니)', () => {
    const app = path.join(tmp, 'ChatGPT-codex')
    fs.writeFileSync(app, '#!/bin/sh\n', { mode: 0o755 })
    // 이 컴퓨터에 깔린 것(/opt/homebrew/bin 등)에 기대지 않게 함께 보는 폴더를 비운다
    expect(agentInstalled('codex', tmp, '/nowhere', app, [])).toBe(app)
    expect(agentInstalled('codex', tmp, '/nowhere', path.join(tmp, 'none'), [])).toBe(null)
    expect(agentInstalled('claude', tmp, '/nowhere', app, [])).toBe(null)
  })
  it('설치 상태: 앱 아이콘 · Dock · 서비스를 본다 (scripts/install.sh가 하는 일)', async () => {
    const home = path.join(tmp, 'home-install')
    expect(installState(home, '')).toEqual({ app: false, dock: false, service: false })
    fs.mkdirSync(path.join(home, 'Applications', 'Emergence Workbench.app'), { recursive: true })
    fs.mkdirSync(path.join(home, 'Library', 'LaunchAgents'), { recursive: true })
    fs.writeFileSync(path.join(home, 'Library', 'LaunchAgents', 'com.research-workspace.app.plist'), '')
    const dock = '"_CFURLString" = "file:///Users/me/Applications/Emergence%20Workbench.app/";'
    expect(installState(home, dock)).toEqual({ app: true, dock: true, service: true })
    const v = (await app.inject({ method: 'GET', url: '/api/setup' })).json()
    expect(v.install.command).toMatch(/^zsh .*scripts\/install\.sh$/)
  })
  it('다른 컴퓨터의 프로젝트: 개인 저장소 사본의 목록 중 이 컴퓨터에 없는 것을 보이고, GitHub 주소가 아니면 받지 않는다', async () => {
    const personal = path.join(tmp, 'personal-elsewhere')
    fs.mkdirSync(path.join(personal, '_settings/Office-iMac'), { recursive: true })
    fs.writeFileSync(path.join(personal, '_settings/Office-iMac/projects.yaml'), '- id: t\n  title: Topology\n  remote: https://github.com/me/topology.git\n  folder: topology\n  tags: []\n  state: paused\n')
    const a = buildApp({ configDir: path.join(tmp, 'config-elsewhere'), personalDir: personal })
    const v = (await a.inject({ method: 'GET', url: '/api/setup' })).json()
    expect(v.elsewhere).toMatchObject([{ machine: 'Office-iMac', title: 'Topology', remote: 'https://github.com/me/topology.git', folder: 'topology', state: 'paused' }])
    expect(typeof v.cloneDir).toBe('string')
    expect((await a.inject({ method: 'POST', url: '/api/setup/fetch', payload: { remote: '/tmp/x', folder: 'x' } })).statusCode).toBe(400)
    await a.close()
  })
  it('받은 저장소에 workbench/가 없으면 개인 저장소 백업의 것을 가져오고, 백업에도 없으면 만들지 않고 알린다 (10/22)', async () => {
    const root = path.join(tmp, 'fetch-case')
    const personal = path.join(root, 'personal')
    fs.mkdirSync(path.join(personal, '_settings/Office-iMac'), { recursive: true })
    fs.writeFileSync(path.join(personal, '_settings/Office-iMac/projects.yaml'), '- id: disk\n  title: Disk\n  remote: https://github.com/me/disk.git\n  folder: disk\n  tags: []\n- id: none\n  title: None\n  remote: https://github.com/me/none.git\n  folder: none\n  tags: []\n')
    const proj = path.join(root, 'proj')
    fs.cpSync(fixture, proj, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(proj, '.git'))
    for (const name of ['disk', 'none']) {
      const dir = path.join(root, name)
      fs.mkdirSync(dir)
      execFileSync('git', ['init', '-q'], { cwd: dir })
      execFileSync('git', ['remote', 'add', 'origin', `https://github.com/me/${name}.git`], { cwd: dir })
    }
    fs.cpSync(path.join(fixture, 'workbench'), path.join(personal, 'disk/workbench'), { recursive: true, filter: (src) => !src.includes('.build') })
    const a = buildApp({ configDir: path.join(root, 'config'), personalDir: personal })
    expect((await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).statusCode).toBe(200)
    expect((await a.inject({ method: 'POST', url: '/api/setup/fetch', payload: { remote: 'https://github.com/me/disk.git', folder: 'disk' } })).statusCode).toBe(200)
    expect(fs.existsSync(path.join(root, 'disk/workbench/research.yaml'))).toBe(true)
    const none = await a.inject({ method: 'POST', url: '/api/setup/fetch', payload: { remote: 'https://github.com/me/none.git', folder: 'none' } })
    expect(none.statusCode).toBe(409)
    expect(fs.existsSync(path.join(root, 'none/workbench'))).toBe(false)
    expect((await a.inject({ method: 'GET', url: '/api/researches' })).json().researches).toHaveLength(2)
    await a.close()
  })
  it('이미 받아 둔 사본이 뒤처져 workbench/가 없으면 먼저 앞으로 받는다 (10/30)', async () => {
    const root = path.join(tmp, 'fetch-behind')
    const upstream = path.join(root, 'upstream')
    fs.mkdirSync(upstream, { recursive: true })
    const run = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' })
    run(upstream, 'init', '-q', '-b', 'main')
    run(upstream, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'first')
    run(root, 'clone', '-q', upstream, 'behind')
    fs.cpSync(path.join(fixture, 'workbench'), path.join(upstream, 'workbench'), { recursive: true, filter: (src) => !src.includes('.build') })
    run(upstream, 'add', '-A')
    run(upstream, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'workbench')
    const behind = path.join(root, 'behind')
    // 주소는 GitHub 모양으로 두고, 실제로는 옆 폴더에서 받게 한다
    run(behind, 'remote', 'set-url', 'origin', 'https://github.com/me/behind.git')
    run(behind, 'config', `url.${upstream}.insteadOf`, 'https://github.com/me/behind.git')
    const a = buildApp({ configDir: path.join(root, 'config') })
    const parent = path.join(root, 'proj')
    fs.cpSync(fixture, parent, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(parent, '.git'))
    expect((await a.inject({ method: 'POST', url: '/api/researches', payload: { path: parent } })).statusCode).toBe(200)
    expect(fs.existsSync(path.join(behind, 'workbench'))).toBe(false)
    expect((await a.inject({ method: 'POST', url: '/api/setup/fetch', payload: { remote: 'https://github.com/me/behind.git', folder: 'behind' } })).statusCode).toBe(200)
    expect(fs.existsSync(path.join(behind, 'workbench/research.yaml'))).toBe(true)
    await a.close()
  })
  it('개인 저장소를 gh로 비공개로 만들어 바로 정한다, 이름이 이상하면 거절', async () => {
    const calls: string[][] = []
    const io = { run: async (cmd: string, args: string[]) => { calls.push([cmd, ...args]); return 'https://github.com/me/workbench-private\n' }, getJson: async () => [], exists: () => false }
    useGithubFetch(async () => new Response('{}', { status: 404 }))
    const a = buildApp({ configDir: path.join(tmp, 'config-create'), repoIO: io })
    const v = (await a.inject({ method: 'POST', url: '/api/setup/personal/create', payload: { name: 'workbench-private' } })).json()
    expect(calls[0]).toEqual(['gh', 'repo', 'create', 'workbench-private', '--private', '--add-readme', '--description', expect.any(String)])
    expect(v.personal.remote).toBe('https://github.com/me/workbench-private')
    expect((await a.inject({ method: 'POST', url: '/api/setup/personal/create', payload: { name: '../x' } })).statusCode).toBe(400)
    await a.close()
  })
  it('공용 라이브러리: 다른 컴퓨터가 쓰는 라이브러리와 이름이 같은 받아 둔 폴더를 제안하고, 연결하면 설정에 적는다', async () => {
    const root = path.join(tmp, 'lib-case')
    const personal = path.join(root, 'personal')
    fs.mkdirSync(path.join(personal, '_settings/Office-iMac'), { recursive: true })
    fs.writeFileSync(path.join(personal, '_settings/Office-iMac/config.yaml'), 'library: /Users/other/GitHub/my-library\n')
    const proj = path.join(root, 'proj')
    fs.cpSync(fixture, proj, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(proj, '.git'))
    fs.mkdirSync(path.join(root, 'my-library/concepts'), { recursive: true })
    const a = buildApp({ configDir: path.join(root, 'config'), personalDir: personal })
    expect((await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).statusCode).toBe(200)
    let v = (await a.inject({ method: 'GET', url: '/api/setup' })).json()
    expect(v.library).toMatchObject({ path: null, suggest: path.join(root, 'my-library') })
    // 라이브러리가 없을 때 개념노트 목록은 오류 대신 빈 목록
    expect((await a.inject({ method: 'GET', url: '/api/concepts/list' })).json()).toEqual({ total: 0, items: [] })
    v = (await a.inject({ method: 'PUT', url: '/api/setup/library', payload: { path: v.library.suggest } })).json()
    expect(v.library).toEqual({ path: fs.realpathSync(path.join(root, 'my-library')), suggest: null, create: null })
    expect((await a.inject({ method: 'PUT', url: '/api/setup/library', payload: { path: path.join(root, 'nope') } })).statusCode).toBe(400)
    await a.close()
  })
})

// 「라이브러리 만들기」 (12/12 STATUS 85 ①): 정하지 않았으면 만들 자리를 보이고, 누르면 그 자리에 만들어 정한다
describe('라이브러리 만들기 단추', () => {
  it('만들 자리를 ~로 줄여 보이고, POST가 만들어 정한다', async () => {
    const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libcreate-')))
    const was = process.env.HOME
    process.env.HOME = home
    try {
      fs.mkdirSync(path.join(home, 'Documents'))
      const a = buildApp({ configDir: path.join(home, 'config') })
      let v = (await a.inject({ method: 'GET', url: '/api/setup' })).json()
      expect(v.library).toEqual({ path: null, suggest: null, create: path.join('~', 'Documents', 'EmergenceWorkbench', 'library') })
      v = (await a.inject({ method: 'POST', url: '/api/setup/library/create', payload: {} })).json()
      const lib = path.join(home, 'Documents', 'EmergenceWorkbench', 'library')
      expect(v.library).toEqual({ path: lib, suggest: null, create: null })
      expect(fs.existsSync(path.join(lib, 'preamble', 'base.tex'))).toBe(true)
      await a.close()
    } finally {
      process.env.HOME = was
      fs.rmSync(home, { recursive: true, force: true })
    }
  })
})
