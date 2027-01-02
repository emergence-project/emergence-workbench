// 시작 준비 (계정, 홈의 시작 준비 카드): 공개 저장소에서 앱을 받은 사람이 쓸 준비를 한 화면에서 마친다 (10/20 15:35 피드백)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as O from '@rw/core/contract/outside'
import * as C from '@rw/core/contract/setup'
import { parseBody, replies } from '../contract.js'
import { agentRegistered, agentSeen, outsideSeen } from '../agentSeen.js'
import { foundBin } from '../agentKinds.js'
import { OUTSIDE_CHECK, outsidePolicy, setOutsideOn, setOutsidePerms } from '../outsideAccess.js'
import { noteOutside, outsideLog } from '../outsideLog.js'
import { fromScreen } from './claudeAccounts.js'
import { registerOutsideChats } from './outsideChats.js'
import { appFile, appPath, homeShort, mcpCommand } from '../agentPaths.js'
import { claudeExecutable } from '../ask.js'
import { codexBin } from '../codexCli.js'
import { claudeDesktopConfigs, desktopRegistered, registerCli, registerDesktop } from '../mcpRegister.js'
import { otherMachineLibraries, otherMachineProjects } from '../backup.js'
import { adoptOtherProfiles } from '../profileSync.js'
import { cloneInto, defaultCloneDir, parseGitHubRepo } from '../clone.js'
import { githubIdentity, realIO } from '../githubRepos.js'
import { getFallbackIdentity, git, gitRun, gitUsable, GIT_TIMEOUT, hasAppIdentity, setAppIdentity } from '../git.js'
import { remoteOf, sameRepo } from './google.js'
import { githubRepoOf, githubVisibility, personalRemote } from '../personalRepo.js'
import { WorkbenchError } from '../workbench.js'
import { HERE, t } from '../i18n.js'
import type { RouteContext } from './context.js'
import { createStarterLibrary, starterLibraryPath } from '../starter.js'

/** PATH에서 실행 파일을 찾는다 (컴파일이 같은 PATH로 latexmk를 부른다: latex.ts) */
/** 예제 모드는 이 컴퓨터를 보지 않고 다 된 것으로 */
const SAMPLE_INSTALL = { app: true, dock: true, service: true }

export function onPath(cmd: string, envPath = process.env.PATH ?? process.env.Path ?? '', platform: NodeJS.Platform = process.platform): boolean {
  // 윈도우의 명령은 latexmk.exe · claude.cmd처럼 확장자가 붙는다
  const names = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''].map((x) => cmd + x) : [cmd]
  return envPath.split(platform === 'win32' ? ';' : path.delimiter).filter(Boolean).some((dir) => names.some((n) => {
    try { fs.accessSync(path.join(dir, n), fs.constants.X_OK); return true } catch { return false }
  }))
}

/**
 * scripts/install.sh가 한 일 중 앱이 볼 수 있는 것. 바탕화면은 보지 않는다(서비스가 ~/Desktop을 읽으면 macOS가 권한을 묻는다).
 * Dock은 defaults로 읽는다(맥이 아니면 없음).
 */
export function installState(home = os.homedir(), dockList?: string): Omit<NonNullable<C.SetupView['install']>, 'command'> {
  let dock = dockList
  if (dock === undefined) {
    try { dock = execFileSync('defaults', ['read', 'com.apple.dock', 'persistent-apps'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { dock = '' }
  }
  return {
    app: fs.existsSync(path.join(home, 'Applications', 'Emergence Workbench.app')),
    dock: dock.includes('Emergence%20Workbench.app'),
    service: fs.existsSync(path.join(home, 'Library', 'LaunchAgents', 'com.research-workspace.app.plist')),
  }
}

/** ChatGPT 데스크톱 앱에 든 Codex CLI. PATH에 넣지 않아 터미널 밖에서는 안 보인다 (10/22 맥미니) */
export const BUNDLED_CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'

/**
 * 명령이 PATH(와 서비스가 보지 못하는 Homebrew · ~/.local)에 있는지. 없으면 등록 명령도 쓸 수 없다 (10/21 맥미니: Codex 없음).
 * 'path'면 PATH에 있음, 경로면 PATH 밖의 그 파일(ChatGPT 앱의 Codex), null이면 없음
 */
export function agentInstalled(cmd: string, home = os.homedir(), envPath = process.env.PATH ?? '', bundled = BUNDLED_CODEX, shared = ['/opt/homebrew/bin', '/usr/local/bin']): 'path' | string | null {
  if (onPath(cmd, [envPath, ...shared, path.join(home, '.local/bin'), path.join(home, '.npm-global/bin')].join(path.delimiter))) return 'path'
  if (cmd === 'codex') { try { fs.accessSync(bundled, fs.constants.X_OK); return bundled } catch { /* 없음 */ } }
  return null
}

// git을 쓸 수 없는 컴퓨터(맥의 명령줄 도구 없음)에서는 git을 부르지 않는다: 첫 화면이 여는 GET /api/setup에서 /usr/bin/git이 설치 창을 띄운다 (12/1, git.ts gitUsable)
const gitGlobal = async (key: string): Promise<string> => {
  if (!await gitUsable()) return ''
  try { return (await gitRun(['config', '--global', '--get', key], { timeout: GIT_TIMEOUT.read })).trim() } catch { return '' }
}

export function registerSetup(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, opts, ensureWatch } = ctx
  // 예제 모드는 이 컴퓨터의 git 설정을 바꾸지 않는다: 이름 · 이메일을 메모리에만 둔다
  let sampleGit = { name: 'Sample Researcher', email: 'sample@example.com' }
  // 커밋 이름 창에 적은 것(앱 설정)이 먼저, 없으면 git 전체 설정 (11/19 피드백 22:11)
  const gitIdentity = async () => (opts.sandbox ? sampleGit : registry.gitIdentity ?? { name: await gitGlobal('user.name'), email: await gitGlobal('user.email') })

  // 예제 모드는 이 컴퓨터의 에이전트 설정을 보지 않는다 (그림이 컴퓨터마다 달라지지 않게)
  /** 등록할 명령의 실행 파일: Claude Code는 PATH의 claude, Codex는 앱이 받은 것 → PATH → 맥 ChatGPT 앱 안 (codexCli.ts) */
  const cliBin = (key: Exclude<O.McpAgentKey, 'claude-desktop'>): string | undefined => key === 'antigravity' ? foundBin('agy') : key === 'grok' ? foundBin('grok') : key === 'codex' ? codexBin(opts.configDir) : claudeExecutable(() => { throw new Error('PATH') }) ?? (agentInstalled('claude') ? 'claude' : undefined)
  const agentRows = (): C.SetupView['agents'] => {
    const registered = opts.sandbox ? [] : agentRegistered()
    const seen = agentSeen(opts.configDir)
    // 앱 밖 입구가 줄마다 적은 때가 먼저, 아직 없으면(업데이트 전) 전처럼 이름으로 적은 때
    const row = (key: O.McpAgentKey, old?: string) => ({ key, at: seen[outsideSeen(key)] ?? (old && seen[old]) ?? null })
    const mcp = mcpCommand()
    const codex = opts.sandbox ? 'codex' : cliBin('codex')
    const codexCmd = codex && codex !== 'codex' && /[\\/]/.test(codex) ? `"${codex}"` : 'codex'
    const desktop = opts.sandbox ? [] : claudeDesktopConfigs()
    return [
      // Claude 데스크톱 앱 (11/8 "MCP 연결은 기본 기능"): 터미널 없이 설정 파일에 한 칸
      { ...row('claude-desktop'), name: t('Claude 앱', 'Claude app'), command: mcp, installed: opts.sandbox || !!desktop.length, registered: desktop.some(desktopRegistered) },
      { ...row('claude-code', 'claude-code'), name: 'Claude Code', command: `claude mcp add --scope user emergence-workbench -- ${mcp}`, installed: opts.sandbox || !!cliBin('claude-code'), registered: registered.includes('Claude Code') },
      { ...row('codex', 'codex'), name: 'Codex', command: `${codexCmd} mcp add emergence-workbench -- ${mcp}`, installed: opts.sandbox || !!codex, registered: registered.includes('Codex') },
      { ...row('antigravity'), name: 'Antigravity', command: `agy mcp add emergence-workbench -- ${mcp}`, installed: opts.sandbox || !!cliBin('antigravity'), registered: registered.includes('Antigravity') },
      { ...row('grok'), name: 'Grok', command: `grok mcp add emergence-workbench -- ${mcp}`, installed: opts.sandbox || !!cliBin('grok'), registered: registered.includes('Grok') },
    ]
  }

  // 예제 모드: 다른 컴퓨터에 둘 더 있는 것처럼 (계정의 "다른 컴퓨터의 프로젝트"와 알림 종의 소식 그림). 하나는 GitHub 주소가 없어 받을 수 없다
  const SAMPLE_ELSEWHERE = [
    { machine: 'Office-iMac', id: 'topology-notes', title: t('위상 노트', 'Topology notes'), remote: 'https://github.com/example-user/topology-notes.git', folder: 'topology-notes', tags: [], state: 'active' },
    { machine: 'Office-iMac', id: 'lattice-draft', title: t('격자 초안', 'Lattice draft'), remote: null, folder: 'lattice-draft', tags: [], state: 'active' },
  ]
  const elsewhere = async (cloneDir: string): Promise<C.SetupView['elsewhere']> => {
    // 백업 사본(한 시간마다 받음)이 먼저, 아직 없으면 시작할 때 받는 개인 저장소 사본
    const dir = [opts.backup?.dir, opts.personalDir].find((d): d is string => !!d && fs.existsSync(path.join(d, '_settings')))
    const others = opts.sandbox ? SAMPLE_ELSEWHERE : dir ? otherMachineProjects(dir) : []
    if (!others.length) return []
    const local = await Promise.all(registry.list().map(async (r) => ({ remote: await remoteOf(r.path), folder: path.basename(r.path) })))
    return others
      .filter((o) => !local.some((l) => sameRepo(l.remote, o.remote) || (!o.remote && l.folder === o.folder)))
      .map(({ id: _id, ...o }) => ({ ...o, local: !opts.sandbox && fs.existsSync(path.join(cloneDir, o.folder, '.git')) ? path.join(cloneDir, o.folder) : null }))
  }

  /** 정하지 않았으면 다른 컴퓨터가 쓰는 라이브러리와 같은 이름으로 받아 둔 폴더 */
  const libraryCreate = (): string | null => {
    if (registry.libraryPath || opts.sandbox) return null
    const p = starterLibraryPath()
    return p ? homeShort(p) : null
  }
  const librarySuggest = (cloneDir: string): string | null => {
    if (registry.libraryPath || opts.sandbox) return null
    const dir = [opts.backup?.dir, opts.personalDir].find((d): d is string => !!d && fs.existsSync(path.join(d, '_settings')))
    return (dir ? otherMachineLibraries(dir) : []).map((n) => path.join(cloneDir, n)).find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory()) ?? null
  }

  // GitHub 계정 이름 · noreply 이메일: 네트워크를 타므로 5분 동안 기억한다 (못 찾은 것도)
  let ghIdentity: { at: number; value: Promise<{ name: string; email: string } | null> } | null = null
  const fromGitHub = async (git: { name: string; email: string }): Promise<{ name: string; email: string } | undefined> => {
    // 실사용(앱 저장소에서 돎) 또는 바깥을 바꿔 낀 테스트만 GitHub에 묻는다
    if (opts.sandbox || (git.name && git.email) || !(opts.repoIO || opts.appRepo)) return undefined
    if (!ghIdentity || Date.now() - ghIdentity.at > 5 * 60_000) ghIdentity = { at: Date.now(), value: ctx.account.token().then((tok) => githubIdentity(opts.repoIO ?? realIO, tok)).catch(() => null) }
    const got = await ghIdentity.value
    return got ? { name: git.name || got.name, email: git.email || got.email } : undefined
  }

  /**
   * 개인 저장소는 앱을 시작할 때만 받고, 피드백 · 백업 폴더도 그때 정해진다. 그래서 바꾸면 서비스로 돌 때 바로 다시 시작한다
   * (11/19 맥 스튜디오: "다시 시작하면 받아 둡니다"만 적혀 있고 버튼이 없어, 다른 컴퓨터의 프로젝트가 뜨지 않았다).
   * 일하는 에이전트 대화가 있으면 끊지 않게 다시 시작하지 않는다(화면은 전처럼 다시 시작하라고 적는다)
   */
  const restartForPersonal = (v: C.SetupView): C.SetupView => {
    if (opts.sandbox || !v.personal.remote || v.personal.active) return v
    const steps = opts.appRepo?.steps
    if (!steps?.canRestart() || ctx.agentChats?.work().chats.some((c) => c.state === 'running')) return v
    return steps.restart() ? { ...v, personal: { ...v.personal, restarting: true } } : v
  }

  const outsideView = (): O.OutsideView => {
    const p = outsidePolicy(opts.configDir), seen = agentSeen(opts.configDir)
    const at = (c: O.OutsideCompany) => O.OutsideKey.options.flatMap((k) => (O.COMPANY_OF[k] === c ? seen[outsideSeen(k)] ?? [] : [])).sort().at(-1) ?? null
    return { on: p.on, companies: O.OutsideCompany.options.map((key) => ({ key, at: at(key), ...p.companies[key] })) }
  }

  const view = async (): Promise<C.SetupView> => {
    const cloneDir = defaultCloneDir(registry.list().map((r) => r.path))
    const remote = opts.sandbox ? registry.personalRepo ?? null : await personalRemote(opts.configDir)
    let active = false
    // 설치판은 개인 저장소 사본 대신 백업 사본이 맞춘다 (계정으로 맞추기, server.ts)
    const copy = opts.personalDir ?? (opts.bundled ? opts.backup?.dir : undefined)
    if (remote && copy && await gitUsable()) {
      try { active = (await git(copy, ['remote', 'get-url', 'origin'], { timeout: GIT_TIMEOUT.read })) === remote } catch { /* 사본이 없으면 아직 받지 않은 것 */ }
    }
    const gitNow = await gitIdentity()
    const gitFromGitHub = getFallbackIdentity() ? undefined : await fromGitHub(gitNow)
    return {
      git: gitNow,
      ...(!opts.sandbox && getFallbackIdentity() && !hasAppIdentity() && { gitAuto: getFallbackIdentity()! }),
      ...(gitFromGitHub && { gitFromGitHub }),
      projects: registry.list().length,
      personal: { remote, active },
      agents: agentRows(),
      outside: outsideView(),
      // 예제 모드는 이 컴퓨터를 보지 않는다 (그림이 컴퓨터마다 달라지지 않게): 다 된 것으로
      install: opts.bundled ? null : { ...(opts.sandbox ? SAMPLE_INSTALL : installState()), command: `zsh ${appPath('scripts/install.sh')}` },
      elsewhere: await elsewhere(cloneDir),
      library: { path: registry.libraryPath ?? null, suggest: librarySuggest(cloneDir), create: libraryCreate() },
      cloneDir,
      tex: onPath('latexmk'),
    }
  }

  app.get('/api/setup', replies(C.SetupView), async (): Promise<C.SetupView> => view())

  /** 바깥 에이전트에 이 앱의 MCP 입구를 등록한다 (설정 › 에이전트 › 연결의 「연결」). 예제 모드는 이 컴퓨터를 고치지 않는다 */
  app.post<{ Params: { key: string } }>('/api/setup/agents/:key/register', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    const parsed = O.McpAgentKey.safeParse(req.params.key)
    if (!parsed.success) throw new WorkbenchError(404, t('그런 에이전트가 없습니다', 'No such agent'))
    const key = parsed.data
    if (opts.sandbox) throw new WorkbenchError(400, t('예제 모드에서는 이 컴퓨터의 에이전트 설정을 고치지 않습니다', 'Sample mode does not change agent settings on this computer'))
    if (key === 'claude-desktop') {
      const files = claudeDesktopConfigs()
      if (!files.length) throw new WorkbenchError(409, t('Claude 앱을 찾지 못했습니다. Claude 앱을 깔고 한 번 켠 뒤 다시 눌러 주세요', 'The Claude app was not found. Install it, open it once, then try again'))
      for (const f of files) registerDesktop(f)
    } else {
      const bin = cliBin(key)
      const name = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', grok: 'Grok' }[key]
      if (!bin) throw new WorkbenchError(409, t(`${HERE.ko}에 없는 에이전트입니다: ${name}`, `${name} is not on ${HERE.en}`))
      await registerCli(key, bin)
    }
    return view()
  })

  /** 앱 밖 에이전트의 권한과 이력 (명세 195). 화면에서 사용자만: 에이전트가 자기 권한을 넓히지 못하게 */
  const byUser = (req: FastifyRequest): void => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('앱 밖 에이전트의 권한과 이력은 사용자가 설정 화면에서만 보고 바꿉니다', 'Only the user sees and changes what outside agents may do, on the settings screen'))
  }
  app.put('/api/setup/outside', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    byUser(req)
    const { on } = parseBody(O.OutsideOnBody, req.body)
    setOutsideOn(opts.configDir, on)
    noteOutside(opts.configDir, { company: null, set: { perm: 'on', to: on } })
    ctx.agentChats?.dropOutside()
    return view()
  })
  app.put<{ Params: { company: string } }>('/api/setup/outside/:company', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    byUser(req)
    const company = O.OutsideCompany.safeParse(req.params.company)
    if (!company.success) throw new WorkbenchError(404, t('그런 회사가 없습니다', 'No such company'))
    const { scope, ...flags } = parseBody(O.OutsidePermsBody, req.body)
    setOutsidePerms(opts.configDir, company.data, { ...flags, ...(scope !== undefined && { scope }) })
    ctx.agentChats?.dropOutside() // 끈 회사의 기다리는 말은 버린다
    for (const perm of O.OutsidePerms.keyof().options) {
      if (perm === 'scope') { if (scope !== undefined) noteOutside(opts.configDir, { company: company.data, set: { perm, count: scope && scope.length } }) }
      else if (flags[perm] !== undefined) noteOutside(opts.configDir, { company: company.data, set: { perm, to: flags[perm] } })
    }
    return view()
  })
  app.get('/api/setup/outside/log', replies(O.OutsideLog), async (req): Promise<O.OutsideLog> => {
    byUser(req)
    const q = parseBody(O.OutsideLogQuery, req.query)
    return outsideLog(opts.configDir, q.company, q.kind, q.offset)
  })
  registerOutsideChats(app, ctx)
  /** 앱 밖 입구가 도구마다 먼저 부른다. 막힌 에이전트는 여기 오기 전에 거절된다 (outsideGuard.ts) */
  app.get(OUTSIDE_CHECK, replies(O.OutsideAllowed), async (): Promise<O.OutsideAllowed> => ({ allowed: true }))

  /** 다른 컴퓨터의 프로젝트를 받아 등록한다. 받을 곳에 같은 저장소가 이미 있으면 받지 않고 등록만 */
  app.post('/api/setup/fetch', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    const body = parseBody(C.SetupFetchBody, req.body)
    const repo = parseGitHubRepo(body.remote)
    if (!repo) throw new WorkbenchError(400, t('GitHub 저장소 주소가 아닙니다', 'Not a GitHub repository address'))
    if (opts.sandbox) throw new WorkbenchError(400, t('예제 모드에서는 받지 않습니다', 'Sample mode does not download projects'))
    const parent = defaultCloneDir(registry.list().map((r) => r.path))
    const folder = path.basename(body.folder) || repo.name
    const dest = path.join(parent, folder)
    if (fs.existsSync(dest)) {
      if (!sameRepo(await remoteOf(dest), repo.url)) throw new WorkbenchError(409, t(`${dest}에 다른 폴더가 있습니다. 홈의 "＋ 프로젝트 등록"으로 다른 곳에 받으세요.`, `${dest} holds a different folder. Use "＋ Register project" on Home to download it elsewhere.`))
      // 예전에 받아 둔 사본이 뒤처져 workbench/가 아직 없을 수 있다 (10/30 맥미니의 실제 저장소: 첫 커밋 둘에 멈춤). 고친 것이 없을 때만 앞으로 받는다
      if (!fs.existsSync(path.join(dest, 'workbench'))) await git(dest, ['pull', '--ff-only'], { timeout: GIT_TIMEOUT.remote }).catch(() => undefined)
    } else await cloneInto(repo.url, parent, folder)
    // 연구 저장소가 workbench/를 올리지 않는 프로젝트는 개인 저장소 백업(<id>/workbench/)에서 가져온다 (10/22 맥미니의 실제 저장소).
    // 빈 workbench/를 새로 만들면 첫 맞추기에서 다른 컴퓨터의 것을 덮을 수 있어 만들지 않는다
    if (!fs.existsSync(path.join(dest, 'workbench'))) {
      const dir = [opts.backup?.dir, opts.personalDir].find((d): d is string => !!d && fs.existsSync(path.join(d, '_settings')))
      const id = dir ? otherMachineProjects(dir).find((o) => sameRepo(o.remote, repo.url))?.id : undefined
      const saved = dir && id ? path.join(dir, id, 'workbench') : null
      if (!saved || !fs.existsSync(saved)) throw new WorkbenchError(409, t(`${dest}에 받았지만 workbench/가 저장소에도 개인 저장소 백업에도 없습니다. 이 폴더에 고친 것이 있으면 GitHub의 것을 받지 못합니다. 아니면 원래 컴퓨터에서 설정 › 백업의 "지금 맞추기"를 한 번 한 뒤 다시 등록하세요.`, `Downloaded to ${dest}, but workbench/ is neither in the repository nor in the personal repository backup. Local changes in this folder keep it from getting GitHub's version. Otherwise, on the original computer, press "Sync now" in Settings › Backup once, then register again.`))
      fs.cpSync(saved, path.join(dest, 'workbench'), { recursive: true })
    }
    const id = registry.register(dest, { tags: body.tags }).id
    // 다른 컴퓨터의 진행 상태 · 띠 · 색도 함께 (10/22 09:44: 맥북에서 완료한 프로젝트가 맥미니에서 진행으로 등록됨)
    const dir = [opts.backup?.dir, opts.personalDir].find((d): d is string => !!d && fs.existsSync(path.join(d, '_settings')))
    if (dir) await adoptOtherProfiles(registry, dir, { remoteOf, sameRepo }).catch(() => [])
    ensureWatch(id)
    return view()
  })

  app.put('/api/setup/library', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    registry.setLibrary(parseBody(C.SetupLibraryBody, req.body).path.trim())
    return view()
  })

  // 「라이브러리 만들기」 (12/12 STATUS 85 ①): 처음 켠 앱과 같은 자리 · 같은 틀로 만들고(있으면 그 폴더를) 정한다 (starter.ts)
  app.post('/api/setup/library/create', replies(C.SetupView), async (): Promise<C.SetupView> => {
    if (opts.sandbox) throw new WorkbenchError(400, t('예제 모드에서는 라이브러리를 만들지 않습니다', 'Sample mode does not create a library'))
    await createStarterLibrary(registry, appFile('templates/shared-library'))
    return view()
  })

  app.put('/api/setup/git', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    const body = parseBody(C.SetupGitBody, req.body)
    const name = body.name.replace(/\s+/g, ' ').trim()
    const email = body.email.trim()
    if (!name) throw new WorkbenchError(400, t('이름을 적어 주세요', 'Enter a name'))
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new WorkbenchError(400, t('이메일 주소가 아닙니다', 'Not an email address'))
    if (opts.sandbox) sampleGit = { name, email }
    else {
      // git 전체 설정은 바꾸지 않고 앱 설정에 둔다: 이 앱의 커밋과 앱 안 에이전트 대화의 커밋에만 쓰인다
      registry.setGitIdentity({ name, email })
      setAppIdentity({ name, email })
    }
    return view()
  })

  /**
   * 개인 저장소를 GitHub에 바로 만든다 (10/22 피드백 "저장소들 중에서 고르거나, 없으면 바로 만들 수 있게").
   * 이 컴퓨터의 gh 로그인으로 비공개 저장소를 만들고 그 주소를 개인 저장소로 정한다. 예제 모드는 만들지 않고 정하기만 한다
   */
  app.post('/api/setup/personal/create', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    const name = parseBody(C.SetupPersonalCreateBody, req.body).name.trim()
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === '.' || name === '..') throw new WorkbenchError(400, t('저장소 이름은 영문 · 숫자 · . _ - 로만 적습니다', 'Use only letters, digits, . _ - in the repository name'))
    let url: string
    const description = 'Emergence Workbench personal repository (feedback, settings backup)'
    if (opts.sandbox) url = `https://github.com/example-user/${name}`
    // 앱 안에서 로그인했으면 그 열쇠로 (gh가 없는 윈도우 · 내려받은 앱, 11/8)
    else if (ctx.account.account) url = await ctx.account.createPrivateRepo(name, description)
    else {
      const io = opts.repoIO ?? realIO
      try {
        url = (await io.run('gh', ['repo', 'create', name, '--private', '--add-readme', '--description', description])).trim().split('\n').pop()!.trim()
      } catch (e) {
        const msg = String((e as { stderr?: string }).stderr || (e as Error).message).trim().split('\n').pop()
        throw new WorkbenchError(502, t(`GitHub에 만들지 못했습니다: ${msg}`, `Could not create it on GitHub: ${msg}`))
      }
      if (!githubRepoOf(url)) throw new WorkbenchError(502, t(`GitHub가 돌려준 주소를 알아보지 못했습니다: ${url}`, `Could not read the address GitHub returned: ${url}`))
    }
    registry.setPersonalRepo(url)
    return restartForPersonal(await view())
  })

  app.put('/api/setup/personal', replies(C.SetupView), async (req): Promise<C.SetupView> => {
    const remote = parseBody(C.SetupPersonalBody, req.body).remote.trim()
    if (remote) {
      const repo = githubRepoOf(remote)
      if (!repo) throw new WorkbenchError(400, t('GitHub 저장소 주소가 아닙니다 (예: https://github.com/이름/저장소)', 'Not a GitHub repository address (for example https://github.com/name/repo)'))
      // 피드백 · 설정 백업이 공개로 나가지 않게 (personalRepo.ts의 올리기 전 확인과 같은 것: 확인하지 못해도 정하지 않는다)
      const v = await githubVisibility(repo)
      if (v.kind === 'open') throw new WorkbenchError(400, t(`${repo}는 공개 저장소입니다. 비공개 저장소를 적어 주세요.`, `${repo} is a public repository. Enter a private one.`))
      if (v.kind === 'unknown') throw new WorkbenchError(400, t(`${repo}가 비공개인지 확인하지 못했습니다: ${v.why}. 잠시 뒤 다시 정해 주세요.`, `Could not confirm that ${repo} is private: ${v.why}. Try again in a moment.`))
    }
    registry.setPersonalRepo(remote)
    return restartForPersonal(await view())
  })
}
