import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { commitExact } from './exactCommit.js'
import { writeAtomic } from './fsutil.js'
import { collectInto, collectWrites, tracked, trackedMove, WriteLog } from './writeLog.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-exacttest-')) })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
const put = (dir: string, file: string, text: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
function repo(name: string, files: Record<string, string>): string {
  const dir = path.join(tmp, name)
  fs.mkdirSync(dir)
  g(dir, 'init', '-q', '-b', 'main'); g(dir, 'config', 'user.name', 'Researcher'); g(dir, 'config', 'user.email', 'me@example.com')
  for (const [f, text] of Object.entries(files)) put(dir, f, text)
  g(dir, 'add', '.'); g(dir, 'commit', '-qm', 'init')
  return dir
}
const wrote = (dir: string, file: string, text: string) => collectWrites(() => writeAtomic(path.join(dir, file), text)).writes
const commit = (dir: string, writes: Parameters<typeof commitExact>[1]) => commitExact(dir, writes, (r) => `Agent: ${r.length}`)
const status = (dir: string) => g(dir, 'status', '--porcelain').trimEnd().split('\n').filter(Boolean)
const committed = (dir: string) => g(dir, 'show', '--name-status', '--no-renames', '--format=', 'HEAD').trim().split('\n').map((l) => l.replace('\t', ' '))

describe('쓴 내용 그대로 커밋 (exactCommit)', () => {
  it('쓴 뒤 사람이 더한 글은 커밋하지 않은 고침으로 남고, 스테이징해 둔 다른 파일도 그대로다', async () => {
    const dir = repo('later', { '노트/하나.md': 'a\n', 'staged.md': 's\n' })
    put(dir, 'staged.md', 'staged by a person\n'); g(dir, 'add', 'staged.md')
    const writes = wrote(dir, '노트/하나.md', 'a\nagent\n')
    fs.appendFileSync(path.join(dir, '노트/하나.md'), 'person\n')
    expect((await commit(dir, writes))?.paths).toEqual(['노트/하나.md'])
    expect(g(dir, 'show', 'HEAD:노트/하나.md')).toBe('a\nagent\n')
    expect(g(dir, 'diff', '--', '노트/하나.md')).toContain('+person')
    expect(status(dir)).toEqual(['M  staged.md', ' M 노트/하나.md'])
  })

  it('길이가 같은 글로 바로 고쳐도 git이 고친 것으로 본다', async () => {
    const dir = repo('same', { 'a.md': 'x\n' })
    const writes = wrote(dir, 'a.md', 'agent!\n')
    put(dir, 'a.md', 'person\n')
    await commit(dir, writes)
    expect(g(dir, 'show', 'HEAD:a.md')).toBe('agent!\n')
    expect(status(dir)).toEqual([' M a.md'])
  })

  it('이어진 두 저장은 차례대로 커밋된다: 앞의 것이 커밋되기 전에 쓴 뒤의 것도 빠지지 않는다', async () => {
    const dir = repo('chain', { 'a.md': '1\n' })
    const first = wrote(dir, 'a.md', '1\n2\n'), second = wrote(dir, 'a.md', '1\n2\n3\n')
    await commit(dir, first)
    expect(g(dir, 'show', 'HEAD:a.md')).toBe('1\n2\n')
    await commit(dir, second)
    expect(g(dir, 'show', 'HEAD:a.md')).toBe('1\n2\n3\n')
    expect(status(dir)).toEqual([])
  })

  it('쓴 뒤 바로 또 고친 파일도 글자 수가 같은 다음 저장이 커밋된다 (12/29)', async () => {
    const dir = repo('twice', { 'a.md': 'aaaa\n' })
    const first = wrote(dir, 'a.md', 'bbbb\n'), second = wrote(dir, 'a.md', 'cccc\n')
    expect((await commit(dir, first))?.paths).toEqual(['a.md'])
    expect((await commit(dir, second))?.paths).toEqual(['a.md'])
    expect(status(dir)).toEqual([])
  })

  it('쓰기 전에 사람의 고침이 있던 파일 · 스테이징해 둔 파일 · 무시하는 파일 · 저장소 밖 파일은 커밋하지 않는다', async () => {
    const dir = repo('skip', { 'dirty.md': 'd\n', 'staged.md': 's\n', '.gitignore': '*.log\n' })
    put(dir, 'dirty.md', 'person\n')
    put(dir, 'staged.md', 'person\n'); g(dir, 'add', 'staged.md'); put(dir, 'staged.md', 's\n')
    const { writes } = collectWrites(() => {
      for (const f of ['dirty.md', 'staged.md', 'x.log', 'new.md']) writeAtomic(path.join(dir, f), 'agent\n')
      writeAtomic(path.join(tmp, 'outside.md'), 'agent\n')
    })
    expect((await commit(dir, writes))?.paths).toEqual(['new.md'])
    expect(g(dir, 'show', ':staged.md')).toBe('person\n')
  })

  it('지우기 · 새 폴더의 파일 · 이름의 [ ] · 바이너리 · 실행 권한', async () => {
    const dir = repo('kinds', { 'gone.md': 'g\n', 'a[1].md': 'x\n', 'a1.md': 'y\n' })
    put(dir, 'a1.md', 'person\n')
    const bin = Buffer.from([0, 255, 13, 10, 200])
    const { writes } = collectWrites(() => {
      const at = (f: string) => path.join(dir, f)
      tracked(at('gone.md'), () => fs.rmSync(at('gone.md')))
      writeAtomic(at('a[1].md'), 'agent\n')
      writeAtomic(at('깊은/폴더/그림.bin'), bin)
      tracked(at('run.sh'), () => fs.writeFileSync(at('run.sh'), '#!/bin/sh\n', { mode: 0o755 }))
    })
    await commit(dir, writes)
    expect(committed(dir).sort()).toEqual(['A run.sh', 'A 깊은/폴더/그림.bin', 'D gone.md', 'M a[1].md'])
    expect(execFileSync('git', ['show', 'HEAD:깊은/폴더/그림.bin'], { cwd: dir }).equals(bin)).toBe(true)
    expect(g(dir, 'ls-tree', 'HEAD', 'run.sh')).toMatch(/^100755/)
    expect(status(dir)).toEqual([' M a1.md'])
  })

  it('줄 끝 변환: 저장소에는 LF로 들어가고 CRLF 파일이 고친 것으로 남지 않는다', async () => {
    const dir = repo('eol', { '.gitattributes': '*.md text eol=crlf\n', 'a.md': 'one\r\n' })
    expect((await commit(dir, wrote(dir, 'a.md', 'one\r\ntwo\r\n')))?.paths).toEqual(['a.md'])
    expect(g(dir, 'show', 'HEAD:a.md')).toBe('one\ntwo\n')
    expect(status(dir)).toEqual([])
  })

  it('폴더를 옮길 때 그 안에 사람의 고침이 있으면 옮긴 것 모두 커밋하지 않는다', async () => {
    const dir = repo('move', { 'n/a/note.md': 'n\n', 'n/a/note.yaml': 'y\n', 'n/b/note.md': 'b\n', 'n/b/note.yaml': 'y\n' })
    put(dir, 'n/a/note.md', 'person\n')
    const move = (id: string) => collectWrites(() => {
      const from = path.join(dir, 'n', id), to = path.join(dir, 't', id)
      fs.mkdirSync(path.dirname(to), { recursive: true })
      trackedMove(from, to, () => fs.renameSync(from, to))
      writeAtomic(path.join(to, 'note.yaml'), 'agent\n')
    }).writes
    expect(await commit(dir, move('a'))).toBeNull()
    await commit(dir, move('b'))
    expect(committed(dir).sort()).toEqual(['A t/b/note.md', 'A t/b/note.yaml', 'D n/b/note.md', 'D n/b/note.yaml'])
  })

  it('저장소의 hook은 진짜 작업 폴더에서 돌고, 거절하면 커밋하지 않고 index도 그대로다', async () => {
    const dir = repo('hook', { 'ok.txt': 'ok\n' })
    fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\ntest -f ok.txt || exit 1\ngit diff --cached --name-only > .git/seen\n! git diff --cached | grep -q SECRET\n', { mode: 0o755 })
    expect((await commit(dir, wrote(dir, 'new.md', 'agent\n')))?.paths).toEqual(['new.md'])
    expect(fs.readFileSync(path.join(dir, '.git/seen'), 'utf8')).toBe('new.md\n')
    await expect(commit(dir, wrote(dir, 'bad.md', 'SECRET\n'))).rejects.toThrow()
    expect(status(dir)).toEqual(['?? bad.md'])
  })

  it('첫 커밋이 없는 저장소 · 하위 저장소 안의 파일', async () => {
    const dir = path.join(tmp, 'unborn')
    fs.mkdirSync(path.join(dir, 'sub'), { recursive: true })
    g(dir, 'init', '-q', '-b', 'main'); g(dir, 'config', 'user.name', 'R'); g(dir, 'config', 'user.email', 'me@example.com')
    g(path.join(dir, 'sub'), 'init', '-q')
    const { writes } = collectWrites(() => { writeAtomic(path.join(dir, 'a.md'), 'a\n'); writeAtomic(path.join(dir, 'sub/b.md'), 'b\n') })
    expect((await commit(dir, writes))?.paths).toEqual(['a.md'])
  })
})

describe('쓴 것 모으기 (writeLog)', () => {
  it('동시에 도는 두 일의 쓰기를 섞지 않고, 거둔 뒤의 쓰기는 받지 않는다', async () => {
    const dir = path.join(tmp, 'log'); fs.mkdirSync(dir)
    const one = new WriteLog(), two = new WriteLog()
    const work = (log: WriteLog, f: string) => collectInto(log, async () => { await new Promise((r) => setTimeout(r, 5)); writeAtomic(path.join(dir, f), f) })
    await Promise.all([work(one, 'one'), work(two, 'two')])
    expect(one.take().map((w) => path.basename(w.file))).toEqual(['one'])
    await work(one, 'late')
    expect(one.take()).toHaveLength(1)
  })

  it('한 요청의 두 쓰기 사이에 남이 고친 파일은 그 요청이 쓴 것으로 보지 않는다', () => {
    const f = path.join(tmp, 'between.md')
    const { writes } = collectWrites(() => { writeAtomic(f, '1'); fs.writeFileSync(f, 'someone'); writeAtomic(f, '2') })
    expect(writes[0]?.unsure).toBe(true)
  })
})
