import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCacheDir, cacheEnv, isLeanProject, isPythonProject, KEEP, leanDirFor, leanEnv, mentionsLean, mentionsPython, projectTools, toolCacheEnv } from './agentCache.js'
import { sandboxBrief, sandboxFor, type SandboxInput } from './agentSandbox.js'

// 명세 125 PR 2: 격리된 연구 대화의 Lean 꾸러미 폴더. 저장소가 바뀐 경우는 agentRunnerLean.test.ts 가 실행기를 거쳐 본다
describe.skipIf(process.platform === 'win32')('Lean 꾸러미 폴더', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-lean-')))
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const mk = (...p: string[]) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d }
  const cfg = mk('cfg'), root = path.join(tmp, 'cache')
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, stdio: 'pipe' })

  it('자리: 맥은 Library/Caches, 그 밖은 XDG_CACHE_HOME · ~/.cache, RW_AGENT_CACHE_DIR이 앞선다', () => {
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'darwin' })).toBe('/h/Library/Caches/emergence-workbench/agents')
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'linux' })).toBe('/h/.cache/emergence-workbench/agents')
    expect(agentCacheDir({ env: { XDG_CACHE_HOME: '/x' }, home: '/h', platform: 'linux' })).toBe('/x/emergence-workbench/agents')
    expect(agentCacheDir({ env: { RW_AGENT_CACHE_DIR: '/c' }, home: '/h', platform: 'darwin' })).toBe('/c')
  })

  it('작업 폴더마다 다른 폴더를 만들고, 다시 부르면 기록을 고치지 않고 같은 폴더를 준다', () => {
    const conf = mk('one', 'conf'), x = mk('x', 'repo'), a = leanDirFor(x, conf, root)!, b = leanDirFor(mk('y', 'repo'), conf, root)!
    expect(path.dirname(a)).toBe(path.join(root, 'lean'))
    expect(a).not.toBe(b)
    expect(fs.existsSync(path.join(a, KEEP))).toBe(true)
    const file = path.join(conf, 'lean-repos.json'), before = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(path.join(x, 'note.md'), 'x')
    expect(leanDirFor(x, conf, root)).toBe(a)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    expect(leanEnv(a)).toEqual({ RW_LEAN_DIR: a, MATHLIB_CACHE_DIR: path.join(a, 'mathlib-cache') })
  })

  // 명세 136 C7: 파이썬 꾸러미 도구의 캐시는 격리가 쓰기를 연 이 폴더 안이다. 홈은 열리지 않는다
  it('파이썬 도구의 캐시는 이 작업 폴더의 캐시 폴더 안으로 가고, 격리는 그 폴더만 더 연다', () => {
    const conf = mk('py', 'conf'), repo = mk('py', 'repo'), home = mk('py', 'home'), dir = leanDirFor(repo, conf, root)!
    const env = toolCacheEnv(dir)
    // 캐시만 옮긴다. MPLCONFIGDIR은 주지 않는다: matplotlib의 설정 폴더까지 옮겨, 홈의 matplotlibrc · 스타일을 읽지 않게 된다 (12/25 검토)
    expect(Object.keys(env).sort()).toEqual(['PIP_CACHE_DIR', 'UV_CACHE_DIR'])
    for (const v of Object.values(env)) expect(v.startsWith(`${dir}${path.sep}`), v).toBe(true)
    expect(cacheEnv(dir)).toEqual({ ...leanEnv(dir), ...env })
    const base = { cwd: repo, readable: [], app: false, central: false, configDir: conf, home, env: {}, appHosts: [], addresses: [], ready: true, leanDir: dir }
    const plan = sandboxFor({ ...base, readOnly: false })!
    expect(plan.filesystem.allowWrite).toEqual([dir])
    for (const p of plan.filesystem.allowWrite) expect(p === home || home.startsWith(`${p}${path.sep}`) || p.startsWith(`${home}${path.sep}`), p).toBe(false)
    // 읽기 전용 · 중앙 대화에는 캐시도 열지 않는다
    for (const o of [{ readOnly: true }, { readOnly: false, central: true }]) expect(sandboxFor({ ...base, ...o })!.filesystem.allowWrite).toEqual([])
  })

  it('정상 본 폴더와 worktree 는 git 으로 일한 뒤 다시 열어도 저마다 같은 폴더다', () => {
    const main = mk('m', 'main'), wt = path.join(tmp, 'm', 'wt')
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x'); git(main, 'worktree', 'add', '-q', '--detach', wt)
    const a = leanDirFor(main, cfg, root), b = leanDirFor(wt, cfg, root)
    expect(a).toBeDefined()
    expect(b).toBeDefined()
    expect(b).not.toBe(a)
    for (const d of [main, wt]) { git(d, 'commit', '-q', '--allow-empty', '-m', 'y'); git(d, 'switch', '-q', '-c', `b-${path.basename(d)}`) }
    git(main, 'gc', '-q')
    expect([leanDirFor(main, cfg, root), leanDirFor(wt, cfg, root)]).toEqual([a, b])
  })

  it('.git 이 링크면 가리키는 곳이 바뀌어도 새 폴더다', () => {
    const repo = mk('k', 'repo'), dotGit = path.join(repo, '.git'), one = mk('k', 'one.git'), two = mk('k', 'two.git'), via = path.join(tmp, 'k', 'via')
    fs.symlinkSync(one, via); fs.symlinkSync(via, dotGit)
    const a = leanDirFor(repo, cfg, root)
    expect(leanDirFor(repo, cfg, root)).toBe(a)
    fs.unlinkSync(via); fs.symlinkSync(two, via)
    const b = leanDirFor(repo, cfg, root)
    expect(b).toBeDefined()
    expect(b).not.toBe(a)
  })

  it('기록의 폴더 이름이 lean/ 밖을 가리키는 꼴이면 쓰지 않는다', () => {
    const conf = mk('e', 'conf'), repo = mk('e', 'repo'), file = path.join(conf, 'lean-repos.json'), a = leanDirFor(repo, conf, root)
    const pins = JSON.parse(fs.readFileSync(file, 'utf8'))
    pins[repo].dir = `../../e/x-${'0'.repeat(16)}`
    fs.writeFileSync(file, JSON.stringify(pins))
    const b = leanDirFor(repo, conf, root)!
    expect(path.dirname(b)).toBe(path.join(root, 'lean'))
    expect(b).not.toBe(a)
  })

  it('폴더가 링크로 바뀌었으면 치우고 진짜 폴더로 되살린다', () => {
    const repo = mk('z', 'repo'), dir = leanDirFor(repo, cfg, root)!, home = mk('home')
    fs.rmSync(dir, { recursive: true }); fs.symlinkSync(home, dir)
    const again = leanDirFor(repo, cfg, root)
    expect(again).toBe(dir)
    expect(fs.lstatSync(again!).isSymbolicLink()).toBe(false)
    expect(fs.realpathSync(again!)).not.toBe(fs.realpathSync(home))
  })

  it('그 안의 KEEP이 링크로 바뀌었으면 열지 않는다', () => {
    const repo = mk('z2', 'repo'), dir = leanDirFor(repo, cfg, root)!, home = mk('home2')
    fs.rmSync(path.join(dir, KEEP)); fs.symlinkSync(home, path.join(dir, KEEP))
    expect(leanDirFor(repo, cfg, root)).toBeUndefined()
  })

  it('앱 설정 폴더나 작업 폴더와 겹치거나, 기록을 적을 수 없으면 열지 않는다', () => {
    const repo = mk('w', 'repo')
    expect(leanDirFor(repo, cfg, path.join(cfg, 'cache'))).toBeUndefined()
    expect(leanDirFor(repo, cfg, path.join(repo, 'cache'))).toBeUndefined()
    expect(leanDirFor(path.join(tmp, 'none'), cfg, root)).toBeUndefined()
    // 설정 폴더가 작업 폴더 안이면 에이전트가 기록을 고칠 수 있다
    expect(leanDirFor(repo, mk('w', 'repo', 'conf'), root)).toBeUndefined()
    // 설정 폴더 자리에 파일이 있어 적지 못함
    const blocked = path.join(tmp, 'w', 'file'); fs.writeFileSync(blocked, '')
    expect(leanDirFor(repo, blocked, root)).toBeUndefined()
  })

  it('격리: 쓰는 연구 대화에만 그 폴더 하나를 열고 KEEP은 막는다', () => {
    const repo = mk('v', 'repo'), leanDir = leanDirFor(repo, cfg, root)!
    const base: SandboxInput = { cwd: repo, readable: [], app: false, central: false, readOnly: false, configDir: cfg, home: '/h', env: {}, appHosts: [], addresses: [], ready: false, leanDir }
    const s = sandboxFor(base)!
    expect(s.filesystem.allowWrite).toEqual([leanDir])
    expect(s.filesystem.denyWrite).toContain(path.join(leanDir, KEEP))
    // 읽기 전용 · 중앙은 아무 것도 열지 않는다
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxFor({ ...base, ...o })!.filesystem.allowWrite).toEqual([])
    // 앱 고치기 대화는 Lean 폴더를 열지 않는다 (agentSandbox 의 !o.app 조건을 빼면 leanDir 가 allowWrite 에 들어와 이 줄이 실패한다)
    const clone = mk('appclone', 'repo'); mk('appclone', 'repo', '.git')
    const appS = sandboxFor({ ...base, cwd: clone, app: true, appBox: true, leanDir })!
    expect(appS.filesystem.allowWrite).not.toContain(leanDir)
  })

  it('안내: Lean 프로젝트의 쓰는 대화에만 링크하는 방법을 알린다', () => {
    expect(sandboxBrief({ lean: true })).toContain('$RW_LEAN_DIR')
    for (const o of [{}, { lean: true, readOnly: true }, { lean: true, central: true }]) expect(sandboxBrief(o)).not.toContain('$RW_LEAN_DIR')
  })

  it('Lean 프로젝트: 맨 위부터 세 단계 아래까지 lakefile · lean-toolchain이 있다', () => {
    const top = mk('lp-top'); fs.writeFileSync(path.join(top, 'lean-toolchain'), 'leanprover/lean4:v4.0.0\n')
    const sub = mk('lp-sub', 'formal'); fs.writeFileSync(path.join(sub, 'lakefile.toml'), '')
    const none = mk('lp-none', 'notes')
    expect([isLeanProject(top), isLeanProject(path.dirname(sub)), isLeanProject(path.dirname(none)), isLeanProject(path.join(tmp, 'missing'))]).toEqual([true, true, false, false])
    const deep = mk('lp-deep', 'workbench', 'topics', 'formal'); fs.writeFileSync(path.join(deep, 'lakefile.lean'), '')
    const tooDeep = mk('lp-far', 'a', 'b', 'c', 'd'); fs.writeFileSync(path.join(tooDeep, 'lakefile.lean'), '')
    const hidden = mk('lp-hidden', 'node_modules', 'x'); fs.writeFileSync(path.join(hidden, 'lakefile.lean'), '')
    expect([isLeanProject(path.join(tmp, 'lp-deep')), isLeanProject(path.join(tmp, 'lp-far')), isLeanProject(path.join(tmp, 'lp-hidden'))]).toEqual([true, false, false])
    // 넓은 폴더가 앞에 있어도 얕은 Lean 폴더를 찾는다
    for (let i = 0; i < 450; i++) mk('lp-wide', 'archive', `d${i}`)
    fs.writeFileSync(path.join(mk('lp-wide', 'lean'), 'lakefile.lean'), '')
    expect(isLeanProject(path.join(tmp, 'lp-wide'))).toBe(true)
  })

  // 검토 (12/25): 맥의 격리 안에서 pip의 인증서 확인이 실패하는 것을 파이썬을 쓰는 프로젝트의 대화에 미리 알린다 (researchBrief.ts PIP_CERT_BRIEF)
  it('파이썬을 쓰는 프로젝트: 같은 깊이 안에 .py · 노트북 · 꾸러미 목록이 있거나, 사용자의 말에 나온다', () => {
    const made = (name: string, ...at: string[]) => { const f = at.pop()!; fs.writeFileSync(path.join(mk(name, ...at), f), ''); return path.join(tmp, name) }
    expect([made('py-a', 'run.py'), made('py-b', 'code', 'fit', 'a.ipynb'), made('py-c', 'pyproject.toml'), made('py-d', 'env', 'requirements-dev.txt')].map(isPythonProject)).toEqual([true, true, true, true])
    expect([made('py-n', 'notes', 'a.md'), made('py-h', '.venv', 'x.py'), made('py-f', 'a', 'b', 'c', 'd', 'x.py'), path.join(tmp, 'py-missing')].map(isPythonProject)).toEqual([false, false, false, false])
    expect(['pip으로 numpy 깔아', 'run fit.py again', 'python 스크립트를 고쳐', 'make a venv with uv'].map(mentionsPython)).toEqual([true, true, true, true])
    // uv는 듣지 않는다: 물리의 UV(자외선 쪽)와 같은 글자다
    expect(['노트를 고쳐 줘', 'cleanup the plot', 'happy pipeline', 'the UV divergence'].map(mentionsPython)).toEqual([false, false, false, false])
    expect(projectTools(made('py-t', 'run.py'), 'lake build')).toEqual({ lean: true, python: true })
    expect(projectTools(path.join(tmp, 'py-n'), '노트를 고쳐 줘')).toEqual({ lean: false, python: false })
  })

  it('사용자의 말에 Lean이 나오면 안다', () => {
    expect(['Lean 프로젝트를 만들어 줘', 'mathlib4 받아', 'lakefile 만들어', 'set up Lean4'].map(mentionsLean)).toEqual([true, true, true, true])
    expect(['노트를 고쳐 줘', 'cleanup the plot'].map(mentionsLean)).toEqual([false, false])
  })
})
