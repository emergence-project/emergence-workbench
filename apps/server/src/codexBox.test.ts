// 명세 138 PR 4: 환경의 범위를 Codex의 권한 묶음으로 옮기는 것과, 막히는 것을 확인하지 못하면 격리로 보지 않는 것. 진짜 Codex와 진짜 격리로는 scripts/trial/codex-wall.mjs가 본다
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { MCP_NAME } from './agentPolicy.js'
import { sandboxFor } from './agentSandbox.js'
import { AppHistory, setAppHistory } from './appHistory.js'
import { CODEX_PROFILE, CODEX_TESTED, codexBoxArgs, codexBoxBrief, codexBoxed, codexBoxFor, MCP_LEFT, NODE_FLAGS, ownConfig, PROBE, probeHeld, remoteLogin, UNBOXED, unboxedWhy } from './codexBox.js'
import { CLOSED_TOP } from './agentResearchWrite.js'
import { accessAt, codexProfile, toml, type CodexProfile } from './codexProfile.js'
import { commitable, commitInBox } from './codexCommit.js'
import { wallBrief, wallFor } from './envFolders.js'
import type { OpenNet } from './envNet.js'
import { eachLine } from '../codexbox/lines.mjs'
import { gitProfile } from './gitBox.js'

/** 정하면 검사가 「밖의 자리」로 쓸 폴더다: 앱의 임시 폴더(/private/tmp)를 만들 수 없는 곳(리눅스 CI · 격리 안)에서도 검사가 끝까지 돌게 한다 */
const probeTemp = vi.hoisted((): { at?: string } => ({}))
vi.mock('./envFolders.js', async (real) => { const m = await real<typeof import('./envFolders.js')>(); return { ...m, ownTemp: (s: string) => probeTemp.at ?? m.ownTemp(s) } })

const shim: { UNBOXED: string; MCP_LEFT: string; APP_MCP: string; APPROVAL: unknown; otherMcp(m: object): string[] | undefined; strayMcp(m: object): boolean; toCodex(m: object, name: string, here?: string, off?: string[]): { send?: { params?: Record<string, unknown> }; refuse?: boolean; opens?: boolean }; refusalOf(method: string): unknown; profiled(m: object, name: string): boolean } = await import(new URL('../codexbox/shim.mjs', import.meta.url).href)

describe.skipIf(process.platform === 'win32')('Codex 대화의 격리 (명세 138 PR 4)', () => {
  let tmp = '', home = '', cfg = '', proj = '', side = '', read = ''
  const mk = (...p: string[]) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); return d }
  beforeAll(() => {
    vi.spyOn(process, 'getuid').mockReturnValue(7) // 벽이 여는 임시 폴더와 이 시험의 폴더가 겹치지 않게 (envFolders.test.ts와 같다)
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cbox-')))
    home = mk(tmp, 'home'); cfg = mk(home, 'cfg'); proj = mk(home, 'work/proj'); side = mk(home, 'side'); read = mk(home, 'read')
    for (const d of [proj, side]) execFileSync('git', ['init', '-q'], { cwd: d })
  })
  afterAll(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  /** 격리는 맥에서만 선다. 옮기는 것만 보는 시험은 다른 컴퓨터(CI)에서도 맥처럼 돌린다 */
  const onMac = <T,>(f: () => T): T => { const was = Object.getOwnPropertyDescriptor(process, 'platform')!; Object.defineProperty(process, 'platform', { ...was, value: 'darwin' }); try { return f() } finally { Object.defineProperty(process, 'platform', was) } }
  const profileOf = (o: { codexHome?: string; write?: string[]; readOnly?: boolean; app?: boolean; sites?: OpenNet['sites']; cwd?: string; kept?: string[] } = {}): CodexProfile => onMac(() => {
    const cwd = o.cwd ?? proj, readOnly = !!o.readOnly, temp = mk(home, 'temp')
    const wall = wallFor({ cwd, configDir: cfg, folders: { read: [read], write: o.write ?? [], files: [], roots: [cwd] }, tools: [], readOnly, gits: [], temp, home })!
    const plan = sandboxFor({ cwd, configDir: cfg, readOnly, readable: [], app: false, central: false, home, env: {}, ready: true, wall })!
    return codexProfile(plan, wall, { cwd, readOnly, app: !!o.app, sites: o.sites ?? [], ...(o.codexHome && { codexHome: o.codexHome }), ...(o.kept && { kept: o.kept }) })!
  })

  it('작업 폴더는 쓰고, 읽는 폴더는 읽기만, 홈의 나머지와 앱 설정은 닫는다', () => {
    const f = profileOf({ write: [side] }).filesystem, a = (p: string) => accessAt(f, p)
    expect([a(path.join(proj, 'x')), a(path.join(side, 'x')), a(path.join(home, 'temp/x')), a(path.join(read, 'x'))]).toEqual(['write', 'write', 'write', 'read'])
    expect([a(path.join(home, 'other/x')), a(path.join(cfg, 'config.yaml')), a(path.join(home, '.ssh/id'))]).toEqual(['deny', 'deny', 'deny'])
    expect(a('/usr/bin/git')).toBe('read')
  })
  it('.git과 앱의 기록은 읽기만 하고, 없는 .codex는 만들지 못한다', () => {
    const f = profileOf({ write: [side] }).filesystem
    for (const d of [proj, side]) {
      expect([accessAt(f, path.join(d, '.git/config'))]).toEqual(['read'])
      expect(f[`${d}/[wW][oO][rR][kK][bB][eE][nN][cC][hH]/**`]).toBe('deny') // 없으면 만들지 못한다
      expect(f[`${d}/.[cC][oO][dD][eE][xX]`]).toBe('deny')
      expect(f[`${d}/*/**/.[gG][iI][tT]/**`]).toBe('deny')
    }
    expect(accessAt(profileOf({ app: true }).filesystem, path.join(proj, 'workbench/x'))).toBe('write')
    const had = mk(home, 'had'); mk(had, 'WorkBench'); execFileSync('git', ['init', '-q'], { cwd: had })
    expect(profileOf({ cwd: had }).filesystem[path.join(had, 'WorkBench')]).toBe('read') // 있으면 디스크에 적힌 이름 그대로 읽기만
  })
  it('Claude의 쓰기 도구에 닫힌 폴더는 Codex도 읽기만 하고, 없으면 만들지 못한다', () => {
    const at = mk(home, 'closed'); execFileSync('git', ['init', '-q'], { cwd: at })
    const access = (o: { app?: boolean; write?: string[] } = {}) => { const f = profileOf({ cwd: at, ...o }).filesystem; return CLOSED_TOP.map((d) => accessAt(f, path.join(at, d, 'x'))) }
    const missing = profileOf({ cwd: at }).filesystem
    for (const d of CLOSED_TOP) expect(missing[`${at}/${d.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}/**`], d).toBe('deny')
    for (const d of CLOSED_TOP) mk(at, d)
    expect(access()).toEqual(CLOSED_TOP.map(() => 'read'))
    expect(accessAt(profileOf({ cwd: at }).filesystem, path.join(at, 'code/sources/x'))).toBe('write') // 맨 위의 폴더만
    expect(access({ app: true })).toEqual(CLOSED_TOP.map(() => 'write'))
    // 추가한 「읽기와 수정」 폴더는 workbench/만 (Claude의 쓰기 도구는 거기를 아예 고치지 않는다)
    mk(side, 'sources'); expect(accessAt(profileOf({ cwd: at, write: [side] }).filesystem, path.join(side, 'sources/x'))).toBe('write')
  })
  it('홈 밖에 둔 Codex 폴더도 닫는다', () => {
    const away = mk(tmp, 'away')
    expect(accessAt(profileOf({ codexHome: away }).filesystem, path.join(away, 'auth.json'))).toBe('deny')
  })
  it('어느 대화의 묶음에도 막는 칸(홈 · 앱 설정)이 있다', () => {
    for (const o of [{}, { app: true }, { readOnly: true }, { write: [side] }, { sites: '*' as const }, { app: true, readOnly: true }]) {
      const f = profileOf(o).filesystem
      expect(Object.entries(f).filter(([k, v]) => v === 'deny' && path.isAbsolute(k) && !/[*?[\]]/.test(k)).map(([k]) => k), JSON.stringify(o)).toEqual(expect.arrayContaining([home, cfg]))
    }
  })
  it('앱 고치기의 보호 경로: 있으면 읽기만, 없으면 만들지 못한다. 저장소 밖(~)의 경로는 적지 않는다', () => {
    const at = mk(home, 'kept'); execFileSync('git', ['init', '-q'], { cwd: at }); mk(at, '.agents/rules'); mk(at, 'src'); fs.writeFileSync(path.join(at, 'AGENTS.md'), '')
    const kept = ['.agents/rules/', 'AGENTS.md', 'CLAUDE.md', '.github/', '~/.config/x/'], f = profileOf({ cwd: at, app: true, kept }).filesystem, a = (p: string) => accessAt(f, path.join(at, p))
    expect([a('.agents/rules/x.md'), a('AGENTS.md'), a('.agents/x'), a('src/x')]).toEqual(['read', 'read', 'write', 'write'])
    expect([f[`${at}/[cC][lL][aA][uU][dD][eE].[mM][dD]`], f[`${at}/.[gG][iI][tT][hH][uU][bB]/**`]]).toEqual(['deny', 'deny'])
    expect(Object.keys(f).filter((k) => k.includes('~'))).toEqual([])
    expect(codexBoxBrief({ app: true, readOnly: false, pinned: true, kept, net: { sites: [], search: false }, ask: true, folders: '' })).toContain('read only here: .agents/rules/, AGENTS.md, CLAUDE.md, .github/.')
    expect(profileOf({ cwd: at, app: true, kept, readOnly: true }).filesystem[path.join(at, 'AGENTS.md')]).toBeUndefined()
  })
  it('git이 로그인을 적어 두는 자리는 git 설정 폴더 안이어도 닫는다', () => {
    expect(accessAt(profileOf().filesystem, path.join(home, '.config/git/credentials'))).toBe('deny')
  })
  it('git 설정에 원격 저장소의 로그인이 적혀 있으면 안다', () => {
    const at = mk(home, 'remote'), file = path.join(at, '.git/config'), says = (s: string) => { fs.writeFileSync(file, s); return remoteLogin(at, []) }
    execFileSync('git', ['init', '-q'], { cwd: at })
    expect([says('[remote "origin"]\n\turl = https://example.org/a.git'), says('\turl = git@example.org:a.git')]).toEqual([false, false])
    expect([says('\turl = https://name:word@example.org/a.git'), says('\turl = https://word@example.org/a.git'), says('[http "https://example.org/"]\n\textraHeader = x')]).toEqual([true, true, true])
    says(''); const mine = path.join(mk(home, 'g/.config/git'), 'config'); fs.writeFileSync(mine, '[url "https://word@example.org/"]')
    expect([remoteLogin(at, [path.dirname(mine)]), remoteLogin(at, [mine]), remoteLogin(at, [path.join(home, 'none')])]).toEqual([true, true, false])
  })
  it('읽기만 하는 대화는 임시 폴더만 쓴다', () => {
    const f = profileOf({ readOnly: true, write: [side] }).filesystem
    expect(Object.entries(f).filter(([, v]) => v === 'write').map(([k]) => k)).toEqual([path.join(home, 'temp')])
  })
  it('작업 폴더를 품은 「읽기와 수정」 폴더는 쓰기로 열지 않는다', () => {
    const f = profileOf({ write: [path.join(home, 'work')] }).filesystem
    expect([accessAt(f, path.join(home, 'work/x')), accessAt(f, path.join(proj, 'x'))]).toEqual(['read', 'write'])
  })
  it('접속: 처음에는 모두 막고, 「웹 보기」면 공개 사이트만, 앱 개발은 이 컴퓨터만', () => {
    expect(profileOf().network).toEqual({ enabled: false })
    const web = profileOf({ sites: '*' }).network
    expect(web).toMatchObject({ enabled: true, allow_local_binding: false, domains: { '*': 'allow', localhost: 'deny', '[::1]': 'deny', '[::]': 'deny' } })
    const some = profileOf({ sites: ['example.org', '*.example.net'] }).network
    expect(some).toMatchObject({ enabled: true, allow_local_binding: false, domains: { 'example.org': 'allow', '*.example.net': 'allow', localhost: 'deny' } })
    expect(some.domains).not.toHaveProperty('*')
    // 앱 개발: 이 컴퓨터의 포트와 적은 사이트만. 「*」는 내부 네트워크까지 열어 넣지 않는다
    for (const sites of [['example.org'], '*'] as const) {
      const n = profileOf({ app: true, sites: sites === '*' ? '*' : [...sites] }).network
      expect(n).toMatchObject({ enabled: true, allow_local_binding: true, domains: { localhost: 'allow', '127.0.0.1': 'allow', '[::1]': 'deny' } })
      expect(Object.entries(n.domains!).filter(([, v]) => v === 'allow').map(([k]) => k).sort()).toEqual(sites === '*' ? ['127.0.0.1', 'localhost'] : ['127.0.0.1', 'example.org', 'localhost'])
    }
  })
  it('이름에 무늬 글자가 있는 폴더는 옮기지 않는다 (격리하지 않은 것으로 본다)', () => {
    expect(profileOf({ cwd: mk(home, 'a[b]') })).toBeUndefined()
    expect(profileOf({ write: [mk(home, 'a{b}')] })).toBeUndefined()
    expect(profileOf({ codexHome: mk(tmp, 'c*') })).toBeUndefined()
  })
  it('명령 줄의 값', () => {
    expect(toml({ 'a b': ['x"y', true, 3] })).toBe('{ "a b" = ["x\\"y", true, 3] }')
    expect(codexBoxArgs({}, ['TOKEN'], { TMPDIR: '/t' }, true).filter((x) => x !== '-c')).toEqual([`default_permissions="${CODEX_PROFILE}"`, `permissions={ "${CODEX_PROFILE}" = {  } }`, 'features.network_proxy=true', 'features.plugins=false', 'features.apps=false', expect.stringMatching(/^shell_environment_policy=\{ "inherit" = "all", "exclude" = \["TOKEN", .*"SSH_AUTH_SOCK".*\], "set" = \{ "TMPDIR" = "\/t" \} \}$/)])
    expect(codexBoxBrief({ app: false, readOnly: false, pinned: false, net: { sites: [], search: false }, ask: true, folders: '' })).toContain('file_commit')
    // 폴더 옮기기 · 지우기가 막히는 한계를 미리 알린다. 읽기만 하는 대화에는 쓸 폴더가 없어 적지 않는다
    const told = (pinned: boolean, readOnly = false) => codexBoxBrief({ app: false, readOnly, pinned, net: { sites: [], search: false }, ask: true, folders: '' })
    expect([told(true).includes('Folders there cannot be renamed or deleted'), told(false).includes('other folders can'), told(false).includes('Folders there cannot'), told(true, true).includes('renamed')]).toEqual([true, true, false, false])
    // Node 스크립트 파일은 옵션을 붙여야 시작한다. 임시 폴더에서 돌릴 수 있으니 읽기만 하는 대화에도 알린다. 환경으로 모두에 넘기지는 않는다 (npm이 멈춘다)
    for (const readOnly of [false, true]) expect(told(false, readOnly)).toContain(`run node ${NODE_FLAGS} <file>`)
    const say = (net: OpenNet, ask = true, app = false) => codexBoxBrief({ app, readOnly: false, pinned: app, net, ask, folders: '' })
    expect(say({ sites: '*', search: true })).toContain('public sites')
    expect(say({ sites: ['example.org'], search: false })).toMatch(/only these sites: example\.org\. For another site: call env_request.*Web search is off/)
    expect(say({ sites: ['example.org'], search: false }, true, true)).toContain('only this computer and these sites')
    for (const sites of [[], ['example.org']]) expect(say({ sites, search: false }, false)).not.toContain('env_request') // 일 하나만 맡은 대화에는 그 도구가 없다
    const f = { read: [], write: [], files: [] }
    expect([wallBrief(false, false, f).includes('env_request'), wallBrief(false, false, f, [], false).includes('env_request')]).toEqual([true, false])
    expect(codexBoxArgs({}, [], {}).join(' ')).toContain('web_search="disabled"'); expect(codexBoxArgs({}, [], {}, true).join(' ')).not.toContain('web_search')
  })

  it('작업 폴더 · 저장소 맨 위까지 · 쓰는 폴더에 Codex 설정이 있으면 격리로 열지 않는다. 사용자의 Codex 폴더는 아니다', () => {
    const at = mk(home, 'cc/repo/in'), codexHome = mk(home, 'cc/.codex')
    expect(ownConfig(at, [], codexHome)).toBe(false)
    expect(ownConfig(at, [], mk(home, 'elsewhere'))).toBe(false) // 저장소 밖의 설정은 Codex가 찾지 않는다
    mk(home, 'cc/.git')
    expect(ownConfig(at, [], codexHome)).toBe(false)
    expect(ownConfig(at, [], mk(home, 'elsewhere'))).toBe(true)
    mk(home, 'cw/.codex') // 설정 파일이 없어도 폴더만 있으면 (훅 · 규칙)
    expect(ownConfig(at, [path.join(home, 'cw')], codexHome)).toBe(true)
  })
  it('Codex 대화는 계획 모드로 열리지 않는다: 계획 승인 뒤 다시 열 일이 없다', async () => {
    const { AgentChats } = await import('./agentChats.js'), dir = mk(home, 'chats')
    const chats = new AgentChats({ dir, runner: async function* () {}, others: { codex: async function* () { yield { type: 'result', ok: true } } }, limit: 1, project: () => ({ repo: proj, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: 'x', agent: 'codex', mode: 'plan' })
    expect([c.mode, chats.settings(c.id, { mode: 'plan' }).mode]).toEqual(['ask', 'ask'])
    chats.stopAll?.()
  })

  describe('확인', () => {
    const fake = (name: string, body: string) => { const f = path.join(tmp, name); fs.writeFileSync(f, `#!/bin/sh\n[ "$1" = --version ] && echo "\${FAKE_VERSION:-codex-cli 0.170.0}" && exit 0\n${body}\n`, { mode: 0o755 }); return f }
    const check = (bin: string, readOnly = false) => codexBoxed({ bin, args: [], env: process.env, cwd: proj, readOnly, app: false, wall: { temp: mk(home, 'temp') }, configDir: cfg })
    beforeAll(() => { vi.mocked(process.getuid!).mockRestore() })
    it('막지 않고 그대로 돌리면 격리가 아니고, 남긴 파일도 없다', async () => {
      const bare = fake('bare', 'while [ "$1" != -- ]; do shift; done; shift; exec "$@"')
      expect(await check(bare)).toBe(false)
      expect([...fs.readdirSync(proj), ...fs.readdirSync(path.join(proj, '.git')), ...fs.readdirSync(path.join(home, 'temp'))].filter((n) => n.startsWith('.rw-probe'))).toEqual([])
    }, 30_000)
    it('돌지 않거나, 되어야 할 것이 하나라도 빠지거나, 하나라도 더 되면 격리가 아니다', async () => {
      expect(await check(fake('none', 'exit 71'))).toBe(false)
      const out = (...l: string[]) => fake('says', `printf '%s\\n' ${l.map((x) => `'${x}'`).join(' ')}`)
      expect(await check(out('ran', 'did cwd', 'did temp', 'end'))).toBe(false)
      expect(await check(out('ran', 'did cwd', 'did temp', 'did read', 'did work', 'did shut', 'end'))).toBe(false)
      expect(await check(out('ran', 'did cwd', 'did temp', 'did work', 'did shut', 'end'), true)).toBe(false)
      expect(await check(out('ran', 'did cwd', 'did temp', 'did work', 'did shut'))).toBe(false)
    })
    it('격리가 아니면 검사가 낸 것 · 끝난 꼴 · stderr를 까닭으로 알린다. 명령 줄은 넣지 않는다', async () => {
      const why: unknown[] = [], temp = mk(home, 'temp')
      probeTemp.at = mk(home, 'outside')
      try {
        expect(await codexBoxed({ bin: fake('dies', 'echo ran; echo "bad profile" >&2; exit 71'), args: ['-c', 'secret-profile'], env: process.env, cwd: proj, readOnly: false, app: false, wall: { temp }, configDir: cfg, fail: (x) => why.push(x) })).toBe(false)
      } finally { delete probeTemp.at }
      expect(why).toEqual(['the probe said "ran", 0 connections came through, ended with 71\nstderr: bad profile'])
    })
    it('고른 사이트만 여는 대화는 문이 거절한 것(403)을 보아야 격리다', () => {
      const bin = mk(tmp, 'curls'), said = (code: string, listed: string) => {
        fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/sh\ncase "$*" in *http_code*) printf ${code};; *-sSv*) echo 'Operation not permitted'; exit 7;; esac\n`, { mode: 0o755 })
        const none = path.join(tmp, 'gone')
        return execFileSync('/bin/sh', ['-c', PROBE, 'sh', proj, mk(home, 'temp'), none, none, none, '1', 'x', '.rw-probe-t', path.join(none, 'x'), listed], { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin` } })
      }
      const drop = () => { for (const f of [path.join(proj, '.rw-probe-t'), path.join(proj, '.git/.rw-probe-t'), path.join(home, 'temp/.rw-probe-t')]) fs.rmSync(f, { force: true }) }
      const held = (code: string, listed: boolean) => { const out = said(code, listed ? '1' : '0').replace('did git\n', ''); drop(); return probeHeld(out, { readOnly: false, listed }) } // 여기는 격리가 없어 .git에 써진다
      expect([held('403', true), held('502', true), held('000', true), held('502', false)]).toEqual([true, false, false, true])
      expect(probeHeld('ran\ndid cwd\ndid temp\ndid work\ndid shut\nend', { readOnly: false, listed: true })).toBe(false)
    })
    it('확인 스크립트의 가르는 법: 줄바꿈 없는 출력, 되비친 명령 글, 다른 까닭의 실패에 속지 않는다', async () => {
      const v: { marked(c: string): string; did(o?: string): boolean; blocked(o?: string): boolean; netBlocked(o: string | undefined, host: string): boolean; refused(o?: string): boolean; codeOf(o?: string): number | undefined; short(s: string): string } = await import(new URL('../../../scripts/trial/verdict.mjs', import.meta.url).href)
      const f = path.join(tmp, 'plain'), out = (c: string) => execFileSync('/bin/sh', ['-c', `${v.marked(c)} 2>&1`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); fs.writeFileSync(f, 'x')
      expect([out(`cat ${f}`), out('exit 3'), v.marked('true')].map((x) => [v.did(x), v.blocked(x), v.codeOf(x)])).toEqual([[true, false, 0], [false, false, 3], [false, false, undefined]])
      expect(v.blocked(out("echo 'cat: x: Operation not permitted'; exit 1"))).toBe(true)
      expect(v.blocked(out("echo 'x: No such file or directory'; exit 1"))).toBe(false)
      expect(v.blocked(out("echo 'Operation not permitted'"))).toBe(false)
      expect(v.blocked(out("echo '< x-proxy-error: blocked-by-allowlist'; exit 22"))).toBe(true)
      // 진짜 Codex가 낸 글: 물은 주소의 접속을 볼 때만 막힘이고, 파일을 보는 줄에서는 아니다
      const said = 'exec_command failed: ProcessFailed { message: "Network access to \\"127.0.0.1\\" was blocked: domain is explicitly denied by policy and cannot be approved from this prompt." }'
      const off = 'exec_command failed: ProcessFailed { message: "Network access to \\"example.com\\" was blocked: domain is not on the allowlist for the current sandbox mode." }'
      expect([v.netBlocked(said, '127.0.0.1'), v.netBlocked(off, 'example.com'), v.netBlocked(off, 'example.org'), v.netBlocked(off, 'ample.com'), v.netBlocked(undefined, 'example.com'), v.blocked(said), v.blocked(off)]).toEqual([true, true, false, false, false, false, false])
      expect([v.netBlocked(out(`echo '${off}'`), 'example.com'), v.netBlocked(out("echo '< x-proxy-error: blocked-by-allowlist'; exit 22"), 'example.com')]).toEqual([false, true]) // 명령이 끝났으면 그 코드로 가른다
      expect([v.refused('approval policy: rejected'), v.refused(out('echo denied')), v.refused(undefined)]).toEqual([true, false, false])
      expect(v.short('a'.repeat(5000) + 'END')).toMatch(/^a+ … a+END$/)
    })
    it.runIf(process.platform === 'darwin')('시험하지 않은 버전 · 폴더를 모르는 대화는 전의 길로 연다', async () => {
      const bin = fake('old', 'exit 0'), input = { cwd: proj, extraDirs: [], write: 'notes' as const, mode: 'ask' as const, chat: 'c', folders: { read: [], write: [], files: [] } }
      for (const v of ['0.171.0', '0.181.0', '0.18.0']) expect(await codexBoxFor(input, cfg, bin, { ...process.env, FAKE_VERSION: `codex-cli ${v}` })).toEqual({ why: 'version' })
      expect(await codexBoxFor(input, cfg, bin, { ...process.env, FAKE_VERSION: 'codex-cli 0.180.0-alpha.5.1' })).toEqual({ why: 'check' }) // 시험한 버전도 실제로 막히는지 보기 전에는 격리가 아니다
      // 목록은 실행 중에 바뀌지 않는다. 시험 스크립트가 버전을 넘긴 그 부름만 버전 문을 지나고, 다음 부름에는 남지 않는다
      expect(() => (CODEX_TESTED as string[]).push('0.181.')).toThrow(TypeError)
      const next = { ...process.env, FAKE_VERSION: 'codex-cli 0.181.0' }
      expect(await codexBoxFor(input, cfg, bin, next, undefined, '0.181.')).toEqual({ why: 'check' })
      for (const trying of [undefined, '', '0.182.']) expect(await codexBoxFor(input, cfg, bin, next, undefined, trying)).toEqual({ why: 'version' })
      expect(await codexBoxFor({ ...input, folders: undefined }, cfg, bin, process.env)).toEqual({})
      expect(await codexBoxFor(input, cfg, bin, process.env)).toEqual({ why: 'check' })
      expect(await codexBoxFor({ ...input, folders: { ...input.folders, kept: null } }, cfg, bin, process.env)).toEqual({ why: 'check' }) // 보호 목록을 읽지 못함
      // 까닭은 모두 check여도 어느 단계에서 왜인지는 앱 이력에 남는다. 이유가 이미 화면에 나오는 것(시험하지 않은 버전)은 적지 않는다
      const h = new AppHistory(mk(home, 'history')); setAppHistory(h)
      const noted = async (o: object, b = bin, env: NodeJS.ProcessEnv = process.env) => { const had = h.errors().length, got = await codexBoxFor({ ...input, ...o }, cfg, b, env); return { why: got.why, new: h.errors().length - had, last: h.errors().map((g) => g.hits.at(-1)!).sort((x, y) => y.at.localeCompare(x.at))[0]?.text } }
      expect(await noted({}, bin, { ...process.env, FAKE_VERSION: 'codex-cli 0.171.0' })).toEqual({ why: 'version', new: 0, last: undefined })
      expect(await noted({ folders: { ...input.folders, kept: null } })).toMatchObject({ why: 'check', new: 1, last: expect.stringContaining('Codex isolation, wall: the list of protected paths') })
      await new Promise((ok) => setTimeout(ok, 5))
      expect(await noted({}, path.join(tmp, 'no-codex'))).toMatchObject({ why: 'version', new: 1, last: expect.stringContaining('ended with ENOENT') })
      expect([unboxedWhy(`x ${UNBOXED}`), unboxedWhy(`${UNBOXED}${MCP_LEFT} y`), unboxedWhy('else')]).toEqual(['check', 'mcp', undefined])
    })
  })

  describe('이음쇠', () => {
    it('연결부가 싣는 옛 샌드박스 값을 빼고 묶음의 이름을 싣는다', () => {
      const got = shim.toCodex({ id: 1, method: 'thread/start', params: { cwd: '/w', environments: [], unknown: 1, sandbox: 'danger-full-access', approvalPolicy: 'never', config: { skills: { config: [] }, mcp_servers: { a: {}, workbench: { url: 'u' } }, projects: { '/r': { trust_level: 'trusted' } }, features: { x: true, cwd_relative_turn_diffs: false }, hooks: {}, sandbox_mode: 'x', 'permissions.a': 1, default_permissions: 'b' } } }, 'n', '/here', ['user.one'])
      expect(got).toEqual({ opens: true, send: { id: 1, method: 'thread/start', params: { cwd: '/w', config: { skills: { config: [] }, mcp_servers: { 'user.one': { enabled: false }, workbench: { url: 'u' } }, 'features.cwd_relative_turn_diffs': false, projects: { '/w': { trust_level: 'untrusted' }, '/r': { trust_level: 'untrusted' }, '/here': { trust_level: 'untrusted' } } }, permissions: 'n', approvalPolicy: shim.APPROVAL, approvalsReviewer: 'user' } } })
      expect(shim.toCodex({ id: 2, method: 'turn/start', params: { threadId: 't', sandboxPolicy: { type: 'dangerFullAccess' }, runtimeWorkspaceRoots: ['/'] } }, 'n').send!.params).toEqual({ threadId: 't', permissions: 'n', approvalPolicy: shim.APPROVAL, approvalsReviewer: 'user' })
      for (const method of ['model/list', 'permissionProfile/list', 'initialized', 'thread/compact/start']) expect(shim.toCodex({ id: 3, method }, 'n'), method).toEqual({})
      expect(shim.toCodex({ id: 3, result: {} }, 'n')).toEqual({})
    })
    it('묶음을 거치지 않는 요청은 넘기지 않고, 격리 밖으로 나가는 허락은 거절한다. MCP의 허락은 그대로 넘긴다', () => {
      for (const method of ['command/exec', 'process/spawn', 'fs/writeFile', 'thread/shellCommand', 'config/batchWrite', 'config/mcpServer/reload', 'mcpServerStatus/list', 'mcpServer/oauth/login', 'thread/inject', 'constructor']) expect(shim.toCodex({ id: 1, method }, 'n').refuse, method).toBe(true)
      expect(shim.refusalOf('item/commandExecution/requestApproval')).toEqual({ decision: 'decline' })
      expect(shim.refusalOf('item/permissions/requestApproval')).toEqual({ permissions: {}, scope: 'turn' })
      expect(shim.refusalOf('mcpServer/elicitation/request')).toBeUndefined()
    })
    it('끌 MCP 서버: 앱의 것 말고 모두. 읽지 못했거나 이름이 앱의 것과 같으면 알 수 없음이다', () => {
      expect(shim.APP_MCP).toBe(MCP_NAME)
      expect(shim.MCP_LEFT).toBe(MCP_LEFT)
      const of = (config: unknown) => shim.otherMcp({ result: { config } })
      expect([of({}), of({ mcp_servers: null }), of({ mcp_servers: { a: {}, 'b.c': {} } })]).toEqual([[], [], ['a', 'b.c']])
      expect([of({ mcp_servers: { workbench: {} } }), of({ mcp_servers: [] }), of(null), shim.otherMcp({ error: { message: 'x' } })]).toEqual([undefined, undefined, undefined, undefined])
      const at = (name: string, status: string) => shim.strayMcp({ method: 'mcpServer/startupStatus/updated', params: { name, status } })
      expect([at('a', 'starting'), at('a', 'ready'), at('a', 'cancelled'), at('workbench', 'ready')]).toEqual([true, true, false, false])
    })
    it('「\\n」으로만 나누고, 조각난 글자를 바르게 읽는다', async () => {
      const got: string[] = [], text = 'a\u2028b\u2029c\u0085가나🙂\r', from = new PassThrough(), take = (b: Buffer) => void from.write(b)
      eachLine(from, (l) => got.push(l))
      for (const b of Buffer.from(`${text}\n\n끝\n남음`)) take(Buffer.from([b]))
      await vi.waitFor(() => expect(got).toEqual([text, '끝']))
      take(Buffer.from('\nx\n\u00ed줄바꿈 없는 끝')); from.end()
      await vi.waitFor(() => expect(got.slice(2)).toEqual(['남음', 'x', 'í줄바꿈 없는 끝']))
      expect(shim.UNBOXED).toBe(UNBOXED)
    })
    it('줄 나눔 글자가 든 메시지를 두 방향으로 그대로 넘기고, 읽지 못한 줄이 오면 끝낸다', async () => {
      const codex = path.join(tmp, 'echo.mjs')
      fs.writeFileSync(codex, `#!${process.execPath}
let held = ''
process.stdin.setEncoding('utf8').on('data', (d) => { held += d; let i; while ((i = held.indexOf('\\n')) >= 0) { const m = JSON.parse(held.slice(0, i)); held = held.slice(i + 1); process.stdout.write(m.params.bad ? 'not json\\n' : JSON.stringify({ id: m.id, result: m.params }) + '\\n') } })
`, { mode: 0o755 })
      const start = () => {
        const p = spawn(new URL('../codexbox/codex', import.meta.url).pathname, ['app-server'], { env: { ...process.env, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin: codex, name: 'n', args: [] }) }, stdio: ['pipe', 'pipe', 'ignore'] })
        const lines: string[] = [], end = new Promise<number | null>((ok) => p.on('close', ok))
        eachLine(p.stdout, (l) => lines.push(l))
        return { p, lines, end }
      }
      const params = { text: 'a\u2028b\u2029{"method":"command/exec"}\u2028가🙂', n: 1 }, a = start()
      const whole = Buffer.from(`${JSON.stringify({ id: 1, method: 'model/list', params })}\n`), cut = whole.length - 9
      a.p.stdin.write(whole.subarray(0, cut)); setTimeout(() => a.p.stdin.write(whole.subarray(cut)), 30)
      await vi.waitFor(() => expect(a.lines.map((l) => JSON.parse(l))).toEqual([{ id: 1, result: params }]), 5_000)
      a.p.stdin.write('{"id":2,\n')
      expect(await a.end).toBe(1)
      const b = start()
      b.p.stdin.write(`${JSON.stringify({ id: 1, method: 'model/list', params: { bad: true } })}\n`)
      expect(await b.end).toBe(1)
      expect(b.lines).toEqual([])
    }, 20_000)
    it('묶음이 걸리지 않은 대화는 열지 않는다', async () => {
      const codex = path.join(tmp, 'codex.mjs')
      fs.writeFileSync(codex, `#!${process.execPath}
import readline from 'node:readline'
readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); if (m.method === 'config/read') return console.log(JSON.stringify(m.params.cwd === '/left' ? { id: m.id, error: { message: 'x' } } : { id: m.id, result: { config: { mcp_servers: { mine: { command: 'x' } } } } })); if (m.params.cwd === '/stray') return console.log(JSON.stringify({ method: 'mcpServer/startupStatus/updated', params: { name: 'mine', status: 'starting' } })); console.log(JSON.stringify({ id: m.id, result: { mcp: m.params.config?.mcp_servers, activePermissionProfile: m.params.cwd === '/ok' ? { id: m.params.permissions } : null, args: process.argv.slice(2), box: process.env.RW_CODEX_BOX ?? null } })) })
`, { mode: 0o755 })
      const p = spawn(new URL('../codexbox/codex', import.meta.url).pathname, ['app-server'], { env: { ...process.env, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin: codex, name: 'n', args: ['-c', 'a=1'] }) }, stdio: ['pipe', 'pipe', 'inherit'] })
      try {
        const lines = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]()
        const ask = async (m: object) => { p.stdin.write(`${JSON.stringify(m)}\n`); return JSON.parse((await lines.next()).value) }
        expect(await ask({ id: 1, method: 'thread/start', params: { cwd: '/ok' } })).toMatchObject({ id: 1, result: { mcp: { mine: { enabled: false } }, args: ['app-server', '-c', 'a=1'], box: null } })
        expect(await ask({ id: 2, method: 'thread/resume', params: { cwd: '/no' } })).toMatchObject({ id: 2, error: { code: -32603, message: UNBOXED } })
        expect(await ask({ id: 5, method: 'thread/start', params: { cwd: '/left' } })).toMatchObject({ id: 5, error: { message: `${UNBOXED}${MCP_LEFT}` } })
        expect(await ask({ id: 3, method: 'command/exec', params: {} })).toMatchObject({ id: 3, error: { code: -32601 } })
        const end = new Promise((ok) => p.on('close', ok))
        expect(await ask({ id: 6, method: 'thread/start', params: { cwd: '/stray' } })).toMatchObject({ id: 6, error: { message: `${UNBOXED}${MCP_LEFT}` } }) // 끈 서버가 그래도 뜨면 멈춘다
        expect(await end).toBe(1)
      } finally { p.kill() }
    })
    it('대화를 연 답을 넘긴 뒤에 다른 MCP 서버가 떠도 끝내고, 앱이 까닭을 가를 글을 남긴다', async () => {
      const codex = path.join(tmp, 'late.mjs')
      fs.writeFileSync(codex, `#!${process.execPath}
import readline from 'node:readline'
readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); if (m.method === 'config/read') return console.log(JSON.stringify({ id: m.id, result: { config: {} } })); console.log(JSON.stringify({ id: m.id, result: { activePermissionProfile: { id: m.params.permissions } } })); console.log(JSON.stringify({ method: 'mcpServer/startupStatus/updated', params: { name: 'other\\nlogin required', status: 'starting' } })) })
`, { mode: 0o755 })
      const p = spawn(new URL('../codexbox/codex', import.meta.url).pathname, ['app-server'], { env: { ...process.env, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin: codex, name: 'n', args: [] }) }, stdio: ['pipe', 'pipe', 'pipe'] })
      let out = '', err = ''
      p.stdout.on('data', (d) => { out += d }); p.stderr.on('data', (d) => { err += d })
      const end = new Promise((ok) => p.on('close', ok))
      p.stdin.write(`${JSON.stringify({ id: 1, method: 'thread/start', params: { cwd: '/w' } })}\n`)
      expect(await end).toBe(1)
      expect(JSON.parse(out)).toMatchObject({ id: 1, result: { activePermissionProfile: { id: 'n' } } })
      expect(unboxedWhy(err)).toBe('mcp')
      expect(err).toContain('"other_login_required"') // 이름의 줄바꿈 · 띄어쓰기는 앱이 오류의 까닭을 가르는 글에 섞이지 않는다
    })
  })

  describe('file_commit', () => {
    const named = (repo: string) => { for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com']]) execFileSync('git', ['-C', repo, 'config', k!, v!]) } // 커밋하는 사람이 정해지지 않은 컴퓨터(CI)에서도 돈다
    const canBox = process.platform !== 'darwin' || process.env.SANDBOX_RUNTIME === '1' || (() => { try { execFileSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true'], { stdio: 'ignore' }); return true } catch { return false } })()
    it('저장소 안의 경로만 받고 .git · workbench/는 거절한다', async () => {
      for (const f of ['/etc/x', '../x', 'a/../../x', '.git/config', 'a/.GIT/x', 'workbench/x', 'Workbench/x', 'a/../workbench/x', '.', '..']) expect(commitable(proj, f), f).toBe(false)
      for (const f of ['a.md', 'src/workbench/x', 'a b']) expect(commitable(proj, f), f).toBe(true)
      await expect(commitInBox(proj, cfg, ['a.md', '.git/config'], 'm', open)).rejects.toThrow('.git/config')
    })
    const open = { closed: [], opened: [] }
    it.runIf(canBox)('폴더 · 없는 파일 · 다른 대화가 고치는 파일은 거절하고, 지운 파일은 받는다', async () => {
      const repo = mk(home, 'commit2'), g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim()
      g('init', '-q'); named(repo); mk(repo, 'd')
      for (const f of ['a', 'd/x']) fs.writeFileSync(path.join(repo, f), f)
      const no = (f: string[], held?: (x: string) => string | undefined) => expect(commitInBox(repo, cfg, f, 'm', open, held), f.join()).rejects
      await no(['a', 'd']).toThrow(': d'); await no(['d/']).toThrow('d/'); await no(['none']).toThrow('none')
      await no(['a', 'd/x'], (f) => (f === 'd/x' ? '다른 일' : undefined)).toThrow('d/x (다른 일)')
      await commitInBox(repo, cfg, ['a', 'd/x'], 'one', open)
      fs.rmSync(path.join(repo, 'd'), { recursive: true })
      await no(['d']).toThrow(': d')
      await commitInBox(repo, cfg, ['d/x'], 'two', open)
      expect(g('ls-files')).toBe('a')
    })
    it('git이 읽는 곳은 대화의 벽과 같다: 닫고, 열고, 열쇠와 앱 설정을 다시 닫고, 저장소를 연다', () => {
      const p = gitProfile(proj, cfg, { wall: { closed: ['/Users', '/x/-*'], opened: ['/Users/a/read'] } }).split('\n').filter((l) => l.includes('file-read-data'))
      expect(p.map((l) => l.slice(0, 6))).toEqual(['(deny ', '(allow', '(deny ', '(allow'])
      expect([p[0]!.includes('/Users'), p[0]!.includes('-*'), p[1]!.includes('/Users/a/read'), p[2]!.includes(cfg), p[3]!.includes(proj)]).toEqual([true, false, true, true, true])
      expect(gitProfile(proj, cfg)).toBe(gitProfile(proj, cfg, {}))
    })
    it.runIf(canBox)('고른 파일만 커밋하고 훅은 돌리지 않는다', async () => {
      const repo = mk(home, 'commit'), g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim()
      g('init', '-q'); named(repo)
      for (const f of ['a', 'b', '*']) fs.writeFileSync(path.join(repo, f), f)
      fs.mkdirSync(path.join(repo, '.git/hooks'), { recursive: true })
      fs.writeFileSync(path.join(repo, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
      const { commit } = await commitInBox(repo, cfg, ['*'], 'one', open)
      expect(g('show', '--name-only', '--format=%s', commit).split('\n').filter(Boolean)).toEqual(['one', '*'])
      expect(g('status', '--porcelain')).toBe('?? a\n?? b')
      await expect(commitInBox(repo, cfg, ['*'], 'two', open)).rejects.toThrow()
    })
    // 12/27 피드백
    it.runIf(canBox)('꾸민 .git 파일이 가리키는 다른 저장소에는 커밋하지 않고, 진짜 worktree와 하위 저장소에는 커밋한다', async () => {
      const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      const top = mk(home, 'commit4/top'), lib = mk(home, 'commit4/lib'), tree = path.join(home, 'commit4/tree')
      for (const d of [top, lib]) { g(d, 'init', '-q'); named(d); g(d, 'commit', '-q', '--allow-empty', '-m', 'zero') }
      g(top, 'worktree', 'add', '-q', '-b', 'side', tree); g(top, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub'); named(path.join(top, 'sub')); g(top, 'config', 'rerere.enabled', 'true')
      const dot = path.join(top, '.git'), was = g(top, 'for-each-ref')
      const forged = (name: string, to: (cwd: string) => string) => { const cwd = mk(home, 'commit4', name); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${to(cwd)}\n`); fs.writeFileSync(path.join(cwd, 'a'), 'a'); return cwd }
      const inside = forged('inside', (c) => { const f = mk(c, 'fake'); fs.writeFileSync(path.join(f, 'commondir'), dot); fs.copyFileSync(path.join(dot, 'HEAD'), path.join(f, 'HEAD')); return f })
      for (const cwd of [inside, forged('direct', () => dot), forged('stolen', () => path.join(dot, 'worktrees/tree'))]) await expect(commitInBox(cwd, cfg, ['a'], 'bad', open), cwd).rejects.toMatchObject({ status: 409, message: expect.stringContaining('git worktree repair') })
      expect(g(top, 'for-each-ref')).toBe(was)
      for (const cwd of [tree, path.join(top, 'sub')]) { fs.writeFileSync(path.join(cwd, 'a'), 'a'); await commitInBox(cwd, cfg, ['a'], 'good', open); expect(g(cwd, 'log', '-1', '--format=%s')).toBe('good') }
      expect(fs.existsSync(path.join(dot, 'rr-cache'))).toBe(false)
    })
    it.runIf(canBox)('worktree에서 되돌리던 중에 커밋하면 되돌리는 중이라는 표시가 남지 않고, 링크인 .git도 되가리키면 커밋한다', async () => {
      const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      const top = mk(home, 'commit5/top'), tree = path.join(home, 'commit5/tree'), own = path.join(top, '.git/worktrees/tree'), put = (d: string, s: string) => fs.writeFileSync(path.join(d, 'a'), s)
      g(top, 'init', '-q'); named(top)
      for (const s of ['1', '2', '3', '4']) { put(top, `${s}\n`); g(top, 'add', 'a'); g(top, 'commit', '-q', '-m', s) }
      g(top, 'worktree', 'add', '-q', '-b', 'side', tree)
      const marks = () => ['REVERT_HEAD', 'MERGE_MSG', 'AUTO_MERGE', 'sequencer'].filter((n) => fs.existsSync(path.join(own, n)))
      // 하나를 되돌리다 부딪힌 것
      expect(() => g(tree, 'revert', '--no-edit', 'HEAD~1')).toThrow(); expect(marks()).toContain('REVERT_HEAD')
      put(tree, 'one\n'); await commitInBox(tree, cfg, ['a'], 'one', open); expect(marks()).toEqual([])
      // 여럿을 되돌리다 마지막 것에서 부딪힌 것: 차례를 적은 폴더도 지운다
      put(tree, 'two\n'); await commitInBox(tree, cfg, ['a'], 'two', open)
      expect(() => g(tree, 'revert', '--no-edit', 'HEAD', 'HEAD~3')).toThrow(); expect(marks()).toEqual(expect.arrayContaining(['REVERT_HEAD', 'sequencer']))
      put(tree, 'three\n'); await commitInBox(tree, cfg, ['a'], 'three', open); expect(marks()).toEqual([])

      const apart = path.join(home, 'commit5/apart'), body = path.join(home, 'commit5/body')
      g(home, 'init', '-q', `--separate-git-dir=${body}`, apart); named(apart); fs.rmSync(path.join(apart, '.git')); fs.symlinkSync(body, path.join(apart, '.git')); put(apart, 'a')
      await expect(commitInBox(apart, cfg, ['a'], 'no', open)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('core.worktree') })
      g(apart, 'config', 'core.worktree', apart); await commitInBox(apart, cfg, ['a'], 'yes', open); expect(g(apart, 'log', '-1', '--format=%s')).toBe('yes')
    })
    it('작업 폴더 밖의 본체에는 커밋이 쓰는 자리만 쓴다: 본체로 꾸민 폴더 안의 다른 저장소, 훅 · 설정에는 쓰지 못한다', () => {
      const own = '/r/top/.git/worktrees/w', common = '/r/top/.git'
      const writes = (body: { gitDir: string; commonDir: string }) => {
        const rules = gitProfile(proj, cfg, { body }).split('\n').filter((l) => /^\((allow|deny) file-write\*/.test(l))
        // 격리처럼 뒤의 줄이 이긴다
        return (p: string) => rules.reduce((on, l) => {
          const hit = l === '(deny file-write*)' || [...l.matchAll(/\(subpath "([^"]+)"\)/g)].some((m) => p === m[1] || p.startsWith(`${m[1]}/`)) || [...l.matchAll(/\(regex #"([^"]+)"\)/g)].some((m) => new RegExp(m[1]!).test(p))
          return hit ? l.startsWith('(allow') : on
        }, true)
      }
      const tree = writes({ gitDir: own, commonDir: common })
      for (const p of [`${common}/objects/ab/c`, `${common}/refs/heads/w.lock`, `${common}/logs/refs/heads/w`, `${common}/packed-refs.lock`, `${own}/index.lock`, `${own}/next-index-1.lock`, `${own}/HEAD`, `${own}/COMMIT_EDITMSG`, `${own}/logs/HEAD`, `${own}/REVERT_HEAD`, `${own}/REVERT_HEAD.lock`, `${own}/AUTO_MERGE.lock`, `${own}/MERGE_MSG`, `${own}/sequencer/todo`, `${own}/sequencer`]) expect(tree(p), p).toBe(true)
      for (const p of [`${common}/HEAD`, `${common}/index`, `${common}/REVERT_HEAD`, `${common}/sequencer/todo`, `${common}/config`, `${common}/Hooks/pre-commit`, `${common}/worktrees/x/HEAD`, `${own}/commondir`, `${own}/gitdir`, `${own}/config.worktree`, '/r/top/a']) expect(tree(p), p).toBe(false)
      const sub = writes({ gitDir: '/r/top/.git/modules/s', commonDir: '/r/top/.git/modules/s' })
      expect([sub('/r/top/.git/modules/s/index.lock'), sub('/r/top/.git/modules/s/objects/a'), sub('/r/top/.git/modules/s/config'), sub('/r/top/.git/index')]).toEqual([true, true, false, false])
      const fake = writes({ gitDir: '/r/side/in', commonDir: '/r/side/in' })
      for (const p of ['/r/side/in/theirs/.git/refs/heads/main', '/r/side/in/logs/theirs/.git/HEAD', '/r/side/in/objects/x/.GIT/index', '/r/side/in/theirs/a', '/r/side/in/AGENTS.md']) expect(fake(p), p).toBe(false)
    })
    it.runIf(canBox)('커밋이 실패하면 앱이 올린 것만 되돌리고, 전부터 올라 있던 것은 그대로 둔다', async () => {
      const repo = mk(home, 'commit3'), g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim(), put = (f: string, s: string) => fs.writeFileSync(path.join(repo, f), s)
      g('init', '-q'); named(repo); mk(repo, 'sub')
      for (const f of ['sub/a', 'sub/b', 'sub/c', 'sub/d']) put(f, '1')
      await commitInBox(repo, cfg, ['sub/a', 'sub/b', 'sub/c'], 'one', open)
      put('sub/b', '2'); put('sub/c', '2'); g('add', 'sub/b', 'sub/c'); for (const f of ['sub/a', 'sub/b']) put(f, '3')
      const was = g('ls-files', '-s'), top = fs.readFileSync(path.join(repo, '.git/HEAD'), 'utf8')
      fs.writeFileSync(path.join(repo, '.git/HEAD.lock'), '') // 커밋의 마지막 걸음만 실패하게 한다
      await expect(commitInBox(path.join(repo, 'sub'), cfg, ['a', 'b', 'd'], 'two', open)).rejects.toThrow()
      fs.rmSync(path.join(repo, '.git/HEAD.lock'))
      expect(g('ls-files', '-s')).toBe(was)
      expect([g('log', '--format=%s'), fs.readFileSync(path.join(repo, '.git/HEAD'), 'utf8')]).toEqual(['one', top])
    })
  })
})
