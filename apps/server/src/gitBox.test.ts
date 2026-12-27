import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppBox } from './appBox.js'
import { handOver, makeClone } from './appClone.js'
import { syncClone } from './appInstall.js'
import { worktreeRestore, worktreeSnapshot } from './appWorktreeRewind.js'
import { repoSkills } from './agentExtras.js'
import { worktreeDiff } from './worktreeDiff.js'
import { copyMockups } from './feedbackMockups.js'
import { git, setFallbackIdentity } from './git.js'
import { GIT_WRAPPER, gitBoxEnv, gitHere, gitProfile, moveIn, netError, removeIn, useGitBox, writeIn } from './gitBox.js'
import { wallFor } from './envFolders.js'

// 실제 맥 격리로 본다. 이 시험이 이미 격리 안에서 돌면(격리를 겹쳐 띄울 수 없다) 건너뛴다
const canBox = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1'
  && (() => { try { execFileSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true'], { stdio: 'ignore' }); return true } catch { return false } })()

describe('git의 로그인 파일 (격리 규칙 글)', () => {
  const read = (o: { net?: boolean }) => gitProfile(os.tmpdir(), path.join(os.tmpdir(), 'rw-config'), o).split('\n').find((l) => l.startsWith('(deny file-read-data') && l.includes('.aws'))!
  it('GitHub와 주고받을 때만 로그인 파일을 읽고, 다른 열쇠는 늘 닫는다', () => {
    for (const p of ['.git-credentials', '.config/git/credentials', '.netrc', '.ssh']) {
      expect(read({}), p).toContain(path.join(os.homedir(), p))
      expect(read({ net: true }), p).not.toContain(path.join(os.homedir(), p))
    }
    for (const p of ['.aws', '.npmrc', '.config/gcloud']) expect(read({ net: true }), p).toContain(path.join(os.homedir(), p))
  })
})

describe.runIf(canBox)('격리에 든 작업 폴더의 git (gitBox)', () => {
  let base = '', root = '', dir = '', config = '', mark = ''
  const plain = (at: string, ...args: string[]) => execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const main = () => plain(root, 'rev-parse', 'main')
  beforeEach(async () => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-gitbox-')))
    root = path.join(base, 'app'); config = path.join(base, 'config'); dir = path.join(config, 'agent-worktrees', 'chat1'); mark = path.join(base, 'ran')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(base, 'origin.git')])
    execFileSync('git', ['clone', '-q', path.join(base, 'origin.git'), root], { stdio: 'ignore' })
    for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.invalid']] as const) plain(root, 'config', k, v)
    fs.writeFileSync(path.join(root, 'a.txt'), 'a\n')
    plain(root, 'add', '-A'); plain(root, 'commit', '-qm', 'a'); plain(root, 'push', '-q', 'origin', 'HEAD:main'); plain(root, 'fetch', '-q')
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    setFallbackIdentity(null)
    setAppBox(true); useGitBox(config)
    await makeClone(root, dir, 'claude/app-1')
  })
  afterEach(() => { useGitBox(undefined); setAppBox(false); fs.rmSync(base, { recursive: true, force: true }) })

  /** 하위 저장소의 설정에 적은 프로그램: fsmonitor · clean 필터 */
  const plant = () => {
    const sub = path.join(dir, 'p/q'), run = path.join(dir, 'run.sh')
    fs.writeFileSync(run, `#!/bin/sh\ntouch ${mark} ${path.join(dir, 'ran-inside')}\ncat\n`, { mode: 0o755 })
    fs.mkdirSync(sub, { recursive: true })
    plain(sub, 'init', '-q'); fs.writeFileSync(path.join(sub, 'x'), 'x'); fs.writeFileSync(path.join(sub, '.gitattributes'), 'x filter=f\n')
    plain(sub, 'add', '-A'); plain(sub, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'x')
    plain(dir, 'add', 'p/q')
    plain(sub, 'config', 'core.fsmonitor', run); plain(sub, 'config', 'filter.f.clean', run)
    fs.writeFileSync(path.join(sub, 'x'), 'y')
  }
  const ran = () => fs.existsSync(mark) || fs.existsSync(path.join(dir, 'ran-inside'))

  it('하위 저장소에 심은 프로그램을 돌리지 않는다 (앱을 거치지 않은 git이면 돈다)', async () => {
    plant()
    await git(dir, ['status', '--porcelain']).catch(() => '')
    await git(dir, ['add', '-A']).catch(() => '')
    await worktreeSnapshot(dir).catch(() => undefined)
    expect(ran()).toBe(false)
    // 격리가 없어도 앱의 git은 하위 저장소 안에서 돌지 않는다 (git.ts stayOut)
    useGitBox(undefined)
    await git(dir, ['status', '--porcelain'])
    expect(ran()).toBe(false)
    // 대조: 심은 프로그램은 보통 git이면 돈다
    plain(dir, 'status', '--porcelain')
    expect(ran()).toBe(true)
  })

  it('refs를 앱 저장소로 잇는 링크를 따라 앱 저장소를 바꾸지 않는다', async () => {
    const was = main()
    fs.rmSync(path.join(dir, '.git/refs/heads'), { recursive: true }); fs.symlinkSync(path.join(root, '.git/refs/heads'), path.join(dir, '.git/refs/heads'))
    fs.writeFileSync(path.join(dir, '.git/HEAD'), 'ref: refs/heads/main\n')
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b')
    await git(dir, ['add', '-A'])
    await expect(git(dir, ['commit', '-m', 'b'])).rejects.toThrow()
    expect(main()).toBe(was)
  })

  it('쓰기 · 지우기 · 옮기기는 링크로 바꿔 놓은 폴더 밖에 닿지 않는다', async () => {
    const out = path.join(base, 'out'), stage = path.join(config, 'agent-worktrees', '.install-x')
    fs.mkdirSync(path.join(out, 'node_modules'), { recursive: true }); fs.writeFileSync(path.join(out, 'f'), 'keep'); fs.mkdirSync(path.join(stage, 'n'), { recursive: true })
    fs.symlinkSync(out, path.join(dir, 'way'))
    await expect(removeIn(dir, ['way/f'])).rejects.toThrow()
    await expect(writeIn(dir, 'way/f', 'x')).rejects.toThrow()
    await expect(moveIn(dir, stage, path.join(dir, 'way/node_modules'), path.join(stage, 'old'))).rejects.toThrow()
    await expect(moveIn(dir, stage, path.join(stage, 'n'), path.join(dir, 'way/n'))).rejects.toThrow()
    expect([fs.readFileSync(path.join(out, 'f'), 'utf8'), fs.readdirSync(out).sort()]).toEqual(['keep', ['f', 'node_modules']])
    await writeIn(dir, 'new/f.txt', '글'); expect(fs.readFileSync(path.join(dir, 'new/f.txt'), 'utf8')).toBe('글')
    await moveIn(dir, stage, path.join(stage, 'n'), path.join(dir, 'n')); expect(fs.existsSync(path.join(dir, 'n'))).toBe(true)
    await removeIn(dir, ['new/f.txt']); expect(fs.existsSync(path.join(dir, 'new/f.txt'))).toBe(false)
  })

  it('앱 저장소와 다른 저장소의 git은 감싸지 않는다', async () => {
    await git(root, ['config', 'alias.zz', 'status'])
    expect(plain(root, 'config', 'alias.zz')).toBe('status')
    expect(gitBoxEnv(root)).toEqual({})
  })

  it('git은 앱 설정을 읽지 못하고, 제 설정 · 훅 자리에 쓰지 못한다', async () => {
    fs.writeFileSync(path.join(config, 'app-key'), 'DECOY')
    await expect(git(dir, ['hash-object', path.join(config, 'app-key')])).rejects.toThrow()
    await expect(git(dir, ['config', 'core.sshCommand', 'x'])).rejects.toThrow(/^Command failed: \(sandboxed\) \//)
    await expect(writeIn(dir, '.git/HOOKS/post-commit', 'x')).rejects.toThrow()
  })

  it('올리는 git의 오류에도 앱 열쇠가 실리지 않는다', async () => {
    fs.writeFileSync(path.join(config, 'app-key'), 'DECOY-KEY-1')
    fs.symlinkSync(path.join(config, 'app-key'), path.join(dir, '.git/objects/info/alternates'))
    // 격리가 읽기를 막는다: 오류를 거르기 전의 글에도 없다
    const push = (profile: string) => { try { execFileSync('/usr/bin/sandbox-exec', ['-p', profile, 'git', '-C', dir, 'push', 'origin', 'HEAD:refs/heads/x'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return '' } catch (e) { return e && typeof e === 'object' && 'stderr' in e ? String(e.stderr) : '' } }
    expect(push('(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null"))')).toContain('DECOY-KEY-1')
    expect(push(gitProfile(dir, config, { net: true }))).not.toContain('DECOY')
    const said = await git(dir, ['push', 'origin', 'HEAD:refs/heads/x']).then(() => '', (e: Error) => `${e.message}${'stderr' in e ? String(e.stderr) : ''}`)
    expect(said).toContain('could not exchange'); expect(said).not.toContain('DECOY')
  })

  it('서버가 작업 폴더의 파일을 읽어 내줄 때 링크를 따라가지 않는다', async () => {
    fs.writeFileSync(path.join(config, 'app-key'), 'DECOY-KEY-2')
    fs.mkdirSync(path.join(dir, 'mockups')); fs.writeFileSync(path.join(dir, 'mockups/ok.html'), 'fine')
    fs.symlinkSync(path.join(config, 'app-key'), path.join(dir, 'mockups/k.html'))
    const fb = path.join(root, '..', 'fb')
    expect(copyMockups(dir, fb, ['ok']).map((f) => fs.readFileSync(path.join(fb, f), 'utf8'))).toEqual(['fine'])
    expect(() => copyMockups(dir, fb, ['k'])).toThrow('k.html')
    // 본 뒤에 바꿔 놓아도 격리가 읽기를 막는다
    expect(() => execFileSync('/usr/bin/sandbox-exec', ['-p', gitProfile(dir, config, { run: '/bin/cat' }), '/bin/cat', path.join(dir, 'mockups/k.html')], { stdio: 'pipe' })).toThrow('not permitted')
    // mockups 폴더 자체가 밖을 가리켜도
    fs.rmSync(path.join(dir, 'mockups'), { recursive: true }); fs.symlinkSync(config, path.join(dir, 'mockups'))
    fs.writeFileSync(path.join(config, 'z.html'), 'DECOY')
    expect(() => copyMockups(dir, fb, ['z'])).toThrow('시안 z')
    expect(JSON.stringify(await worktreeDiff(dir))).not.toContain('DECOY')
  })

  it('작업 폴더의 스킬도 링크면 에이전트에게 주지 않는다', () => {
    fs.writeFileSync(path.join(config, 'app-key'), 'DECOY-KEY-3')
    for (const n of ['good', 'bad']) fs.mkdirSync(path.join(dir, '.agents/skills', n), { recursive: true })
    fs.mkdirSync(path.join(dir, '.claude')); fs.symlinkSync('../.agents/skills', path.join(dir, '.claude/skills')) // 앱 저장소의 모양
    fs.writeFileSync(path.join(dir, '.agents/skills/good/SKILL.md'), '---\nname: good\n---\nhello')
    fs.symlinkSync(path.join(config, 'app-key'), path.join(dir, '.agents/skills/bad/SKILL.md'))
    fs.symlinkSync(config, path.join(dir, '.agents/skills/out')); fs.writeFileSync(path.join(config, 'SKILL.md'), 'DECOY')
    expect(repoSkills(dir).map((s) => s.id)).toEqual(['good'])
  })

  it('지우기 전에 커밋을 앱 저장소로 옮길 때도 보내는 쪽은 격리 안이다', async () => {
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b'); await git(dir, ['add', '-A']); await git(dir, ['commit', '-m', 'b'])
    await handOver(root, dir, 'claude/app-1')
    expect(plain(root, 'rev-parse', 'claude/app-1')).toBe(plain(dir, 'rev-parse', 'HEAD'))
  })

  it('찍고 되돌리기 · 커밋 · 올리기 · main 받기는 그대로 된다', async () => {
    const snap = await worktreeSnapshot(dir)
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b'); fs.writeFileSync(path.join(dir, 'a.txt'), 'changed')
    await git(dir, ['add', '-A']); await git(dir, ['commit', '-m', 'b'])
    // GitHub처럼 네트워크로 올린다: 같은 디스크의 폴더로 올리면 받는 쪽도 이 격리 안에서 돈다
    const port = await new Promise<number>((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => ok(a && typeof a === 'object' ? a.port : 0)) }) })
    const daemon = spawn('git', ['daemon', '--reuseaddr', '--listen=127.0.0.1', `--port=${port}`, `--base-path=${base}`, '--export-all', '--enable=receive-pack'], { stdio: 'ignore', detached: true })
    try {
      plain(dir, 'remote', 'set-url', 'origin', `git://127.0.0.1:${port}/origin.git`)
      await vi.waitFor(() => git(dir, ['fetch', 'origin', 'main']), { timeout: 10_000, interval: 200 })
      await git(dir, ['push', 'origin', 'HEAD:refs/heads/claude/app-1'])
    } finally { process.kill(-daemon.pid!) }
    expect(plain(path.join(base, 'origin.git'), 'rev-parse', 'claude/app-1')).toBe(plain(dir, 'rev-parse', 'HEAD'))
    expect(await worktreeRestore(dir, snap)).toBe(2)
    expect([fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), fs.existsSync(path.join(dir, 'b.txt'))]).toEqual(['a\n', false])
    expect((await syncClone(root, dir)).base).toBe(main())
  })

  it('Claude Code가 부르는 git도 PATH로 같은 격리를 지난다', () => {
    plant()
    const env = { ...process.env, ...gitBoxEnv(dir) }
    try { execFileSync('git', ['status', '--porcelain'], { cwd: dir, env, stdio: 'ignore' }) } catch { /* 하위 저장소를 읽지 못해 실패해도 된다 */ }
    expect(ran()).toBe(false)
    expect(execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, env, encoding: 'utf8' }).trim()).toBe('a')
  })

  it('대화의 벽 안에서 sh와 node가 부르는 git도 돈다 (12/26: 벽이 그 스크립트를 닫아 올리기 전 검사가 멈췄다)', () => {
    const wall = wallFor({ cwd: dir, configDir: config, folders: { read: [], write: [], files: [] }, tools: [path.dirname(path.dirname(fs.realpathSync(process.execPath)))], readOnly: false })!
    const all = (ps: string[]) => ps.filter((p) => !p.includes('*')).map((p) => `(subpath ${JSON.stringify(p)})`).join(' ')
    const profile = `(version 1)(allow default)(deny file-read-data ${all(wall.closed)})(allow file-read-data ${all(wall.opened)})`
    const run = (...argv: string[]) => execFileSync('/usr/bin/sandbox-exec', ['-p', profile, ...argv], { cwd: dir, env: { ...process.env, ...gitBoxEnv(dir), SANDBOX_RUNTIME: '1' }, encoding: 'utf8' }).trim()
    expect(run('/bin/sh', '-c', 'git log -1 --format=%s')).toBe('a')
    expect(run(process.execPath, '-e', "process.stdout.write(require('node:child_process').execFileSync('git', ['log', '-1', '--format=%s']))")).toBe('a')
  })
})

// 격리를 띄우지 못하는 곳(CI · 격리된 대화)에서도 돈다
describe.skipIf(process.platform === 'win32')('PATH 맨 앞의 git 스크립트', () => {
  it('이미 격리 안이면 sh와 node에서 불러도 보통 git으로 돈다', () => {
    const env = { ...process.env, PATH: `${path.dirname(GIT_WRAPPER[0]!)}:${process.env.PATH ?? ''}`, SANDBOX_RUNTIME: '1', RW_GIT_REAL: gitHere().git, RW_GIT_BOX: '' }
    for (const argv of [['/bin/sh', '-c', 'git --version'], [process.execPath, '-e', "process.stdout.write(require('node:child_process').execFileSync('git', ['--version']))"]])
      expect(execFileSync(argv[0]!, argv.slice(1), { env, encoding: 'utf8' })).toMatch(/^git version /)
  })
})

// 격리를 띄우지 못하는 곳(CI)에서도 돈다
describe('GitHub와 주고받는 git의 오류 (netError)', () => {
  it('정해 둔 줄만 남긴다', () => {
    const e = Object.assign(new Error('Command failed: git push\nerror: object directory /w/.git/objects/SECRET does not exist'), { stderr: "error: object directory /w/.git/objects/SECRET does not exist\nfatal: unexpected line in .git/packed-refs: SECRET\nremote: Permission to a/b denied\n ! [rejected]        HEAD -> x (fetch first)\nerror: failed to push some refs to 'https://github.com/a/b'\n" })
    const m = netError(e).message
    expect(m).not.toContain('SECRET')
    expect(m).toContain('fetch first'); expect(m).toContain('Permission to a/b denied')
  })
})
