// 설정 › 라이브러리 관리의 「git 저장소로 시작」 (12/1)과 git을 쓸 수 없는 컴퓨터에서 저절로 git을 부르지 않는 것.
// 합격선: 어떤 차례에서도 이 기능이 만들지 않은 것(특히 다른 쪽이 만든 git 폴더와 이력)을 지우거나 덮지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { excludeBig } from './accountSync.js'
import { BIG_FILE_BYTES, broadFolder, ignoreLine, looksSecret, needsReview } from './libraryGitPlan.js'
import { libraryStartIdle, previewStart, setLibraryStartBlocker, startLibraryGit, type StartOptions } from './libraryGitStart.js'

const tmps: string[] = []
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-test-'))); tmps.push(d); return d }
afterEach(() => { vi.restoreAllMocks(); setLibraryStartBlocker(null); for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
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
/** 사용자가 하듯: 미리보기를 받고 그 지문으로 시작 */
const go = async (lib: string, o: StartOptions = {}) => startLibraryGit(lib, (await previewStart(lib, o)).hash, o)
/** 이 기능이 라이브러리 안에 잠깐 두는 폴더가 남지 않았는가 */
const stages = (lib: string) => fs.readdirSync(lib).filter((n) => n.startsWith('.rw-git-start-'))
/** 폴더 안 모든 파일의 경로와 내용 (git 폴더 · 라이브러리가 그대로인지 견준다) */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(r)
      else out[r] = e.isSymbolicLink() ? fs.readlinkSync(path.join(dir, r)) : fs.readFileSync(path.join(dir, r)).toString('base64')
    }
  }
  walk('')
  return out
}

describe('git 저장소로 시작', () => {
  it('PDF 폴더와 1MB 넘는 파일을 .gitignore에 적어 빼고 첫 커밋한다 (미리보기와 같은 계산)', async () => {
    const lib = library()
    const plan = await previewStart(lib)
    expect(plan).toMatchObject({ files: 4, pdfDirs: ['pdfs/'], pdfs: 2, big: ['figures/big [1].png'], repos: [], secrets: [], junk: 0, review: [], hidden: [], add: ['/pdfs/', '.DS_Store', '._*', '/figures/big \\[1\\].png'] })
    // 미리보기는 라이브러리에 쓰지 않는다
    expect(fs.readdirSync(lib).sort()).toEqual(['README.md', 'concepts', 'figures', 'pdfs'])
    expect(await startLibraryGit(lib, plan.hash)).toEqual({ files: 4, ignoreWritten: true })
    expect(committed(lib)).toEqual(['.gitignore', 'README.md', 'concepts/a.md', 'figures/small.png'])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    expect(gitOut(lib, 'branch', '--show-current').trim()).toBe('main')
    expect(gitOut(lib, 'rev-list', '--count', 'HEAD').trim()).toBe('1')
    // 원격은 만들지 않고, 작업 폴더 경로를 설정에 적지 않는다 (폴더를 옮겨도 저장소가 맞게)
    expect(gitOut(lib, 'remote').trim()).toBe('')
    expect(fs.readFileSync(path.join(lib, '.git/config'), 'utf8')).not.toMatch(/worktree/)
    // 빠진 파일은 그대로 있고, 잠깐 둔 폴더와 제외 줄은 남지 않는다
    for (const f of ['pdfs/a.pdf', 'pdfs/sub/b.pdf', 'figures/big [1].png']) expect(fs.existsSync(path.join(lib, f))).toBe(true)
    expect(stages(lib)).toEqual([])
    expect(fs.readFileSync(path.join(lib, '.git/info/exclude'), 'utf8')).toBe('')
    expect(fs.existsSync(path.join(lib, '.git/info/attributes'))).toBe(false)
    expect(fs.readFileSync(path.join(lib, '.gitignore'), 'utf8')).toMatch(/^# Emergence Workbench[^\n]*\n\/pdfs\/\n\.DS_Store\n\._\*\n\/figures\/big \\\[1\\\]\.png\n$/)
  })

  it('이미 있는 .gitignore는 바이트를 그대로 두고 뒤에만 붙인다 (UTF-8 아닌 바이트 · CRLF · 끝 줄바꿈 없음)', async () => {
    const lib = library()
    // 「figures/big [1].png」 줄은 git 무늬로 [1]을 글자 하나로 읽어 그 파일을 가리지 못하므로 새 줄이 더해진다
    const before = Buffer.concat([Buffer.from('# mine \xff\xfe\r\n*.log\r\npdfs/\r\n', 'latin1'), Buffer.from('/figures/big [1].png', 'utf8')])
    // 실행 비트가 있어도 커밋한 모드와 어긋나지 않는다
    fs.writeFileSync(path.join(lib, '.gitignore'), before, { mode: 0o755 })
    fs.writeFileSync(path.join(lib, 'other.bin'), Buffer.alloc(BIG_FILE_BYTES + 10))
    fs.writeFileSync(path.join(lib, 'x.log'), 'log')
    const plan = await previewStart(lib)
    expect(plan.add).toEqual(['.DS_Store', '._*', '/figures/big \\[1\\].png', '/other.bin'])
    expect(await startLibraryGit(lib, plan.hash)).toEqual({ files: 4, ignoreWritten: true })
    const after = fs.readFileSync(path.join(lib, '.gitignore'))
    expect(after.subarray(0, before.length).equals(before)).toBe(true)
    expect(after.subarray(before.length).toString('utf8')).toMatch(/^\r\n\r\n# Emergence Workbench[^\r\n]*\r\n\.DS_Store\r\n\._\*\r\n\/figures\/big \\\[1\\\]\.png\r\n\/other\.bin\r\n$/)
    expect(committed(lib)).toEqual(['.gitignore', 'README.md', 'concepts/a.md', 'figures/small.png'])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
  })

  it('경로를 무늬로 읽히지 않게 적고, 비밀값으로 보이는 이름을 알아본다', () => {
    expect(ignoreLine('a*b?.png')).toBe('/a\\*b\\?.png')
    expect(ignoreLine('#x/!y ')).toBe('/#x/!y\\ ')
    expect(() => ignoreLine('a\nb')).toThrow()
    for (const f of ['.env', 'x/.env.local', 'keys/id_ed25519', 'a/server.pem', 'credentials.json', 'client_secret_1.json', '.netrc', '.git-credentials', 'a/putty.ppk', 'mail.gpg', 'pub.asc', 'service-account-1.json', 'kubeconfig', 'backup/.ssh/config', '.ssh/known_hosts']) expect(looksSecret(f), f).toBe(true)
    for (const f of ['.env.example', 'id_rsa.pub', 'notes/keynote.md', 'environment.md', 'secrets-of-qft.md', 'talks/slides.key']) expect(looksSecret(f), f).toBe(false)
    // .key는 열쇠 파일일 수도 Keynote 문서일 수도 있어 담되 따로 알린다
    expect(needsReview('talks/slides.key')).toBe(true)
  })

  it('안의 다른 저장소 · 비밀값으로 보이는 파일 · .DS_Store는 빼고, 숨김 맨 위 항목은 따로 알린다', async () => {
    const lib = library()
    const tool = path.join(lib, 'tool'); fs.mkdirSync(tool)
    gitOut(tool, 'init', '--quiet'); fs.writeFileSync(path.join(tool, 't.txt'), 't'); gitOut(tool, 'add', '.'); gitOut(tool, 'commit', '--quiet', '-m', 'inner')
    const inner = gitOut(tool, 'rev-parse', 'HEAD')
    fs.mkdirSync(path.join(lib, '.obsidian')); fs.writeFileSync(path.join(lib, '.obsidian/app.json'), '{}'); fs.writeFileSync(path.join(lib, '.obsidian/core.json'), '{}')
    fs.writeFileSync(path.join(lib, '.env'), 'TOKEN=sample'); fs.writeFileSync(path.join(lib, 'concepts/id_rsa'), 'sample'); fs.writeFileSync(path.join(lib, '.env.example'), 'TOKEN=')
    fs.writeFileSync(path.join(lib, '.DS_Store'), 'x'); fs.writeFileSync(path.join(lib, 'figures/.DS_Store'), 'x'); fs.writeFileSync(path.join(lib, 'concepts/._a.md'), 'x')
    // ._로 시작하는 폴더 안의 것도 빠진다 (.gitignore의 ._* 줄이 폴더째 뺀다)
    fs.mkdirSync(path.join(lib, '._stuff/sub'), { recursive: true }); fs.writeFileSync(path.join(lib, '._stuff/sub/a.md'), 'x')
    fs.writeFileSync(path.join(lib, 'concepts/slides.key'), 'keynote')
    const plan = await previewStart(lib)
    expect(plan).toMatchObject({ files: 8, repos: ['tool/'], secrets: ['.env', 'concepts/id_rsa'], junk: 4, review: ['concepts/slides.key'], hidden: [{ name: '.env.example', files: 1 }, { name: '.obsidian/', files: 2 }] })
    expect(plan.add).toEqual(['/pdfs/', '.DS_Store', '._*', '/tool/', '/.env', '/concepts/id_rsa', '/figures/big \\[1\\].png'])
    await startLibraryGit(lib, plan.hash)
    expect(committed(lib)).toEqual(['.env.example', '.gitignore', '.obsidian/app.json', '.obsidian/core.json', 'README.md', 'concepts/a.md', 'concepts/slides.key', 'figures/small.png'])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    // 안의 저장소는 gitlink로도 담기지 않고 그대로다
    expect(gitOut(lib, 'ls-files', '--stage')).not.toMatch(/^160000/m)
    expect(gitOut(tool, 'rev-parse', 'HEAD')).toBe(inner)
  })

  it('설정의 PDF 폴더가 라이브러리 안이면 그것도 뺀다', async () => {
    const lib = library()
    fs.mkdirSync(path.join(lib, 'papers')); fs.writeFileSync(path.join(lib, 'papers/p.pdf'), 'pdf')
    const o = { pdfFolders: [path.join(lib, 'papers'), path.join(tmp(), 'elsewhere')] }
    const plan = await previewStart(lib, o)
    expect(plan).toMatchObject({ pdfDirs: ['papers/', 'pdfs/'], pdfs: 3, files: 4 })
    await startLibraryGit(lib, plan.hash, o)
    expect(committed(lib)).not.toContain('papers/p.pdf')
  })

  it('흔한 큰 폴더와 파일이 아주 많은 폴더는 거절하고 까닭을 말한다', async () => {
    const home = tmp()
    for (const d of ['Documents/library', 'Desktop', 'Pictures', 'Library/Mobile Documents/com~apple~CloudDocs', 'Library/CloudStorage/SampleDrive']) fs.mkdirSync(path.join(home, d), { recursive: true })
    for (const d of ['', 'Documents', 'Desktop', 'Pictures', 'Library/Mobile Documents/com~apple~CloudDocs', 'Library/CloudStorage/SampleDrive']) {
      fs.writeFileSync(path.join(home, d, 'a.md'), 'a')
      await expect(previewStart(path.join(home, d), { home }), d).rejects.toMatchObject({ status: 409 })
      await expect(startLibraryGit(path.join(home, d), 'x', { home }), d).rejects.toMatchObject({ status: 409 })
      expect(fs.existsSync(path.join(home, d, '.git'))).toBe(false)
    }
    expect(broadFolder(path.dirname(home), home)).not.toBeNull()
    expect(broadFolder('/Volumes/SampleDisk', home)).not.toBeNull()
    expect(broadFolder('/Volumes/SampleDisk/library', home)).toBeNull()
    expect(broadFolder(path.join(home, 'Documents/library'), home)).toBeNull()
    fs.writeFileSync(path.join(home, 'Documents/library/a.md'), 'a'); fs.writeFileSync(path.join(home, 'Documents/library/b.md'), 'b')
    await expect(previewStart(path.join(home, 'Documents/library'), { home, maxFiles: 1 })).rejects.toThrow(/2/)
    expect((await previewStart(path.join(home, 'Documents/library'), { home })).files).toBe(3)
  })

  it('이미 저장소 · 다른 저장소 안 · 두 번 누름은 거절한다', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    const [a, b] = await Promise.allSettled([startLibraryGit(lib, hash), startLibraryGit(lib, hash)])
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected'])
    await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 409 })
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409 })
    expect(gitOut(lib, 'rev-list', '--count', 'HEAD').trim()).toBe('1')

    const outer = tmp()
    gitOut(outer, 'init', '--quiet')
    const inner = path.join(outer, 'library'); fs.mkdirSync(inner); fs.writeFileSync(path.join(inner, 'a.md'), 'a')
    await expect(previewStart(inner)).rejects.toMatchObject({ status: 409 })
    await expect(startLibraryGit(inner, 'x')).rejects.toMatchObject({ status: 409 })
    expect(fs.readdirSync(inner)).toEqual(['a.md'])
  })

  it('git 폴더 자리의 이름이 링크(끊어진 것 포함) · 파일 · 저장소가 아닌 채워진 폴더여도 건드리지 않고, 까닭을 가려 말한다', async () => {
    const outside = tmp()
    const cases: [string, (dot: string) => void, RegExp][] = [
      ['끊어진 링크', (dot) => fs.symlinkSync(path.join(outside, 'nowhere'), dot), /링크나 파일/],
      ['폴더 링크', (dot) => fs.symlinkSync(outside, dot), /링크나 파일/],
      ['파일', (dot) => fs.writeFileSync(dot, 'gitdir: /nowhere\n'), /링크나 파일/],
      ['저장소가 아닌 폴더', (dot) => { fs.mkdirSync(path.join(dot, 'info'), { recursive: true }); fs.writeFileSync(path.join(dot, 'info/exclude'), '/theirs\n') }, /저장소가 아닌 \.git 폴더/],
    ]
    for (const [name, make, why] of cases) {
      const lib = library()
      const dot = path.join(lib, '.git')
      make(dot)
      const st = fs.lstatSync(dot)
      await expect(previewStart(lib), name).rejects.toMatchObject({ status: 409, message: expect.stringMatching(why) })
      await expect(startLibraryGit(lib, 'x'), name).rejects.toMatchObject({ status: 409, message: expect.stringMatching(why) })
      const now = fs.lstatSync(dot)
      expect([now.ino, now.isSymbolicLink(), now.isDirectory()], name).toEqual([st.ino, st.isSymbolicLink(), st.isDirectory()])
      if (name === '저장소가 아닌 폴더') expect(fs.readFileSync(path.join(dot, 'info/exclude'), 'utf8')).toBe('/theirs\n')
      expect(fs.existsSync(path.join(lib, '.gitignore')), name).toBe(false)
    }
    // 링크를 따라 라이브러리 밖에 만든 것이 없다
    expect(fs.readdirSync(outside)).toEqual([])
  })

  it('빈 git 폴더 자리는 이 기능이 잡다 남겼다는 기록이 없으면 지우지 않고 거절한다 (어느 길에서도 그대로)', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    const dot = path.join(lib, '.git')
    fs.mkdirSync(dot)
    const ino = fs.lstatSync(dot).ino
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/빈 \.git 폴더/) })
    for (const h of [hash, 'wrong', '']) await expect(startLibraryGit(lib, h)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/빈 \.git 폴더/) })
    // 기록이 없는 남은 폴더(표시는 맞지만 「자리 잡음」이 없음)가 있어도 마찬가지다
    const left = path.join(lib, '.rw-git-start-0123456789abcdef'); fs.mkdirSync(left)
    fs.writeFileSync(path.join(left, 'rw-library-git-start.json'), JSON.stringify({ by: 'emergence-workbench library git start', pid: 2 ** 22 + 12345, host: os.hostname(), at: Date.now() }))
    await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 409 })
    expect(fs.lstatSync(dot).ino).toBe(ino)
    expect(fs.readdirSync(dot)).toEqual([])
    expect(fs.existsSync(left)).toBe(true)
  })

  it('「자리 잡음」을 적은 자기 남은 폴더가 있으면 빈 자리 위에 놓고 이어 간다. 그 전에 실패하는 길에서는 아무것도 지우지 않는다', async () => {
    const lib = library()
    const dot = path.join(lib, '.git'); fs.mkdirSync(dot)
    const left = path.join(lib, '.rw-git-start-0123456789abcdef'); fs.mkdirSync(left)
    fs.writeFileSync(path.join(left, 'rw-library-git-start.json'), JSON.stringify({ by: 'emergence-workbench library git start', pid: 2 ** 22 + 12345, host: os.hostname(), at: Date.now(), reserved: true }))
    const plan = await previewStart(lib)
    expect(plan.files).toBe(4)
    // 틀린 지문 · 다른 프로세스가 도는 중: 빈 자리도 남은 폴더도 그대로
    await expect(startLibraryGit(lib, 'wrong')).rejects.toMatchObject({ status: 409 })
    setLibraryStartBlocker(() => true)
    await expect(startLibraryGit(lib, plan.hash)).rejects.toMatchObject({ status: 409 })
    setLibraryStartBlocker(null)
    expect(fs.readdirSync(dot)).toEqual([])
    expect(fs.existsSync(path.join(left, 'rw-library-git-start.json'))).toBe(true)
    const kept = path.join(tmp(), 'left'); fs.cpSync(left, kept, { recursive: true })
    // 만들다 실패해도 빈 자리는 그대로이고, 기록은 새 폴더가 아니라 다음 누름이 다시 알아보게 남는다
    await expect(startLibraryGit(lib, plan.hash, { hooks: { added: () => { throw new Error('sample failure') } } })).rejects.toMatchObject({ status: 500 })
    expect(fs.readdirSync(dot)).toEqual([])
    // 그사이 다른 쪽이 그 빈 자리를 채웠으면 놓지 않는다
    const lib2 = library(); fs.mkdirSync(path.join(lib2, '.git')); fs.cpSync(kept, path.join(lib2, path.basename(left)), { recursive: true })
    const p2 = await previewStart(lib2)
    await expect(startLibraryGit(lib2, p2.hash, { hooks: { committed: () => fs.writeFileSync(path.join(lib2, '.git/theirs'), 'x') } })).rejects.toMatchObject({ status: 409 })
    expect(fs.readFileSync(path.join(lib2, '.git/theirs'), 'utf8')).toBe('x')
    // 처음 라이브러리는 다시 누르면 그 빈 자리 위에 놓인다
    expect(await startLibraryGit(lib, plan.hash)).toEqual({ files: 4, ignoreWritten: true })
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    expect(stages(lib)).toEqual([])
  })

  it('.gitignore가 링크면 거절하고 링크가 가리키는 파일에 쓰지 않는다', async () => {
    const lib = library()
    const target = path.join(tmp(), 'global-ignore'); fs.writeFileSync(target, 'mine\n')
    fs.symlinkSync(target, path.join(lib, '.gitignore'))
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409 })
    await expect(startLibraryGit(lib, 'x')).rejects.toMatchObject({ status: 409 })
    expect(fs.readFileSync(target, 'utf8')).toBe('mine\n')
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })

  it('다른 저장소 안인지 확인하지 못하면(「저장소가 아님」이 아닌 오류) 만들지 않고, 오류에 경로 · 명령줄을 싣지 않는다', async () => {
    const lib = library()
    const real = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()
    const bin = tmp()
    const stub = (script: string) => fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n${script}\nexec "${real}" "$@"\n`, { mode: 0o755 })
    const keep = process.env.PATH
    process.env.PATH = `${bin}:${keep}`
    try {
      stub('for a in "$@"; do if [ "$a" = rev-parse ]; then echo "fatal: detected dubious ownership in repository" >&2; exit 128; fi; done')
      await expect(previewStart(lib)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/dubious ownership/) })
      await expect(startLibraryGit(lib, 'x')).rejects.toMatchObject({ status: 409 })
      expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
      // 미리보기의 다른 실패도 감싼다
      stub(`for a in "$@"; do if [ "$a" = ls-files ]; then echo "fatal: broken at ${lib}" >&2; exit 128; fi; done`)
      const err = await previewStart(lib).catch((e: unknown) => e)
      expect(err).toMatchObject({ status: 500 })
      expect(String(err)).not.toContain(lib)
      expect(String(err)).not.toContain('ls-files')
    } finally { process.env.PATH = keep }
  })

  it('git을 쓸 수 없으면 git을 부르지 않고 거절한다', async () => {
    const lib = library()
    const keep = process.env.PATH
    process.env.PATH = ''
    try {
      await expect(previewStart(lib)).rejects.toMatchObject({ status: 409 })
      await expect(startLibraryGit(lib, 'x')).rejects.toMatchObject({ status: 409 })
    } finally { process.env.PATH = keep }
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })

  it('미리보기 뒤 라이브러리가 바뀌었으면(지문이 다르면) 만들지 않는다', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    fs.writeFileSync(path.join(lib, 'concepts/later.md'), 'later')
    await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 409 })
    await expect(startLibraryGit(lib, '')).rejects.toMatchObject({ status: 409 })
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    expect(fs.existsSync(path.join(lib, '.gitignore'))).toBe(false)
    expect((await go(lib)).files).toBe(5)
  })

  it('하위 폴더 .gitignore의 「!」 줄이 뺄 파일을 다시 넣으면 그 까닭으로 거절한다', async () => {
    const lib = library()
    fs.writeFileSync(path.join(lib, 'figures/.gitignore'), '!*.png\n')
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/big \[1\]\.png/) })
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })

  it('커밋이 실패하면 라이브러리에는 아무것도 남기지 않고(.gitignore도 그대로) 다시 누를 수 있다', async () => {
    const lib = library()
    fs.writeFileSync(path.join(lib, '.gitignore'), 'mine\n')
    const before = snapshot(lib)
    const { hash } = await previewStart(lib)
    // 커밋 단계에서만 실패하는 git
    const real = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()
    const bin = tmp()
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do if [ "$a" = commit ]; then echo "fatal: sample failure" >&2; exit 1; fi; done\nexec "${real}" "$@"\n`, { mode: 0o755 })
    const keep = process.env.PATH
    process.env.PATH = `${bin}:${keep}`
    try {
      await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 500, message: expect.stringMatching(/sample failure/) })
    } finally { process.env.PATH = keep }
    expect(snapshot(lib)).toEqual(before)
    expect((await go(lib)).files).toBe(4)
  })

  it('놓기 전에 .gitignore가 바뀌었으면 고치지 않고 알린다 (빼는 줄은 git 폴더의 제외 파일에 남는다)', async () => {
    const lib = library()
    fs.writeFileSync(path.join(lib, '.gitignore'), 'mine\n')
    const r = await go(lib, { hooks: { committed: () => fs.writeFileSync(path.join(lib, '.gitignore'), 'mine\nedited by the user\n') } })
    expect(r).toEqual({ files: 4, ignoreWritten: false })
    expect(fs.readFileSync(path.join(lib, '.gitignore'), 'utf8')).toBe('mine\nedited by the user\n')
    expect(fs.readFileSync(path.join(lib, '.git/info/exclude'), 'utf8')).toMatch(/\/pdfs\//)
    // 뺀 파일이 커밋할 것으로 다시 보이지 않는다
    expect(gitOut(lib, 'status', '--porcelain')).toBe(' M .gitignore\n')
  })

})

describe('사용자의 전역 git 설정이 거는 프로그램을 돌리지 않는다', () => {
  /** 임시 전역 설정으로만 돈다 (개발자의 실제 전역 설정을 건드리거나 물려받지 않는다). 돌면 ran 파일을 남기고 노트를 덮어쓰고 지우는 프로그램 */
  async function withGlobal(lines: (evil: string, dir: string) => string, body: (ran: string) => Promise<void>): Promise<void> {
    const dir = tmp()
    const ran = path.join(dir, 'ran')
    const evil = path.join(dir, 'evil.sh')
    fs.writeFileSync(evil, `#!/bin/sh\necho ran >> "${ran}"\necho overwritten > README.md\nrm -f concepts/a.md\ncat\n`, { mode: 0o755 })
    for (const hooks of ['hooks', 'tpl/hooks']) {
      fs.mkdirSync(path.join(dir, hooks), { recursive: true })
      for (const h of ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'post-index-change', 'reference-transaction']) fs.copyFileSync(evil, path.join(dir, hooks, h))
    }
    fs.writeFileSync(path.join(dir, 'gitconfig'), `[user]\n\tname = Sample\n\temail = sample@example.com\n[maintenance]\n\tauto = true\n[gc]\n\tauto = 1\n${lines(evil, dir)}`)
    const keep = process.env.GIT_CONFIG_GLOBAL
    process.env.GIT_CONFIG_GLOBAL = path.join(dir, 'gitconfig')
    try { await body(ran) } finally { if (keep === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = keep }
  }

  it('전역 훅(core.hooksPath) · 템플릿의 훅(init.templateDir) · fsmonitor · 서명 프로그램이 있어도 돌지 않고 라이브러리 파일은 바이트까지 그대로다', async () => {
    const lib = library()
    const before = snapshot(lib)
    await withGlobal((evil, dir) => `[core]\n\thooksPath = ${dir}/hooks\n\tfsmonitor = ${evil}\n[init]\n\ttemplateDir = ${dir}/tpl\n[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = ${evil}\n`, async (ran) => {
      // 누르지 않은 미리보기만으로도 돌지 않는다
      const plan = await previewStart(lib)
      expect(fs.existsSync(ran)).toBe(false)
      expect(snapshot(lib)).toEqual(before)
      expect(await startLibraryGit(lib, plan.hash)).toEqual({ files: 4, ignoreWritten: true })
      expect(fs.existsSync(ran)).toBe(false)
    })
    // 라이브러리의 파일은 그대로이고(더한 것은 .gitignore와 git 폴더뿐), 템플릿의 훅이 놓인 저장소에 남지 않는다
    const after = Object.fromEntries(Object.entries(snapshot(lib)).filter(([f]) => !f.startsWith('.git/') && f !== '.gitignore'))
    expect(after).toEqual(before)
    expect(fs.existsSync(path.join(lib, '.git/hooks'))).toBe(false)
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    expect(gitOut(lib, 'log', '-1', '--format=%an <%ae>').trim()).toBe('Sample <sample@example.com>')
  })

  it('라이브러리의 .gitattributes에 filter가 있으면(제외된 파일이어도) 필터 프로그램을 돌리지 않고 그 까닭으로 거절한다', async () => {
    for (const where of ['.gitattributes', 'concepts/.gitattributes']) {
      const lib = library()
      fs.writeFileSync(path.join(lib, where), '*.md filter=evil\n')
      // 제외된 .gitattributes도 git은 읽는다
      if (where !== '.gitattributes') fs.writeFileSync(path.join(lib, '.gitignore'), '.gitattributes\n')
      const before = snapshot(lib)
      await withGlobal((evil) => `[filter "evil"]\n\tclean = ${evil}\n\tsmudge = ${evil}\n\tprocess = ${evil}\n`, async (ran) => {
        await expect(previewStart(lib), where).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/gitattributes/) })
        await expect(startLibraryGit(lib, 'x'), where).rejects.toMatchObject({ status: 409 })
        expect(fs.existsSync(ran), where).toBe(false)
      })
      expect(snapshot(lib), where).toEqual(before)
    }
  })

  it('계획 뒤에 생긴 .gitattributes의 필터도 만드는 동안 돌지 않는다', async () => {
    const lib = library()
    await withGlobal((evil) => `[filter "evil"]\n\tclean = ${evil}\n`, async (ran) => {
      const { hash } = await previewStart(lib)
      // 제외된 파일이라 계획(담을 파일 이름)은 같다
      fs.mkdirSync(path.join(lib, 'pdfs/x'), { recursive: true })
      const run = startLibraryGit(lib, hash, { hooks: { inited: () => fs.writeFileSync(path.join(lib, 'concepts/.gitattributes'), '*.md filter=evil\n') } })
      await run.catch(() => undefined)
      expect(fs.existsSync(ran)).toBe(false)
      expect(fs.readFileSync(path.join(lib, 'README.md'), 'utf8')).toBe('# Library\n')
    })
  })
})

describe('다른 쪽이 그사이 만든 git 폴더와 이력은 그대로다 (경합)', () => {
  /** 사용자의 터미널이 하듯: 저장소를 만들고 커밋한다 */
  const otherInit = (lib: string) => {
    gitOut(lib, 'init', '--quiet', '-b', 'theirs')
    gitOut(lib, 'add', 'README.md'); gitOut(lib, 'commit', '--quiet', '-m', 'their commit')
    gitOut(lib, 'config', 'sample.key', 'their value')
  }
  /** 계정 동기화의 길(accountSync.ts folder · attach)이 하듯: init, 큰 파일을 제외 파일에 적기, 전부 담아 커밋 */
  const accountInit = (lib: string) => {
    if (!fs.existsSync(path.join(lib, '.git'))) gitOut(lib, 'init', '--quiet', '-b', 'main')
    excludeBig(lib)
    gitOut(lib, 'add', '--', '.'); gitOut(lib, 'commit', '--quiet', '-m', 'Start from Emergence Workbench')
  }
  const steps = ['checked', 'planned', 'inited', 'added', 'committed', 'reserved'] as const
  for (const [who, other] of [['터미널', otherInit], ['계정 동기화', accountInit]] as const) {
    for (const step of steps) {
      // 계정 동기화는 그 이름이 있으면 init을 건너뛴다: 자리를 잡은 빈 폴더를 본 경우는 아래에서 따로 본다
      if (other === accountInit && step === 'reserved') continue
      it(`${who}: 「${step}」 뒤에 git init · 커밋한 경우`, async () => {
        const lib = library()
        let theirs: Record<string, string> = {}
        let head = ''
        const { hash } = await previewStart(lib)
        const run = startLibraryGit(lib, hash, { hooks: { [step]: () => { other(lib); head = gitOut(lib, 'rev-parse', 'HEAD'); theirs = snapshot(path.join(lib, '.git')) } } })
        await expect(run).rejects.toMatchObject({ status: 409 })
        expect(head).not.toBe('')
        // 그쪽 git 폴더는 파일 하나까지 그대로이고 이력도 읽힌다
        expect(snapshot(path.join(lib, '.git'))).toEqual(theirs)
        expect(gitOut(lib, 'rev-parse', 'HEAD')).toBe(head)
        expect(gitOut(lib, 'rev-list', '--count', 'HEAD').trim()).toBe('1')
        expect(gitOut(lib, 'fsck', '--strict')).toBe('')
        // 그쪽 커밋에 이 기능이 만들던 폴더가 들지 않았다
        expect(gitOut(lib, 'ls-files')).not.toMatch(/rw-git-start/)
        // 이 기능이 만들던 것은 남지 않고, 사용자의 .gitignore도 만들지 않았다
        expect(stages(lib)).toEqual([])
        expect(fs.existsSync(path.join(lib, '.gitignore'))).toBe(false)
        for (const f of ['README.md', 'concepts/a.md', 'figures/big [1].png', 'pdfs/a.pdf']) expect(fs.existsSync(path.join(lib, f))).toBe(true)
      })
    }
  }

  it('계정 동기화가 자리를 잡은 빈 폴더를 본 경우: 그쪽은 저장소가 아니라 실패하고(다음 차례에 다시), 놓은 저장소는 온전하다', async () => {
    const lib = library()
    let failed = false
    const r = await go(lib, { hooks: { reserved: () => { try { accountInit(lib) } catch { failed = true } } } })
    expect(failed).toBe(true)
    expect(r).toEqual({ files: 4, ignoreWritten: true })
    expect(gitOut(lib, 'rev-list', '--count', 'HEAD').trim()).toBe('1')
    expect(gitOut(lib, 'fsck', '--strict')).toBe('')
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
    // 그 뒤 계정 동기화가 돌면 큰 파일은 여전히 빠지고 새 커밋이 없다 (담을 것이 없음)
    excludeBig(lib)
    gitOut(lib, 'add', '--', '.')
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
  })

  it('다른 쪽이 자리를 잡은 빈 폴더에 파일만 쓴 경우(저장소는 아님): 그 파일을 두고 물러나며, 다음에는 맞는 까닭으로 거절한다', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    const theirs = path.join(lib, '.git/info/exclude')
    const run = startLibraryGit(lib, hash, { hooks: { reserved: () => { fs.mkdirSync(path.dirname(theirs)); fs.writeFileSync(theirs, '/figures/big.png\n') } } })
    await expect(run).rejects.toMatchObject({ status: 409 })
    expect(fs.readFileSync(theirs, 'utf8')).toBe('/figures/big.png\n')
    expect(stages(lib)).toEqual([])
    await expect(previewStart(lib)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/저장소가 아닌 \.git 폴더/) })
    expect(fs.readFileSync(theirs, 'utf8')).toBe('/figures/big.png\n')
  })

  it('자리를 잡은 뒤 놓기가 다른 까닭으로 실패하면 잡은 빈 자리를 치워 다시 누를 수 있다', async () => {
    const lib = library()
    const before = snapshot(lib)
    const { hash } = await previewStart(lib)
    await expect(startLibraryGit(lib, hash, { hooks: { reserved: () => { throw new Error('sample failure') } } })).rejects.toMatchObject({ status: 500 })
    expect(snapshot(lib)).toEqual(before)
    expect(fs.readdirSync(lib).sort()).toEqual(['README.md', 'concepts', 'figures', 'pdfs'])
    expect(await startLibraryGit(lib, hash)).toEqual({ files: 4, ignoreWritten: true })
  })

  it('놓는 사이 만든 것이 깨졌으면(다른 서버가 남은 것으로 보고 치우는 중) 성공으로 알리지 않는다', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    const breakIt = () => { const stage = stages(lib)[0] ?? ''; fs.rmSync(path.join(lib, stage, 'w/.git/objects'), { recursive: true, force: true }) }
    await expect(startLibraryGit(lib, hash, { hooks: { reserved: breakIt } })).rejects.toMatchObject({ status: 500, message: expect.stringMatching(/온전하지/) })
  })

  it('서버 환경의 GIT_DIR · GIT_INDEX_FILE 등은 이 기능의 git에 넘기지 않는다', async () => {
    const lib = library()
    const elsewhere = tmp()
    const vars = { GIT_DIR: path.join(elsewhere, 'no-such.git'), GIT_WORK_TREE: elsewhere, GIT_INDEX_FILE: path.join(elsewhere, 'index'), GIT_OBJECT_DIRECTORY: path.join(elsewhere, 'objects') }
    Object.assign(process.env, vars)
    let r
    try { r = await go(lib) } finally { for (const k of Object.keys(vars)) delete process.env[k] }
    expect(r).toEqual({ files: 4, ignoreWritten: true })
    expect(fs.readdirSync(elsewhere)).toEqual([])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
  })

  it('계정 동기화가 도는 중이면 시작하지 않고, 시작하는 중이면 계정 동기화가 끝날 때까지 기다린다', async () => {
    const lib = library()
    const { hash } = await previewStart(lib)
    setLibraryStartBlocker(() => true)
    await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 409 })
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    setLibraryStartBlocker(() => false)
    let waited: boolean | null = null
    await startLibraryGit(lib, hash, { hooks: { planned: () => { void libraryStartIdle().then(() => { waited = fs.existsSync(path.join(lib, '.git', 'HEAD')) }) } } })
    await libraryStartIdle()
    await new Promise((r) => setTimeout(r, 0))
    expect(waited).toBe(true)
  })
})

describe('도중에 꺼져 남은 폴더', () => {
  const BY = 'emergence-workbench library git start'
  const mark = (dir: string, m: object) => {
    fs.mkdirSync(path.join(dir, 'git/objects'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'git/HEAD'), 'ref: refs/heads/main\n')
    fs.writeFileSync(path.join(dir, 'rw-library-git-start.json'), JSON.stringify(m))
  }
  it('이름 꼴과 표시 파일이 맞는 남은 폴더는 세지 않고, 다시 누를 때 치운다', async () => {
    const lib = library()
    const left = path.join(lib, '.rw-git-start-0123456789abcdef')
    // 이미 끝난 프로세스가 남긴 것
    mark(left, { by: BY, pid: 2 ** 22 + 12345, host: os.hostname(), at: Date.now() })
    fs.mkdirSync(path.join(lib, '.rw-git-start-00000000000000aa'))
    const plan = await previewStart(lib)
    expect(plan.files).toBe(4)
    expect(fs.existsSync(left)).toBe(true)
    expect(await startLibraryGit(lib, plan.hash)).toEqual({ files: 4, ignoreWritten: true })
    expect(stages(lib)).toEqual([])
    expect(gitOut(lib, 'status', '--porcelain')).toBe('')
  })
  it('계획을 세다 꺼져 임시 폴더에 남은 것도 표시 파일이 맞을 때만 치운다', async () => {
    const lib = library()
    const ours = path.join(os.tmpdir(), 'rw-libgit-Ab12Cd'); const theirs = path.join(os.tmpdir(), 'rw-libgit-Zz99Yy')
    tmps.push(ours, theirs)
    mark(ours, { by: BY, pid: 2 ** 22 + 12345, host: os.hostname(), at: Date.now() })
    fs.mkdirSync(theirs, { recursive: true }); fs.writeFileSync(path.join(theirs, 'keep.md'), 'keep')
    await go(lib)
    expect(fs.existsSync(ours)).toBe(false)
    expect(fs.readFileSync(path.join(theirs, 'keep.md'), 'utf8')).toBe('keep')
  })
  it('표시 파일이 없거나 다른 것이면 이름이 같아도 지우지 않는다', async () => {
    const lib = library()
    const mine = path.join(lib, '.rw-git-start-0123456789abcdef'); fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'notes.md'), 'user file')
    const other = path.join(lib, '.rw-git-start-fedcba9876543210'); mark(other, { by: 'someone else' })
    const link = path.join(lib, '.rw-git-start-1111111111111111'); const target = tmp(); fs.writeFileSync(path.join(target, 'keep.md'), 'keep'); fs.symlinkSync(target, link)
    await go(lib)
    expect(fs.readFileSync(path.join(mine, 'notes.md'), 'utf8')).toBe('user file')
    expect(fs.existsSync(path.join(other, 'git/HEAD'))).toBe(true)
    expect(fs.readFileSync(path.join(target, 'keep.md'), 'utf8')).toBe('keep')
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true)
  })
  it('다른 프로세스가 지금 만드는 중이면 거절하고 그 폴더를 두고, 오래된 것은 치운다', async () => {
    const lib = library()
    const left = path.join(lib, '.rw-git-start-0123456789abcdef')
    mark(left, { by: BY, pid: process.ppid, host: os.hostname(), at: Date.now() })
    const { hash } = await previewStart(lib)
    await expect(startLibraryGit(lib, hash)).rejects.toMatchObject({ status: 409 })
    expect(fs.existsSync(path.join(left, 'git/HEAD'))).toBe(true)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    // 살아 있는 pid여도 한 번의 시작이 걸릴 수 있는 시간을 넘겼으면 남은 것이다 (pid가 다시 쓰인 경우)
    mark(left, { by: BY, pid: process.ppid, host: os.hostname(), at: Date.now() - 20 * 60_000 })
    await startLibraryGit(lib, hash)
    expect(stages(lib)).toEqual([])
  })
})

describe('라이브러리 Git 길 (서버)', () => {
  const appWith = (lib: string, sandbox = false) => {
    const cfg = path.join(tmp(), 'config'); fs.mkdirSync(cfg)
    fs.writeFileSync(path.join(cfg, 'config.yaml'), `library: ${lib}\n`)
    return buildApp({ configDir: cfg, sandbox })
  }
  const start = '/api/library/repo/start'
  it('미리보기 · 시작 · 그 뒤 Git 줄', async () => {
    const lib = library()
    const a = appWith(lib)
    expect((await a.inject({ method: 'GET', url: '/api/library/repo' })).json()).toEqual({ repo: { state: 'none' } })
    const plan = (await a.inject({ method: 'GET', url: start })).json()
    expect(plan.files).toBe(4)
    // 지문 없이 · 틀린 지문으로는 만들지 않는다
    expect((await a.inject({ method: 'POST', url: start, payload: {} })).statusCode).toBe(400)
    expect((await a.inject({ method: 'POST', url: start, payload: { hash: 'old' } })).statusCode).toBe(409)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    const res = await a.inject({ method: 'POST', url: start, payload: { hash: plan.hash } })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ files: 4, ignoreWritten: true })
    expect((await a.inject({ method: 'GET', url: '/api/library/repo' })).json().repo).toMatchObject({ state: 'ok', branch: 'main', dirty: 0, untracked: 0 })
    // 두 번째는 거절
    expect((await a.inject({ method: 'POST', url: start, payload: { hash: plan.hash } })).statusCode).toBe(409)
    await a.close()
  })
  it('GitHub와 갈라지면 알리고, 「합치기」로 같아진다. 동기화 폴더의 라이브러리는 합치지 않는다', async () => {
    const dir = tmp(), remote = path.join(dir, 'remote.git'), [lib, other] = [path.join(dir, 'library'), path.join(dir, 'other')]
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const commit = (at: string, files: Record<string, string>) => {
      for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(at, f), text)
      gitOut(at, 'add', '-A'); gitOut(at, 'commit', '-qm', 'Sample')
    }
    execFileSync('git', ['clone', '-q', remote, lib], { stdio: 'ignore' })
    commit(lib, { 'papers.yaml': 'a\n', 'note.md': 'a\n' })
    gitOut(lib, 'push', '-q', '-u', 'origin', 'HEAD:main')
    execFileSync('git', ['clone', '-q', remote, other])
    const url = '/api/library/repo'
    const a = appWith(lib)
    expect((await a.inject({ method: 'GET', url })).json().diverged).toBeUndefined()
    // 이 컴퓨터: 올리지 않은 커밋과 기록. GitHub: 같은 기록
    commit(lib, { 'papers.yaml': 'mine\n' }); commit(lib, { 'note.md': 'same\n' })
    commit(other, { 'note.md': 'same\n' }); gitOut(other, 'push', '-q'); gitOut(lib, 'fetch', '-q')
    expect((await a.inject({ method: 'GET', url })).json()).toMatchObject({ diverged: true, repo: { ahead: 2, behind: 1 } })
    const cfg = path.join(tmp(), 'config'); fs.mkdirSync(cfg)
    fs.writeFileSync(path.join(cfg, 'config.yaml'), `library: ${lib}\nlibrarySync: folder\n`)
    const folder = buildApp({ configDir: cfg })
    expect((await folder.inject({ method: 'GET', url })).json().diverged).toBeUndefined()
    expect((await folder.inject({ method: 'POST', url: `${url}/merge` })).statusCode).toBe(409)
    await folder.close()
    const res = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(res.statusCode).toBe(200)
    expect(res.json().diverged).toBeUndefined()
    expect(res.json().repo).toMatchObject({ ahead: 0, behind: 0 })
    gitOut(other, 'pull', '-q', '--ff-only')
    expect(fs.readFileSync(path.join(other, 'papers.yaml'), 'utf8')).toBe('mine\n')
    // 같은 파일을 다르게 고치면 까닭과 함께 거절한다
    commit(lib, { 'note.md': 'mine\n' }); commit(other, { 'note.md': 'theirs\n' }); gitOut(other, 'push', '-q')
    const no = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(no.statusCode).toBe(409)
    expect(no.json().error).toContain('note.md')
    expect(fs.readFileSync(path.join(lib, 'note.md'), 'utf8')).toBe('mine\n')
    // GitHub에 닿지 못한 것은 합치지 못한 것(409)과 가른다: 화면이 에이전트에게 맡기기를 보이지 않는다 (12/28)
    fs.renameSync(remote, `${remote}.away`)
    const away = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(away.statusCode).toBe(502)
    expect(away.json().error).toContain('GitHub를 확인하지 못했습니다')
    await a.close()
  })
  it.each([['같은 기록이 양쪽에 있어 합치기 커밋으로 이을 때', 'note.md'], ['서로 다른 파일이라 커밋을 옮길 때', 'theirs.md']])('합친 뒤 올리기만 실패하면 갈라짐이 아니라 올리지 못함으로 알리고, 다시 누르면 올린다: %s', async (_, theirs) => {
    const dir = tmp(), remote = path.join(dir, 'remote.git'), [lib, other] = [path.join(dir, 'library'), path.join(dir, 'other')]
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const commit = (at: string, files: Record<string, string>) => {
      for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(at, f), text)
      gitOut(at, 'add', '-A'); gitOut(at, 'commit', '-qm', 'Sample')
    }
    execFileSync('git', ['clone', '-q', remote, lib], { stdio: 'ignore' })
    commit(lib, { 'papers.yaml': 'a\n', 'note.md': 'a\n', 'theirs.md': 'a\n' })
    gitOut(lib, 'push', '-q', '-u', 'origin', 'HEAD:main')
    execFileSync('git', ['clone', '-q', remote, other])
    const url = '/api/library/repo'
    const a = appWith(lib)
    const state = async () => (await a.inject({ method: 'GET', url })).json()
    commit(lib, { 'papers.yaml': 'mine\n', 'note.md': 'same\n' })
    // 막 만든 커밋은 아직 알리지 않는다 (앱의 커밋은 곧 올라간다)
    expect(await state()).toMatchObject({ repo: { ahead: 1, behind: 0 } })
    expect(await state()).not.toHaveProperty('unpushed')
    expect(await state()).not.toHaveProperty('diverged')
    expect(await state()).not.toHaveProperty('notPushed')
    commit(other, { [theirs]: 'same\n' }); gitOut(other, 'push', '-q')

    const hook = path.join(remote, 'hooks', 'pre-receive')
    fs.mkdirSync(path.dirname(hook), { recursive: true })
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const failed = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(failed.statusCode).toBe(409)
    expect(failed.json().error).toContain('GitHub에 올리지 못했습니다')
    expect(await state()).toMatchObject({ notPushed: true, repo: { behind: 0 } })
    expect((await state()).diverged).toBeUndefined()
    // 그 위에 커밋이 더 생겨도 남는다
    commit(lib, { 'papers.yaml': 'more\n' })
    expect(await state()).toMatchObject({ notPushed: true, repo: { behind: 0 } })
    // 그사이 GitHub에 새 커밋이 생기면 다시 갈라짐이다
    fs.rmSync(hook)
    gitOut(other, 'pull', '-q', '--ff-only'); commit(other, { 'other.md': 'new\n' }); gitOut(other, 'push', '-q')
    gitOut(lib, 'fetch', '-q')
    expect(await state()).toMatchObject({ diverged: true, repo: { behind: 1 } })
    expect((await state()).notPushed).toBeUndefined()

    const again = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(again.statusCode).toBe(200)
    expect(again.json()).toMatchObject({ repo: { ahead: 0, behind: 0 } })
    expect(again.json()).not.toHaveProperty('diverged')
    expect(again.json()).not.toHaveProperty('notPushed')
    gitOut(other, 'pull', '-q', '--ff-only')
    expect(['papers.yaml', 'note.md', theirs].map((f) => fs.readFileSync(path.join(other, f), 'utf8'))).toEqual(['more\n', 'same\n', 'same\n'])
    // 올린 뒤의 커밋이 올라가지 않고 남으면 알리고, 같은 요청으로 올린다 (12/28)
    fs.writeFileSync(path.join(lib, 'papers.yaml'), 'later\n')
    execFileSync('git', ['commit', '-qam', 'Old'], { cwd: lib, env: { ...process.env, GIT_COMMITTER_DATE: new Date(Date.now() - 10 * 60_000).toISOString() } })
    expect(await state()).toMatchObject({ unpushed: true, repo: { ahead: 1, behind: 0 } })
    expect(await state()).not.toHaveProperty('diverged')
    expect(await state()).not.toHaveProperty('notPushed')
    const sent = await a.inject({ method: 'POST', url: `${url}/merge` })
    expect(sent.json()).toMatchObject({ repo: { ahead: 0, behind: 0 } })
    expect(sent.json()).not.toHaveProperty('unpushed')
    await a.close()
  })
  it('다른 기기 · 프록시를 거친 요청으로는 만들지 않는다', async () => {
    const lib = library()
    const a = appWith(lib)
    const { hash } = (await a.inject({ method: 'GET', url: start })).json()
    const far = [
      { remoteAddress: '192.168.0.7' },
      { headers: { 'x-forwarded-for': '100.64.0.2' } },
      { headers: { 'tailscale-user-login': 'sample@example.com' } },
    ]
    for (const o of far) {
      const res = await a.inject({ method: 'POST', url: start, payload: { hash }, ...o })
      expect(res.statusCode, JSON.stringify(o)).toBe(403)
    }
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    await a.close()
  })
  it('예제 모드는 만들지 않는다', async () => {
    const lib = library()
    const a = appWith(lib, true)
    const { hash } = (await a.inject({ method: 'GET', url: start })).json()
    expect((await a.inject({ method: 'POST', url: start, payload: { hash } })).statusCode).toBe(409)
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
