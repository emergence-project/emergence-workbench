// 설정 › 라이브러리 관리의 「git 저장소로 시작」 (12/1)과 git을 쓸 수 없는 컴퓨터에서 저절로 git을 부르지 않는 것
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { BIG_FILE_BYTES, ignoreLine, previewStart, startLibraryGit } from './libraryGitStart.js'

const tmps: string[] = []
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-test-'))); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const gitOut = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
const env = { GIT_AUTHOR_NAME: 'Sample', GIT_AUTHOR_EMAIL: 'sample@example.com', GIT_COMMITTER_NAME: 'Sample', GIT_COMMITTER_EMAIL: 'sample@example.com' }
Object.assign(process.env, env)

/** 글 둘 · 작은 그림 · 큰 그림 · pdfs 폴더의 PDF 둘이 있는 라이브러리 */
function library(): string {
  const lib = path.join(tmp(), 'library')
  fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
  fs.mkdirSync(path.join(lib, 'figures'), { recursive: true })
  fs.mkdirSync(path.join(lib, 'pdfs/sub'), { recursive: true })
  fs.writeFileSync(path.join(lib, 'README.md'), '# Library\n')
  fs.writeFileSync(path.join(lib, 'concepts/a.md'), '# A\n')
  fs.writeFileSync(path.join(lib, 'figures/small.png'), Buffer.alloc(BIG_FILE_BYTES))
  fs.writeFileSync(path.join(lib, 'figures/big [1].png'), Buffer.alloc(BIG_FILE_BYTES + 1))
  fs.writeFileSync(path.join(lib, 'pdfs/a.pdf'), 'pdf')
  fs.writeFileSync(path.join(lib, 'pdfs/sub/b.pdf'), 'pdf')
  return lib
}
const committed = (lib: string) => gitOut(lib, 'ls-files').split('\n').filter(Boolean).sort()

describe('git 저장소로 시작', () => {
  it('pdfs/와 1MB 넘는 파일을 .gitignore에 적어 빼고 첫 커밋한다 (미리보기와 같은 계산)', async () => {
    const lib = library()
    const plan = await previewStart(lib)
    expect(plan).toEqual({ files: 4, pdfs: 2, big: ['figures/big [1].png'], add: ['/pdfs/', '/figures/big \\[1\\].png'] })
    // 미리보기는 라이브러리에 쓰지 않는다
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    expect(fs.existsSync(path.join(lib, '.gitignore'))).toBe(false)
    expect(await startLibraryGit(lib)).toEqual(plan)
    expect(committed(lib)).toEqual(['.gitignore', 'README.md', 'concepts/a.md', 'figures/small.png'])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    expect(gitOut(lib, 'branch', '--show-current').trim()).toBe('main')
    // 원격은 만들지 않는다
    expect(gitOut(lib, 'remote').trim()).toBe('')
    // 빠진 파일은 그대로 있다
    for (const f of ['pdfs/a.pdf', 'pdfs/sub/b.pdf', 'figures/big [1].png']) expect(fs.existsSync(path.join(lib, f))).toBe(true)
  })

  it('이미 있는 .gitignore에는 줄을 더하기만 하고, 이미 빠진 파일은 다시 적지 않는다', async () => {
    const lib = library()
    const before = '# mine\n*.log\npdfs/\n/figures/big [1].png'
    fs.writeFileSync(path.join(lib, '.gitignore'), before)
    fs.writeFileSync(path.join(lib, 'other.bin'), Buffer.alloc(BIG_FILE_BYTES + 10))
    fs.writeFileSync(path.join(lib, 'x.log'), 'log')
    const plan = await startLibraryGit(lib)
    // 「figures/big [1].png」 줄은 git 무늬로 [1]을 글자 하나로 읽어 그 파일을 가리지 못하므로 새 줄이 더해진다
    expect(plan.add).toEqual(['/figures/big \\[1\\].png', '/other.bin'])
    const after = fs.readFileSync(path.join(lib, '.gitignore'), 'utf8')
    expect(after.startsWith(before + '\n')).toBe(true)
    expect(after.endsWith('/figures/big \\[1\\].png\n/other.bin\n')).toBe(true)
    expect(committed(lib)).toEqual(['.gitignore', 'README.md', 'concepts/a.md', 'figures/small.png'])
  })

  it('경로를 무늬로 읽히지 않게 적는다', () => {
    expect(ignoreLine('a*b?.png')).toBe('/a\\*b\\?.png')
    expect(ignoreLine('#x/!y ')).toBe('/#x/!y\\ ')
    expect(() => ignoreLine('a\nb')).toThrow()
  })

  it('이미 저장소 · 다른 저장소 안 · 두 번 누름은 거절한다', async () => {
    const lib = library()
    const [a, b] = await Promise.allSettled([startLibraryGit(lib), startLibraryGit(lib)])
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected'])
    await expect(startLibraryGit(lib)).rejects.toMatchObject({ status: 409 })
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409 })

    const outer = tmp()
    gitOut(outer, 'init', '--quiet')
    const inner = path.join(outer, 'library'); fs.mkdirSync(inner); fs.writeFileSync(path.join(inner, 'a.md'), 'a')
    await expect(startLibraryGit(inner)).rejects.toMatchObject({ status: 409 })
    expect(fs.existsSync(path.join(inner, '.git'))).toBe(false)
    expect(fs.existsSync(path.join(inner, '.gitignore'))).toBe(false)
  })

  it('git을 쓸 수 없으면 git을 부르지 않고 거절한다', async () => {
    const lib = library()
    const keep = process.env.PATH
    process.env.PATH = ''
    try {
      await expect(previewStart(lib)).rejects.toMatchObject({ status: 409 })
      await expect(startLibraryGit(lib)).rejects.toMatchObject({ status: 409 })
    } finally { process.env.PATH = keep }
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })

  it('실패하면 방금 만든 .git만 치우고 .gitignore를 되돌린다 (다른 파일은 그대로)', async () => {
    const lib = library()
    fs.writeFileSync(path.join(lib, '.gitignore'), 'mine\n')
    // 커밋 단계에서 실패하게: 훅이 막는다 (전체 설정 대신 이 실행에만 주는 템플릿 폴더)
    const tpl = tmp()
    fs.mkdirSync(path.join(tpl, 'hooks'))
    fs.writeFileSync(path.join(tpl, 'hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    process.env.GIT_TEMPLATE_DIR = tpl
    try {
      await expect(startLibraryGit(lib)).rejects.toMatchObject({ status: 500 })
    } finally { delete process.env.GIT_TEMPLATE_DIR }
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    expect(fs.readFileSync(path.join(lib, '.gitignore'), 'utf8')).toBe('mine\n')
    for (const f of ['README.md', 'concepts/a.md', 'figures/small.png', 'figures/big [1].png', 'pdfs/a.pdf']) expect(fs.existsSync(path.join(lib, f))).toBe(true)
    // 다시 누를 수 있다
    expect((await startLibraryGit(lib)).files).toBe(4)
  })
})

describe('라이브러리 Git 길 (서버)', () => {
  const appWith = (lib: string, sandbox = false) => {
    const cfg = path.join(tmp(), 'config'); fs.mkdirSync(cfg)
    fs.writeFileSync(path.join(cfg, 'config.yaml'), `library: ${lib}\n`)
    return buildApp({ configDir: cfg, sandbox })
  }
  it('미리보기 · 시작 · 그 뒤 Git 줄', async () => {
    const lib = library()
    const a = appWith(lib)
    expect((await a.inject({ method: 'GET', url: '/api/library/repo' })).json()).toEqual({ repo: { state: 'none' } })
    const plan = (await a.inject({ method: 'GET', url: '/api/library/repo/start' })).json()
    expect(plan.files).toBe(4)
    const res = await a.inject({ method: 'POST', url: '/api/library/repo/start', payload: {} })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual(plan)
    expect((await a.inject({ method: 'GET', url: '/api/library/repo' })).json().repo).toMatchObject({ state: 'ok', branch: 'main', dirty: 0, untracked: 0 })
    // 두 번째는 거절
    expect((await a.inject({ method: 'POST', url: '/api/library/repo/start', payload: {} })).statusCode).toBe(409)
    await a.close()
  })
  it('예제 모드는 만들지 않는다', async () => {
    const lib = library()
    const a = appWith(lib, true)
    expect((await a.inject({ method: 'POST', url: '/api/library/repo/start', payload: {} })).statusCode).toBe(409)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    await a.close()
  })
  it('git을 쓸 수 없으면 Git 줄 · 첫 화면이 git을 부르지 않는다', async () => {
    const lib = library()
    const a = appWith(lib)
    const keep = process.env.PATH
    process.env.PATH = ''
    try {
      expect((await a.inject({ method: 'GET', url: '/api/library/repo' })).json()).toEqual({ repo: { state: 'none' }, gitMissing: true })
      const setup = await a.inject({ method: 'GET', url: '/api/setup' })
      expect(setup.statusCode).toBe(200)
      expect(setup.json().git).toEqual({ name: '', email: '' })
    } finally { process.env.PATH = keep }
    await a.close()
  })
})
