import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'
import { allManuscripts } from '../manuscript.js'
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
  const app = buildApp({ configDir: path.join(tmp, `${name}-config`) })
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
})
