// 새 프로젝트 창 (명세 171): 함께 정한 것 저장 · 유형 목록 · 이미 있는 프로젝트 · GitHub에 먼저 묻기 · 새 대화의 시작 값
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { ProjectChatStart } from '@rw/core/contract/research'
import { withProjectStart } from './agentStartTrust.js'
import { writeStatusFor } from './agentStatus.js'
import { buildApp } from './app.js'
import { parseGitHubRepo } from './clone.js'
import { askGitHubProject } from './githubProject.js'
import type { RepoIO } from './githubRepos.js'
import { Registry } from './registry.js'
import { Workbench } from './workbench.js'

let tmp: string
let app: ReturnType<typeof buildApp>
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-setup-'))
  app = buildApp({ configDir: path.join(tmp, 'config') })
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
const post = async (url: string, payload: object) => { const r = await app.inject({ method: 'POST', url, payload }); return { code: r.statusCode, body: r.json() } }
const parent = () => path.join(tmp, 'projects')
const kinds = async () => (await app.inject({ method: 'GET', url: '/api/project-kinds' })).json().kinds

describe('만들 때 함께 정한 것', () => {
  it('research.yaml · 규칙 파일 · 이 컴퓨터의 설정에 나눠 쓴다', async () => {
    expect((await post('/api/project-kinds', { op: 'add', name: '강의' })).body.kinds).toContainEqual({ id: '강의', name: '강의', used: 0 })
    const { code, body } = await post('/api/researches/new', {
      title: '무역사', parent: parent(), question: '배경', summary: ' 조선  후기 무역 ', color: 'teal', kindName: '강의', fields: ['역사'],
      latexTemplate: 'prl', outputFormats: { report: 'pdf' }, rules: '표에는 단위를 적는다', chat: { agent: 'codex', trust: 'read' },
    })
    expect(code, JSON.stringify(body)).toBe(200)
    expect(body).toMatchObject({ title: '무역사', kind: 'research', kindName: '강의', color: 'teal', fields: ['역사'], chat: { agent: 'codex', trust: 'read' } })
    const wb = new Workbench(path.join(body.path, 'workbench'))
    expect(wb.readResearch()).toMatchObject({ question: '배경', summary: '조선 후기 무역', latexTemplate: 'prl', outputFormats: { report: 'pdf' }, agentStatus: true })
    const rule = fs.readFileSync(path.join(wb.root, 'rules/project.md'), 'utf8')
    expect(rule).toContain('표에는 단위를 적는다')
    expect(rule).toMatch(/^# /m)
    expect((await kinds()).find((k: { id: string }) => k.id === '강의').used).toBe(1)
  })
  it('받지 않을 값이면 폴더도 등록도 남기지 않는다', async () => {
    for (const bad of [{ summary: '가'.repeat(81) }, { kindName: '없는 유형' }, { latexTemplate: 'nope' }, { image: 'a.png' }, { image: 'figure:none' }]) {
      expect((await post('/api/researches/new', { title: '나쁜 값', parent: parent(), ...bad })).code, JSON.stringify(bad)).toBeGreaterThanOrEqual(400)
      expect(fs.existsSync(path.join(parent(), '나쁜-값'))).toBe(false)
    }
    expect((await app.inject({ method: 'GET', url: '/api/researches' })).json().researches.map((r: { title: string }) => r.title)).not.toContain('나쁜 값')
    expect((await app.inject({ method: 'GET', url: '/api/research-removed' })).json().removed).toEqual([])
  })
  it('이미 프로젝트가 있는 폴더는 원래 내용을 알려 주고, 보낸 값으로 덮어쓰지 않는다', async () => {
    const dir = path.join(tmp, 'there')
    fs.mkdirSync(path.join(dir, 'workbench'), { recursive: true })
    const yaml = 'title: 원래 제목\nquestion: 원래 설명\nsummary: 원래 짧은 설명\n'
    fs.writeFileSync(path.join(dir, 'workbench/research.yaml'), yaml)
    expect((await post('/api/researches/inspect', { path: dir })).body.project).toEqual({ title: '원래 제목', question: '원래 설명', summary: '원래 짧은 설명' })
    expect((await post('/api/researches', { path: dir, title: '새 제목', summary: '새 설명', rules: '새 규칙', color: 'pink' })).body.color).toBeUndefined()
    expect(fs.readFileSync(path.join(dir, 'workbench/research.yaml'), 'utf8')).toBe(yaml)
    expect(fs.existsSync(path.join(dir, 'workbench/rules'))).toBe(false)
  })
})

describe('유형 목록', () => {
  it('이름을 고치면 그 유형인 프로젝트가 따라가고, 쓰는 것과 처음 둘은 지우지 않는다', async () => {
    expect((await post('/api/project-kinds', { op: 'rename', id: '강의', name: '수업' })).code).toBe(200)
    const row = (await app.inject({ method: 'GET', url: '/api/researches' })).json().researches.find((r: { title: string }) => r.title === '무역사')
    expect(row.kindName).toBe('수업')
    expect((await post('/api/project-kinds', { op: 'remove', id: '수업' })).code).toBe(409)
    expect((await post('/api/project-kinds', { op: 'remove', id: 'work' })).code).toBe(400)
    expect((await post('/api/project-kinds', { op: 'add', name: '수업' })).code).toBe(409)
    expect((await post('/api/project-kinds', { op: 'add', name: '업무' })).code).toBe(409)
    await post('/api/project-kinds', { op: 'rename', id: 'work', name: '회사 일' })
    expect(await kinds()).toEqual([{ id: 'research', used: 1 }, { id: 'work', name: '회사 일', used: 0 }, { id: '수업', name: '수업', used: 1 }])
    await post('/api/project-kinds', { op: 'rename', id: 'work', name: '업무' })
    expect((await kinds())[1]).toEqual({ id: 'work', used: 0 })
    // 유형만 보내는 옛 화면: 더한 유형이 풀린다. 이름은 목록에 남아 다시 고를 수 있다
    expect((await app.inject({ method: 'PATCH', url: `/api/researches/${row.id}`, payload: { kind: 'work' } })).json()).not.toHaveProperty('kindName')
    expect((await kinds())[2]).toEqual({ id: '수업', name: '수업', used: 0 })
  })
  it('다시 읽어도 남고, 새 대화의 시작 값만 고치면 컴퓨터 사이에 맞추는 때를 바꾸지 않는다', () => {
    const r = new Registry(path.join(tmp, 'config')), row = r.list().find((x) => x.title === '무역사')!
    expect(r.kinds().map((k) => k.id)).toEqual(['research', 'work', '수업'])
    const at = r.sharedProfile(row.id)?.profileAt
    r.setProfile(row.id, { chat: { model: 'opus' } })
    expect(new Registry(path.join(tmp, 'config')).chatStart(row.id)).toEqual({ model: 'opus' })
    expect(r.sharedProfile(row.id)?.profileAt).toBe(at)
    r.setProfile(row.id, { chat: null })
    expect(r.chatStart(row.id)).toBeUndefined()
  })
})

describe('저장소에 프로젝트가 있는지 받기 전에 묻기', () => {
  const repo = parseGitHubRepo('github.com/me/notes')!
  const io = (reply: (url: string, token: string) => unknown): RepoIO => ({
    run: async () => { throw new Error('not signed in') }, exists: () => false,
    getJson: async (url, token) => { const r = reply(url.replace('https://api.github.com/', ''), token); if (r === undefined) throw new Error('GitHub 404'); return r },
  })
  const file = (text: string) => ({ content: Buffer.from(text).toString('base64') })
  it('있으면 원래 내용, 없으면 null, 저장소를 볼 수 없으면 묻지 못함', async () => {
    expect(await askGitHubProject(io((u) => u.endsWith('research.yaml') ? file('title: 노트\nquestion: 왜\nsummary: 짧게\n') : {}), repo, 'T')).toEqual({ asked: true, project: { title: '노트', question: '왜', summary: '짧게' } })
    expect(await askGitHubProject(io((u) => u.endsWith('research.yaml') ? undefined : {}), repo, 'T')).toEqual({ asked: true, project: null })
    expect(await askGitHubProject(io(() => undefined), repo, 'T')).toEqual({ asked: false })
  })
  it('로그인이 없으면 토큰 없이 묻고, 읽지 못하는 글이어도 프로젝트가 있는 것으로 본다', async () => {
    const tokens: string[] = []
    expect(await askGitHubProject(io((u, token) => { tokens.push(token); return u.endsWith('research.yaml') ? file('a: [') : {} }), repo, null)).toEqual({ asked: true, project: { title: 'notes', question: '' } })
    expect(tokens).toEqual([''])
  })
})

describe('이 프로젝트의 새 대화가 시작하는 값', () => {
  const b = { rid: 'p', text: 'x' }
  it('주 대화의 에이전트는 직접 선택, 프로젝트, 앱 기본값 순으로 고른다', () => {
    const o = { own: true, settings: { ...DEFAULT_AGENT_SETTINGS, agent: 'codex' as const } }
    expect(withProjectStart(b, 'project', undefined, o).agent).toBe('codex')
    expect(withProjectStart(b, 'project', { trust: 'read' }, o)).toMatchObject({ agent: 'codex', write: 'read' })
    expect(withProjectStart(b, 'project', { agent: 'claude-code' }, o).agent ?? 'claude-code').toBe('claude-code')
    expect(withProjectStart({ ...b, agent: 'gemini' }, 'project', { agent: 'codex' }, o).agent).toBe('gemini')
    expect(withProjectStart(b, 'sub', undefined, o)).toBe(b)
    expect(withProjectStart(b, 'project', undefined, { settings: o.settings })).toBe(b)
  })
  it('직접 고른 것이 앞서고, 다른 에이전트로 열면 모델은 넣지 않는다', () => {
    const start = { model: 'sonnet', effort: 'high' as const, trust: 'plan' as const }
    expect(withProjectStart(b, 'project', start)).toEqual({ ...b, model: 'sonnet', effort: 'high', write: 'notes', mode: 'plan' })
    expect(withProjectStart({ ...b, model: 'opus', mode: 'ask' }, 'project', start)).toEqual({ ...b, model: 'opus', effort: 'high', mode: 'ask' })
    expect(withProjectStart({ ...b, agent: 'codex' }, 'project', start)).toEqual({ ...b, agent: 'codex', write: 'notes', mode: 'ask' })
    expect(withProjectStart(b, 'sub', start)).toBe(b)
  })
  it('더한 에이전트(x-이름)도 고를 수 있다', () => {
    const start = ProjectChatStart.parse({ agent: 'x-Grok', model: 'default' })
    expect(withProjectStart(b, 'project', start, { own: true })).toEqual({ ...b, agent: 'x-Grok', model: 'default' })
    expect(ProjectChatStart.safeParse({ agent: 'Grok' }).success).toBe(false)
  })
  it('Codex는 격리가 없는 대화의 권한보다 넓게 시작하지 않고, 주 대화만 프로젝트의 에이전트로 연다', () => {
    const start = { agent: 'codex' as const, trust: 'auto' as const }
    expect(withProjectStart(b, 'project', start, { own: true, settings: DEFAULT_AGENT_SETTINGS })).toEqual({ ...b, agent: 'codex' })
    expect(withProjectStart(b, 'project', { ...start, trust: 'read' }, { settings: DEFAULT_AGENT_SETTINGS })).toEqual({ ...b, write: 'read' })
  })
})

it('STATUS.md는 기본으로 쓰되, 옛 저장소에 올리지 않은 파일로 보이지 않게 한다', async () => {
  const dir = path.join(tmp, 'old-repo')
  fs.mkdirSync(path.join(dir, 'workbench'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'workbench/research.yaml'), 'title: 옛 것\n')
  execFileSync('git', ['init', '-q', dir])
  execFileSync('git', ['-C', dir, 'add', '.'])
  const r = new Registry(path.join(tmp, 'config-old')), { id } = r.register(dir)
  expect((await writeStatusFor(r, id))?.written).toBe(true)
  expect(execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' })).toBe('A  workbench/research.yaml\n')
})

describe('만들다 하나를 쓰지 못했을 때', () => {
  it('있는 폴더를 등록한 뒤 하나를 쓰지 못해도 나머지는 쓰고, 쓰지 못한 것을 알린다', async () => {
    const dir = path.join(tmp, 'half')
    fs.mkdirSync(dir)
    const full = vi.spyOn(app.registry, 'setProfile').mockImplementation(() => { throw new Error('disk full') })
    const { code, body } = await post('/api/researches', { path: dir, title: '반쪽', createWorkbench: true, summary: '짧게', rules: '단위를 적는다', color: 'pink' })
    full.mockRestore()
    expect(code, JSON.stringify(body)).toBe(200)
    expect(body.title).toBe('반쪽')
    expect(body.unset).toEqual([expect.stringContaining('disk full')])
    expect(new Workbench(path.join(dir, 'workbench')).readResearch().summary).toBe('짧게')
    expect(fs.existsSync(path.join(dir, 'workbench/rules/project.md'))).toBe(true)
  })
})
