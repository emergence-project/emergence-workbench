import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { gitDirsOf, LOOPBACK_DENIED, ownComputer, projectSlug, readRules, sandboxFor, sandboxForRun, type SandboxInput } from './agentSandbox.js'
import { setAppHosts } from './agentLoopback.js'
import { ACP_AGENTS } from './agentKinds.js'
import { HOME_SECRETS, touchesSecret } from '@rw/core'
import { sandboxReady } from './agentIsolation.js'
import { judge, type PolicyCtx } from './agentPolicy.js'

// 11/27 연구 대화의 OS 격리: 앱이 에이전트에 넘기는 설정 (실제 격리는 맥에서 시험했다, 설계 문서 4절)
describe.skipIf(process.platform === 'win32')('격리 설정', () => {
  let tmp = ''
  beforeAll(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-sbx-'))) })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'ignore' })
  const base = (o: Partial<SandboxInput>): SandboxInput => ({ cwd: tmp, readable: [], app: false, central: false, readOnly: false, configDir: path.join(tmp, 'cfg'), home: '/h', env: {}, appHosts: [], addresses: [], ready: false, ...o })

  it('보통 저장소: git 의 훅 · 설정 · 자리 파일 · 함께 읽는 폴더는 쓰기를, 앱 설정 폴더 · 열쇠는 읽기를 막는다. 비밀 환경 변수는 명령에 주지 않는다', () => {
    const repo = path.join(tmp, 'repo'), lib = path.join(tmp, 'lib'), cfg = path.join(tmp, 'cfg')
    fs.mkdirSync(repo); fs.mkdirSync(lib); git(repo, 'init', '-q')
    const s = sandboxFor(base({ cwd: repo, readable: [lib], configDir: cfg }))!
    expect(s).toMatchObject({ enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: false, failIfUnavailable: false })
    expect(s.filesystem.allowWrite).toEqual([])
    const g = path.join(repo, '.git')
    expect(s.filesystem.denyWrite).toEqual(expect.arrayContaining(['hooks', 'config', 'commondir', 'modules'].map((f) => path.join(g, f)).concat(lib)))
    expect(s.filesystem.denyWrite).not.toContain(repo)
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining([cfg, '/h/.ssh', '/h/.config/gh', '/h/.claude/.credentials.json']))
    expect(s.credentials?.envVars?.map((v) => (v as { name: string }).name)).toEqual(expect.arrayContaining(['RW_KEY', 'GITHUB_TOKEN', 'GH_TOKEN', 'AWS_SECRET_ACCESS_KEY']))
  })

  it('앱이 아는 다른 에이전트의 로그인 파일 · 변수도 막고(agentKinds.ts), 격리를 띄울 수 있다고 보면 못 띄울 때 명령이 실패하게 넘긴다 (12/2 검토)', () => {
    const s = sandboxFor(base({}))!
    for (const a of Object.values(ACP_AGENTS)) {
      expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(a.loginFiles.map((f) => `/h/${f}`)))
      expect(s.credentials?.envVars?.map((v) => (v as { name: string }).name)).toEqual(expect.arrayContaining(a.loginEnv))
    }
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(['/h/.gemini/oauth_creds.json', '/h/.codex/auth.json']))
    // 12/2 공개 전 보안 검토: 판정과 함께 쓰는 목록(core HOME_SECRETS) 전부. 꾸러미 · 클라우드 토큰, 셸 기록, 브라우저 프로필 · 쿠키
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(HOME_SECRETS.map((p) => `/h/${p}`)))
    // 격리가 막는 홈의 파일은 판정(읽기 도구 · 격리 밖 명령)도 한 번 묻는다: 다른 에이전트의 로그인 파일까지 (Opus 검토)
    for (const d of s.filesystem.denyRead.filter((p) => p.startsWith('/h/') && p !== '/h/.claude')) expect(touchesSecret(d), d).toBe(true)
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(['/h/.npmrc', '/h/.pypirc', '/h/.config/gcloud', '/h/.azure', '/h/.cargo/credentials.toml', '/h/.vault-token',
      '/h/.config/op', '/h/.zsh_history', '/h/.bash_history', '/h/.zsh_sessions', '/h/Library/Application Support/Google/Chrome', '/h/Library/Application Support/Firefox',
      '/h/Library/Safari', '/h/Library/Containers/com.apple.Safari', '/h/Library/Cookies', '/h/.docker/config.json', '/h/.netrc', '/h/.git-credentials', '/h/.config/git/credentials', '/h/.kube']))
    // 보통 일에 쓰는 곳은 열어 둔다: 셸 설정 · git 설정 · 꾸러미 캐시 · 홈 Library 자체
    for (const p of ['/h/.zshrc', '/h/.gitconfig', '/h/.config/git', '/h/.config/git/config', '/h/.npm', '/h/Library', '/h/Library/pnpm', '/h/Library/Application Support', '/h/.cargo', '/h/.config']) expect(s.filesystem.denyRead).not.toContain(p)
    expect(s.failIfUnavailable).toBe(false)
    expect(sandboxFor(base({ ready: true }))!.failIfUnavailable).toBe(true)
    // 정하지 않으면 이 컴퓨터의 sandboxReady 와 같다 (boxedBash 를 쓰는 조건과 한 값)
    const { ready: _r, ...open } = base({})
    expect(sandboxFor(open)!.failIfUnavailable).toBe(sandboxReady({}).ready)
  })

  it('worktree: 본체의 objects · refs · logs 와 제 git 폴더만 열고, 자리 파일 · .git 파일 · 다른 worktree 는 막는다', () => {
    const main = path.join(tmp, 'main'), wt = path.join(tmp, 'wt'), other = path.join(tmp, 'other')
    fs.mkdirSync(main); git(main, 'init', '-q'); fs.writeFileSync(path.join(main, 'a'), 'a')
    git(main, 'add', '-A'); git(main, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'i')
    git(main, 'worktree', 'add', '-q', '-b', 'w', wt); git(main, 'worktree', 'add', '-q', '-b', 'o', other)
    const g = path.join(main, '.git'), own = path.join(g, 'worktrees/wt')
    expect(gitDirsOf(wt)).toEqual({ gitDir: own, commonDir: g })
    const s = sandboxFor(base({ cwd: wt }))!
    expect(s.filesystem.allowWrite).toEqual([own, path.join(g, 'objects'), path.join(g, 'refs'), path.join(g, 'logs')])
    expect(s.filesystem.denyWrite).toEqual(expect.arrayContaining([path.join(g, 'hooks'), path.join(g, 'config'), path.join(own, 'commondir'), path.join(own, 'gitdir'), path.join(wt, '.git'), path.join(g, 'worktrees/other'), path.join(g, 'HEAD'), path.join(g, 'index')]))
    expect(s.filesystem.denyWrite).not.toContain(own)
  })

  // 12/27 피드백
  it('본체가 이 작업 폴더를 되가리킬 때만 worktree로 본다', () => {
    const root = path.join(tmp, 'forged'), other = path.join(root, 'other'), theirs = path.join(root, 'theirs'), g = path.join(other, '.git')
    fs.mkdirSync(other, { recursive: true }); git(other, 'init', '-q'); git(other, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'a'); git(other, 'worktree', 'add', '-q', theirs)
    const mine = (name: string, dotGit: (cwd: string) => string) => { const cwd = path.join(root, name); fs.mkdirSync(cwd); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${dotGit(cwd)}\n`); return cwd }
    const fake = (dir: string, cwd: string, common: string) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'commondir'), common); fs.writeFileSync(path.join(dir, 'gitdir'), path.join(cwd, '.git')); return dir }
    const closed = (cwd: string) => { const f = sandboxFor(base({ cwd }))!.filesystem; expect(f.allowWrite, cwd).toEqual([]); return f.denyWrite }
    expect(closed(mine('inside', (c) => fake(path.join(c, 'fake'), c, g)))).toContain(g)
    expect(closed(mine('stolen', () => path.join(g, 'worktrees/theirs')))).toEqual(expect.arrayContaining([g, path.join(g, 'worktrees/theirs')]))
    expect(closed(mine('missing', () => path.join(g, 'worktrees/none')))).toContain(g)
    const bare = path.join(root, 'bare.git'); git(root, 'clone', '-q', '--bare', other, bare)
    expect(closed(mine('missing-bare', () => path.join(bare, 'worktrees/none')))).toContain(bare)
    const body = (dir: string, cwd: string) => { const w = fake(path.join(dir, 'worktrees/x'), cwd, '../..'); fs.symlinkSync(path.join(g, 'objects'), path.join(dir, 'objects')); return w }
    closed(mine('body-in', (c) => body(path.join(c, 'body'), c)))
    closed(mine('body-out', (c) => body(path.join(root, 'body'), c)))
    // 본체가 작업 폴더 밖에 있어야 한다는 검사만 따로 (링크 없음)
    closed(mine('body-plain', (c) => fake(path.join(c, 'body/worktrees/x'), c, '../..')))
    // 본체가 작업 폴더를 품을 때: 작업 폴더는 막지 않고, 본체의 커밋이 쓰는 곳과 훅 · 설정은 막는다
    const inBare = path.join(bare, 'mine'); fs.mkdirSync(inBare); fs.writeFileSync(path.join(inBare, '.git'), `gitdir: ${path.join(bare, 'worktrees/none')}\n`)
    const kept = closed(inBare)
    expect(kept).toEqual(expect.arrayContaining(['objects', 'refs', 'logs', 'HEAD', 'index', 'packed-refs', 'worktrees', 'hooks', 'config'].map((n) => path.join(bare, n))))
    for (const d of kept) expect(inBare === d || inBare.startsWith(`${d}/`), d).toBe(false)
    // 같은 자리의 진짜 worktree는 열린다
    const real = path.join(bare, 'real'); git(bare, 'worktree', 'add', '-q', '-b', 'r', real)
    expect(sandboxFor(base({ cwd: real }))!.filesystem.allowWrite).toEqual([path.join(bare, 'worktrees/real'), ...['objects', 'refs', 'logs'].map((n) => path.join(bare, n))])
    const link = path.join(root, 'link'); fs.mkdirSync(link); fs.symlinkSync(path.join(theirs, '.git'), path.join(link, '.git'))
    expect(closed(link)).toContain(g)
    // 진짜 worktree는 그대로 열린다. 상대 경로로 적은 것도
    const own = path.join(g, 'worktrees/theirs'), opened = [own, ...['objects', 'refs', 'logs'].map((d) => path.join(g, d))]
    expect(sandboxFor(base({ cwd: theirs }))!.filesystem.allowWrite).toEqual(opened)
    fs.writeFileSync(path.join(theirs, '.git'), `gitdir: ${path.relative(theirs, own)}\n`); fs.writeFileSync(path.join(own, 'gitdir'), `${path.relative(own, path.join(theirs, '.git'))}\n`)
    expect(sandboxFor(base({ cwd: theirs }))!.filesystem.allowWrite).toEqual(opened)
  })

  it('하위 저장소: 제 git 폴더를 통째로 막지 않고(전과 같다), 하위 저장소의 worktree는 커밋이 쓰는 곳을 연다', () => {
    const root = path.join(tmp, 'subs'), lib = path.join(root, 'lib'), top = path.join(root, 'top'), wt = path.join(root, 'sub-wt'), id = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid']
    for (const d of [lib, top]) { fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q'); git(d, ...id, 'commit', '-q', '--allow-empty', '-m', 'a') }
    git(top, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub')
    const sub = path.join(top, 'sub'), g = path.join(top, '.git/modules/sub')
    // 제 저장소에서 도는 대화: 하위 저장소의 git 폴더를 막는 칸은 전부터 있던 modules 뿐이다
    expect(sandboxFor(base({ cwd: top }))!.filesystem.denyWrite).not.toContain(path.join(top, '.git'))
    const s = sandboxFor(base({ cwd: sub }))!.filesystem
    expect(s.allowWrite).toEqual([])
    expect(s.denyWrite).toContain(path.join(g, 'hooks'))
    expect(s.denyWrite).not.toContain(g)
    git(sub, 'worktree', 'add', '-q', '-b', 'w', wt)
    expect(sandboxFor(base({ cwd: wt }))!.filesystem.allowWrite).toEqual([path.join(g, 'worktrees/sub-wt'), ...['objects', 'refs', 'logs'].map((d) => path.join(g, d))])
  })

  it('worktrees라는 이름이 들어도 보통 저장소 · 하위 저장소면 제 git 폴더를 통째로 막지 않는다', () => {
    const root = path.join(tmp, 'named'), repo = path.join(root, 'worktrees'), lib = path.join(root, 'lib'), top = path.join(root, 'top'), id = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid']
    for (const d of [repo, lib, top]) { fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q'); git(d, ...id, 'commit', '-q', '--allow-empty', '-m', 'a') }
    git(top, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'worktrees/x')
    for (const [cwd, g] of [[repo, path.join(repo, '.git')], [path.join(top, 'worktrees/x'), path.join(top, '.git/modules/worktrees/x')]] as const) {
      expect(gitDirsOf(cwd)).toEqual({ gitDir: g, commonDir: g })
      const f = sandboxFor(base({ cwd }))!.filesystem
      expect(f.allowWrite).toEqual([])
      expect(f.denyWrite).toEqual(expect.arrayContaining([path.join(g, 'hooks'), path.join(g, 'config')]))
      // 제 git 폴더나 그것을 품은 폴더, 커밋이 쓰는 곳이 막히지 않는다
      for (const p of [g, ...['objects', 'refs', 'logs', 'index', 'HEAD'].map((n) => path.join(g, n))]) expect(f.denyWrite.filter((d) => p === d || p.startsWith(`${d}/`)), p).toEqual([])
    }
  })

  it('훅 폴더는 git 이 푼 값으로 (core.hooksPath · 뒤에 적은 값 · 주석), husky 의 .husky/_ 는 그 위 폴더까지', async () => {
    const repo = path.join(tmp, 'hp')
    fs.mkdirSync(repo); git(repo, 'init', '-q')
    fs.appendFileSync(path.join(repo, '.git/config'), '[core]\n\thooksPath = .husky/_ # husky\n\thooksPath = .other\n')
    const s = (await sandboxForRun({ cwd: repo, extraDirs: [], write: 'notes' }, path.join(tmp, 'cfg')))!
    expect(s.filesystem.denyWrite).toContain(path.join(repo, '.other'))
    const husky = sandboxFor(base({ cwd: repo, hooksDir: path.join(repo, '.husky/_') }))!
    expect(husky.filesystem.denyWrite).toEqual(expect.arrayContaining([path.join(repo, '.husky/_'), path.join(repo, '.husky')]))
  })

  it('읽기 전용 대화는 작업 폴더도 쓰지 못한다', () => {
    const s = sandboxFor(base({ cwd: tmp, readOnly: true }))!
    expect(s.filesystem.denyWrite).toContain(tmp)
    expect(s.filesystem.allowWrite).toEqual([])
  })

  it('앱 고치기 대화와 RW_AGENT_SANDBOX=0 에는 넣지 않는다', async () => {
    expect(sandboxFor(base({ app: true }))).toBeUndefined()
    expect(sandboxFor(base({ env: { RW_AGENT_SANDBOX: '0' } }))).toBeUndefined()
    expect(sandboxFor(base({ central: true, env: { RW_AGENT_SANDBOX: '0' } }))).toBeUndefined()
    expect(await sandboxForRun({ cwd: tmp, extraDirs: [], write: 'notes', appChat: 'c1' }, '/c')).toBeUndefined()
  })

  it('중앙 대화도 격리 안이다 (12/2): 읽기 전용 대화와 같은 설정이라 작업 폴더를 쓰지 못하고, 열쇠 · 앱 설정 · 이 컴퓨터로 가는 연결이 막힌다', async () => {
    const repo = path.join(tmp, 'central-repo'), lib = path.join(tmp, 'central-lib'), cfg = path.join(tmp, 'cfg')
    fs.mkdirSync(repo); fs.mkdirSync(lib); git(repo, 'init', '-q')
    const c = sandboxFor(base({ cwd: repo, readable: [lib], central: true }))!
    expect(c).toEqual(sandboxFor(base({ cwd: repo, readable: [lib], readOnly: true })))
    expect(c).toMatchObject({ enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: false })
    expect(c.filesystem.allowWrite).toEqual([])
    expect(c.filesystem.denyWrite).toEqual(expect.arrayContaining([repo, lib]))
    expect(c.filesystem.denyRead).toEqual(expect.arrayContaining([cfg, '/h/.config/gh', '/h/.ssh']))
    expect(c.network.deniedDomains).toEqual(LOOPBACK_DENIED)
    // 실행기: 중앙은 쓰기 값(notes)과 상관없이 작업 폴더를 막는다
    const run = await sandboxForRun({ cwd: repo, extraDirs: [lib], write: 'notes', central: true }, cfg)
    expect(run?.filesystem.denyWrite).toEqual(expect.arrayContaining([repo, lib]))
    expect(run?.filesystem.allowWrite).toEqual([])
  })

  it('읽기 전용 · 중앙 대화의 작업 폴더가 git worktree 면 제 git 폴더와 본체도 통째로 쓰지 못한다 (12/2 시험: 라이브러리가 열어 둔 두 곳에 써졌다)', () => {
    const main = path.join(tmp, 'ro-main'), wt = path.join(tmp, 'ro-wt')
    fs.mkdirSync(main); git(main, 'init', '-q'); git(main, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a'); git(main, 'worktree', 'add', '-q', wt)
    const { gitDir, commonDir } = gitDirsOf(wt)
    for (const o of [{ central: true }, { readOnly: true }]) {
      const s = sandboxFor(base({ cwd: wt, ...o }))!
      expect(s.filesystem.allowWrite).toEqual([])
      expect(s.filesystem.denyWrite).toEqual(expect.arrayContaining([wt, gitDir!, commonDir!]))
    }
    // 고치는 대화는 전과 같다: 커밋이 쓰는 곳은 열려 있다
    const w = sandboxFor(base({ cwd: wt }))!
    expect(w.filesystem.denyWrite).not.toContain(commonDir)
    expect(w.filesystem.allowWrite).toContain(gitDir)
  })

  it('작업 폴더가 앱 설정 폴더 안이어도 설정 폴더를 통째로 열지 않는다: 그 폴더를 품은 칸만 빼고 나머지 칸(열쇠 · 계정 · 대화 기록)은 막는다', () => {
    const cfg = path.join(tmp, 'cfg2')
    for (const d of ['central', 'agent-hooks', 'claude-accounts', 'agent-chats']) fs.mkdirSync(path.join(cfg, d), { recursive: true })
    const s = sandboxFor(base({ cwd: path.join(cfg, 'central'), configDir: cfg }))!
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(['agent-hooks', 'claude-accounts', 'agent-chats'].map((d) => path.join(cfg, d))))
    expect(s.filesystem.denyRead).not.toContain(cfg)
    expect(s.filesystem.denyRead).not.toContain(path.join(cfg, 'central'))
  })

  it('이 컴퓨터로 가는 연결은 묻지 않고 막는다 (12/1): 루프백 · 이 컴퓨터의 주소 · 「폰에서 보기」 이름을 거절 목록에, 다른 네트워크 칸은 넣지 않는다', async () => {
    const s = sandboxFor(base({}))!
    expect(s.network).toEqual({ deniedDomains: ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0', '[::]', '[::ffff:127.0.0.1]'] })
    expect(LOOPBACK_DENIED).toEqual(s.network.deniedDomains)
    // 읽기 전용 대화도 같다
    expect(sandboxFor(base({ readOnly: true }))!.network.deniedDomains).toEqual(LOOPBACK_DENIED)
    // 이 컴퓨터의 주소(IPv6 는 [] 로, %구역은 뗀 것)와 이름. 라이브러리가 받지 않는 꼴(무늬 · 포트 · 점 없는 이름 · 주소가 아닌 글)은 넣지 않는다 (넣으면 어떻게 되는지는 시험하지 않았다)
    const more = sandboxFor(base({ addresses: ['192.168.0.7', 'fe80::1', '100.101.102.103', 'FD7A:115C:A1E0::1', 'not an address', '127.0.0.1'], appHosts: ['Mac.Tail1234.ts.net.', '*.ts.net', 'mac', 'a b.example', 'mac.example:443'] }))!
    expect(more.network.deniedDomains).toEqual([...LOOPBACK_DENIED, '192.168.0.7', '[fe80::1]', '100.101.102.103', '[fd7a:115c:a1e0::1]', 'mac.tail1234.ts.net'])
    // 주지 않으면 지금 이 컴퓨터의 주소와 서버가 아는 이름
    setAppHosts(['mac.tail1234.ts.net'])
    try {
      const now = (await sandboxForRun({ cwd: tmp, extraDirs: [], write: 'notes' }, path.join(tmp, 'cfg')))!
      expect(now.network.deniedDomains).toEqual(expect.arrayContaining([...LOOPBACK_DENIED, 'mac.tail1234.ts.net']))
      for (const a of Object.values(os.networkInterfaces()).flat()) if (a?.family === 'IPv4') expect(now.network.deniedDomains).toContain(a.address)
    } finally { setAppHosts([]) }
    expect(Object.keys(s.network)).toEqual(['deniedDomains'])
  })

  it('더한 계정: 세션을 모르면 명령마다 읽는 셸 스냅숏만 다시 연다 (session-env 는 이 세션 것만, 12/2)', () => {
    const acc = path.join(tmp, 'cfg/claude-accounts/a1')
    const s = sandboxFor(base({ accountDir: acc }))!
    expect(s.filesystem.allowRead).toEqual([path.join(acc, 'shell-snapshots')])
  })

  // 12/2 (피드백 「허락 카드」 ②, Opus 검토): Claude Code는 로그인 파일과 대화 기록을 한 계정 폴더에 둔다. 격리는 계정 폴더를 통째로 막고,
  // 셸 스냅숏(shell-snapshots), 이 대화의 세션 폴더(도구 출력 · 하위 에이전트)와 session-env/<세션>만 다시 연다. 라이브러리는 allowRead 가 denyRead 보다 앞선다 (sdk.d.ts: 「Takes precedence over denyRead」)
  const SID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
  const under = (a: string, b: string) => a === b || a.startsWith(`${b}/`)
  /** 다시 연 곳은 모두 막은 곳 안이고, 막은 곳을 품거나 그 자체가 아니다 */
  const narrow = (s: NonNullable<ReturnType<typeof sandboxFor>>) => {
    const deny = s.filesystem.denyRead, allow = s.filesystem.allowRead ?? []
    for (const a of allow) {
      expect(deny.some((d) => under(a, d) && a !== d), a).toBe(true)
      for (const d of deny) expect(under(d, a), `${a} 가 ${d} 를 다시 연다`).toBe(false)
    }
  }
  const shell = (d: string) => [path.join(d, 'shell-snapshots')]
  const env = (d: string) => path.join(d, 'session-env', SID)
  it('이 컴퓨터의 계정 폴더(~/.claude): 통째로 막고, 셸 환경과 이 대화의 세션 폴더만 다시 연다', () => {
    const repo = path.join(tmp, 'sess-repo'); fs.mkdirSync(repo, { recursive: true })
    const s = sandboxFor(base({ cwd: repo, session: SID }))!
    // 홈 바로 아래 ~/.claude.json (기본 계정의 설정: MCP 서버 env 토큰을 품을 수 있다)도 막는다
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(['/h/.claude', '/h/.claude.json']))
    expect(s.filesystem.allowRead).toEqual([...shell('/h/.claude'), path.join('/h/.claude/projects', projectSlug(repo)!, SID), env('/h/.claude')])
    expect(s.credentials?.files).toEqual([{ path: '/h/.claude/.credentials.json', mode: 'deny' }])
    narrow(s)
    // CLAUDE_CONFIG_DIR 로 옮긴 이 컴퓨터의 계정 폴더도 같다
    const moved = sandboxFor(base({ cwd: repo, session: SID, env: { CLAUDE_CONFIG_DIR: '/h/cc' } }))!
    expect(moved.filesystem.denyRead).toEqual(expect.arrayContaining(['/h/cc', '/h/.claude.json']))
    expect(moved.filesystem.allowRead).toEqual([...shell('/h/cc'), path.join('/h/cc/projects', projectSlug(repo)!, SID), env('/h/cc')])
    narrow(moved)
    // 세션을 모르면(옛 실행기 · 시험) 세션 폴더를 열지 않는다. 세션 꼴이 아닌 값도
    for (const session of [undefined, '../x', `${SID}/..`, '*']) {
      const n = sandboxFor(base({ cwd: repo, ...(session !== undefined && { session }) }))!
      expect(n.filesystem.allowRead, String(session)).toEqual(shell('/h/.claude'))
      expect(n.filesystem.denyRead).toEqual(expect.arrayContaining(['/h/.claude']))
    }
  })
  it('더한 계정: 계정 폴더는 통째로 막혀 있고(앱 설정 폴더 안), 셸 환경과 이 대화의 세션 폴더만 다시 연다', () => {
    const cfg = path.join(tmp, 'cfg'), acc = path.join(cfg, 'claude-accounts/a1'), repo = path.join(tmp, 'sess-repo')
    const s = sandboxFor(base({ cwd: repo, configDir: cfg, accountDir: acc, session: SID }))!
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining([cfg, acc, '/h/.claude/.credentials.json']))
    expect(s.filesystem.allowRead).toEqual([...shell(acc), path.join(acc, 'projects', projectSlug(repo)!, SID), env(acc)])
    expect(s.credentials?.files).toEqual([{ path: path.join(acc, '.credentials.json'), mode: 'deny' }])
    narrow(s)
  })
  it('작업 폴더가 링크를 거치면 적힌 자리와 실제 자리 둘 다의 기록 폴더 이름을 연다 (맥의 /tmp → /private/tmp)', () => {
    const realRepo = path.join(tmp, 'sess-real'), link = path.join(tmp, 'sess-link')
    fs.mkdirSync(realRepo, { recursive: true }); fs.symlinkSync(realRepo, link)
    const s = sandboxFor(base({ cwd: link, session: SID }))!
    expect(s.filesystem.allowRead).toEqual([...shell('/h/.claude'), ...[link, realRepo].map((d) => path.join('/h/.claude/projects', projectSlug(d)!, SID)), env('/h/.claude')])
    narrow(s)
  })
  it('기록 폴더 이름: 영숫자 밖은 - (Claude Code와 같은 꼴), 200자를 넘으면 열지 않는다', () => {
    expect(projectSlug('/Users/a/.config/research-workspace/agent-worktrees/2026-11-19-248eb024')).toBe('-Users-a--config-research-workspace-agent-worktrees-2026-11-19-248eb024')
    expect(projectSlug('/Users/a/GitHub/my_repo 2')).toBe('-Users-a-GitHub-my-repo-2')
    expect(projectSlug(`/${'a'.repeat(200)}`)).toBeUndefined()
  })
  it('실행기는 정한 세션을 격리에 넘긴다', async () => {
    const repo = path.join(tmp, 'sess-repo')
    const s = (await sandboxForRun({ cwd: repo, extraDirs: [], write: 'notes' }, path.join(tmp, 'cfg'), SID))!
    expect(s.filesystem.allowRead).toEqual(expect.arrayContaining([expect.stringMatching(new RegExp(`/projects/${projectSlug(repo)}/${SID}$`))]))
    narrow(s)
  })
})

describe('격리 안의 명령이 인터넷에 나갈 때 (SandboxNetworkAccess)', () => {
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined, ...o })
  const webOn = { auto: () => ({ read: true, run: false, web: true }) }
  const webOff = { auto: () => ({ read: true, run: true, web: false }) }
  it('「웹 보기」가 켜져 있으면 지나가고, 꺼져 있으면 호스트마다 묻는다 (「늘」은 그 호스트만, 대소문자는 하나로)', () => {
    expect(judge(ctx(webOn), 'SandboxNetworkAccess', { host: 'pypi.org' }).kind).toBe('allow')
    const v = judge(ctx(webOff), 'SandboxNetworkAccess', { host: 'PyPI.org' })
    expect(v).toMatchObject({ kind: 'ask', key: 'net:pypi.org', does: 'web' })
    expect(v.kind === 'ask' && v.turnOn).toBeFalsy()
    const always = { ...webOff, always: (k: string) => k === 'net:pypi.org' }
    expect(judge(ctx(always), 'SandboxNetworkAccess', { host: 'pypi.org' }).kind).toBe('allow')
    expect(judge(ctx(always), 'SandboxNetworkAccess', { host: 'evil.example' }).kind).toBe('ask')
  })
  const every = () => [ctx(webOn), ctx(webOff), ctx({ mode: 'auto', ...webOn }), ctx({ ...webOn, always: () => true }), ctx({ write: 'read', ...webOn })]
  it('내부 네트워크의 다른 기기는 「웹 보기」 · 「늘」 · 자동 모드와 상관없이 매번 묻는다', () => {
    for (const host of ['10.0.0.5', '192.168.1.2', '172.20.0.1', '169.254.169.254', 'printer.local', 'myserver', '100.100.1.2', 'fd00::5']) {
      for (const c of every()) expect(judge(c, 'SandboxNetworkAccess', { host }), host).toMatchObject({ kind: 'ask', once: true })
    }
    for (const host of ['pypi.org', '172.32.0.1', '11.0.0.1']) expect(judge(ctx(webOn), 'SandboxNetworkAccess', { host }).kind, host).toBe('allow')
  })
  it('이 컴퓨터는 묻지 않고 거절한다 (12/1): 허락하면 그 대화 내내 모든 포트가 열려서 사용자에게 「허락」을 내주지 않는다', () => {
    const own = ['localhost', 'LOCALHOST', 'localhost.', '127.0.0.1', '127.0.0.2', '127.255.255.254', '127.1', '2130706433', '0x7f.0.0.1', '0177.0.0.1', '0x7f000001', '0.0.0.0', '0', '::1', '[::1]', '0:0:0:0:0:0:0:1', '::', '[::]',
      '::ffff:127.0.0.1', '[::ffff:7f00:1]', '::127.0.0.1', 'app.localhost', 'a.b.localhost', os.hostname(), `${os.hostname().replace(/\.local$/i, '')}.local`]
    for (const host of own.filter(Boolean)) for (const c of every()) expect(judge(c, 'SandboxNetworkAccess', { host }).kind, host).toBe('deny')
    for (const a of Object.values(os.networkInterfaces()).flat()) if (a) expect(judge(ctx(webOn), 'SandboxNetworkAccess', { host: a.address }).kind, a.address).toBe('deny')
    // 「폰에서 보기」 이름은 서버가 알게 된 뒤부터 (대화를 띄운 뒤에 켜도)
    expect(judge(ctx(webOn), 'SandboxNetworkAccess', { host: 'mac.tail1234.ts.net' }).kind).toBe('allow')
    setAppHosts(['Mac.Tail1234.ts.net'])
    try { for (const c of every()) expect(judge(c, 'SandboxNetworkAccess', { host: 'mac.tail1234.ts.net.' }).kind).toBe('deny') } finally { setAppHosts([]) }
  })
  it('이 컴퓨터로 보는 꼴 (ownComputer): 주소 · 이름은 글로만 본다. 루프백으로 풀리는 바깥 이름은 보지 못한다 (라이브러리가 거절 목록의 주소로 막는다)', () => {
    const o = { names: ['mac.tail1234.ts.net'], addresses: ['192.168.0.7', 'fe80::aede:48ff:fe00:1122%en0', '100.101.102.103'], hostname: 'Mac-Studio.local' }
    for (const h of ['192.168.0.7', '100.101.102.103', 'fe80::aede:48ff:fe00:1122', '[FE80::AEDE:48FF:FE00:1122]', '::ffff:192.168.0.7', '3232235527', 'mac-studio.local', 'Mac-Studio', 'mac-studio.local.', 'MAC.tail1234.ts.net', 'localhost:5174', '127.0.0.1:5174', '[::1]:5174', 'http://localhost', 'mac-studio.local:22']) expect(ownComputer(h, o), h).toBe(true)
    for (const h of ['192.168.0.8', '10.0.0.5', 'printer.local', 'mac-studio.example.com', 'other.tail1234.ts.net', 'localtest.me', 'localhost.example.com', 'notlocalhost', '128.0.0.1', '1.0.0.127', 'pypi.org', 'pypi.org:443', '']) expect(ownComputer(h, o), h).toBe(false)
  })
})

describe('Claude Code 자신의 읽기 거절 (readRules)', () => {
  it('앱 열쇠는 늘, 격리에 든 대화는 막힌 곳 모두를 막고 다시 연 곳은 막지 않는다', () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rules-'))), cfg = path.join(base, 'cfg'), dir = path.join(cfg, 'agent-worktrees/a')
    for (const d of [dir, path.join(cfg, 'agent-worktrees/b'), path.join(cfg, 'chats')]) fs.mkdirSync(d, { recursive: true })
    expect(readRules(cfg)).toEqual([`Read(/${cfg}/app-key)`, `Read(/${cfg}/app-key/**)`])
    const rules = readRules(cfg, { enabled: true, filesystem: { allowWrite: [], denyWrite: [], denyRead: [cfg, path.join(base, '.ssh')], allowRead: [dir] }, network: { deniedDomains: [] } })
    for (const p of [`${cfg}/app-key`, `${cfg}/chats/**`, `${cfg}/agent-worktrees/b/**`, `${base}/.ssh/**`]) expect(rules).toContain(`Read(/${p})`)
    expect(rules.some((r) => dir.startsWith(r.slice(6).replace(/(\/\*\*)?\)$/, '')))).toBe(false)
    fs.rmSync(base, { recursive: true, force: true })
  })
  // 12/26 피드백: 이어 연 대화는 제 기록 파일이 이미 있어, 세션 폴더의 곁으로 함께 막혔다
  it('이어 연 대화: 제 기록 파일은 막지 않고, 다른 세션의 기록 · 로그인 파일 · 링크로 바뀐 기록은 막는다. 셸에는 열지 않는다', () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rules-'))), cfg = path.join(base, 'cfg'), acc = path.join(cfg, 'claude-accounts/a1'), cwd = path.join(cfg, 'agent-worktrees/a')
    const SID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0', OTHER = '11111111-2222-4333-8444-555555555555', dir = path.join(acc, 'projects', projectSlug(cwd)!), log = path.join(dir, `${SID}.jsonl`)
    try {
      for (const d of [path.join(cwd, '.git'), path.join(dir, SID), path.join(dir, OTHER)]) fs.mkdirSync(d, { recursive: true })
      for (const f of [log, path.join(dir, `${OTHER}.jsonl`), path.join(acc, '.credentials.json')]) fs.writeFileSync(f, '')
      const plan = sandboxFor({ cwd, readable: [], app: true, appBox: true, central: false, readOnly: false, configDir: cfg, accountDir: acc, session: SID, home: base, env: {} })!
      const rules = (session = SID) => readRules(cfg, plan, base, { cwd, session, account: acc })
      expect(readRules(cfg, plan, base)).toContain(`Read(/${log})`)
      expect(rules()).not.toContain(`Read(/${log})`); expect(rules()).not.toContain(`Read(/${path.join(dir, SID)})`)
      for (const p of [path.join(dir, `${OTHER}.jsonl`), path.join(dir, OTHER), path.join(acc, '.credentials.json')]) expect(rules(), p).toContain(`Read(/${p})`)
      expect(rules('../x')).toContain(`Read(/${log})`)
      expect(plan.filesystem.allowRead).not.toContain(log)
      fs.rmSync(log); fs.symlinkSync(path.join(acc, '.credentials.json'), log)
      expect(rules()).toContain(`Read(/${acc}/.credentials.json)`); expect(rules()).toContain(`Read(/${log})`)
    } finally { fs.rmSync(base, { recursive: true, force: true }) }
  })
})
