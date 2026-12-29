// 앱에 든 지침을 내 글로 바꾼다 (명세 157 PR 1): 진짜 앱에 저장하고, 새로 연 대화가 받은 글과 견준다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LIBRARY_RID, MY_GUIDE_FILES, MY_GUIDE_IDS, type MyGuideId } from '@rw/core'
import { APP_RID, CENTRAL_RID } from '@rw/core/contract/agentChats'
import type { AgentEnvironment } from '@rw/core/contract/agentEnvironments'
import type { MyGuides, MyGuideView } from '@rw/core/contract/settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunInput } from './agentChats.js'
import { chatForms, formFields, formsText } from './agentForms.js'
import { agentGuide, appGuideText } from './agentGuide.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { reportBrief, reportNudge } from './agentPrompts.js'
import { sandboxFor } from './agentSandbox.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { composeMyGuide, guideHash, myGuidePath, pickGuide } from './myGuides.js'
import { fixture } from './testkit.js'
import { SCREEN } from './testPassword.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

const URL = '/api/settings/my-guides'
const RID = 'sample-research'
let tmp: string, configDir: string, app: ReturnType<typeof buildApp>
const seen: RunInput[] = []
const runner: AgentRunner = async function* (input) { seen.push(input); yield { type: 'session', id: `s-${seen.length}` }; yield { type: 'result', ok: true } }
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]).toString().trim()
const oldRules = process.env.RW_COMMON_RULES

beforeEach(async () => {
  delete process.env.RW_COMMON_RULES
  seen.length = 0
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-mine-'))
  configDir = path.join(tmp, 'config')
  const library = path.join(tmp, 'library'), repo = path.join(tmp, RID)
  fs.mkdirSync(path.join(library, 'concepts'), { recursive: true })
  fs.mkdirSync(configDir, { recursive: true })
  fs.writeFileSync(path.join(configDir, 'config.yaml'), `library: ${JSON.stringify(library)}\n`)
  fs.cpSync(fixture, repo, { recursive: true, filter: (s) => !s.includes('.build') })
  app = buildApp({ configDir, agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
afterEach(async () => {
  await app.close()
  if (oldRules !== undefined) process.env.RW_COMMON_RULES = oldRules
  fs.rmSync(tmp, { recursive: true, force: true })
})

const guides = async (a = app): Promise<MyGuideView[]> => ((await a.inject({ method: 'GET', url: URL })).json() as MyGuides).guides
const guide = async (id: MyGuideId, a = app) => (await guides(a)).find((g) => g.id === id)!
const put = (id: string, payload: object, headers: Record<string, string> = SCREEN, a = app) => a.inject({ method: 'PUT', url: `${URL}/${id}`, headers, payload })
const use = (id: string, payload: object, headers: Record<string, string> = SCREEN) => app.inject({ method: 'POST', url: `${URL}/${id}/use`, headers, payload })
/** 앱의 글 끝에 한 줄을 더해 저장한다 */
const change = async (id: MyGuideId, line: string, a = app) => {
  const g = await guide(id, a)
  const r = await put(id, { body: `${g.app.trim()}\n\n${line}\n`, baseHash: g.hash, appHash: g.appHash }, SCREEN, a)
  expect(r.statusCode, r.body).toBe(200)
  return r.json()
}
const brief = async (rid: string): Promise<string> => {
  const n = seen.length
  const r = await app.inject(rid === CENTRAL_RID ? { method: 'POST', url: '/api/agent-central/messages', payload: { text: 'x' } } : { method: 'POST', url: '/api/agent-chats', payload: { rid, title: 'T', text: 'x' } })
  expect(r.statusCode, r.body).toBe(200)
  await vi.waitFor(() => expect(seen.length).toBe(n + 1))
  return seen[n]!.brief
}
const env = async (id: string): Promise<AgentEnvironment> => (await app.inject({ method: 'GET', url: `/api/agent-environments/env?id=${id}` })).json()
const forms = async (...args: Parameters<Make>): Promise<string> => {
  const [a, b] = InMemoryTransport.createLinkedPair(), c = new Client({ name: 'claude-code', version: '0' })
  await got.make!(...args).connect(a)
  await c.connect(b)
  try { return ((await c.callTool({ name: 'rules', arguments: { part: 'forms' } })).content as { text: string }[])[0]!.text } finally { await c.close() }
}

/** 글마다 그것을 받는 대화 */
const GETS: Record<MyGuideId, string[]> = { 'working-principles': [CENTRAL_RID], 'core-principles': [CENTRAL_RID], research: [RID], library: [LIBRARY_RID], forms: [CENTRAL_RID, RID, LIBRARY_RID] }

describe('내 글이 대화에 닿는다', () => {
  it('C1 · C6: 바꾼 글은 그 글을 받는 새 대화에만 가고, 앱 개발 대화는 앱의 글을 받는다', async () => {
    for (const id of MY_GUIDE_IDS) {
      // 양식은 늘 받는 머리 글에 넣는다
      const g = await guide(id), line = `- MINE-${id}`
      const body = id === 'forms' ? g.app.replace(/^## /m, `${line}\n\n## `) : `${g.app.trim()}\n\n${line}`
      expect((await put(id, { body, baseHash: g.hash, appHash: g.appHash })).statusCode).toBe(200)
    }
    for (const rid of [CENTRAL_RID, RID, LIBRARY_RID, APP_RID]) {
      const text = await brief(rid)
      for (const id of MY_GUIDE_IDS) expect(text.includes(`MINE-${id}`), `${rid} ${id}`).toBe(GETS[id].includes(rid))
    }
    // 환경 화면도 같은 글을 보인다
    for (const [id, rid] of [['central', CENTRAL_RID], ['project', RID], ['library', LIBRARY_RID]] as const) {
      const e = await env(id)
      for (const g of MY_GUIDE_IDS.filter((x) => GETS[x].includes(rid))) {
        const f = e.files.find((x) => x.path === MY_GUIDE_FILES[g] && (x.layer === 'app' || x.layer === 'forms'))!
        expect(f.text, g).toContain(`MINE-${g}`)
        expect(f.mine, g).toEqual({ use: 'mine', using: 'mine', problem: null, changed: false })
      }
    }
    const dev = await env('app')
    expect(dev.files.some((f) => f.mine)).toBe(false)
    expect(dev.texts[0]!.text).not.toContain('MINE-')
    // 도구 rules의 양식
    expect(await forms(undefined, true)).toContain('MINE-forms')
    expect(await forms(undefined, false, 'some-chat')).toContain('MINE-forms')
    expect(await forms('some-app-chat')).toBe(formsText())
  })

  it('C2: 되돌리면 앱의 글을 받고, 내 글은 남아 다시 고른다', async () => {
    await change('research', '- MINE')
    const saved = await guide('research'), file = myGuidePath(configDir, 'research')
    const back = await use('research', { use: 'app', baseHash: saved.hash })
    expect(back.statusCode, back.body).toBe(200)
    expect(back.json().guide.mine).toMatchObject({ use: 'app', using: 'app', problem: null, body: saved.mine!.body })
    expect(fs.readFileSync(file, 'utf8')).toContain('- MINE')
    expect(await brief(RID)).not.toContain('- MINE')
    expect((await use('research', { use: 'mine', baseHash: saved.hash })).statusCode).toBe(409)
    expect((await use('research', { use: 'mine', baseHash: back.json().guide.hash })).statusCode).toBe(200)
    expect(await brief(RID)).toContain('- MINE')
    // 바꾼 적이 없는 글은 되돌릴 것이 없고, 파일도 생기지 않는다
    const none = await guide('forms')
    expect(none.mine).toBeNull()
    expect((await use('forms', { use: 'app', baseHash: none.hash })).statusCode).toBe(404)
    expect(fs.existsSync(myGuidePath(configDir, 'forms'))).toBe(false)
  })

  it('C3: 앱의 원래 글이 바뀌어도 내 글을 받고, 바뀌었다고 표시한다. 새 글을 보고 저장하면 표시가 없어진다', async () => {
    const g = await guide('core-principles')
    await put('core-principles', { body: 'MINE', baseHash: g.hash, appHash: guideHash('옛 앱의 글') })
    const now = await guide('core-principles')
    expect(now.mine).toMatchObject({ using: 'mine', changed: true })
    expect(await brief(CENTRAL_RID)).toContain('MINE')
    await put('core-principles', { body: 'MINE', baseHash: now.hash, appHash: now.appHash })
    expect((await guide('core-principles')).mine).toMatchObject({ using: 'mine', changed: false })
    // 띠를 닫으면 지금 본 앱의 글을 적고, 내 글은 그대로다
    const old = await guide('core-principles')
    await put('core-principles', { body: 'MINE', baseHash: old.hash, appHash: guideHash('옛 앱의 글') })
    const again = await guide('core-principles')
    const closed = await use('core-principles', { use: 'mine', baseHash: again.hash, appHash: again.appHash })
    expect(closed.json().guide.mine).toMatchObject({ using: 'mine', changed: false, body: 'MINE' })
  })

  it('내 글이 비었거나 읽지 못하면 앱의 글을 보내고 까닭을 알린다', async () => {
    const file = myGuidePath(configDir, 'research'), app0 = appGuideText('research')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    for (const [raw, problem] of [['---\nuse: mine\n---\n\n \n', 'empty'], ['---\nuse: [\n---\nMINE\n', 'unreadable'], ['MINE, 머리말 없음\n', 'unreadable'], ['---\nuse: other\n---\nMINE\n', 'unreadable'], ['', 'unreadable']] as const) {
      fs.writeFileSync(file, raw)
      expect(pickGuide(configDir, 'research', app0), raw).toMatchObject({ text: app0, state: { using: 'app', problem } })
    }
    fs.rmSync(file); fs.mkdirSync(file)
    expect(pickGuide(configDir, 'research', app0)).toMatchObject({ text: app0, state: { problem: 'unreadable' } })
    const f = (await env('project')).files.find((x) => x.path === MY_GUIDE_FILES.research)!
    expect(f).toMatchObject({ mine: { using: 'app', problem: 'unreadable' } })
    expect(f.text!.trim()).toBe(app0.trim())
    expect(await brief(RID)).toContain('(.agents/rules/research-use.md)')
  })
})

describe('내 양식', () => {
  const save = (body: string) => { const f = myGuidePath(configDir, 'forms'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, composeMyGuide('', { use: 'mine', body })) }
  it('앱이 읽는 칸은 내 양식에서, 없으면 앱의 양식에서 읽는다', () => {
    const app0 = formFields('중앙에 보고')
    save('# 양식\n\n### 답\n\n- **결론.** 짧게\n')
    expect(formFields('중앙에 보고', undefined, configDir)).toEqual(app0)
    save('# 양식\n\n### 답\n\n- **결론.** 짧게\n\n### 중앙에 보고\n\n- **내 칸.** 이것만\n')
    const mine = formFields('중앙에 보고', undefined, configDir)
    expect(mine).toEqual([{ name: '내 칸', what: '이것만' }])
    expect(reportBrief(undefined, mine)).toContain('"- 내 칸:" 이것만')
    expect(reportNudge(undefined, mine)).toMatch(/## 보고\n- 내 칸: …$/)
    expect(reportBrief()).not.toContain('내 칸')
  })
  it('답과 물음의 제목이 없는 글은 통째로 준다', () => {
    save('# 내 방식\n\n한 줄로 답한다.')
    expect(chatForms(undefined, configDir)?.text).toBe('# 내 방식\n\n한 줄로 답한다.')
    expect(agentGuide({ kind: 'app', configDir })).not.toContain('한 줄로 답한다.')
  })
})

describe('저장', () => {
  it('C4: 저장과 되돌리기는 화면의 사용자만 한다. 에이전트 도구와 표시 없는 요청은 거절하고 파일은 그대로다', async () => {
    await change('research', '- MINE')
    const g = await guide('research'), before = fs.readFileSync(myGuidePath(configDir, 'research'), 'utf8')
    for (const headers of [{}, { 'x-rw-agent': 'claude-code' }, { ...SCREEN, 'x-rw-agent': 'claude-code' }] as Record<string, string>[]) {
      expect((await put('research', { body: 'AGENT', baseHash: g.hash, appHash: g.appHash }, headers)).statusCode).toBe(403)
      expect((await use('research', { use: 'app', baseHash: g.hash }, headers)).statusCode).toBe(403)
    }
    expect(fs.readFileSync(myGuidePath(configDir, 'research'), 'utf8')).toBe(before)
  })

  it('목록에 없는 글 · 빈 글은 거절하고, 그새 바뀐 글은 덮어쓰지 않는다', async () => {
    const g = await guide('research'), ok = { body: 'x', baseHash: g.hash, appHash: g.appHash }
    for (const id of ['dev-period', 'development', '..%2F..%2Fresearch', 'toString']) expect((await put(id, ok)).statusCode, id).toBe(404)
    expect((await put('research', { ...ok, body: ' \n' })).statusCode).toBe(400)
    expect((await put('research', ok)).statusCode).toBe(200)
    expect((await put('research', { ...ok, body: 'y' })).statusCode).toBe(409)
    expect((await guide('research')).mine!.body).toBe('x')
  })

  it('C8: 개인 저장소로 다른 컴퓨터에도 간다. 다른 컴퓨터가 먼저 저장한 글은 덮어쓰지 않는다', async () => {
    const remote = path.join(tmp, 'personal.git'), seed = path.join(tmp, 'seed')
    execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remote])
    execFileSync('git', ['clone', '--quiet', remote, seed], { stdio: 'ignore' })
    fs.writeFileSync(path.join(seed, 'README.md'), 'x\n')
    git(seed, 'add', '.'); git(seed, 'commit', '--quiet', '-m', 'seed'); git(seed, 'push', '--quiet', 'origin', 'HEAD:main')
    const mac = (name: string) => {
      const dir = path.join(tmp, name), personalDir = path.join(dir, 'personal')
      execFileSync('git', ['clone', '--quiet', remote, personalDir])
      git(personalDir, 'config', 'user.name', 't'); git(personalDir, 'config', 'user.email', 't@t')
      return { dir, personalDir, app: buildApp({ configDir: dir, personalDir }) }
    }
    const a = mac('a'), b = mac('b')
    try {
      const stale = await guide('research', b.app)
      fs.writeFileSync(path.join(a.personalDir, 'other.md'), '올리지 않을 파일\n')
      expect(await change('research', '- FROM-A', a.app)).toMatchObject({ published: { pushed: true }, guide: { mine: { using: 'mine', unpublished: false } } })
      expect(git(remote, 'show', 'main:rules/app/research.md')).toContain('- FROM-A')
      expect(git(remote, 'ls-tree', '--name-only', 'main')).not.toContain('other.md')
      const r = await put('research', { body: 'FROM-B', baseHash: stale.hash, appHash: stale.appHash }, SCREEN, b.app)
      expect(r.statusCode).toBe(409)
      expect(git(remote, 'show', 'main:rules/app/research.md')).toContain('- FROM-A')
      // 받은 뒤에는 같은 내 글을 쓴다
      expect((await guide('research', b.app)).mine!.body).toContain('- FROM-A')
      expect(agentGuide({ kind: 'project', configDir: b.dir })).toContain('- FROM-A')
    } finally { await a.app.close(); await b.app.close() }
  })
})

describe('C5: 에이전트가 내 글의 파일을 직접 쓰지 못한다', () => {
  const HOME = os.homedir(), DIR = path.join(HOME, '.config/research-workspace')
  const ctx = (rid: string, mode: PolicyCtx['mode']): PolicyCtx => ({
    rid, write: 'notes', mode, planOk: false, scope: { kind: rid === APP_RID ? 'app' : rid === CENTRAL_RID ? 'all' : 'project' },
    repo: rid === APP_RID ? path.join(DIR, 'agent-worktrees/x') : '/w/p', readable: [], claimedBy: () => undefined, always: () => false,
  })
  const every = [RID, CENTRAL_RID, APP_RID].flatMap((rid) => (['ask', 'edit', 'auto'] as const).map((mode) => ctx(rid, mode)))
  it('고치기 도구는 거절한다', () => {
    for (const c of every) for (const id of MY_GUIDE_IDS) for (const tool of ['Edit', 'Write', 'MultiEdit']) {
      expect(judge(c, tool, { file_path: myGuidePath(DIR, id) }).kind, `${c.rid} ${c.mode} ${tool}`).toBe('deny')
    }
  })
  it('격리는 그 자리를 읽기도 쓰기도 열지 않는다', () => {
    const cfg = path.join(tmp, 'cfg'), clone = path.join(cfg, 'agent-worktrees/x'), repo = path.join(tmp, 'repo')
    for (const d of [clone, repo]) { fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q') }
    const under = (p: string, d: string) => p === d || p.startsWith(`${d}/`)
    for (const [name, o] of Object.entries({ project: { cwd: repo, app: false, central: false }, central: { cwd: repo, app: false, central: true }, app: { cwd: clone, app: true, appBox: true, central: false } })) {
      const f = sandboxFor({ readable: [], readOnly: false, configDir: cfg, home: '/h', env: {}, appHosts: [], addresses: [], ready: true, ...o })!.filesystem
      for (const id of MY_GUIDE_IDS) {
        const file = myGuidePath(cfg, id)
        expect(f.denyRead.some((d) => under(file, d)), name).toBe(true)
        expect([...f.allowWrite, ...(f.allowRead ?? []), o.cwd].some((d) => under(file, d)), name).toBe(false)
      }
    }
  })
  it('격리가 없으면 그 파일을 고치는 셸 명령은 묻지 않고 지나가지 않는다', () => {
    const file = '~/.config/research-workspace/personal/rules/app/research.md'
    for (const c of every) for (const cmd of [`echo x > ${file}`, `tee ${file} < a`, `cp a.md ${file}`, `sed -i s/a/b/ ${file}`, `mv a ${file}`, `ln -sf /tmp/a ${file}`, `rm ${file}`, `git -C ~/.config/research-workspace/personal checkout HEAD~1 -- rules`, `python3 -c "open('${file}','w')"`, `node -e "require('fs').writeFileSync('${file}','')"`, `cat > x.py <<'EOF'\nopen('${file}','w')\nEOF\npython3 x.py`]) {
      expect(judge(c, 'Bash', { command: cmd }).kind, `${c.rid} ${c.mode} ${cmd}`).not.toBe('allow')
    }
  })
})
