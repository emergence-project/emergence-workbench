// 명세 138 PR 4: 환경의 범위를 Codex의 권한 묶음으로 옮기는 것과, 막히는 것을 확인하지 못하면 격리로 보지 않는 것. 진짜 Codex와 진짜 격리로는 scripts/trial/codex-wall.mjs가 본다
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sandboxFor } from './agentSandbox.js'
import { CODEX_PROFILE, codexBoxArgs, codexBoxBrief, codexBoxed, codexBoxFor } from './codexBox.js'
import { accessAt, codexProfile, toml, type CodexProfile } from './codexProfile.js'
import { commitable, commitInBox } from './codexCommit.js'
import { wallFor } from './envFolders.js'

const shim: { APPROVAL: unknown; toCodex(m: object, name: string): { send?: { params?: Record<string, unknown> }; refuse?: boolean; opens?: boolean }; refusalOf(method: string): unknown; profiled(m: object, name: string): boolean } = await import(new URL('../codexbox/shim.mjs', import.meta.url).href)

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

  const profileOf = (o: { write?: string[]; readOnly?: boolean; app?: boolean; web?: boolean; cwd?: string } = {}): CodexProfile => {
    const cwd = o.cwd ?? proj, readOnly = !!o.readOnly, temp = mk(home, 'temp')
    const wall = wallFor({ cwd, configDir: cfg, folders: { read: [read], write: o.write ?? [], files: [], roots: [cwd] }, tools: [], readOnly, gits: [], temp, home })!
    const plan = sandboxFor({ cwd, configDir: cfg, readOnly, readable: [], app: false, central: false, home, env: {}, wall })!
    return codexProfile(plan, wall, { cwd, readOnly, app: !!o.app, web: !!o.web })!
  }

  it('작업 폴더는 쓰고, 읽는 폴더는 읽기만, 홈의 나머지와 앱 설정은 닫는다', () => {
    const f = profileOf({ write: [side] }).filesystem, a = (p: string) => accessAt(f, p)
    expect([a(path.join(proj, 'x')), a(path.join(side, 'x')), a(path.join(home, 'temp/x')), a(path.join(read, 'x'))]).toEqual(['write', 'write', 'write', 'read'])
    expect([a(path.join(home, 'other/x')), a(path.join(cfg, 'config.yaml')), a(path.join(home, '.ssh/id'))]).toEqual(['deny', 'deny', 'deny'])
    expect(a('/usr/bin/git')).toBe('read')
  })
  it('.git과 앱의 기록은 읽기만 하고, 없는 .codex는 만들지 못한다', () => {
    const f = profileOf({ write: [side] }).filesystem
    for (const d of [proj, side]) {
      expect([accessAt(f, path.join(d, '.git/config')), accessAt(f, path.join(d, 'workbench/x'))]).toEqual(['read', 'read'])
      expect(f[`${d}/.[cC][oO][dD][eE][xX]`]).toBe('deny')
      expect(f[`${d}/*/**/.[gG][iI][tT]/**`]).toBe('deny')
    }
    expect(accessAt(profileOf({ app: true }).filesystem, path.join(proj, 'workbench/x'))).toBe('write')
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
    const web = profileOf({ web: true }).network
    expect(web).toMatchObject({ enabled: true, allow_local_binding: false, domains: { '*': 'allow', localhost: 'deny' } })
    expect(profileOf({ app: true, web: true }).network).toEqual({ enabled: true, allow_local_binding: true, domains: { localhost: 'allow', '127.0.0.1': 'allow' } })
  })
  it('이름에 무늬 글자가 있는 폴더는 옮기지 않는다 (격리하지 않은 것으로 본다)', () => {
    expect(profileOf({ cwd: mk(home, 'a[b]') })).toBeUndefined()
  })
  it('명령 줄의 값', () => {
    expect(toml({ 'a b': ['x"y', true, 3] })).toBe('{ "a b" = ["x\\"y", true, 3] }')
    expect(codexBoxArgs({}, ['TOKEN'], { TMPDIR: '/t' }).filter((x) => x !== '-c')).toEqual([`default_permissions="${CODEX_PROFILE}"`, `permissions={ "${CODEX_PROFILE}" = {  } }`, 'features.network_proxy=true', 'shell_environment_policy={ "inherit" = "all", "exclude" = ["TOKEN"], "set" = { "TMPDIR" = "/t" } }'])
    expect(codexBoxBrief({ app: false, readOnly: false, web: false, folders: '' })).toContain('commit_files')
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
    it('시험하지 않은 버전 · 폴더를 모르는 대화는 전의 길로 연다', async () => {
      const bin = fake('old', 'exit 0'), input = { cwd: proj, extraDirs: [], write: 'notes' as const, mode: 'ask' as const, chat: 'c', folders: { read: [], write: [], files: [] } }
      expect(await codexBoxFor(input, cfg, bin, { ...process.env, FAKE_VERSION: 'codex-cli 0.171.0' })).toBeUndefined()
      expect(await codexBoxFor({ ...input, folders: undefined }, cfg, bin, process.env)).toBeUndefined()
      expect(await codexBoxFor(input, cfg, bin, process.env)).toBeUndefined()
    })
  })

  describe('이음쇠', () => {
    it('연결부가 싣는 옛 샌드박스 값을 빼고 묶음의 이름을 싣는다', () => {
      const got = shim.toCodex({ id: 1, method: 'thread/start', params: { cwd: '/w', sandbox: 'danger-full-access', approvalPolicy: 'never', config: { model: 'm', sandbox_mode: 'x', 'permissions.a': 1, default_permissions: 'b' } } }, 'n')
      expect(got).toEqual({ opens: true, send: { id: 1, method: 'thread/start', params: { cwd: '/w', config: { model: 'm' }, permissions: 'n', approvalPolicy: shim.APPROVAL, approvalsReviewer: 'user' } } })
      expect(shim.toCodex({ id: 2, method: 'turn/start', params: { sandboxPolicy: { type: 'dangerFullAccess' } } }, 'n').send!.params).toEqual({ permissions: 'n', approvalPolicy: shim.APPROVAL, approvalsReviewer: 'user' })
      expect(shim.toCodex({ id: 3, method: 'model/list' }, 'n').send).toEqual({ id: 3, method: 'model/list' })
    })
    it('묶음을 거치지 않는 요청은 넘기지 않고, 격리 밖으로 나가는 허락은 거절한다. MCP의 허락은 그대로 넘긴다', () => {
      for (const method of ['command/exec', 'process/spawn', 'fs/writeFile', 'thread/shellCommand']) expect(shim.toCodex({ id: 1, method }, 'n').refuse, method).toBe(true)
      expect(shim.refusalOf('item/commandExecution/requestApproval')).toEqual({ decision: 'decline' })
      expect(shim.refusalOf('item/permissions/requestApproval')).toEqual({ permissions: {}, scope: 'turn' })
      expect(shim.refusalOf('mcpServer/elicitation/request')).toBeUndefined()
    })
    it('묶음이 걸리지 않은 대화는 열지 않는다', async () => {
      const codex = path.join(tmp, 'codex.mjs')
      fs.writeFileSync(codex, `#!${process.execPath}
import readline from 'node:readline'
readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); console.log(JSON.stringify({ id: m.id, result: { activePermissionProfile: m.params.cwd === '/ok' ? { id: m.params.permissions } : null, args: process.argv.slice(2), box: process.env.RW_CODEX_BOX ?? null } })) })
`, { mode: 0o755 })
      const p = spawn(new URL('../codexbox/codex', import.meta.url).pathname, ['app-server'], { env: { ...process.env, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin: codex, name: 'n', args: ['-c', 'a=1'] }) }, stdio: ['pipe', 'pipe', 'inherit'] })
      try {
        const lines = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]()
        const ask = async (m: object) => { p.stdin.write(`${JSON.stringify(m)}\n`); return JSON.parse((await lines.next()).value) }
        expect(await ask({ id: 1, method: 'thread/start', params: { cwd: '/ok' } })).toMatchObject({ id: 1, result: { args: ['app-server', '-c', 'a=1'], box: null } })
        expect(await ask({ id: 2, method: 'thread/resume', params: { cwd: '/no' } })).toMatchObject({ id: 2, error: { code: -32603 } })
        expect(await ask({ id: 3, method: 'command/exec', params: {} })).toMatchObject({ id: 3, error: { code: -32601 } })
      } finally { p.kill() }
    })
  })

  describe('commit_files', () => {
    const canBox = process.platform !== 'darwin' || process.env.SANDBOX_RUNTIME === '1' || (() => { try { execFileSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true'], { stdio: 'ignore' }); return true } catch { return false } })()
    it('저장소 안의 경로만 받고 .git · workbench/는 거절한다', async () => {
      for (const f of ['/etc/x', '../x', 'a/../../x', '.git/config', 'a/.GIT/x', 'workbench/x', 'Workbench/x', 'a/../workbench/x', '.', '..']) expect(commitable(proj, f), f).toBe(false)
      for (const f of ['a.md', 'src/workbench/x', 'a b']) expect(commitable(proj, f), f).toBe(true)
      await expect(commitInBox(proj, cfg, ['a.md', '.git/config'], 'm')).rejects.toThrow('.git/config')
    })
    it.runIf(canBox)('고른 파일만 커밋하고 훅은 돌리지 않는다', async () => {
      const repo = mk(home, 'commit'), g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim()
      g('init', '-q')
      for (const f of ['a', 'b', '*']) fs.writeFileSync(path.join(repo, f), f)
      fs.mkdirSync(path.join(repo, '.git/hooks'), { recursive: true })
      fs.writeFileSync(path.join(repo, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
      const { commit } = await commitInBox(repo, cfg, ['*'], 'one')
      expect(g('show', '--name-only', '--format=%s', commit).split('\n').filter(Boolean)).toEqual(['one', '*'])
      expect(g('status', '--porcelain')).toBe('?? a\n?? b')
      await expect(commitInBox(repo, cfg, ['*'], 'two')).rejects.toThrow()
    })
  })
})
