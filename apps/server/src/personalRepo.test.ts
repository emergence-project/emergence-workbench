// 개인 저장소: 피드백을 앱 저장소 대신 개인 저장소 사본에 쌓는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { publishFeedback } from './feedback.js'
import { assertPrivateRemote, differingFiles, ensurePersonalClone, githubRepoOf, githubVisibility, personalRemote, pullPersonal, useGithubFetch, useGithubToken } from './personalRepo.js'
import { Registry } from './registry.js'

let tmp: string
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]).toString().trim()
const savedEnv = { p: process.env.RW_PERSONAL_REMOTE, b: process.env.RW_BACKUP_REMOTE }

beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-personal-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
afterEach(() => {
  for (const [k, v] of [['RW_PERSONAL_REMOTE', savedEnv.p], ['RW_BACKUP_REMOTE', savedEnv.b]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
})

/** 파일 하나가 든 bare 원격 */
function remoteWith(name: string, files: Record<string, string>): string {
  const remote = path.join(tmp, `${name}.git`)
  const work = path.join(tmp, `${name}-seed`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  git(tmp, 'clone', '-q', remote, work)
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), body) }
  git(work, 'add', '-A')
  git(work, 'commit', '-qm', 'seed')
  git(work, 'push', '-q', 'origin', 'HEAD:main')
  return remote
}

describe('개인 저장소', () => {
  it('설정 화면에서 저장해도 config.yaml의 personalRepo가 남는다', async () => {
    delete process.env.RW_PERSONAL_REMOTE; delete process.env.RW_BACKUP_REMOTE
    const dir = fs.mkdtempSync(path.join(tmp, 'cfg-'))
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'personalRepo: git@example.com:me/personal.git\nresearches: []\n')
    new Registry(dir).setUi({ theme: 'dark' })
    expect(await personalRemote(dir)).toBe('git@example.com:me/personal.git')
  })

  it('설정을 저장해도 이 앱이 모르는 맨 위 키(다른 맥의 새 버전이 더한 설정)는 남는다', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'cfg-'))
    const file = path.join(dir, 'config.yaml')
    fs.writeFileSync(file, 'futureSetting: { on: true }\nlatex: old\nresearches: []\n')
    const r = new Registry(dir)
    r.setUi({ theme: 'dark' })
    let saved = YAML.parse(fs.readFileSync(file, 'utf8'))
    expect(saved.futureSetting).toEqual({ on: true })
    expect(saved.latex).toBeUndefined() // 예전 서식 하나는 latexTemplates로 옮겼다
    expect(saved.ui.theme).toBe('dark')
    // 바깥(GitHub 백업에서 받은 설정)이 키를 더한 뒤 저장해도 남는다
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + 'otherMac: 1\n')
    r.setUi({ theme: 'light' })
    saved = YAML.parse(fs.readFileSync(file, 'utf8'))
    expect(saved).toMatchObject({ futureSetting: { on: true }, otherMac: 1, ui: { theme: 'light' } })
  })

  it('주소는 환경 변수, 설정, 받아 둔 백업 사본 차례로 찾고, 없으면 꺼짐 (앱 저장소 주소에서 짐작하지 않음)', async () => {
    delete process.env.RW_PERSONAL_REMOTE
    delete process.env.RW_BACKUP_REMOTE
    const config = path.join(tmp, 'cfg-order')
    const app = path.join(tmp, 'app-order')
    fs.mkdirSync(config, { recursive: true })
    git(tmp, 'init', '-q', 'app-order')
    git(app, 'remote', 'add', 'origin', 'https://github.com/org/emergence-workbench.git')
    expect(await personalRemote(config)).toBeNull() // 설정하지 않으면 꺼짐
    git(app, 'remote', 'set-url', 'origin', 'https://github.com/me/workbench.git')
    expect(await personalRemote(config)).toBeNull() // 앱 저장소 주소에서 짐작하지 않는다

    git(config, 'init', '-q', 'backup')
    git(path.join(config, 'backup'), 'remote', 'add', 'origin', 'https://github.com/me/my-personal.git')
    expect(await personalRemote(config)).toBe('https://github.com/me/my-personal.git')
    // 받아 둔 개인 저장소 사본(personal/)이 백업 사본보다 먼저 (10/21 맥미니: config.yaml 없이 사본만 있었다)
    git(config, 'init', '-q', 'personal')
    git(path.join(config, 'personal'), 'remote', 'add', 'origin', 'https://github.com/me/from-personal.git')
    expect(await personalRemote(config)).toBe('https://github.com/me/from-personal.git')

    fs.writeFileSync(path.join(config, 'config.yaml'), 'engine: xelatex\npersonalRepo: https://github.com/me/mine.git\n')
    expect(await personalRemote(config)).toBe('https://github.com/me/mine.git')

    process.env.RW_PERSONAL_REMOTE = 'https://github.com/me/env.git'
    expect(await personalRemote(config)).toBe('https://github.com/me/env.git')
  })

  it('비어 있으면 받고, 피드백만 올린다', async () => {
    const remote = remoteWith('p1', { '_settings/config.yaml': 'engine: xelatex\n' })
    const dir = path.join(tmp, 'cfg1/personal')
    await ensurePersonalClone(dir, remote)
    expect(fs.readFileSync(path.join(dir, '_settings/config.yaml'), 'utf8')).toBe('engine: xelatex\n')
    fs.mkdirSync(path.join(dir, 'feedback'))
    fs.writeFileSync(path.join(dir, 'feedback/2026-10-08.md'), '# 2026-10-08\n')
    fs.writeFileSync(path.join(dir, 'other.txt'), '올리지 않음')
    git(dir, 'config', 'user.name', 't'); git(dir, 'config', 'user.email', 't@t')
    const r = await publishFeedback(path.join(dir, 'feedback'))
    expect(r.pushed).toBe(true)
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')).toEqual(['_settings/config.yaml', 'feedback/2026-10-08.md'])
  })

  it('받기 전에 남긴 피드백은 잃지 않고, GitHub에만 있는 파일은 꺼낸다', async () => {
    const remote = remoteWith('p2', { 'feedback/status.yaml': 'a: 1\n', 'feedback/2026-10-07.md': '원격\n' })
    const dir = path.join(tmp, 'cfg2/personal')
    fs.mkdirSync(path.join(dir, 'feedback'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'feedback/2026-10-07.md'), '맥에서 남김\n')
    fs.writeFileSync(path.join(dir, 'feedback/2026-10-08.md'), '새것\n')
    await ensurePersonalClone(dir, remote)
    expect(fs.readFileSync(path.join(dir, 'feedback/2026-10-07.md'), 'utf8')).toBe('맥에서 남김\n')
    expect(fs.readFileSync(path.join(dir, 'feedback/2026-10-08.md'), 'utf8')).toBe('새것\n')
    expect(fs.readFileSync(path.join(dir, 'feedback/status.yaml'), 'utf8')).toBe('a: 1\n')
    expect(git(dir, 'status', '--porcelain').split('\n').map((l) => l.trim()).sort()).toEqual(['?? feedback/2026-10-08.md', 'M feedback/2026-10-07.md'])
  })

  it('GitHub의 새 처리 기록을 받고, 맥에서 남긴 피드백은 그대로 둔다', async () => {
    const remote = remoteWith('p3', { 'feedback/status.yaml': 'a: 1\n' })
    const dir = path.join(tmp, 'cfg3/personal')
    await ensurePersonalClone(dir, remote)
    fs.writeFileSync(path.join(dir, 'feedback/2026-10-08.md'), '아직 안 올림\n')
    const seed = path.join(tmp, 'p3-seed')
    git(seed, 'pull', '-q', 'origin', 'main')
    fs.writeFileSync(path.join(seed, 'feedback/status.yaml'), 'a: 2\n')
    git(seed, 'commit', '-qam', 'status')
    git(seed, 'push', '-q', 'origin', 'HEAD:main')
    expect(await pullPersonal(dir)).toEqual({ ok: true })
    expect(fs.readFileSync(path.join(dir, 'feedback/status.yaml'), 'utf8')).toBe('a: 2\n')
    expect(fs.readFileSync(path.join(dir, 'feedback/2026-10-08.md'), 'utf8')).toBe('아직 안 올림\n')
  })
})

describe('GitHub와 글이 다른 파일 수 (2027-01-02: 다 올라갔는데 「↑3367」)', () => {
  it('앞선 커밋이 쌓여도 글이 같으면 0이고, 올리지 않은 글이 생기면 그 파일만 센다', async () => {
    const remote = remoteWith('p4', { 'feedback/status.yaml': 'a: 1\n', 'rules/research.md': '규칙\n' })
    const dir = path.join(tmp, 'cfg4/personal'), seed = path.join(tmp, 'p4-seed')
    await ensurePersonalClone(dir, remote)
    git(dir, 'config', 'user.name', 't'); git(dir, 'config', 'user.email', 't@t')
    expect(await differingFiles(dir)).toBe(0)
    // 다른 곳이 먼저 올린 뒤 이 컴퓨터의 피드백을 올리고 받기를 되풀이한다
    for (const n of [1, 2, 3]) {
      git(seed, 'pull', '-q', 'origin', 'main')
      fs.writeFileSync(path.join(seed, 'feedback/status.yaml'), `a: ${n + 1}\n`)
      git(seed, 'commit', '-qam', 'status'); git(seed, 'push', '-q', 'origin', 'HEAD:main')
      fs.writeFileSync(path.join(dir, `feedback/2027-01-0${n}.md`), `# ${n}\n`)
      expect((await publishFeedback(path.join(dir, 'feedback'))).pushed).toBe(true)
      expect(await pullPersonal(dir)).toEqual({ ok: true })
    }
    expect(Number(git(dir, 'rev-list', '--count', '@{upstream}..HEAD'))).toBeGreaterThan(3)
    expect(await differingFiles(dir)).toBe(0)
    // 고친 파일 · 새 파일 · 지운 파일, 커밋했어도 올리지 않았으면 센다
    fs.writeFileSync(path.join(dir, 'feedback/2027-01-01.md'), '# 고침\n')
    fs.writeFileSync(path.join(dir, 'feedback/새 글.md'), '새것\n')
    fs.rmSync(path.join(dir, 'rules/research.md'))
    expect(await differingFiles(dir)).toBe(3)
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'not pushed')
    expect(await differingFiles(dir)).toBe(3)
  })
  it('따라가는 브랜치가 없거나 git 폴더가 아니면 null', async () => {
    const dir = path.join(tmp, 'plain')
    fs.mkdirSync(dir)
    expect(await differingFiles(dir)).toBeNull()
    execFileSync('git', ['init', '-q', dir])
    expect(await differingFiles(dir)).toBeNull()
  })
})

describe('개인 저장소가 공개인지 (보안 검토 L4)', () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-private-'))
  afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); useGithubFetch(async () => new Response('', { status: 599 })) })
  const origin = (url: string) => { execFileSync('git', ['-C', dir, 'init', '-q']); execFileSync('git', ['-C', dir, 'remote', 'remove', 'origin'], { stdio: 'ignore' }) }
  it('GitHub 주소에서 owner/name을 읽는다', () => {
    expect(githubRepoOf('https://github.com/a-b/c.d.git')).toBe('a-b/c.d')
    expect(githubRepoOf('git@github.com:a/b.git')).toBe('a/b')
    expect(githubRepoOf('/tmp/remote.git')).toBeNull()
  })
  it('공개로 읽히면 막고, 로그인 없이 404(보이지 않음)면 올린다', async () => {
    execFileSync('git', ['-C', dir, 'init', '-q'])
    execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/someone/notes.git'])
    useGithubToken(async () => null)
    useGithubFetch(async () => Response.json({ private: false }))
    await expect(assertPrivateRemote(dir)).rejects.toThrow(/someone\/notes.*공개/)
    useGithubFetch(async () => new Response('', { status: 404 }))
    await expect(assertPrivateRemote(dir)).resolves.toBeNull()
  })

  it('비공개인지 확인하지 못하면(네트워크 · 횟수 제한 · 5xx · 모르는 답) 올리지 않고 까닭을 알린다 (12/2 닫힌 쪽으로)', async () => {
    useGithubToken(async () => null)
    const answers: Array<[() => Promise<Response>, RegExp]> = [
      [async () => { throw new Error('offline') }, /확인하지 못해.*offline/],
      [async () => new Response('{"message":"API rate limit exceeded"}', { status: 403 }), /확인하지 못해.*403.*로그인/],
      [async () => new Response('', { status: 429 }), /확인하지 못해.*429/],
      [async () => new Response('', { status: 502 }), /확인하지 못해.*502/],
      [async () => Response.json({ name: 'notes' }), /확인하지 못해/],
    ]
    for (const [answer, why] of answers) {
      useGithubFetch(answer)
      await expect(assertPrivateRemote(dir)).rejects.toThrow(why)
    }
    // 확인하지 못한 답은 기억하지 않는다: 다음 맞추기에서 다시 묻는다
    useGithubFetch(async () => new Response('', { status: 404 }))
    await expect(assertPrivateRemote(dir)).resolves.toBeNull()
  })

  it('이 사용자의 GitHub 열쇠가 있으면 그것으로 private 칸을 읽고, 그 열쇠로 못 읽으면 로그인 없이 다시 본다', async () => {
    const seen: Array<string | null | undefined> = []
    useGithubToken(async () => 'gho_me')
    useGithubFetch(async (_url, token) => { seen.push(token); return Response.json({ private: true }) })
    expect(await githubVisibility('someone/notes')).toEqual({ kind: 'hidden' })
    expect(seen).toEqual(['gho_me'])
    useGithubFetch(async (_url, token) => (token ? Response.json({ private: false }) : new Response('', { status: 404 })))
    await expect(assertPrivateRemote(dir)).rejects.toThrow(/공개/)
    // 열쇠가 막혔으면(401) 로그인 없이: 404면 공개가 아니다
    seen.length = 0
    useGithubFetch(async (_url, token) => { seen.push(token); return new Response('', { status: token ? 401 : 404 }) })
    await expect(assertPrivateRemote(dir)).resolves.toBeNull()
    expect(seen).toEqual(['gho_me', null])
    useGithubToken(async () => null)
  })

  it('GitHub가 아닌 주소는 공개 여부를 묻지 않고 올리며 그렇다고 알린다', async () => {
    execFileSync('git', ['-C', dir, 'remote', 'set-url', 'origin', 'https://user:secret@git.example.org/me/notes.git'])
    let asked = false
    useGithubFetch(async () => { asked = true; return Response.json({ private: false }) })
    const note = await assertPrivateRemote(dir)
    expect(note).toContain('git.example.org')
    expect(note).not.toContain('secret')
    expect(asked).toBe(false)
    execFileSync('git', ['-C', dir, 'remote', 'set-url', 'origin', '/tmp/elsewhere.git'])
    await expect(assertPrivateRemote(dir)).resolves.toContain('/tmp/elsewhere.git')
    void origin
  })
})
