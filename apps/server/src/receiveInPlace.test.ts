// 새 컴퓨터가 라이브러리를 그 자리에서 받는 동안 저장한 글을 덮지 않는다. 받는 사이는 git 훅 · 필터로 흉내 낸다 (임시 저장소만 쓴다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adopt } from './accountSync.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-receive-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()
const NOW = new Date('2026-12-01T08:00:00Z')
const write = (dir: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text) }

/** GitHub에 있는 파일과, 이미 git 폴더인 이 컴퓨터의 라이브러리 */
function setup(name: string, theirs: Record<string, string>, mine: Record<string, string>) {
  const src = path.join(tmp, `${name}-src`), url = path.join(tmp, `${name}.git`), lib = path.join(tmp, name)
  for (const d of [src, lib]) { fs.mkdirSync(d); execFileSync('git', ['init', '-q', '-b', 'main', d]) }
  for (const [f, t] of Object.entries(theirs)) write(src, f, t)
  g(src, 'add', '.'); g(src, 'commit', '-qm', 'Library')
  execFileSync('git', ['clone', '-q', '--bare', src, url])
  for (const [f, t] of Object.entries(mine)) write(lib, f, t)
  return { url, lib, read: (f: string) => fs.readFileSync(path.join(lib, f), 'utf8'), names: () => fs.readdirSync(lib).filter((n) => n !== '.git').sort() }
}
const once = (lib: string, sh: string) => `#!/bin/sh\nif [ ! -e '${lib}.ran' ]; then : > '${lib}.ran'; ${sh}; fi\n`

describe('그 자리에서 받기', () => {
  it('견준 뒤에 저장한 글을 옆에 남긴다', async () => {
    const { url, lib, read, names } = setup('late', { 'a.md': 'github a\n', 'b.md': 'same\n' }, { 'a.md': 'local a\n', 'b.md': 'same\n' })
    fs.mkdirSync(path.join(lib, '.git/hooks'), { recursive: true })
    fs.writeFileSync(path.join(lib, '.git/hooks/post-index-change'), once(lib, `printf '받는 사이 저장한 글\\n' > '${lib}/b.md'`), { mode: 0o755 })
    expect(await adopt(lib, url, undefined, NOW)).toBe(true)
    expect(fs.existsSync(`${lib}.ran`)).toBe(true)
    expect(names()).toEqual(['a.md', 'a.this-computer-20261201.md', 'b.md', 'b.this-computer-20261201.md'])
    expect([read('a.md'), read('b.md')]).toEqual(['github a\n', 'same\n'])
    expect([read('a.this-computer-20261201.md'), read('b.this-computer-20261201.md')]).toEqual(['local a\n', '받는 사이 저장한 글\n'])
  })

  it('파일을 쓰는 도중에 저장한 글도, 같은 날 앞서 남긴 사본도 덮지 않는다', async () => {
    const { url, lib, read, names } = setup('during', { 'a.md': 'github a\n', 'b.md': 'github b\n' }, { 'a.md': 'local a\n', 'b.md': 'local b\n' })
    // a.md를 쓰는 순간(smudge) 앱이 b.md를 다시 저장한다
    fs.writeFileSync(`${lib}.sh`, once(lib, `printf '쓰는 사이 저장한 글\\n' > '${lib}/b.md'`) + 'cat\n', { mode: 0o755 })
    g(lib, 'config', 'filter.slow.smudge', `sh '${lib}.sh'`)
    fs.writeFileSync(path.join(lib, '.git/info/attributes'), 'a.md filter=slow\n')
    expect(await adopt(lib, url, undefined, NOW)).toBe(true)
    expect(names()).toEqual(['a.md', 'a.this-computer-20261201.md', 'b.md', 'b.this-computer-20261201-2.md', 'b.this-computer-20261201.md'])
    expect([read('a.md'), read('b.md')]).toEqual(['github a\n', 'github b\n'])
    expect([read('b.this-computer-20261201.md'), read('b.this-computer-20261201-2.md')]).toEqual(['local b\n', '쓰는 사이 저장한 글\n'])
    expect(g(lib, 'status', '--porcelain', '--untracked-files=no')).toBe('')
  })

  it('틀 그대로인 파일은 사본 없이 바꾸고, 폴더 자리에 있던 파일은 옆에 남긴다', async () => {
    const template = path.join(tmp, 'template')
    write(template, 'README.md', 'template\n')
    const { url, lib, read, names } = setup('shape', { 'README.md': 'github\n', 'notes/n.md': 'n\n' }, { 'README.md': 'template\n', notes: '파일이던 것\n', 'only.md': '여기에만\n' })
    expect(await adopt(lib, url, template, NOW)).toBe(true)
    expect(names()).toEqual(['README.md', 'notes', 'notes.this-computer-20261201', 'only.md'])
    expect([read('README.md'), read('notes/n.md'), read('notes.this-computer-20261201'), read('only.md')]).toEqual(['github\n', 'n\n', '파일이던 것\n', '여기에만\n'])
  })

  it('가리키는 곳이 없는 링크가 있어도 끝까지 받고 링크를 남긴다', async () => {
    const template = path.join(tmp, 'template-link')
    write(template, 'b.md', 'template\n')
    const { url, lib, read, names } = setup('link', { 'a.md': 'github a\n', 'b.md': 'github b\n' }, { 'a.md': 'local a\n' })
    fs.symlinkSync(path.join(tmp, 'nowhere'), path.join(lib, 'b.md'))
    expect(await adopt(lib, url, template, NOW)).toBe(true)
    expect([read('a.md'), read('b.md')]).toEqual(['github a\n', 'github b\n'])
    expect(names()).toContain('b.this-computer-20261201.md')
  })

  it('이 폴더에만 있던 커밋을 ref로 남긴다', async () => {
    const { url, lib } = setup('commits', { 'a.md': 'github\n' }, { 'a.md': 'v1\n', 'gone.md': '커밋했다가 지운 글\n' })
    g(lib, 'add', '.'); g(lib, 'commit', '-qm', 'one')
    g(lib, 'rm', '-q', 'gone.md'); g(lib, 'commit', '-qm', 'two')
    const old = g(lib, 'rev-parse', 'HEAD')
    expect(await adopt(lib, url, undefined, NOW)).toBe(true)
    expect(g(lib, 'for-each-ref', '--format=%(objectname)', 'refs/workbench/before-receive')).toBe(old)
    await adopt(lib, url, undefined, NOW) // 다시 받아도 새 ref가 생기지 않는다
    expect(g(lib, 'for-each-ref', '--format=%(objectname)', 'refs/workbench/before-receive')).toBe(old)
  })

  it('줄 끝을 바꾸는 저장소에서 같은 글을 다른 글로 보지 않는다', async () => {
    const { url, lib, names } = setup('eol', { 'a.md': 'one\ntwo\n' }, { 'a.md': 'one\r\ntwo\r\n' })
    g(lib, 'config', 'core.autocrlf', 'true')
    expect(await adopt(lib, url, undefined, NOW)).toBe(true)
    expect(names()).toEqual(['a.md'])
  })
})
