// 폴더가 통째로 없어진 것을 「지웠다」로 보지 않는다. 끊긴 맞추기 뒤에도 다음 맞추기가 된다 (임시 저장소만 쓴다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { backupWorkbenches, type BackupOptions } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-backup-guard-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()

const NOTE = 'workbench/notes/n/note.md'
/** 같은 개인 저장소를 쓰는 두 컴퓨터. 둘 다 프로젝트 p를 한 번 맞춘 상태 */
async function pair(name: string) {
  const remote = path.join(tmp, `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  const make = (m: string) => {
    const dir = path.join(tmp, `${name}-${m}`), copy = `${dir}-copy`
    fs.mkdirSync(dir); execFileSync('git', ['init', '-q', dir])
    const at = (f: string) => path.join(dir, f)
    return {
      dir, copy, at,
      read: (f: string) => (fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8') : null),
      write: (f: string, text: string) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text) },
      run: (o: Partial<BackupOptions> = {}) => backupWorkbenches({ dir: copy, remote, targets: [{ id: 'p', path: dir }], machine: m, now: new Date('2026-12-01T08:00:00Z'), ...o }),
    }
  }
  const [a, b] = [make('a'), make('b')]
  a.write('workbench/research.yaml', 'title: T\n'); a.write(NOTE, 'v1\n')
  await a.run(); await b.run()
  expect(b.read(NOTE)).toBe('v1\n')
  return { remote, a, b, files: () => g(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n').filter((f) => f.startsWith('p/')) }
}
const BOTH = ['p/workbench/notes/n/note.md', 'p/workbench/research.yaml']

describe('맞추기: 통째로 없어진 폴더', () => {
  it.each([['없음', false], ['비어 있음', true]])('workbench/ 폴더가 %s이면 그 프로젝트를 멈추고 알리며, GitHub와 다른 컴퓨터의 것은 지우지 않는다', async (_n, empty) => {
    const { a, b, files } = await pair(`gone-${empty}`)
    fs.rmSync(a.at('workbench'), { recursive: true })
    if (empty) fs.mkdirSync(a.at('workbench/notes'), { recursive: true })
    const r = await a.run()
    expect(r).toMatchObject({ projects: [], pulled: [], commit: null })
    expect(r.message).toContain('p')
    expect(r.message).toContain('workbench/')
    expect(r.error).toBeTruthy()
    expect(files()).toEqual(BOTH)
    expect(await b.run()).toMatchObject({ pulled: [] })
    expect(b.read(NOTE)).toBe('v1\n')
  })

  it('멈춘 사이 다른 컴퓨터가 고친 글을, 되돌아온 옛 폴더로 덮지 않는다', async () => {
    const { remote, a, b } = await pair('back')
    fs.renameSync(a.at('workbench'), a.at('away'))
    await a.run()
    b.write(NOTE, 'v2 from b\n'); await b.run()
    await a.run()
    fs.rmSync(a.at('workbench'), { recursive: true, force: true })
    fs.renameSync(a.at('away'), a.at('workbench'))
    expect(await a.run()).toMatchObject({ pulled: ['p/workbench/notes/n/note.md'], conflicts: [] })
    expect(a.read(NOTE)).toBe('v2 from b\n')
    expect(g(remote, 'show', `main:p/${NOTE}`)).toBe('v2 from b')
  })

  it('프로젝트 폴더가 통째로 빠져 있던 동안의 일도 같다', async () => {
    const { a, b } = await pair('offline')
    fs.renameSync(a.dir, `${a.dir}-away`)
    await a.run({ chats: { files: { x: '{}' } } })
    b.write(NOTE, 'v2 from b\n'); await b.run()
    await a.run({ chats: { files: { x: '{"n":1}' } } })
    fs.renameSync(`${a.dir}-away`, a.dir)
    await a.run()
    expect(a.read(NOTE)).toBe('v2 from b\n')
  })

  it('GitHub에서 프로젝트가 통째로 없어져도 이 컴퓨터의 글을 지우지 않고 다시 올린다', async () => {
    const { remote, b, files } = await pair('remote-gone')
    const other = path.join(tmp, 'remote-gone-other')
    execFileSync('git', ['clone', '-q', remote, other])
    fs.writeFileSync(path.join(other, 'README.md'), 'x\n'); g(other, 'add', '.')
    g(other, 'rm', '-rq', 'p'); g(other, 'commit', '-qm', 'rm'); g(other, 'push', '-q', 'origin', 'main')
    expect(await b.run()).toMatchObject({ pulled: [], pushed: true })
    expect(b.read(NOTE)).toBe('v1\n')
    expect(files()).toEqual(BOTH)
  })

  it.each([
    ['일지 하나가 새로 생김', { 'workbench/log/2026-12-01.md': '새 일지\n' }],
    ['앱이 뼈대를 다시 만듦', { 'workbench/research.yaml': 'title: 새로 만듦\n' }],
  ])('폴더가 없어진 뒤 %s: 남은 파일이 있어도 멈춘다', async (_n, left) => {
    const { a, b, files } = await pair(`left-${Object.keys(left)[0]!.length}`)
    fs.rmSync(a.at('workbench'), { recursive: true })
    for (const [f, text] of Object.entries(left)) a.write(f, text)
    expect(await a.run()).toMatchObject({ projects: [], commit: null, error: expect.stringContaining('workbench/') })
    expect(files()).toEqual(BOTH)
    await b.run()
    expect([b.read(NOTE), b.read('workbench/research.yaml')]).toEqual(['v1\n', 'title: T\n'])
  })

  it('절반 넘게 한꺼번에 없어지면 멈추고, 몇 개를 지우거나 폴더째 옮긴 것은 맞춘다', async () => {
    const { a, files } = await pair('many')
    for (let i = 0; i < 8; i++) a.write(`workbench/notes/m/${i}.md`, `글 ${i}\n`)
    await a.run()
    expect(files()).toHaveLength(10)
    fs.renameSync(a.at('workbench/notes/m'), a.at('workbench/moved')) // 옮긴 것: 글이 그대로 있다
    expect((await a.run()).error).toBeUndefined()
    expect(files().filter((f) => f.includes('/moved/'))).toHaveLength(8)
    for (let i = 0; i < 6; i++) fs.rmSync(a.at(`workbench/moved/${i}.md`))
    expect((await a.run()).error).toBeTruthy()
    expect(files()).toHaveLength(10)
    for (let i = 2; i < 6; i++) a.write(`workbench/moved/${i}.md`, `글 ${i}\n`)
    expect((await a.run()).error).toBeUndefined()
    expect(files()).toHaveLength(8)
  })

  it('멈춘 뒤 개인 저장소에서도 지우면 지운 것으로 받아들인다', async () => {
    const { remote, a, files } = await pair('meant')
    a.write('workbench/a.md', 'a\n'); await a.run()
    const other = path.join(tmp, 'meant-other')
    execFileSync('git', ['clone', '-q', remote, other])
    fs.rmSync(a.at('workbench'), { recursive: true }); a.write('workbench/fresh.md', 'f\n')
    expect((await a.run()).error).toBeTruthy()
    g(other, 'rm', '-rq', 'p'); fs.writeFileSync(path.join(other, 'README.md'), 'x\n'); g(other, 'add', '.'); g(other, 'commit', '-qm', 'rm'); g(other, 'push', '-q', 'origin', 'main')
    expect((await a.run()).error).toBeUndefined()
    expect(files()).toEqual(['p/workbench/fresh.md'])
  })

  it('받는 도중에 폴더가 없어지면 받은 파일만 남아도 지운 것으로 올리지 않는다', async () => {
    const { a, b, files } = await pair('vanish')
    b.write('workbench/new1.md', '1\n'); b.write('workbench/new2.md', '2\n'); await b.run()
    let n = 0
    const r = await a.run({ beforeWrite: () => { if (!n++) fs.rmSync(a.at('workbench'), { recursive: true }) } })
    expect(r).toMatchObject({ projects: [], commit: null, error: expect.any(String) })
    expect((await a.run()).error).toBeTruthy()
    expect(files()).toHaveLength(4)
    await b.run()
    expect(b.read(NOTE)).toBe('v1\n')
  })

  it('지난번 기록(사본)이 없어지면 다르게 바뀐 GitHub 글을 옆에 남긴다', async () => {
    const { remote, a, b } = await pair('base')
    b.write(NOTE, 'v2 from b\n'); await b.run()
    fs.rmSync(a.copy, { recursive: true })
    expect(await a.run()).toMatchObject({ conflicts: ['p/workbench/notes/n/note.md'] })
    expect([a.read(NOTE), a.read('workbench/notes/n/note.github-20261201.md')]).toEqual(['v1\n', 'v2 from b\n'])
    expect(g(remote, 'show', 'main:p/workbench/notes/n/note.github-20261201.md')).toBe('v2 from b')
    expect(fs.readdirSync(a.at('workbench')).sort()).toEqual(['notes', 'research.yaml']) // 같은 글은 사본이 없다
  })

  it('파일 하나를 지운 것은 전처럼 다른 컴퓨터에도 지워진다', async () => {
    const { a, b, files } = await pair('one')
    fs.rmSync(a.at(NOTE))
    expect(await a.run()).toMatchObject({ pushed: true })
    expect(files()).toEqual(['p/workbench/research.yaml'])
    expect(await b.run()).toMatchObject({ pulled: ['p/workbench/notes/n/note.md'] })
    expect(b.read(NOTE)).toBeNull()
  })

  it('맞추는 도중에 폴더가 없어져도 지운 것으로 올리지 않는다', async () => {
    const { a, b, remote, files } = await pair('midway')
    const other = path.join(tmp, 'midway-q') // 뒤에 맞추는 프로젝트: 이것을 받는 사이에 p의 폴더가 없어진다
    fs.mkdirSync(other)
    execFileSync('git', ['init', '-q', other])
    b.write(NOTE, 'v2\n'); await b.run({ targets: [{ id: 'p', path: b.dir }, { id: 'q', path: b.dir }] })
    await a.run()
    const both = [{ id: 'p', path: a.dir }, { id: 'q', path: other }]
    let hit = false
    await a.run({ targets: both, beforeWrite: () => { hit = true; fs.rmSync(a.at('workbench'), { recursive: true, force: true }) } })
    expect(hit).toBe(true)
    expect(files()).toEqual(BOTH)
    expect((await a.run({ targets: both })).error).toContain('workbench/')
    expect(files()).toEqual(BOTH)
    expect(g(remote, 'show', `main:p/${NOTE}`)).toBe('v2')
    await b.run()
    expect(b.read(NOTE)).toBe('v2\n')
  })
})

describe('맞추기: 끊긴 뒤', () => {
  it('복사하다 끊겨 사본이 어지러워도 다음 맞추기가 된다', async () => {
    const { a, b } = await pair('cut')
    b.write(NOTE, 'v2\n'); b.write('workbench/new.md', 'new\n'); await b.run()
    fs.writeFileSync(path.join(a.copy, 'p', NOTE), '반쪽')
    fs.writeFileSync(path.join(a.copy, 'p/workbench/new.md'), '반쪽') // 추적하지 않는 파일
    fs.rmSync(path.join(a.copy, 'p/workbench/research.yaml'))
    const r = await a.run()
    expect(r.error).toBeUndefined()
    expect([a.read(NOTE), a.read('workbench/new.md'), a.read('workbench/research.yaml')]).toEqual(['v2\n', 'new\n', 'title: T\n'])
  })

  it('끊긴 git이 남긴 오래된 잠금 파일은 치우고, 막 생긴 것은 둔다', async () => {
    const { a, b } = await pair('lock')
    b.write(NOTE, 'v2\n'); await b.run()
    const lock = path.join(a.copy, '.git/index.lock')
    fs.writeFileSync(lock, '')
    expect((await a.run()).error).toBeTruthy()
    expect(fs.existsSync(lock)).toBe(true)
    const old = new Date(Date.now() - 60 * 60_000)
    fs.utimesSync(lock, old, old)
    expect((await a.run()).error).toBeUndefined()
    expect(a.read(NOTE)).toBe('v2\n')
  })

  it('사본에 적어 둔 서버 설정은 어지러운 사본을 치워도 남고, 다른 컴퓨터가 더 늦게 정했으면 그것을 따른다', async () => {
    const { a, b } = await pair('server')
    writeServerConfig(a.copy, { machine: 'a', url: 'https://a.example' }, new Date('2026-12-01T01:00:00Z'))
    b.write(NOTE, 'v2\n'); await b.run()
    fs.writeFileSync(path.join(a.copy, 'p', NOTE), '반쪽')
    expect(await a.run()).toMatchObject({ pushed: true })
    await b.run()
    expect(readServerConfig([b.copy])).toMatchObject({ machine: 'a' })
    writeServerConfig(a.copy, { machine: 'a2', url: 'https://a.example' }, new Date('2026-12-01T02:00:00Z'))
    writeServerConfig(b.copy, { machine: 'b', url: 'https://b.example' }, new Date('2026-12-01T03:00:00Z'))
    await b.run()
    expect((await a.run()).error).toBeUndefined()
    expect(readServerConfig([a.copy])).toMatchObject({ machine: 'b' })
  })
})
