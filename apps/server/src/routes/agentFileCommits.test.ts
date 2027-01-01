import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AskedChats } from '../agentAsked.js'
import { buildApp } from '../app.js'
import { hashOf } from '../fsutil.js'
import { allManuscripts } from '../manuscript.js'
import { quietRunner } from '../testkit.js'
import { withRepoLock } from '../repoLock.js'
import { Workbench } from '../workbench.js'
import { WRITES } from './agentFileCommits.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-agentfiles-')) })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trimEnd()
const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
const agent = { 'x-rw-agent': 'claude-code' }
const NOTE = 'workbench/topics/t/n/note.md'

async function setup(name: string, research = '') {
  const remote = path.join(tmp, `${name}.git`), mac = path.join(tmp, `${name}-mac`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  execFileSync('git', ['clone', '-q', remote, mac], { stdio: 'ignore' })
  g(mac, 'config', 'user.name', 'Researcher'); g(mac, 'config', 'user.email', 'me@example.com')
  write(mac, NOTE, '# Note\n\nMine.\n'); write(mac, 'workbench/topics/t/n/note.yaml', 'name: Note\n'); write(mac, 'workbench/topics/t/topic.yaml', 'title: T\n')
  write(mac, 'paper/main.tex', '\\documentclass{article}\n\\newcommand{\\AA}{a}\n\\begin{document}\n\\input{sec}\nText \\cite{k}\n\\end{document}\n')
  write(mac, 'paper/sec.tex', 'Section\n'); write(mac, 'paper/refs.bib', '@article{k, title={K}}\n')
  const app = buildApp({ configDir: path.join(tmp, `${name}-config`), agentRunner: quietRunner })
  // 다른 사람 · 다른 프로그램이 요청이 도는 사이 파일을 바꾼다
  let meanwhile = () => {}
  app.addHook('preHandler', async (req) => { if (req.headers['x-rw-agent']) meanwhile() })
  const id = String((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: mac, createWorkbench: true } })).json().id)
  fs.appendFileSync(path.join(mac, 'workbench/research.yaml'), `topics: [t]\nsources:\n  manuscript: paper/main.tex\n${research}`)
  g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'init'); g(mac, 'push', '-q', '-u', 'origin', 'main')
  const pushed = async (from: string) => { for (let i = 0; i < 200 && g(remote, 'rev-parse', 'main') === from; i++) await new Promise((r) => setTimeout(r, 50)); await withRepoLock(mac, async () => undefined) }
  return { remote, mac, app, id, pushed, meanwhile: (f: () => void) => { meanwhile = f } }
}

describe('에이전트 요청이 쓴 파일만 커밋한다', () => {
  it('모든 라우트: 쓴 것은 빠짐없이 올리고, 그사이 남이 바꾼 파일은 올리지 않는다', async () => {
    const s = await setup('routes', 'task-format: 2\n')
    const seen = new Set<string>()
    let n = 0
    const call = async (key: string, url: string, payload: object, expected: string[]) => {
      seen.add(key)
      const from = g(s.remote, 'rev-parse', 'main')
      const secret = `private/run-${++n}.csv`
      s.meanwhile(() => write(s.mac, secret, 'secret\n'))
      const res = await s.app.inject({ method: key.startsWith('PATCH') ? 'PATCH' : 'POST', url: `/api/researches/${s.id}${url}`, headers: agent, payload })
      s.meanwhile(() => {})
      expect(res.statusCode, `${key} ${res.body}`).toBeLessThan(400)
      await s.pushed(from)
      const files = g(s.remote, 'show', '--name-status', '--no-renames', '--format=', 'main').split('\n').map((l) => l.replace('\t', ' '))
      expect(g(s.remote, 'log', '-1', '--format=%an|%s', 'main'), key).toContain(`Claude|Claude: ${WRITES[key]} `)
      for (const e of expected) expect(files.some((f) => new RegExp(e).test(f)), `${key}: ${e} in ${files.join(', ')}`).toBe(true)
      expect(files.filter((f) => !/^[AMD] workbench\//.test(f)), key).toEqual([])
      // 이 요청이 쓴 것 가운데 커밋하지 않고 남은 것이 없다: 남은 것은 남이 만든 파일뿐
      expect(g(s.mac, 'status', '--porcelain', '--untracked-files=all').split('\n').filter((l) => !l.startsWith('?? private/')), key).toEqual([])
      return res.json()
    }
    try {
      await call('POST /api/researches/:rid/notes', '/notes', { kind: 'note', name: '새 노트' }, ['note\\.md$', 'note\\.yaml$'])
      const manuscript = allManuscripts(new Workbench(path.join(s.mac, 'workbench'))).find((m) => m.main === 'paper/main.tex')!.key
      await call('POST /api/researches/:rid/notes', '/notes', { kind: 'note', name: 'From paper', from: manuscript }, ['main\\.tex$', 'sec\\.tex$', 'refs\\.bib$', 'macros\\.tex$', 'note\\.yaml$'])
      await call('PATCH /api/researches/:rid/notes/head', '/notes/head', { file: NOTE, patch: { topics: [] }, baseHash: (await s.app.inject({ url: `/api/researches/${s.id}/notes` })).json().notes.find((x: { file: string }) => x.file === NOTE).hash },
        ['^D workbench/topics/t/n/note\\.md', '^A workbench/notes/n/note\\.md', '^A workbench/notes/n/note\\.yaml'])
      const hash = (await s.app.inject({ url: `/api/researches/${s.id}/topics` })).json().hash
      await call('POST /api/researches/:rid/topics', '/topics', { title: 'New topic', baseHash: hash }, ['topic\\.yaml$', 'research\\.yaml$'])

      write(s.mac, 'private/made.txt', 'v1\n')
      await call('POST /api/researches/:rid/outputs', '/outputs', { path: 'private/made.txt', name: '결과.txt', chat: 'c1' }, ['output\\.yaml$', '/결과\\.txt$', '/1/결과\\.txt$'])
      write(s.mac, 'private/made.txt', 'v2\n')
      await call('POST /api/researches/:rid/outputs', '/outputs', { path: 'private/made.txt', name: '결과.txt', chat: 'c1' }, ['^M .*output\\.yaml$', '^M .*결과\\.txt$', '^A .*/2/결과\\.txt$'])

      await call('POST /api/researches/:rid/tasks', '/tasks', { title: 'Check a number', task: 'Run it.' }, ['^A workbench/tasks/'])
      const report = await call('POST /api/researches/:rid/task-reports', '/task-reports', { title: 'Report', chat: 'c1', summary: 'Done.' }, ['^A workbench/tasks/.*\\.md$'])
      await call('POST /api/researches/:rid/task-runs', '/task-runs', { taskId: report.taskId, requestId: 'r1', cmd: 'echo 1', result: '1' }, ['^A .*runs\\.jsonl$'])
      await call('POST /api/researches/:rid/task-runs', '/task-runs', { taskId: report.taskId, requestId: 'r2', cmd: 'echo 2', result: '2' }, ['^M .*runs\\.jsonl$'])
      await call('POST /api/researches/:rid/task-runs', '/task-runs', { chat: 'c2', title: 'Other', requestId: 'r3', cmd: 'echo 3', result: '3' }, ['^A .*\\.md$', '^A .*runs\\.jsonl$'])
      await call('POST /api/researches/:rid/task-attempts', '/task-attempts', { kind: 'start', taskId: report.taskId, requestId: 'a1', title: 'First', method: 'Grid', why: 'Baseline.' }, ['^A .*attempts\\.jsonl$'])
      await call('POST /api/researches/:rid/task-attempts', '/task-attempts', { kind: 'end', taskId: report.taskId, requestId: 'a2', of: 'A1', outcome: 'support', result: 'Fits.' }, ['^M .*attempts\\.jsonl$'])

      // 프로젝트 제안과 거르기 (명세 164): 앱 안 대화만 쓴다
      expect((await s.app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { proposals: { [s.id]: true } } })).statusCode).toBe(200)
      const chatId = async () => (await s.app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: s.id, text: 'hi' } })).json().chat.id as string
      const writer = await chatId(), screener = await chatId()
      const { proposal } = await call('POST /api/researches/:rid/proposals', '/proposals', { what: 'Check it', evidence: [{ kind: 'file', ref: 'paper/main.tex', says: 'x' }], expect: 'x', firstCheck: 'x', done: 'x', chat: writer }, ['^A workbench/proposals/'])
      vi.spyOn(AskedChats.prototype, 'askedOf').mockImplementation((id) => (id === screener ? { kind: 'proposals' } : undefined))
      await call('POST /api/researches/:rid/proposals/screen', '/proposals/screen', { chat: screener, items: [{ id: proposal.id, verdict: 'keep', reasons: ['x'] }] }, ['^M workbench/proposals/'])
      vi.restoreAllMocks()

      // 옛 형식의 보고와 지금 줄
      const yaml = path.join(s.mac, 'workbench/research.yaml')
      fs.writeFileSync(yaml, fs.readFileSync(yaml, 'utf8').replace('task-format: 2\n', ''))
      g(s.mac, 'commit', '-qam', 'old format'); g(s.mac, 'push', '-q')
      const { task } = await call('POST /api/researches/:rid/tasks', '/tasks', { title: 'Old', task: 'Run it.' }, ['^A workbench/tasks/'])
      const at = await call('POST /api/researches/:rid/tasks/:id/checkpoint', `/tasks/${task.id}/checkpoint`, { text: 'Half way', baseHash: task.hash }, ['^M workbench/tasks/'])
      await call('POST /api/researches/:rid/tasks/:id/report', `/tasks/${task.id}/report`, { kind: 'proposal', endCondition: ['It is 3'], baseHash: at.task.hash }, ['^M workbench/tasks/'])

      expect([...seen].sort()).toEqual(Object.keys(WRITES).sort())
      expect(g(s.remote, 'log', '--name-only', '--format=', 'main')).not.toContain('private/')
    } finally { await s.app.close() }
  }, 120_000)

  it('노트를 옮기는 요청: 그 폴더에 사람이 커밋하지 않은 고침이 있으면 옮긴 것을 커밋하지 않는다', async () => {
    const s = await setup('moved')
    try {
      write(s.mac, NOTE, '# Note\n\nMine, a draft.\n')
      const hash = (await s.app.inject({ url: `/api/researches/${s.id}/notes` })).json().notes.find((x: { file: string }) => x.file === NOTE).hash
      const head = g(s.mac, 'rev-parse', 'HEAD')
      expect((await s.app.inject({ method: 'PATCH', url: `/api/researches/${s.id}/notes/head`, headers: agent, payload: { file: NOTE, patch: { topics: [] }, baseHash: hash } })).statusCode).toBe(200)
      await new Promise((r) => setTimeout(r, 300)); await withRepoLock(s.mac, async () => undefined)
      expect(g(s.mac, 'rev-parse', 'HEAD')).toBe(head)
    } finally { await s.app.close() }
  }, 60_000)
})

describe('공부 주제에 건넨 작업물 (2027-01-01)', () => {
  it('라이브러리 저장소에 그 작업물과 장만 커밋한다', async () => {
    const s = await setup('study')
    try {
      const remote = path.join(tmp, 'study-lib.git'), lib = path.join(tmp, 'study-lib')
      execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]); execFileSync('git', ['clone', '-q', remote, lib], { stdio: 'ignore' })
      g(lib, 'config', 'user.name', 'Researcher'); g(lib, 'config', 'user.email', 'me@example.com')
      write(lib, 'study/nn.yaml', 'title: NN\nchapters:\n  - title: One\n'); g(lib, 'add', '.'); g(lib, 'commit', '-qm', 'init'); g(lib, 'push', '-q', '-u', 'origin', 'main')
      s.app.registry.setLibrary(lib)
      write(lib, 'private.txt', 'mine\n')
      const made = path.join(fs.mkdtempSync(path.join(tmp, 'made-')), 'plot.svg'), from = g(remote, 'rev-parse', 'main')
      fs.writeFileSync(made, '<svg xmlns="http://www.w3.org/2000/svg"/>')
      const r = await s.app.inject({ method: 'POST', url: `/api/researches/${encodeURIComponent('_study:nn')}/outputs`, headers: agent, payload: { path: made, chapter: 1 } })
      expect(r.statusCode, r.body).toBe(200)
      for (let i = 0; i < 200 && g(remote, 'rev-parse', 'main') === from; i++) await new Promise((x) => setTimeout(x, 50))
      const files = g(remote, 'show', '--name-only', '--format=', 'main').split('\n')
      expect(files).toContain('study/nn.yaml')
      expect(files.filter((f) => !f.startsWith('study/nn'))).toEqual([])
      expect(files.some((f) => f.endsWith('/plot.svg'))).toBe(true)
    } finally { await s.app.close() }
  }, 60_000)
})

describe('커밋을 기다리는 사이사람이 쓴 글은 에이전트 것으로 커밋하지 않는다', () => {
  it('note_edit의 커밋이 저장소 줄을 기다리는 사이 사람이 더한 문단은 커밋하지 않은 고침으로 남는다', async () => {
    const s = await setup('queued')
    try {
      let free = () => {}
      const held = withRepoLock(s.mac, () => new Promise<void>((r) => { free = r }))
      const from = g(s.remote, 'rev-parse', 'main')
      const target = { kind: 'note', rid: s.id, file: NOTE }
      const edit = async (text: string, more: string) => {
        const baseHash = hashOf(fs.readFileSync(path.join(s.mac, NOTE), 'utf8'))
        const r = await s.app.inject({ method: 'POST', url: '/api/agent-edits/write', headers: agent, payload: { target, baseHash, agent: 'claude', summary: more, edits: [{ old: text, new: `${text}\n\n${more}` }] } })
        expect(r.statusCode, r.body).toBe(200)
      }
      await edit('Mine.', 'Agent one.')
      await edit('Agent one.', 'Agent two.')
      fs.appendFileSync(path.join(s.mac, NOTE), '\nPerson, later.\n')
      await new Promise((r) => setTimeout(r, 200))
      free(); await held
      await s.pushed(from)
      expect(g(s.remote, 'show', `main:${NOTE}`)).toBe('# Note\n\nMine.\n\nAgent one.\n\nAgent two.')
      expect(g(s.remote, 'log', '-2', '--format=%an|%s', 'main')).toBe('Claude|Claude: Agent two.\nClaude|Claude: Agent one.')
      expect(g(s.mac, 'diff', '--', NOTE)).toContain('+Person, later.')
      expect(g(s.mac, 'blame', '--line-porcelain', '--', NOTE).split('\n').filter((l) => l.startsWith('author ')).at(-1)).toBe('author Not Committed Yet')
    } finally { await s.app.close() }
  }, 60_000)

  it('받은 제안도 같다: 승인한 문단만 제안 커밋에 들어가고, 그 뒤 쓴 문단은 남는다', async () => {
    const s = await setup('taken')
    try {
      const file = path.join(s.mac, NOTE)
      const post = (url: string, headers: Record<string, string>, payload: object) => s.app.inject({ method: 'POST', url, headers, payload })
      await post('/api/agent-edits/write', agent, { target: { kind: 'note', rid: s.id, file: NOTE }, baseHash: hashOf(fs.readFileSync(file, 'utf8')), agent: 'claude', edits: [{ old: 'Mine.', new: 'Mine, better.' }] })
      const [suggestion] = (await s.app.inject({ url: `/api/agent-edits/suggestions?scope=${s.id}` })).json().suggestions
      let free = () => {}
      const held = withRepoLock(s.mac, () => new Promise<void>((r) => { free = r }))
      const from = g(s.remote, 'rev-parse', 'main')
      expect((await post('/api/agent-edits/suggestions', {}, { id: suggestion.id, take: true })).statusCode).toBe(200)
      fs.appendFileSync(file, '\nPerson, later.\n')
      await new Promise((r) => setTimeout(r, 200))
      free(); await held
      await s.pushed(from)
      expect(g(s.remote, 'show', `main:${NOTE}`)).toBe('# Note\n\nMine, better.')
      expect(g(s.remote, 'log', '-1', '--format=%an|%b', 'main')).toBe('Researcher|Co-Authored-By: Claude <claude@agents.emergence-workbench>')
      expect(g(s.mac, 'diff', '--', NOTE)).toContain('+Person, later.')
    } finally { await s.app.close() }
  }, 60_000)

  it('새로 만든 파일도 같다: task_add의 커밋이 기다리는 사이 사람이 고친 글은 남는다', async () => {
    const s = await setup('queuedtask')
    try {
      let free = () => {}
      const held = withRepoLock(s.mac, () => new Promise<void>((r) => { free = r }))
      const from = g(s.remote, 'rev-parse', 'main')
      const { task } = (await s.app.inject({ method: 'POST', url: `/api/researches/${s.id}/tasks`, headers: agent, payload: { title: 'Check', task: 'Run it.' } })).json()
      const file = path.join(s.mac, 'workbench/tasks', `${task.id}.md`)
      const made = fs.readFileSync(file, 'utf8')
      fs.appendFileSync(file, '\nPerson, later.\n')
      await new Promise((r) => setTimeout(r, 200))
      free(); await held
      await s.pushed(from)
      expect(g(s.remote, 'show', `main:workbench/tasks/${task.id}.md`)).toBe(made.trimEnd())
      expect(fs.readFileSync(file, 'utf8')).toBe(`${made}\nPerson, later.\n`)
    } finally { await s.app.close() }
  }, 60_000)
})
