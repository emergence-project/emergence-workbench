// 노트를 운영 문서로 옮기기 (명세 158 PR 3): 없어지는 것을 먼저 보이고, 사용자만 옮기고, 되돌린다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { NoteToDocMoved, NoteToDocPlan } from '@rw/core/contract/research'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const AGENT = { 'x-rw-agent': 'claude-code' }, URL = '/api/researches/p/project-docs/note'
const NOTE = 'workbench/notes/symbols/note.md', OTHER = 'workbench/notes/other/note.md', DOC = 'workbench/operations/symbols.md'

let tmp: string, repo: string, app: ReturnType<typeof buildApp>
const abs = (f: string) => path.join(repo, f), text = (f: string) => fs.readFileSync(abs(f), 'utf8'), there = (f: string) => fs.existsSync(abs(f))
const put = (f: string, body: string) => { fs.mkdirSync(path.dirname(abs(f)), { recursive: true }); fs.writeFileSync(abs(f), body) }
const call = async <T>(url: string, payload: object, headers = {}, status = 200): Promise<T> => { const r = await app.inject({ method: 'POST', url, headers, payload }); expect(r.statusCode, r.body).toBe(status); return r.json<T>() }
const preview = (folder: string | null = null) => call<NoteToDocPlan>(`${URL}/preview`, { note: NOTE, folder })
const move = async (folder: string | null = null) => call<NoteToDocMoved>(URL, { note: NOTE, folder, plan: (await preview(folder)).plan })
const BODY = 'My paragraph about the symbols in this project.\n\nAgent paragraph with the second half of the table.\n\nSee [Other](../other/note.md) and [[Other]].\n'

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-n2d-')); repo = path.join(tmp, 'mac')
  const remote = path.join(tmp, 'r.git')
  g(tmp, 'init', '-q', '--bare', '-b', 'main', remote); g(tmp, 'clone', '-q', remote, repo)
  g(repo, 'config', 'user.name', 'Researcher'); g(repo, 'config', 'user.email', 'me@example.com')
  put('workbench/research.yaml', 'title: P\n'); put('.gitignore', 'workbench/.trash/\n')
  put('workbench/topics.yaml', 'topics:\n  - id: t1\n    title: Topic\n')
  put(NOTE, 'My paragraph about the symbols in this project.\n'); put('workbench/notes/symbols/note.yaml', 'name: Symbols\ntopics: [t1]\ntask: old-task\nchecked: { hash: x, at: 2026-12-01 }\n')
  put('workbench/notes/symbols/plot.png', 'png')
  put(OTHER, 'Uses [[Symbols]].\n'); put('workbench/notes/other/note.yaml', 'name: Other\n')
  g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'mine')
  put(NOTE, BODY)
  g(repo, 'add', '.'); g(repo, '-c', 'user.name=Claude', '-c', 'user.email=claude@agents.emergence-workbench', 'commit', '-qm', 'Claude: add'); g(repo, 'push', '-q', '-u', 'origin', 'main')
  fs.mkdirSync(path.join(tmp, 'config')); fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `researches:\n  - id: p\n    path: ${repo}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') }); await app.ready()
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })

describe('노트를 운영 문서로', () => {
  it('C13: 옮기기 전에 없어지는 ✓와 휴지통에 남는 그림, 끊기는 링크를 보인다', async () => {
    const plan = await preview()
    expect(plan).toMatchObject({ checked: true, files: ['plot.png'], links: [{ doc: OTHER, title: 'Other' }] })
    expect(plan.refuse).toBeUndefined()
    expect(there(NOTE)).toBe(true)
  })

  it('본문은 폴더의 운영 문서가 되고 노트 폴더는 휴지통으로 간다. 되돌리면 그대로 돌아온다', async () => {
    const yaml = text('workbench/notes/symbols/note.yaml'), moved = await move('Tables')
    expect(moved).toMatchObject({ file: 'workbench/operations/Tables/symbols.md', title: 'Symbols', folder: 'Tables' })
    // 옮긴 글의 상대 링크는 앱 주소로, [[이름]]은 그대로
    expect(text(moved.file)).toBe(`# Symbols\n\n${BODY.replace('../other/note.md', '#/r/p/w/workbench%2Fnotes%2Fother%2Fnote.md')}`)
    expect(there('workbench/notes/symbols')).toBe(false)
    expect(fs.readdirSync(abs('workbench/.trash'))).toHaveLength(1)
    expect(text(OTHER)).toBe('Uses [[Symbols]].\n')
    await call('/api/docs/undo', { undo: moved.undo })
    expect([text(NOTE), text('workbench/notes/symbols/note.yaml'), text('workbench/notes/symbols/plot.png')]).toEqual([BODY, yaml, 'png'])
    expect(there(moved.file)).toBe(false)
    expect(fs.readdirSync(abs('workbench/.trash'))).toEqual([])
  })

  it('C6: 옮긴 뒤에도 사용자의 문단은 사용자의 것, 에이전트의 문단은 에이전트의 것이다', async () => {
    await move()
    expect(g(repo, 'log', '-1', '--format=%an')).toBe('Researcher')
    expect(g(repo, 'status', '--porcelain')).toBe('')
    const write = (old: string, next: string) => call<{ suggested?: number }>('/api/agent-edits/write', { target: { kind: 'note', rid: 'p', file: DOC }, baseHash: hashOf(text(DOC)), edits: [{ old, new: next }], agent: 'claude-code' }, AGENT)
    await write('second half', 'last half')
    expect(text(DOC)).toContain('last half')
    expect((await write('My paragraph', 'The paragraph')).suggested).toBe(1)
    expect(text(DOC)).toContain('My paragraph')
  })

  it('C5 · C11: 에이전트의 요청은 거절한다', async () => {
    const { plan } = await preview()
    await call(URL, { note: NOTE, folder: null, plan }, AGENT, 403)
    await call(`${URL}/preview`, { note: NOTE, folder: null }, AGENT, 403)
    expect(there(NOTE)).toBe(true)
  })

  it('C7: 그새 바뀐 노트, 잠긴 노트, 닫지 않은 기록이 있는 노트는 까닭을 보이고 그대로 둔다', async () => {
    const { plan } = await preview()
    put(NOTE, `${BODY}\nMore.\n`)
    await call(URL, { note: NOTE, folder: null, plan }, {}, 409)
    const r = await app.inject({ method: 'POST', url: '/api/researches/p/comments/note-symbols', payload: { title: 'Symbols', kind: '질문', text: 'Why?' } })
    expect(r.statusCode, r.body).toBeLessThan(300)
    expect((await preview()).refuse).toContain('닫지 않은 기록이 1개')
    fs.appendFileSync(abs('workbench/notes/symbols/note.yaml'), 'locked: true\n')
    expect((await preview()).refuse).toContain('잠긴')
    expect(there(NOTE)).toBe(true)
    expect(there(DOC)).toBe(false)
  })

  it('이미 쓰는 파일 이름이면 다른 이름으로 만든다', async () => {
    put('workbench/rules/symbols.md', '# Rule\n')
    expect((await move()).file).toBe('workbench/operations/symbols-2.md')
  })
})
