// 에이전트 지침 화면이 보이는 글 = 대화가 받은 글 (명세 133 C6 · C14 · C20). 진짜 앱에 대화를 열어 실행기가 받은 것과 견준다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { RESEARCH_FILES } from '@rw/core'
import { parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { AGENT_ENVS, BRIEF_GROUPS, type AgentEnv, type AgentEnvironment, type AgentEnvironments } from '@rw/core/contract/agentEnvironments'
import { acpAgentRunner } from './agentAcp.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { TITLE_BRIEF } from './agentChatTitle.js'
import { agentEnvironment, changedOnMain, docTitle, guideDocs, received, type EnvOpts } from './agentEnvironments.js'
import { skillsPluginDir } from './agentExtras.js'
import { ADMIN_FILES, agentGuide } from './agentGuide.js'
import { sandboxReady } from './agentIsolation.js'
import { ACP_AGENTS } from './agentKinds.js'
import { appFile } from './agentPaths.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { fixture } from './testkit.js'

let tmp: string, configDir: string, repo: string, library: string, app: ReturnType<typeof buildApp>
const seen: RunInput[] = []
const old = { home: process.env.RW_CLAUDE_HOME, rules: process.env.RW_COMMON_RULES }
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const skill = (dir: string, name: string) => put(path.join(dir, '.claude/skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${name} description\n---\nbody\n`)

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-envs-'))
  configDir = path.join(tmp, 'config'); repo = path.join(tmp, 'sample-research'); library = path.join(tmp, 'library')
  delete process.env.RW_COMMON_RULES
  process.env.RW_CLAUDE_HOME = path.join(tmp, 'home')
  skill(path.join(tmp, 'home'), 'mine')
  fs.cpSync(fixture, repo, { recursive: true, filter: (s) => !s.includes('.build') })
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
  // 이름이 같으면 사용자 스킬만 받는다
  skill(repo, 'theirs'); skill(repo, 'mine')
  put(path.join(repo, 'AGENTS.md'), '# This repository\n\n- REPO-RULE\n')
  put(path.join(library, 'concepts', 'a.md'), '---\nid: a\ntitle: A\n---\nx\n')
  put(path.join(configDir, 'personal/rules/research.md'), '# Rules for research\n\n- RESEARCH-RULE\n')
  put(path.join(configDir, 'config.yaml'), `library: ${JSON.stringify(library)}\n`)
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input); yield { type: 'session', id: `s-${seen.length}` }; yield { type: 'result', ok: true } }
  // 앱 고치기 대화의 작업 폴더는 앱 저장소의 복제본이다: 스킬도 거기서 받는다
  const base = sampleAppWork(path.join(tmp, 'wt'))
  const work = { ...base, async prepare(...a: Parameters<typeof base.prepare>) {
    const w = await base.prepare(...a)
    fs.cpSync(appFile('.agents'), path.join(w.dir, '.agents'), { recursive: true })
    fs.mkdirSync(path.join(w.dir, '.claude'), { recursive: true })
    if (!fs.existsSync(path.join(w.dir, '.claude/skills'))) fs.symlinkSync('../.agents/skills', path.join(w.dir, '.claude/skills'))
    return w
  } }
  app = buildApp({ configDir, agentRunner: runner, agentApp: work })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
afterAll(async () => {
  await app.close()
  if (old.home === undefined) delete process.env.RW_CLAUDE_HOME; else process.env.RW_CLAUDE_HOME = old.home
  if (old.rules !== undefined) process.env.RW_COMMON_RULES = old.rules
  fs.rmSync(tmp, { recursive: true, force: true })
})

const shown = async (id: AgentEnv, project?: string): Promise<AgentEnvironment> => {
  const r = await app.inject({ method: 'GET', url: `/api/agent-environments/env?id=${id}${project ? `&project=${project}` : ''}` })
  expect(r.statusCode, r.body).toBe(200)
  return r.json()
}
/** 새 대화를 열고 실행기가 받은 것과 그 대화를 돌려준다 */
const open = async (url: string, payload: Record<string, unknown>): Promise<{ input: RunInput; chat: { id: string; branch?: string } }> => {
  const n = seen.length
  const r = await app.inject({ method: 'POST', url, payload })
  expect(r.statusCode, r.body).toBe(200)
  await vi.waitFor(() => expect(seen.length).toBe(n + 1))
  const id = r.json().chat.id as string
  await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
  return { input: seen[n]!, chat: (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat }
}
/** 대화가 받은 스킬 (플러그인 폴더에 든 것) */
const skillsGot = (input: RunInput) => { const d = skillsPluginDir(path.join(tmp, 'plugins'), input.skillsRepo); return d ? fs.readdirSync(path.join(d, 'skills')).sort() : [] }
const skillsShown = (e: AgentEnvironment) => [...e.skills.user, ...e.skills.repo].map((s) => s.name).sort()
const system = (e: AgentEnvironment) => e.texts.find((x) => x.at === 'system')!.text

describe('화면의 글 = 대화가 받은 글 (C6)', () => {
  it('Lean을 쓰는 저장소: 링크 안내까지 같다 (명세 136)', async () => {
    const file = path.join(repo, 'lean-toolchain')
    fs.writeFileSync(file, 'x')
    try {
      const { input } = await open('/api/agent-chats', { rid: 'sample-research', title: 'T', text: 'x' })
      expect(input.brief.includes('$RW_LEAN_DIR')).toBe(sandboxReady().ready) // 격리가 뜨는 컴퓨터에서만 붙는다
      expect(system(await shown('project', 'sample-research'))).toBe(input.brief)
    } finally { fs.rmSync(file) }
  })
  it.each([['sample-research'], ['_library']])('프로젝트와 라이브러리: %s', async (rid) => {
    const e = await (rid === '_library' ? shown('library') : shown('project', rid))
    const { input } = await open('/api/agent-chats', { rid, title: 'T', text: 'x' })
    expect(system(e)).toBe(input.brief)
    expect(e.texts).toHaveLength(1)
    expect(skillsShown(e)).toEqual(skillsGot(input))
    expect(system(e)).toContain('RESEARCH-RULE')
    if (rid === 'sample-research') { expect(skillsShown(e)).toEqual(['mine', 'theirs']); expect(system(e)).toContain('REPO-RULE') }
  })

  it('제목을 짓지 않은 대화에는 제목 짓기 안내만 더 붙는다: 화면은 이름만 적는다', async () => {
    const e = await shown('project', 'sample-research')
    const { input } = await open('/api/agent-chats', { rid: 'sample-research', text: 'x' })
    expect(input.brief).toBe(`${system(e)}\n${TITLE_BRIEF}`)
    expect(e.situations).toContain('title')
  })

  it('앱 개발: 브랜치 이름만 대화마다 다르다', async () => {
    const e = await shown('app')
    const { input, chat } = await open('/api/agent-chats', { rid: '_app', title: 'T', text: 'x' })
    expect(chat.branch).toMatch(/^claude\/app-/)
    expect(system(e).replace('claude/app-…', chat.branch!)).toBe(input.brief)
    expect(skillsShown(e)).toEqual(skillsGot(input))
    expect(e.files.filter((f) => f.layer === 'skill').map((f) => f.title)).toEqual(e.skills.repo.map((s) => s.name))
  })

  it('중앙: 시스템 프롬프트와, 첫 말 앞에 붙는 안내', async () => {
    const e = await shown('central')
    const { input } = await open('/api/agent-central/messages', { text: 'HELLO' })
    expect(system(e)).toBe(input.brief)
    const first = e.texts.find((x) => x.at === 'first')!.text
    expect(input.prompt.startsWith(first)).toBe(true)
    // 그 뒤는 이름만 적은 것(중앙 메모 · 하위 대화의 상태)과 사용자의 말이다
    expect(e.situations).toEqual(['memo', 'kids'])
    expect(input.prompt.endsWith('HELLO')).toBe(true)
    expect(skillsShown(e)).toEqual(skillsGot(input))
    expect(skillsShown(e)).toEqual(['mine'])
  })

  it('Codex: 같은 지침을 한 번만 받는다', async () => {
    const o: EnvOpts = { configDir, boxed: sandboxReady().ready, appBoxed: false, room: false, lang: 'ko', devReport: true, project: { id: 'sample-research', title: '', repo } }
    const { input } = await open('/api/agent-chats', { rid: 'sample-research', title: 'T', text: 'HELLO', agent: 'codex' })
    const e = await shown('project', 'sample-research')
    const guide = agentGuide({ kind: 'project', configDir, repo, devReport: true, agent: 'codex' }).trim()
    // 저장소의 AGENTS.md는 Codex가 스스로 읽는다. 그 밖의 줄은 Claude 대화와 같다
    expect(system(e)).toContain('REPO-RULE')
    expect(input.brief).not.toContain('REPO-RULE')
    expect(guide.replace(/^작업 폴더에서 스스로 읽는 글이라.*$/m, '')).toBe(agentGuide({ kind: 'project', configDir, repo, devReport: true }).trim().replace(/^### .*\(AGENTS\.md\)\n\n- REPO-RULE$/m, ''))
    expect(input.brief.endsWith(guide)).toBe(true)
    expect(received('project', { ...o, agent: 'codex', project: { ...o.project!, title: e.project!.title } }).system).toBe(input.brief)
    // 연결부(ACP)가 첫 말에 실제로 넣는 글: 안내 하나와 사용자의 말
    const bin = path.join(tmp, 'fake-acp'), log = path.join(tmp, 'prompt.json')
    fs.writeFileSync(bin, `#!/usr/bin/env node
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (!m.method || m.id === undefined) return
  if (m.method === 'session/prompt') require('fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify(m.params.prompt))
  const result = m.method === 'initialize' ? { protocolVersion: 1, agentCapabilities: {} } : m.method === 'session/new' ? { sessionId: 's' } : m.method === 'session/prompt' ? { stopReason: 'end_turn' } : {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n')
})`, { mode: 0o755 })
    const was = process.env.RW_CODEX_ACP_BIN
    process.env.RW_CODEX_ACP_BIN = bin
    try { for await (const _ of acpAgentRunner(ACP_AGENTS.codex, () => undefined)({ ...input, inbox: undefined, signal: new AbortController().signal })) { /* 끝까지 */ } } finally { if (was === undefined) delete process.env.RW_CODEX_ACP_BIN; else process.env.RW_CODEX_ACP_BIN = was }
    const [{ text }] = JSON.parse(fs.readFileSync(log, 'utf8')) as [{ text: string }]
    expect(text).toBe(`${input.brief}\n\n---\n\n${input.prompt}`)
    expect(text.split(guide)).toHaveLength(2)
  })

  it('묶음의 줄을 이으면 앱이 넣는 글이 되고, 파일의 글은 지침에 들어 있다', async () => {
    for (const id of ['central', 'project', 'library', 'app'] as const) {
      const e = await shown(id)
      const own = e.lines.filter((l) => id !== 'central' || l.group === 'common').map((l) => l.text).join('\n')
      expect(system(e).startsWith(`${own}\n\n`), id).toBe(true)
      if (id === 'central') expect(e.lines.filter((l) => l.group !== 'common').map((l) => l.text).join('\n')).toBe(e.texts[1]!.text)
      for (const f of e.files.filter((x) => x.layer !== 'skill')) {
        const last = f.text!.trim().split('\n').at(-1)!
        expect(system(e), `${id} ${f.path}`).toContain(last)
      }
      expect(e.chars).toBe([...e.texts.map((x) => x.text).join('')].length)
      expect(e.tokens).toBeGreaterThan(0)
      expect(e.lines.every((l) => BRIEF_GROUPS.includes(l.group))).toBe(true)
    }
  })
})

describe('환경마다 다른 것', () => {
  it('앱 밖 개발은 글 파일의 수만 센다', async () => {
    const e = await shown('outside')
    expect(e).toMatchObject({ chars: null, tokens: null, lines: [], texts: [], hooks: null, boxed: null })
    expect(e.files.map((f) => f.path).slice(0, 2)).toEqual(['AGENTS.md', '.agents/rules/working.md'])
    expect(e.files.filter((f) => f.layer === 'skill').length).toBe(fs.readdirSync(appFile('.agents/skills')).length)
  })
  it('도구는 실제로 등록되는 것: 노트 쓰기와 연구 쓰기는 받는 환경에만', async () => {
    const tools = Object.fromEntries(await Promise.all(AGENT_ENVS.map(async (id) => [id, (await shown(id)).tools] as const)))
    expect(tools.app).toContain('app_submit'); expect(tools.app).not.toContain('journal_add')
    expect(tools.central).toContain('chat_open'); expect(tools.central).not.toContain('app_submit')
    expect(tools.project).toEqual(expect.arrayContaining(['journal_add', 'note_edit'])); expect(tools.project).not.toContain('concept_edit'); expect(tools.project).not.toContain('problems')
    expect(tools.library).toContain('concept_edit')
    expect(tools.outside).toContain('note_edit')
  })
  it('상황에 따라 붙는 글의 이름은 안내의 줄에서 나온다', async () => {
    expect((await shown('app')).situations.sort()).toEqual(['feedback', 'parent', 'plan', 'title'])
    expect((await shown('project')).situations.sort()).toEqual(['others', 'parent', 'plan', 'title'])
  })
  it('설치된 판의 글이 main과 다르면 그 파일만 표시한다', async () => {
    const root = path.join(tmp, 'app')
    const git = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { stdio: 'pipe' })
    put(path.join(root, 'AGENTS.md'), 'A'); put(path.join(root, '.agents/rules/working.md'), 'W')
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x')
    const files = ['AGENTS.md', '.agents/rules/working.md']
    expect([...await changedOnMain(root, files)]).toEqual([]) // main을 받은 적이 없다
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    expect([...await changedOnMain(root, files)]).toEqual([])
    put(path.join(root, '.agents/rules/working.md'), 'NEW')
    expect([...await changedOnMain(root, files)]).toEqual(['.agents/rules/working.md'])
    expect((await agentEnvironment('central', { root, boxed: false, appBoxed: false })).files[0]).toMatchObject({ path: '.agents/rules/working.md', changed: true })
  })
})

describe('첫 화면의 상자 (C14 · C20)', () => {
  const all = () => { const d = guideDocs(); return [d.agents!, ...d.rules, ...d.skills, d.design!, ...d.manage, ...d.about] }
  it('글마다 한 번씩만 있다: 규칙 다섯 · 스킬 아홉 · 다루는 법 넷', async () => {
    const paths = all().map((d) => d.path)
    expect(new Set(paths).size).toBe(paths.length)
    const d = guideDocs()
    expect([d.rules.length, d.skills.length, d.about.length]).toEqual([5, 9, 4])
    const about = all().flatMap((x) => x.about ?? [])
    expect(new Set(about).size).toBe(about.length)
    const res = await app.inject({ method: 'GET', url: '/api/agent-environments' })
    const body = res.json() as AgentEnvironments
    expect(body.envs.map((e) => e.id)).toEqual([...AGENT_ENVS])
    expect(body.docs).toEqual(d)
  })
  it('source나 skill이 있는 소개 절은 모두 상자 하나와 짝이다: 옛 소개 주소가 갈 곳', async () => {
    const { readAboutEntries } = await import('./aboutFiles.js')
    const moved = readAboutEntries().entries.filter((e) => e.md.source || e.md.skill).map((e) => e.key).sort()
    const d = guideDocs()
    // 개발 기간 규칙(관리자 앱만 받는 임시 규칙)과 연구 규칙(명세 136)은 소개에 짝이 없고, 한 줄 설명을 머리말에 가진다
    const alone = [...ADMIN_FILES, ...RESEARCH_FILES]
    expect([...d.rules, ...d.skills].filter((x) => !alone.includes(x.path)).map((x) => x.about).sort()).toEqual(moved)
    expect(d.rules.filter((x) => alone.includes(x.path)).map((x) => x.about)).toEqual([null, null])
    expect(moved).toHaveLength(12)
  })
  it('지침을 다루는 법은 목차(docs/about/index.yaml)의 에이전트 지침 탭에 적은 글과 차례다', () => {
    const tab = parseAboutIndex(YAML.parse(fs.readFileSync(appFile('docs/about/index.yaml'), 'utf8'))).tabs.find((x) => x.id === 'guides')!
    expect(guideDocs().about.map((d) => d.path)).toEqual(tab.groups!.flatMap((g) => g.items).filter((it) => typeof it === 'string' && it.startsWith('docs/about/')))
  })
  it('제목은 글에서 읽는다', () => {
    for (const d of guideDocs().rules) expect(d.title.ko).toBe(/^# (.+)$/m.exec(fs.readFileSync(appFile(d.path), 'utf8'))![1])
    expect(guideDocs().rules.every((d) => d.summary && /[가-힣]/.test(d.summary.ko))).toBe(true)
    for (const d of guideDocs().skills) expect(d.title.ko).toBe(d.path.split('/').at(-2))
    expect(guideDocs().about.map((d) => d.title.ko)).toEqual(['지침이 전달되는 길', '중앙이 하는 것과 남기는 것', '규칙 목록', '규칙을 다시 보는 법'])
    expect(docTitle('---\ntitle: 이름\n---\n# 다른 이름\n', 'a.md').ko).toBe('이름')
    expect(docTitle("---\ntitle: { ko: 이름, en: 'Name' }\n---\n", 'a.md')).toEqual({ ko: '이름', en: 'Name' })
    expect(docTitle('글만\n', 'x/a.md').ko).toBe('a.md')
  })
  it('누가 받는지는 받는 파일에서 센다', () => {
    const d = guideDocs()
    // 중앙은 AGENTS.md에서 「Working principles」 절만 받는다 (명세 133 PR 6b)
    expect(d.agents!.envs).toEqual(['central', 'app', 'outside'])
    expect(d.rules.map((r) => [path.basename(r.path), r.envs])).toEqual([['dev-period.md', ['central', 'project', 'library', 'app']], ['development.md', ['app', 'outside']], ['management.md', ['app', 'outside']], ['research-use.md', ['project', 'library']], ['working.md', ['central', 'app', 'outside']]])
  })
  it('개발 기간 규칙을 끄면 그 글은 아무도 받지 않는다고 보인다', () => {
    const of = (on?: boolean) => guideDocs(undefined, on).rules.find((r) => ADMIN_FILES.includes(r.path))!.envs
    expect(of(false)).toEqual([])
    expect(of(true)).toEqual(['central', 'project', 'library', 'app'])
  })
  it('글이 없는 앱에서도 멈추지 않는다', async () => {
    const root = path.join(tmp, 'empty'); fs.mkdirSync(root, { recursive: true })
    expect(guideDocs(root)).toEqual({ agents: null, forms: [], rules: [], skills: [], design: null, manage: [], about: [] })
    for (const id of AGENT_ENVS) expect((await agentEnvironment(id, { root, work: root, boxed: false, appBoxed: false })).id).toBe(id)
  })
})
