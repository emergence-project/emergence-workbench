import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { agentAuthor, commitAgentWrite, commitTakenSuggestion, repoTopOf } from './agentCommit.js'
import { buildApp } from './app.js'
import { writeAtomic } from './fsutil.js'
import { collectWrites } from './writeLog.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-agentcommit-')) })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }

/** 에이전트의 쓰기 하나 (앱의 쓰기 길 writeAtomic으로) */
const wrote = (dir: string, file: string, text: string) => collectWrites(() => writeAtomic(path.join(dir, file), text)).writes

function setup(name: string) {
  const remote = path.join(tmp, `${name}.git`)
  const mac = path.join(tmp, `${name}-mac`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  execFileSync('git', ['clone', '-q', remote, mac], { stdio: 'ignore' })
  g(mac, 'config', 'user.name', 'Researcher'); g(mac, 'config', 'user.email', 'me@example.com')
  write(mac, 'workbench/topics/t/n/note.md', '# Note\n\nMine.\n'); write(mac, 'workbench/topics/t/m/note.md', '# Other\n')
  g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'init'); g(mac, 'push', '-q', '-u', 'origin', 'main')
  return { remote, mac }
}

describe('에이전트 저장은 에이전트 이름으로 커밋 (11/8 15:16 ①)', () => {
  it('에이전트 이름을 git 작성자로', () => {
    expect(agentAuthor('claude')).toEqual({ name: 'Claude', email: 'claude@agents.emergence-workbench' })
    expect(agentAuthor('codex').name).toBe('Codex')
    expect(agentAuthor('x-Antigravity')).toEqual({ name: 'Antigravity', email: 'antigravity@agents.emergence-workbench' })
    expect(agentAuthor(undefined).name).toBe('Agent')
  })

  it('깨끗한 파일을 고치면 그 파일만 에이전트 이름으로 커밋해 올리고, 사람의 다른 고침은 그대로 둔다', async () => {
    const { remote, mac } = setup('clean')
    const note = path.join(mac, 'workbench/topics/t/n/note.md')
    write(mac, 'workbench/topics/t/m/note.md', '# Other\n\nhuman draft\n') // 다른 노트: 사람이 고치는 중
    expect(await repoTopOf(note)).toBe(fs.realpathSync(mac))
    const r = await commitAgentWrite(mac, wrote(mac, 'workbench/topics/t/n/note.md', '# Note\n\nMine.\n\nAgent paragraph.\n'), 'claude', 'add a paragraph')
    expect(r.pushed).toBe(true)
    expect(g(remote, 'log', '-1', '--format=%an <%ae>|%s', 'main')).toBe('Claude <claude@agents.emergence-workbench>|Claude: add a paragraph')
    expect(g(remote, 'show', '--name-only', '--format=', 'main')).toBe('workbench/topics/t/n/note.md')
    expect(fs.readFileSync(path.join(mac, 'workbench/topics/t/m/note.md'), 'utf8')).toContain('human draft')
    expect(g(mac, 'status', '--porcelain')).toBe('M workbench/topics/t/m/note.md')
    // blame: 사람 줄과 에이전트 줄이 갈린다
    const blame = g(mac, 'blame', '--line-porcelain', 'workbench/topics/t/n/note.md').split('\n').filter((l) => l.startsWith('author ')).map((l) => l.slice(7))
    expect(blame).toEqual(['Researcher', 'Researcher', 'Researcher', 'Claude', 'Claude'])
  })

  it('사람이 커밋하지 않은 고침이 있는 파일은 섞이므로 커밋하지 않는다', async () => {
    const { mac } = setup('dirty')
    const head = g(mac, 'rev-parse', 'HEAD')
    write(mac, 'workbench/topics/t/n/note.md', '# Note\n\nMine, edited.\n')
    expect((await commitAgentWrite(mac, wrote(mac, 'workbench/topics/t/n/note.md', '# Note\n\nMine, edited.\n\nAgent.\n'), 'claude')).commit).toBeNull()
    // 추적하지 않는 파일도 사람이 아직 올리지 않은 글이다
    write(mac, 'workbench/topics/t/n/new.md', 'untracked\n')
    expect((await commitAgentWrite(mac, wrote(mac, 'workbench/topics/t/n/new.md', 'untracked\n\nAgent.\n'), 'claude')).commit).toBeNull()
    expect(g(mac, 'rev-parse', 'HEAD')).toBe(head)
    expect(await repoTopOf('')).toBeNull()
  })

  it('받은 제안은 내 이름으로, 그 에이전트는 Co-Authored-By로 커밋한다 (11/16 ②)', async () => {
    const { remote, mac } = setup('taken')
    const writes = wrote(mac, 'workbench/topics/t/n/note.md', '# Note\n\nMine, as Claude suggested.\n')
    expect((await commitTakenSuggestion(mac, writes, 'claude', 'Note')).pushed).toBe(true)
    expect(g(remote, 'log', '-1', '--format=%an|%s|%b', 'main')).toBe('Researcher|제안 받기: Note|Co-Authored-By: Claude <claude@agents.emergence-workbench>')
  })
})

describe('에이전트가 MCP로 새로 만든 파일도 커밋 (12/16 결정, 안정성 검토 #6)', () => {
  const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)) }
  it('new_note · add_task가 만든 파일만 에이전트 이름으로 올리고, 사람의 커밋 안 한 파일과 화면에서 만든 것은 그대로 둔다', async () => {
    const { remote, mac } = setup('made')
    const app = buildApp({ configDir: path.join(tmp, 'made-config') })
    try {
      const id = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: mac, createWorkbench: true } })).json().id
      write(mac, 'workbench/topics/t/m/note.md', '# Other\n\nhuman draft\n')
      const before = g(remote, 'rev-parse', 'main')
      const agent = { 'x-rw-agent': 'claude-code' }
      const made = await app.inject({ method: 'POST', url: `/api/researches/${id}/notes`, headers: agent, payload: { kind: 'note', name: 'Agent note' } })
      expect(made.statusCode).toBe(200)
      await until(() => g(remote, 'rev-parse', 'main') !== before)
      expect(g(remote, 'log', '-1', '--format=%an|%s', 'main')).toMatch(/^Claude\|Claude: new note /)
      const files = g(remote, 'show', '--name-only', '--format=', 'main').split('\n')
      expect(files.length).toBeGreaterThan(0)
      expect(files.every((f) => !f.startsWith('workbench/topics/t/m/') && f !== 'research.yaml' && !f.startsWith('workbench/research.yaml'))).toBe(true)
      expect(g(mac, 'status', '--porcelain')).toContain('workbench/topics/t/m/note.md')

      const head = g(remote, 'rev-parse', 'main')
      expect((await app.inject({ method: 'POST', url: `/api/researches/${id}/tasks`, headers: agent, payload: { title: 'Check a number', task: 'Run it.' } })).statusCode).toBeLessThan(400)
      await until(() => g(remote, 'rev-parse', 'main') !== head)
      expect(g(remote, 'log', '-1', '--format=%s', 'main')).toMatch(/^Claude: add task workbench\/tasks\//)

      // 화면(사용자)에서 만든 노트는 에이전트 이름으로 커밋하지 않는다
      const last = g(remote, 'rev-parse', 'main')
      expect((await app.inject({ method: 'POST', url: `/api/researches/${id}/notes`, payload: { kind: 'note', name: 'My note' } })).statusCode).toBe(200)
      await new Promise((r) => setTimeout(r, 1500))
      expect(g(remote, 'rev-parse', 'main')).toBe(last)
    } finally { await app.close() }
  })
})
