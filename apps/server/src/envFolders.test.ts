import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { envOf } from '@rw/core'
import { bansOf, MORE, chatFoldersOf, checkFolder, foldersLost, gitFiles, hooksOf, foldersAt, holdsWall, ownTemp, ownTempPath, refusal, sameAccess, scanCopies, tooWide, toolFolders, wallBrief, wallFor, wallForRun, walls, type ChatFolders } from './envFolders.js'
import type { AddedFolder } from './envFolderParts.js'
import { KEEP } from './agentCache.js'
import { setAppBox } from './appBox.js'
import { GIT_WRAPPER } from './gitBox.js'
import { homeDenied, readRules, sandboxFor, type SandboxInput } from './agentSandbox.js'
import { judge, type PolicyCtx } from './agentPolicy.js'

// 명세 138 PR 1: 환경의 폴더. 실제 격리(Seatbelt)가 막는지는 .agents/notes/2026-12-25-spec-138-read-walls.md의 방법으로 따로 돌려 본다
describe.skipIf(process.platform === 'win32')('환경의 폴더 (명세 138)', () => {
  // 없는 사용자 번호: 격리된 대화에서는 이 시험의 임시 폴더가 진짜 번호의 폴더(/private/tmp/claude-<번호>) 안이라, 벽이 여는 곳과 겹친다
  const uid = 7
  let tmp = '', home = '', cfg = '', appDir = '', proj = '', lib = '', other = ''
  const mk = (...p: string[]) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); return d }
  const bans = () => bansOf({ home, env: {}, configDir: cfg, appRoots: [appDir] })
  beforeAll(() => {
    vi.spyOn(process, 'getuid').mockReturnValue(uid)
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-envf-')))
    home = mk(tmp, 'home')
    cfg = mk(home, '.config/research-workspace'); appDir = mk(home, '.local/share/research-workspace/app')
    mk(home, '.ssh'); mk(home, '.config/gh'); mk(home, '.claude/skills/s'); mk(home, 'Library/Keychains')
    proj = mk(home, 'work/proj'); lib = mk(home, 'work/lib'); other = mk(home, 'work/other')
    for (const d of [proj, other]) execFileSync('git', ['init', '-q'], { cwd: d })
  })
  afterAll(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('환경은 셋이고, 대화의 rid가 정한다', () => {
    expect([envOf('_central'), envOf('_debate'), envOf('_app'), envOf('_library'), envOf('p')]).toEqual(['central', 'central', 'app', 'project', 'project'])
  })

  describe('더할 수 없는 폴더 (C3)', () => {
    const no = (p: string) => expect(checkFolder(p, 'read', 'project', bans()), p).rejects.toThrow()
    it('직접 고르거나 그 안을 골라도 거절하고 이유를 준다: 로그인 · 열쇠, 앱 설정, 도는 앱, 홈 전체', async () => {
      for (const p of ['.ssh', '.config/gh', '.claude', '.claude/skills', 'Library/Keychains', '.config/research-workspace', '.local/share/research-workspace/app']) await no(path.join(home, p))
      await no(mk(cfg, 'agent-chats')); await no(mk(appDir, 'apps')); await no(home); await no(`${home}/`); await no(path.join(home, 'work/..'))
      expect(refusal(path.join(home, '.ssh'), bans())).toBeTruthy()
    })
    it('그것을 품은 위 폴더도 거절한다', async () => {
      for (const p of ['/', path.dirname(home), tmp, path.join(home, '.config'), path.join(home, 'Library'), path.join(home, '.local'), path.join(home, '.local/share'), path.dirname(appDir)]) await no(p)
    })
    it('링크는 실제 자리로 본다: 금지된 폴더나 그것을 품은 폴더를 가리키는 링크를 거절하고, 괜찮은 폴더면 실제 자리를 적는다', async () => {
      const link = (name: string, to: string) => { const p = path.join(home, 'work', name); fs.symlinkSync(to, p); return p }
      await no(link('l-ssh', path.join(home, '.ssh'))); await no(link('l-home', home)); await no(link('l-cfg', cfg)); await no(path.join(link('l-conf', path.join(home, '.config')), 'gh'))
      await no(link('l-gone', path.join(home, 'nowhere')))
      expect(await checkFolder(link('l-ok', other), 'read', 'project', bans())).toEqual({ path: other, access: 'read' })
    })
    it('열쇠 폴더가 링크면 그 실제 자리도 거절한다', async () => {
      const h2 = mk(tmp, 'home2'), keys = mk(tmp, 'elsewhere/keys'); fs.symlinkSync(keys, path.join(h2, '.ssh'))
      const b = bansOf({ home: h2, env: {}, configDir: cfg, appRoots: [] })
      expect(refusal(keys, b)).toBeTruthy(); expect(refusal(path.dirname(keys), b)).toBeTruthy()
    })
    it.runIf(process.platform === 'darwin')('맥은 대소문자를 가리지 않는다: 아직 없는 열쇠 폴더의 이름도 견준다', async () => {
      await no(path.join(home, '.SSH')); await no(mk(home, '.AWS'))
      expect(refusal(path.join(home, '.Kube'), bans())).toBeTruthy()
    })
    it('다른 사용자 · 프로그램과 함께 쓰는 폴더와 대화의 임시 폴더는 거절하고, 그 안의 보통 폴더는 된다', async () => {
      for (const p of ['/tmp', '/private/tmp', '/private', '/private/var', '/private/var/tmp', fs.realpathSync(os.tmpdir()), '/private/var/folders', '/Volumes', '/Users', `/private/tmp/rw-${uid}`, `/private/tmp/rw-${uid}/s1`, `/private/tmp/claude-${uid}`, `/private/tmp/claude-${uid}/-p/x`]) expect(refusal(p, bans()), p).toBeTruthy()
      for (const p of ['/Volumes/Data', '/private/tmp/mine', '/private/tmp/rw-77']) expect(refusal(p, bans()), p).toBeUndefined()
    })
    it('없는 폴더 · 파일 · 상대 경로 · 중앙의 「읽기와 수정」는 더하지 않는다', async () => {
      fs.writeFileSync(path.join(home, 'work/f.txt'), '')
      await no(path.join(home, 'work/none')); await no(path.join(home, 'work/f.txt')); await no('work/other')
      await expect(checkFolder(other, 'write', 'central', bans())).rejects.toThrow()
      expect(await checkFolder(other, 'write', 'app', bans())).toEqual({ path: other, access: 'write' })
    })
    it('에이전트가 청할 때만 넓은 개인 폴더를 거절한다: 링크를 푼 자리로 보고, 안쪽 폴더는 된다', async () => {
    const wide = ['Documents', 'Desktop', 'Downloads', 'work', 'Library/CloudStorage', 'Library/CloudStorage/OneDrive-x', 'Library/CloudStorage/GoogleDrive-x', 'Library/CloudStorage/GoogleDrive-x/My Drive', 'Library/Mobile Documents', 'Library/Mobile Documents/com~apple~CloudDocs', 'Library/Mobile Documents/com~apple~CloudDocs/Documents']
    for (const p of wide) expect(tooWide(path.join(home, p), [home]), p).toBeTruthy()
    for (const p of ['Documents/a', 'Library/CloudStorage/OneDrive-x/a', 'Library/CloudStorage/GoogleDrive-x/My Drive/a', 'Library/Mobile Documents/com~apple~CloudDocs/a/b']) expect(tooWide(path.join(home, p), [home]), p).toBeUndefined()
    expect([tooWide('/Volumes/Data', [home]), tooWide('/Volumes/Data/a', [home])]).toEqual([expect.any(String), undefined])
    const docs = path.join(home, 'Documents'), link = path.join(home, 'Documents/a/link'); mk(docs, 'a'); fs.symlinkSync(docs, link)
    for (const p of [docs, link, '~/Documents']) {
      await expect(checkFolder(p, 'read', 'project', bans(), true), p).rejects.toThrow()
      expect(await checkFolder(p, 'read', 'project', bans())).toEqual({ path: docs, access: 'read' }) // 사용자가 설정에서 더하는 것
    }
    expect((await checkFolder(path.join(docs, 'a'), 'read', 'project', bans(), true)).path).toBe(path.join(docs, 'a'))
  })
  it('더한 뒤에 그 자리가 링크로 바뀌거나 금지된 폴더가 되면 쓰지 않는다', async () => {
      const at = mk(home, 'work/swap'), added: AddedFolder[] = [await checkFolder(at, 'write', 'project', bans()), { path: path.join(home, '.ssh'), access: 'read' }, { path: other, access: 'read' }]
      fs.rmdirSync(at); fs.symlinkSync(path.join(home, '.ssh'), at)
      expect(chatFoldersOf({ base: [], added, bans: bans() })).toEqual({ read: [other], write: [], files: [] })
    })
  })

  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'project' }, repo: proj, readable: [lib], claimedBy: () => undefined, auto: () => ({ read: true, run: true, web: true }), sandboxed: () => true, sandboxUp: () => true, wall: () => ({ open: [proj, lib], write: [], denyWrite: [] }), ...o })

  describe('앱 저장소와 그 작업 폴더 · 복사본은 읽기로만 더한다 (보호 파일의 확인이 사라지지 않게)', () => {
    /** 앱 저장소의 모양을 한 폴더 */
    const app = (...p: string[]) => { const d = mk(home, ...p); mk(d, '.agents/rules'); mk(d, 'packages/core/src'); for (const f of ['AGENTS.md', 'packages/core/src/guide.ts']) fs.writeFileSync(path.join(d, f), ''); return d }
    const add = (p: string, access: AddedFolder['access'], work: string[] = []) => checkFolder(p, access, 'app', { ...bans(), work })
    it('복사본, 그 안의 폴더, 그것을 품은 폴더, 그것을 가리키는 링크를 「읽기와 수정」으로 더하면 거절하고, 읽기는 된다', async () => {
      const copy = app('dev/clone'), link = path.join(home, 'dev/l'); fs.symlinkSync(copy, link)
      for (const p of [copy, mk(copy, '.claude/skills'), path.dirname(copy), link]) { await expect(add(p, 'write'), p).rejects.toThrow(/앱 저장소|app's repository/); expect((await add(p, 'read')).access, p).toBe('read') }
      // 곁의 다른 폴더는 된다
      expect((await add(mk(home, 'dev2/out'), 'write')).access).toBe('write')
    })
    it('설정에 적은 작업 폴더는 모양이 달라도 거절한다. 앱의 설정 폴더와 도는 앱은 읽기도 안 된다', async () => {
      const work = mk(home, 'dev3/work')
      await expect(add(work, 'write', [work])).rejects.toThrow(); await expect(add(mk(work, 'apps'), 'write', [work])).rejects.toThrow(); await expect(add(path.dirname(work), 'write', [work])).rejects.toThrow()
      expect((await add(work, 'read', [work])).access).toBe('read')
      for (const p of [cfg, appDir]) for (const a of ['read', 'write'] as const) await expect(add(p, a)).rejects.toThrow()
    })
    it('더한 뒤에 복사본이 생기면 쓰지 않고, 파일 도구는 바로 그 안을 고치지 않는다', async () => {
      const out = mk(home, 'dev4/out'), added = [await add(out, 'write')]
      expect(chatFoldersOf({ base: [], added, bans: bans() }).write).toEqual([out])
      const copy = app('dev4/out/a/clone')
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', wall: () => ({ open: [proj, out], write: [out], denyWrite: [] }) })
      expect(judge(c, 'Edit', { file_path: `${out}/a/x.ts` }).kind).toBe('allow')
      for (const f of ['AGENTS.md', '.agents/rules/working.md', 'apps/server/src/new.ts']) expect(judge(c, 'Edit', { file_path: `${copy}/${f}` }).kind, f).toBe('deny')
      // 훑은 결과는 기억해 두고, 대화를 열 때 다시 훑으면 빠진다. 새로 추가할 때는 늘 다시 훑는다
      const later = Date.now() + 60_000, clock = vi.spyOn(Date, 'now').mockReturnValue(later)
      try { await scanCopies([out]) } finally { clock.mockRestore() }
      expect(chatFoldersOf({ base: [], added, bans: bans() })).toEqual({ read: [], write: [], files: [] })
      await expect(add(out, 'write')).rejects.toThrow()
    })
    it('깊이 든 복사본도 찾고, 폴더가 너무 많아 다 보지 못하면 「읽기와 수정」을 거절한다', async () => {
      app('dev5/a/b/c/d/e/clone'); await expect(add(path.join(home, 'dev5'), 'write')).rejects.toThrow(/앱 저장소|app's repository/)
      const wide = mk(home, 'dev6'); for (let i = 0; i < 10_001; i++) fs.mkdirSync(path.join(wide, `d${i}`))
      await expect(add(wide, 'write')).rejects.toThrow(/너무 많아|too many/); expect((await add(wide, 'read')).access).toBe('read')
      expect((await add(path.join(wide, 'd1'), 'write')).access).toBe('write')
      // 추가한 뒤에 그렇게 되었으면 빼지 않고 「읽기」로 낮추고 까닭을 남긴다. 아직 훑지 않은 폴더도 같다
      const got = chatFoldersOf({ base: [], added: [{ path: wide, access: 'write' }], bans: bans() })
      expect(got).toMatchObject({ read: [wide], write: [], lowered: [{ path: wide }] }); expect(wallBrief(true, false, got)).toContain(`read only now, so do not write there: ${wide}`)
      expect(chatFoldersOf({ base: [], added: [{ path: mk(home, 'dev7'), access: 'write' }], bans: bans() }).write).toEqual([])
    })
  })

  describe('앱의 도구 캐시 (명세 125의 Lean 꾸러미 폴더)', () => {
    it('벽이 서도 그 대화의 폴더는 셸이 읽고 쓰고 파일 도구가 읽는다. 다른 저장소의 폴더와 KEEP 파일은 그대로 닫힌다', () => {
      const all = mk(home, 'Library/Caches/emergence-workbench/agents/lean'), mine = mk(all, 'proj-1'), others = mk(all, 'other-2')
      // 사용자가 캐시를 품은 폴더를 「읽기」로 더해도 쓰기가 막히지 않는다
      for (const read of [[], [path.join(home, 'Library/Caches')]]) {
        const input: SandboxInput = { cwd: proj, readable: [], app: false, central: false, readOnly: false, configDir: cfg, home, env: {}, appHosts: [], addresses: [], ready: true, leanDir: mine }
        const wall = wallFor({ cwd: proj, configDir: cfg, home, env: {}, folders: { read, write: [], files: [] }, tools: [], readOnly: false, platform: 'darwin', uid, cache: mine })!
        const f = sandboxFor({ ...input, wall })!.filesystem
        expect(reads(`${mine}/Mathlib/a.olean`, f)).toBe(true)
        expect(f.allowWrite).toContain(mine); expect(f.denyWrite.some((d) => under(mine, d))).toBe(false)
        expect(f.denyWrite).toContain(path.join(mine, KEEP))
        expect(wall.open).toContain(mine); expect(wall.dirs).toContain(mine)
        expect(reads(`${others}/x`, f)).toBe(!!read.length); expect(f.allowWrite).not.toContain(others)
      }
    })
  })

  // 벽을 거친 격리 설정. home을 바꿔 넣어도 이 컴퓨터의 홈을 보지 않는다
  const boxed = (o: Partial<SandboxInput> & { folders: ChatFolders; tools?: string[]; temp?: string }) => {
    const { folders, tools = [], temp, ...rest } = o
    const input: SandboxInput = { cwd: proj, readable: [], app: false, central: false, readOnly: false, configDir: cfg, home, env: {}, appHosts: [], addresses: [], ready: true, ...rest }
    const wall = wallFor({ cwd: input.cwd, configDir: cfg, home, env: {}, folders, tools, readOnly: input.readOnly || input.central, platform: 'darwin', uid, ...(temp && { temp }) })!
    return { wall, plan: sandboxFor({ ...input, wall })! }
  }
  const under = (a: string, b: string) => a === b || a.startsWith(`${b}/`)
  /** 격리의 규칙으로 읽히는가 (시험한 그대로: 가장 안쪽 규칙을 따르되, 열린 곳 안에서 닫은 곳은 다시 열리지 않는다. 같은 경로면 허용이 이긴다) */
  const reads = (p: string, f: { denyRead: string[]; allowRead?: string[] }) => {
    const deny = f.denyRead.filter((d) => under(p, d))
    if (!deny.length) return true
    const open = (f.allowRead ?? []).filter((a) => under(p, a))
    return open.length > 0 && !deny.some((d) => open.some((a) => a !== d && under(d, a)))
  }

  /** 격리가 무늬를 읽는 법 (Claude Code 2.1.291에서 읽음): **\/는 폴더 몇 개든, *는 이름 하나 안, 맞은 자리의 안까지 모두 */
  const globbed = (g: string) => new RegExp(`^${g.replace(/[.^$+{}()|\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0001/g, '(.*/)?')}(/.*)?$`)

  describe('처음 값의 벽 (C2)', () => {
    it('셸: 그 대화의 폴더 · 읽는 폴더 · 도구 폴더만 읽히고, 홈의 나머지와 임시 폴더는 닫힌다', () => {
      const tool = mk(home, '.elan')
      const { plan } = boxed({ folders: { read: [lib], write: [], files: [] }, tools: [tool] })
      const f = plan.filesystem
      for (const p of [`${proj}/a`, `${lib}/b`, `${tool}/bin/lean`, `${home}/.gitconfig`, `${home}/.config/git/ignore`, '/usr/bin/python3', `/private/tmp/claude-${uid}/x`]) expect(reads(p, f), p).toBe(true)
      for (const p of [`${other}/a`, `${home}/Documents/x`, `${home}/.ssh/id`, `${home}/.config/gh/hosts.yml`, `${cfg}/app-key`, `${appDir}/a`, '/Volumes/D/x', '/private/tmp/x', '/private/var/folders/a/b/T/x', '/Users/someone/x']) expect(reads(p, f), p).toBe(false)
    })
    it('셸: 읽는 폴더 · 도구 폴더는 쓰지 못하고, 더한 「읽기와 수정」 폴더는 쓰되 git의 훅 · 설정은 쓰지 못한다', () => {
      const { plan } = boxed({ folders: { read: [lib], write: [other], files: [] } })
      const f = plan.filesystem
      expect(f.denyWrite).toContain(lib); expect(f.allowWrite).toContain(other); expect(f.denyWrite).not.toContain(other)
      expect(f.denyWrite).toEqual(expect.arrayContaining([path.join(other, '.git/hooks'), path.join(other, '.git/config')]))
      expect(f.denyWrite.some((d) => d.startsWith(`${other}/*/**/`))).toBe(true)
    })
    it('읽기 전용 · 중앙 대화는 「읽기와 수정」로 더한 폴더도 읽기만 한다', () => {
      for (const o of [{ readOnly: true }, { central: true }]) {
        const { plan } = boxed({ folders: { read: [], write: [other], files: [] }, ...o })
        expect(plan.filesystem.allowWrite).not.toContain(other); expect(plan.filesystem.denyWrite).toContain(other)
        expect(reads(`${other}/a`, plan.filesystem)).toBe(true)
      }
    })
    it('읽는 폴더가 그 대화의 폴더를 품어도 그 대화의 폴더는 고칠 수 있고, 곁의 폴더는 고치지 못한다', () => {
      const { plan, wall } = boxed({ folders: { read: [path.join(home, 'work')], write: [], files: [] } })
      expect(plan.filesystem.denyWrite.some((d) => under(proj, d))).toBe(false)
      expect(plan.filesystem.denyWrite).toEqual(expect.arrayContaining([lib, other]))
      expect(wall.dirs).not.toContain(path.join(home, 'work'))
      expect(reads(`${lib}/a`, plan.filesystem)).toBe(true)
    })
    it('main이 막던 곳은 읽는 폴더로 주어도 다시 열지 않는다', () => {
      const inCfg = mk(cfg, 'personal'), skill = path.join(home, '.claude/skills/s')
      const { plan, wall } = boxed({ folders: { read: [inCfg], write: [], files: [skill] } })
      expect(reads(`${inCfg}/a`, plan.filesystem)).toBe(false); expect(reads(`${skill}/a`, plan.filesystem)).toBe(false)
      for (const p of homeDenied(home, {})) expect(reads(p, plan.filesystem), p).toBe(false)
      // 스킬의 딸린 파일은 파일 도구로만 읽는다
      expect(wall.open).toContain(skill)
    })
    it('임시 폴더: 이 대화의 것을 따로 두면 다른 대화의 도구 출력은 닫힌다', () => {
      const temp = `/private/tmp/rw-${uid}/a`, shared = `/private/tmp/claude-${uid}`
      const { plan, wall } = boxed({ folders: { read: [], write: [], files: [] }, temp })
      // 파일 도구도 셸이 $TMPDIR에 쓴 것은 읽고, 다른 대화의 출력은 읽지 못한다
      expect(wall.dirs).toEqual(expect.arrayContaining([shared, temp])); expect(wall.rules).toContain(`Read(/${shared}/-*/**)`)
      expect(reads(`${temp}/x`, plan.filesystem)).toBe(true); expect(reads(`/private/tmp/rw-${uid}/b/x`, plan.filesystem)).toBe(false)
      expect(plan.filesystem.denyRead).toContain(`${shared}/-*`)
    })
    it('Claude Code 자신의 읽기 규칙은 벽 때문에 늘지 않는다', () => {
      const input = { cwd: proj, readable: [], app: false, central: false, readOnly: false, configDir: cfg, home, env: {}, appHosts: [], addresses: [], ready: true }
      const { plan, wall } = boxed({ folders: { read: [lib], write: [], files: [] } })
      // git의 로그인 파일만은 벽이 제 규칙으로 닫는다: 벽은 그 위의 설정 폴더를 연다
      const rest = (rules: string[]) => rules.filter((r) => !r.includes('/.config/git/')).sort(), plain = readRules(cfg, sandboxFor(input))
      expect(rest(readRules(cfg, plan, home))).toEqual(rest(plain))
      const login = `Read(/${path.join(home, '.config/git/credentials')})`
      expect(plain).toContain(login); expect(wall.rules).toContain(login)
    })

    it('파일 도구: 읽는 폴더 밖은 어느 권한에서도 묻지 않고 거절한다. 링크 · 무늬로 나가도 같다', () => {
      fs.symlinkSync(other, path.join(proj, 'out'))
      const bad: [string, Record<string, unknown>][] = [['Read', { file_path: `${other}/a` }], ['Read', { file_path: `${home}/.zshrc` }], ['Read', { file_path: `${proj}/out/a` }], ['Read', { file_path: '../other/a' }], ['Grep', { pattern: 'x', path: other }],
        ['Glob', { pattern: `${other}/**` }], ['Glob', { pattern: '*/../../other/*' }], ['Glob', { pattern: `{${other}/*,a}` }], ['Glob', { pattern: 'x', path: home }]]
      for (const scope of [{ kind: 'project' }, { kind: 'app' }] as const) for (const mode of ['auto', 'edit', 'ask', 'plan'] as const) for (const [tool, input] of bad) expect(judge(ctx({ mode, scope }), tool, input).kind, `${mode} ${JSON.stringify(input)}`).toBe('deny')
      for (const mode of ['auto', 'edit'] as const) for (const [tool, input] of [['Read', { file_path: `${lib}/a` }], ['Read', { file_path: 'a' }], ['Glob', { pattern: '**/*.{ts,md}' }]] as [string, Record<string, unknown>][]) expect(judge(ctx({ mode }), tool, input).kind).toBe('allow')
    })
    it('파일 도구: 앱 개발 대화는 더한 「읽기와 수정」 폴더를 고치고, 읽기로 더한 폴더 · git 내부 · 연구 자료(workbench/)는 고치지 못한다', () => {
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', wall: () => ({ open: [proj, lib, other], write: [other], denyWrite: [] }) })
      expect(judge(c, 'Edit', { file_path: `${other}/a.ts` }).kind).toBe('allow')
      expect(judge({ ...c, mode: 'ask' }, 'Edit', { file_path: `${other}/a.ts` }).kind).toBe('ask')
      for (const p of [`${lib}/a.ts`, `${other}/.git/hooks/x`, `${other}/workbench/notes/a.md`, `${other}/WorkBench/a.md`, `${other}/../lib/a`]) expect(judge(c, 'Edit', { file_path: p }).kind, p).toBe('deny')
      expect(judge({ ...c, write: 'read' }, 'Edit', { file_path: `${other}/a.ts` }).kind).toBe('deny')
    })
  })

  describe('겹친 폴더 (독립 검토 12/25)', () => {
    it('파일 도구의 뿌리는 대화를 연 때의 실제 자리다: 그 뒤에 다른 곳을 가리키게 된 폴더로는 읽지도 고치지도 못한다', () => {
      const w = mk(home, 'nest/w'), r = mk(w, 'r'), w2 = mk(w, 'w2'), away = mk(home, 'nest/away')
      for (const d of [r, w2, away]) fs.writeFileSync(path.join(d, 'a.txt'), '')
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', readable: [r, w2], wall: () => ({ open: [proj, r, w2], write: [w2], denyWrite: [] }) })
      expect(judge(c, 'Read', { file_path: `${r}/a.txt` }).kind).toBe('allow'); expect(judge(c, 'Edit', { file_path: `${w2}/a.txt` }).kind).toBe('allow')
      for (const d of [r, w2]) { fs.renameSync(d, `${d}-was`); fs.symlinkSync(away, d) }
      for (const f of [`${r}/a.txt`, `${w2}/a.txt`, `${away}/a.txt`]) { expect(judge(c, 'Read', { file_path: f }).kind, f).toBe('deny'); expect(judge(c, 'Edit', { file_path: f }).kind, f).toBe('deny') }
    })
    it('「읽기와 수정」 폴더 안의 「읽기」 폴더는 셸도 파일 도구도 고치지 못한다', () => {
      const w = mk(home, 'nest2/w'), r = mk(w, 'r'), deep = mk(r, 'deep')
      const { plan, wall } = boxed({ folders: { read: [r], write: [w, deep], files: [] } })
      expect(plan.filesystem.allowWrite).toContain(w); expect(plan.filesystem.denyWrite).toContain(r)
      expect(plan.filesystem.allowWrite).not.toContain(deep); expect(reads(`${deep}/a`, plan.filesystem)).toBe(true)
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', wall: () => wall })
      expect(judge(c, 'Edit', { file_path: `${w}/a.txt` }).kind).toBe('allow')
      for (const f of [`${r}/a.txt`, `${deep}/a.txt`]) expect(judge(c, 'Edit', { file_path: f }).kind, f).toBe('deny')
    })
    it('「읽기와 수정」 안의 「읽기」 폴더에 작업 폴더가 있으면, 바깥 폴더는 그 대화에서 「읽기」다', () => {
      const w = mk(home, 'nest3/w'), r = mk(w, 'r'), cwd = mk(r, 'proj'), side = mk(r, 'side'), folders: ChatFolders = { read: [r], write: [w], files: [] }
      const { plan, wall } = boxed({ cwd, folders }), f = plan.filesystem
      expect(foldersAt(folders, cwd)).toMatchObject({ read: [r, w], write: [], lowered: [{ path: w }] }); expect(foldersAt(folders, proj)).toBe(folders)
      expect(f.allowWrite).not.toContain(w); expect(wall.write).toEqual([]); expect(f.denyWrite).toContain(side); expect(f.denyWrite.some((d) => under(cwd, d))).toBe(false)
      expect(wall.dirs).toContain(side); expect(reads(`${side}/a`, f)).toBe(true)
    })
    it('「읽기와 수정」 폴더 안의 프로젝트는 제 저장소에 커밋하고, 곁의 저장소와 하위 저장소의 .git은 쓰지 못한다', () => {
      const w = mk(home, 'nest8/w'), cwd = mk(w, 'g/proj'); for (const d of [cwd, mk(w, 'g/side'), mk(w, 'far/x/repo')]) execFileSync('git', ['init', '-q'], { cwd: d })
      const no = (o: Parameters<typeof boxed>[0]) => { const deny = boxed(o).plan.filesystem.denyWrite.map(globbed); return (p: string) => deny.some((d) => d.test(p)) }
      const blocked = no({ cwd, folders: { read: [], write: [w], files: [] } })
      for (const p of ['g/proj/.git/index', 'g/proj/.git/objects/ab/c', 'g/proj/.git/refs/heads/main', 'g/proj/.git/HEAD', 'g/proj/a.txt', 'g/side/a.txt', 'far/x', 'new/a']) expect(blocked(path.join(w, p)), p).toBe(false)
      for (const p of ['g/proj/.git/hooks/pre-commit', 'g/proj/.git/config', 'g/proj/sub/.git/HEAD', 'g/side/.git/HEAD', 'g/side/.GIT/index', 'g/.git/HEAD', 'far/x/repo/.git/index', 'new/.git/hooks/x', 'new/a/.git/config']) expect(blocked(path.join(w, p)), p).toBe(true)
      // 작업 폴더가 바깥에 있으면 전처럼 안의 저장소를 모두 막는다
      const out = no({ folders: { read: [], write: [w], files: [] } }); for (const p of ['g/proj/.git/index', 'new/.git/HEAD']) expect(out(path.join(w, p)), p).toBe(true)
    })
    it('작업 폴더가 곁 저장소의 worktree면 본체의 objects · refs는 쓰고 HEAD · 설정은 쓰지 못한다', () => {
      const w = mk(home, 'nest9/w'), main = mk(w, 'main'), cwd = path.join(w, 'wt'), g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { cwd: main, stdio: 'pipe' })
      g('init', '-q'); g('commit', '-q', '--allow-empty', '-m', 'x'); g('worktree', 'add', '-q', cwd)
      const deny = boxed({ cwd, folders: { read: [], write: [w], files: [] } }).plan.filesystem.denyWrite.map(globbed), blocked = (p: string) => deny.some((d) => d.test(path.join(main, '.git', p)))
      for (const p of ['objects/ab/c', 'refs/heads/wt', 'worktrees/wt/index']) expect(blocked(p), p).toBe(false)
      for (const p of ['HEAD', 'index', 'config', 'hooks/x', 'worktrees/wt/gitdir']) expect(blocked(p), p).toBe(true)
    })
    it('파일 도구로만 읽는 폴더는 앱 설정 폴더 안이어도 파일 도구가 읽고, 셸은 읽지 못한다 (피드백의 그림)', () => {
      const pics = mk(cfg, 'personal/feedback'), { plan, wall } = boxed({ folders: { read: [], write: [], files: [pics] } })
      expect(judge(ctx({ scope: { kind: 'app' }, rid: '_app', readable: [], wall: () => wall }), 'Read', { file_path: `${pics}/a.png` }).kind).toBe('allow')
      expect(wall.dirs).toContain(pics); expect(plan.filesystem.denyWrite).toContain(pics); expect(reads(`${pics}/a.png`, plan.filesystem)).toBe(false)
    })
    it('다시 열지는 읽고 쓰는 폴더로만 정한다. 작업 폴더가 홈이나 그 위면 벽이 남지 않는다고 본다', () => {
      const f: ChatFolders = { read: ['/a'], write: ['/b'], files: [] }
      expect(sameAccess(f, { ...f, files: ['/s'], roots: ['/r'] })).toBe(true); expect(sameAccess(f, { ...f, read: ['/a', '/c'] })).toBe(false)
      expect([holdsWall(os.homedir()), holdsWall('/'), holdsWall(proj)]).toEqual([true, true, false])
    })
    it('다른 대화의 뿌리가 「읽기와 수정」 폴더 안에 있으면, 내용은 고치되 그 폴더를 옮기지 못하게 막는 자리를 둔다', () => {
      const w = mk(home, 'nest4/w'), p = mk(w, 'p')
      const f = boxed({ folders: { read: [], write: [w], files: [], roots: [p, w, lib] } }).plan.filesystem
      expect(f.denyWrite.filter((d) => d.endsWith('/.rw-keep'))).toEqual([`${p}/.rw-keep`]); expect(f.denyWrite).not.toContain(p)
      // 작업 폴더 안의 뿌리와 이 대화의 임시 폴더도 같다
      const inner = mk(proj, 'data'), temp = `/private/tmp/rw-${uid}/a`
      expect(boxed({ folders: { read: [], write: [], files: [], roots: [inner, proj] }, temp }).plan.filesystem.denyWrite.filter((d) => d.endsWith('/.rw-keep'))).toEqual([`${inner}/.rw-keep`, `${temp}/.rw-keep`])
    })
    it('앱이 정한 폴더가 「읽기와 수정」 폴더 안의 링크를 거치거나 벽의 뿌리를 품으면 읽지 않는다', () => {
      const w = mk(home, 'nest5/w'), l = path.join(w, 'lib'); fs.symlinkSync(other, l)
      expect(chatFoldersOf({ base: [l, home, lib], added: [], bans: bans(), writes: [w] }).read).toEqual([lib])
      expect(chatFoldersOf({ base: [l], added: [], bans: bans() }).read).toEqual([other])
    })
    it('다른 프로젝트 · 앱 코드(more)는 읽기만 열리고, 고치는 폴더 안이거나 열쇠 · 앱 설정을 품으면 뺀다. 지침에는 한 문장만 있다', () => {
      const w = mk(home, 'nest10/w'), inW = mk(w, 'p2'), p3 = mk(home, 'nest10/p3')
      const f = chatFoldersOf({ base: [lib], more: [lib, inW, p3, path.join(home, '.config'), home, path.join(home, '.ssh'), cfg], added: [{ path: other, access: 'read' }], bans: bans() })
      expect([f.read, f.more]).toEqual([[lib, other], [inW, p3].sort()])
      const { plan, wall } = boxed({ folders: { ...f, more: [p3] } }), was = boxed({ folders: { read: f.read, write: [], files: [] } })
      expect(reads(`${p3}/a`, plan.filesystem)).toBe(true); expect(reads(`${p3}/a`, was.plan.filesystem)).toBe(false)
      expect(plan.filesystem.allowWrite).toEqual(was.plan.filesystem.allowWrite); expect(plan.filesystem.denyWrite).toContain(p3); expect(wall.write).toEqual(was.wall.write)
      for (const x of [`${home}/.ssh/id`, `${cfg}/app-key`, `${home}/Documents/x`]) expect(reads(x, plan.filesystem), x).toBe(false)
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', wall: () => wall })
      expect([judge(c, 'Read', { file_path: `${p3}/a` }).kind, judge(c, 'Edit', { file_path: `${p3}/a` }).kind]).toEqual(['allow', 'deny'])
      const say = wallBrief(false, false, f); expect(say).toContain(MORE); expect(say).not.toContain(p3); expect(wallBrief(false, false, { ...f, more: undefined } as ChatFolders)).not.toContain(MORE)
      expect(foldersLost({ read: [lib], write: [], files: [], more: [p3] }, { read: [lib], write: [], files: [] })).toBe(true)
      expect(foldersLost({ read: [inW], write: [], files: [] }, { read: [w], write: [], files: [] })).toBe(false)
      const lost = (now: Partial<ChatFolders>) => foldersLost({ read: [], write: [inW], files: [] }, { read: [], write: [w], files: [], ...now })
      expect([lost({}), lost({ read: [inW] })]).toEqual([false, true])
    })
    it('작업 폴더가 읽는 저장소의 worktree여도 커밋이 쓰는 본체의 자리는 막지 않는다', () => {
      const main = mk(home, 'nest11/main'), cwd = path.join(home, 'nest11/wt'), g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { cwd: main, stdio: 'pipe' })
      g('init', '-q'); fs.mkdirSync(path.join(main, 'src')); g('commit', '-q', '--allow-empty', '-m', 'x'); g('worktree', 'add', '-q', cwd)
      const f = boxed({ cwd, folders: { read: [], write: [], files: [], more: [main] } }).plan.filesystem, deny = f.denyWrite.map(globbed), blocked = (p: string) => deny.some((d) => d.test(path.join(main, p)))
      expect(['.git/objects/ab/c', '.git/refs/heads/wt', 'src/a', '.git/hooks/x'].map(blocked)).toEqual([false, false, true, true])
      expect(f.allowWrite).not.toContain(main)
    })
    it('경로의 차례는 프로젝트의 차례와 상관없이 같고, 작업 폴더의 곁이 너무 많은 폴더는 열지 않는다', () => {
      const ds = ['b', 'a', 'c'].map((n) => mk(home, `nest12/${n}`)), f = (base: string[], more: string[]) => chatFoldersOf({ base, more, added: [], bans: bans() })
      const [x, y] = [f(ds.slice(0, 2), [ds[2]!, lib]), f(ds.slice(0, 2).reverse(), [lib, ds[2]!])]
      expect(sameAccess(x, y)).toBe(true); expect(boxed({ folders: x }).wall.dirs).toEqual(boxed({ folders: y }).wall.dirs)
      const wide = mk(home, 'nest12/wide'), cwd = mk(wide, 'me'), at = () => foldersAt({ read: [], write: [], files: [], more: [wide] }, cwd).more
      expect(at()).toEqual([wide]); for (let i = 0; i < 301; i++) fs.mkdirSync(path.join(wide, `s${i}`)); expect(at()).toEqual([])
    })
    it('git이 로그인을 두는 파일은 셸도 파일 도구도 읽고 쓰지 못하고, 곁의 설정은 읽는다', () => {
      const h = mk(tmp, 'login-home'), dots = mk(h, 'dots/git'), xdg = mk(h, 'xdg'), at = path.join(h, '.config/git'), keep = path.join(h, 'keep')
      const run = (o: { gits?: string[]; env?: NodeJS.ProcessEnv; write?: string[] } = {}) => wallFor({ cwd: proj, configDir: cfg, home: h, env: o.env ?? {}, folders: { read: [], write: o.write ?? [], files: [] }, tools: [], readOnly: false, platform: 'darwin', uid, ...(o.gits && { gits: o.gits }) })!
      const shut = (w: ReturnType<typeof run>, p: string) => {
        const f = { denyRead: w.closed.filter((d) => !d.includes('[')), allowRead: w.opened }, any = w.closed.filter((d) => d.includes('[')).map(globbed)
        expect(reads(p, f), p).toBe(false); expect(w.denyWrite, p).toContain(p); expect(w.rules, p).toContain(`Read(/${p})`)
        const up = path.join(path.dirname(p), path.basename(p).toUpperCase())
        expect(any.some((g) => g.test(up)), up).toBe(true); expect(w.denyWrite.filter((d) => d.includes('[')).map(globbed).some((g) => g.test(up)), up).toBe(true)
      }
      // 파일도 폴더도 없을 때
      shut(run(), `${at}/credentials`)
      for (const n of ['config', 'ignore', 'attributes']) expect(reads(`${at}/${n}`, { denyRead: run().closed, allowRead: run().opened }), n).toBe(true)
      // 설정 폴더가 링크 · 파일이 링크 · git의 설정이 그 파일을 가리킴 · 그 폴더를 「읽기와 수정」로 추가함
      mk(h, '.config'); fs.symlinkSync(dots, at); shut(run(), `${dots}/credentials`)
      fs.writeFileSync(keep, 'x'); fs.symlinkSync(keep, path.join(dots, 'credentials')); shut(run({ write: [h] }), keep); shut(run({ write: [path.join(h, 'dots')] }), `${dots}/credentials`)
      expect(run({ gits: [`${at}/credentials`, `${dots}/Credentials`, keep] }).opened.filter((p) => /credentials$|keep$/i.test(p))).toEqual([])
      const x = run({ env: { XDG_CONFIG_HOME: xdg }, write: [xdg] }); shut(x, `${xdg}/git/credentials`); shut(x, `${dots}/credentials`)
      expect(judge(ctx({ wall: () => ({ open: [proj, dots], write: [], denyWrite: [] }) }), 'Read', { file_path: `${dots}/credentials` }).kind).not.toBe('allow')
    })
    it('git의 훅 폴더(core.hooksPath)는 셸처럼 파일 도구도 고치지 못한다', async () => {
      const w = mk(home, 'nest6/w'), hooks = mk(w, '.husky/_'); execFileSync('git', ['init', '-q'], { cwd: w }); execFileSync('git', ['config', 'core.hooksPath', '.husky/_'], { cwd: w })
      const denyWrite = await hooksOf([w]); expect(denyWrite).toEqual([hooks, path.dirname(hooks)])
      const c = ctx({ scope: { kind: 'app' }, rid: '_app', wall: () => ({ open: [proj, w], write: [w], denyWrite }) })
      expect(judge(c, 'Edit', { file_path: `${w}/a` }).kind).toBe('allow')
      for (const f of ['.husky/pre-commit', '.husky/_/pre-commit', '.Husky/pre-push']) expect(judge(c, 'Edit', { file_path: `${w}/${f}` }).kind, f).toBe(process.platform === 'linux' && f.startsWith('.H') ? 'allow' : 'deny')
    })
    it('.git이 파일인 폴더는 그 파일과 가리키는 git 폴더를 쓰지 못한다', () => {
      const main = mk(home, 'nest7/main/.git/modules/s'), w = mk(home, 'nest7/s'); fs.writeFileSync(path.join(w, '.git'), `gitdir: ${main}\n`)
      expect(boxed({ folders: { read: [], write: [w], files: [] } }).plan.filesystem.denyWrite).toEqual(expect.arrayContaining([path.join(w, '.git'), main]))
      expect(boxed({ cwd: w, folders: { read: [], write: [], files: [] } }).plan.filesystem.denyWrite).toContain(path.join(w, '.git'))
    })
  })

  it('벽이 연 곳에는 닫은 곳과 같은 경로가 없다 (같은 경로면 허용이 이긴다)', () => {
    const { plan } = boxed({ folders: { read: [lib], write: [other], files: [] }, tools: [mk(home, '.elan')], temp: `/private/tmp/rw-${uid}/a` })
    expect(plan.filesystem.allowRead!.filter((d) => plan.filesystem.denyRead.includes(d))).toEqual([])
  })

  it('대화의 임시 폴더는 대화마다 다르고, 다시 열어도 같고, Claude Code가 $TMPDIR로 받는 길이다 (12/26 피드백: 길면 함께 쓰는 폴더로 돌아가 서로 덮어썼다)', () => {
    const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222'
    expect(ownTempPath(a)).toBe(ownTempPath(a)); expect(ownTempPath(a)).not.toBe(ownTempPath(b))
    // 44 = Claude Code가 자식 명령의 $TMPDIR로 넘기는 가장 긴 <폴더>/claude-<번호> (바이트)
    for (const n of [501, 1001]) for (const s of [a, 'codex-c-20261226-140000-abcdef']) expect(Buffer.byteLength(`${ownTempPath(s, n)}/claude-${n}`), `${n} ${s}`).toBeLessThanOrEqual(44)
    // 폴더를 만드는 쪽도 그 자리를 쓴다 (디스크에는 만들지 않는다: 격리 안에서는 그 자리에 쓰지 못한다)
    const at = Object.assign(fs.lstatSync(tmp), { uid: process.getuid?.() }), made = vi.spyOn(fs, 'mkdirSync').mockReturnValue(undefined), seen = vi.spyOn(fs, 'lstatSync').mockReturnValue(at)
    try { expect(ownTemp(a)).toBe(ownTempPath(a)); expect(made.mock.calls.map(([d]) => d)).toEqual([path.dirname(ownTempPath(a)), ownTempPath(a)]) } finally { made.mockRestore(); seen.mockRestore() }
  })

  it.runIf(process.platform === 'darwin')('이 대화의 임시 폴더를 만들지 못하면 벽을 넓히지 않고 까닭과 함께 열지 않는다', async () => {
    vi.stubEnv('RW_CLAUDE_BIN', ''); if (!walls(proj, false)) return
    const made = vi.spyOn(fs, 'mkdirSync').mockImplementation(() => { throw new Error('no') })
    try { await expect(wallForRun({ cwd: proj, folders: { read: [], write: [], files: [] }, write: 'notes' }, cfg, 's')).rejects.toThrow(/임시 폴더|temporary folder/) } finally { made.mockRestore(); vi.unstubAllEnvs() }
  })

  it('git의 설정이 가리키는 파일만 읽게 열고, 열쇠 · 폴더 · 에이전트가 쓰는 폴더의 설정은 열지 않는다', async () => {
    const h = fs.realpathSync(mk(tmp, 'home4')), dot = mk(h, 'dot'), at = (n: string, text = '') => { const f = path.join(h, n); fs.writeFileSync(f, text); return f }
    const inc = at('dot/inc', '[commit]\n\ttemplate = ~/dot/msg\n'), msg = at('dot/msg'), ig = at('dot/ignore')
    const main = at('.gitconfig', `[include]\n\tpath = ${inc}\n[core]\n\texcludesFile = ${ig}\n`), env = { HOME: h, XDG_CONFIG_HOME: path.join(h, 'x'), GIT_CONFIG_GLOBAL: main }
    expect((await gitFiles(proj, [proj], h, env)).sort()).toEqual([main, inc, ig, msg].sort())
    expect(await gitFiles(proj, [proj, dot], h, env)).toEqual([])
    at('.gitconfig', `[core]\n\texcludesFile = ${dot}\n`); expect(await gitFiles(proj, [proj], h, env)).toEqual([main])
    // 연 파일이라도 열쇠 · 앱 설정이면 벽이 받지 않는다
    const wall = wallFor({ cwd: proj, configDir: cfg, home, env: {}, folders: { read: [], write: [], files: [] }, tools: [], readOnly: false, platform: 'darwin', uid, gits: [ig, path.join(home, '.ssh/config'), path.join(cfg, 'x')] })!
    expect(wall.opened).toContain(ig); expect(wall.opened.some((d) => under(d, cfg) || under(d, path.join(home, '.ssh')))).toBe(false)
  })

  it('떼어 낸 앱 작업 폴더의 벽은 PATH 맨 앞의 git 파일 하나만 더 열고, 도는 앱의 다른 곳은 열지 않는다', () => {
    const at = (cwd: string) => wallFor({ cwd, configDir: cfg, home, env: {}, folders: { read: [], write: [], files: [] }, tools: [], readOnly: false, platform: 'darwin', uid })!
    const tree = mk(home, 'nest13/tree'); fs.writeFileSync(path.join(tree, '.git'), 'gitdir: /none\n')
    const off = at(proj).opened
    setAppBox(true)
    try {
      expect(at(proj).opened.filter((p) => !off.includes(p)).sort()).toEqual([...GIT_WRAPPER].sort())
      expect(at(proj).allowWrite).toEqual([]); expect(at(proj).open).not.toEqual(expect.arrayContaining(GIT_WRAPPER))
      expect(at(tree).opened).not.toEqual(expect.arrayContaining(GIT_WRAPPER)) // worktree 대화는 격리 밖이라 그 git을 쓰지 않는다
    } finally { setAppBox(false) }
    expect(GIT_WRAPPER.every((p) => fs.statSync(p).isFile())).toBe(true)
  })

  // 12/27 피드백
  it('작업 폴더 밖의 git 폴더는 그 기록이 이 폴더를 되가리킬 때만 읽게 연다', () => {
    const root = mk(home, 'forged'), id = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'], git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'ignore' })
    const opened = (cwd: string) => wallFor({ cwd, configDir: cfg, home, env: {}, folders: { read: [], write: [], files: [] }, tools: [], readOnly: false, platform: 'darwin', uid })!.opened.filter((d) => d.startsWith(`${root}/`) && d !== cwd)
    const mine = (name: string, to: (cwd: string) => string) => { const cwd = mk(root, name); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${to(cwd)}\n`); return cwd }
    const top = mk(root, 'top'), lib = mk(root, 'lib'), tree = path.join(root, 'tree'), g = path.join(top, '.git'), priv = mk(root, 'private')
    for (const d of [top, lib]) { git(d, 'init', '-q'); git(d, ...id, 'commit', '-q', '--allow-empty', '-m', 'a') }
    git(top, 'worktree', 'add', '-q', tree); git(top, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub')
    // 꾸민 것: 아무 폴더, 다른 저장소, 제 안의 폴더를 거쳐 다른 저장소, 다른 worktree와 하위 저장소의 자리, 링크
    expect(opened(mine('plain', () => priv))).toEqual([])
    expect(opened(mine('repo', () => g))).toEqual([])
    expect(opened(mine('common', (c) => { const f = mk(c, 'fake'); fs.writeFileSync(path.join(f, 'commondir'), g); fs.writeFileSync(path.join(f, 'gitdir'), path.join(c, '.git')); return f }))).toEqual([])
    expect(opened(mine('stolen', () => path.join(g, 'worktrees/tree')))).toEqual([])
    expect(opened(mine('module', () => path.join(g, 'modules/sub')))).toEqual([])
    expect(opened(mine('through', (c) => { fs.symlinkSync(priv, path.join(c, 'l')); return 'l' }))).toEqual([])
    const link = mk(root, 'link'); fs.symlinkSync(g, path.join(link, '.git')); expect(opened(link)).toEqual([])
    // 진짜 worktree와 하위 저장소는 전처럼 연다
    expect(opened(tree)).toEqual([path.join(g, 'worktrees/tree'), g])
    expect(opened(path.join(top, 'sub'))).toEqual([path.join(g, 'modules/sub')])
    // 따로 둔 git 폴더: git은 되가리킴을 적지 않는다. 적으면 연다
    const apart = path.join(root, 'apart'), body = path.join(root, 'body'); git(root, 'init', '-q', `--separate-git-dir=${body}`, apart)
    expect(opened(apart)).toEqual([])
    git(apart, 'config', 'core.worktree', apart); expect(opened(apart)).toEqual([body])
    // .git이 그 폴더로 건 링크여도 같다. 같은 폴더로 건 다른 작업 폴더의 링크와, 다른 worktree · 하위 저장소의 .git으로 건 링크는 열지 않는다
    fs.rmSync(path.join(apart, '.git')); fs.symlinkSync(body, path.join(apart, '.git')); expect(opened(apart)).toEqual([body])
    for (const [i, to] of [body, path.join(tree, '.git'), path.join(top, 'sub/.git')].entries()) { const c = mk(root, `l${i}`); fs.symlinkSync(to, path.join(c, '.git')); expect(opened(c), to).toEqual([]) }
  })

  it('격리를 띄우지 못하거나 맥이 아니면 벽이 없고,격리 설정과 판정이 전과 같다 (C8)', () => {
    const base = { cwd: proj, configDir: cfg, home, env: {}, folders: { read: [lib], write: [other], files: [] }, tools: [], readOnly: false, uid }
    expect(wallFor({ ...base, platform: 'linux' })).toBeUndefined()
    expect(wallFor({ ...base, platform: 'darwin', folders: undefined })).toBeUndefined()
    const input: SandboxInput = { cwd: proj, readable: [lib], app: false, central: false, readOnly: false, configDir: cfg, home, env: {}, appHosts: [], addresses: [], ready: false }
    expect(sandboxFor({ ...input, wall: wallFor({ ...base, platform: 'darwin' }) })).toEqual(sandboxFor(input))
    const c: PolicyCtx = { rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo: proj, readable: [lib], claimedBy: () => undefined }
    for (const f of [`${lib}/a`, `${other}/a`, `${home}/.zshrc`]) expect(judge({ ...c, wall: () => undefined }, 'Read', { file_path: f })).toEqual(judge(c, 'Read', { file_path: f }))
  })

  it('폴더를 빼거나 「읽기」로 낮추면 잃은 것이 있다고 본다 (열린 대화를 닫을지)', () => {
    const f = (read: string[], write: string[] = []): ChatFolders => ({ read, write, files: [] })
    expect(foldersLost(f(['a']), f(['a', 'b']))).toBe(false); expect(foldersLost(f([], ['a']), f([], ['a']))).toBe(false); expect(foldersLost(f(['a']), f([], ['a']))).toBe(false)
    expect(foldersLost(f(['a', 'b']), f(['a']))).toBe(true); expect(foldersLost(f([], ['a']), f(['a']))).toBe(true)
  })

  it('도구 폴더는 컴퓨터에 있는 것만 찾고, 열쇠를 품은 폴더는 안쪽만 열고, 도는 앱의 폴더는 열지 않는다', async () => {
    const h = mk(tmp, 'home3'); mk(h, '.elan/bin'); mk(h, '.cargo/bin'); mk(h, '.cargo/lib'); mk(h, 'venv/bin'); mk(h, 'venv/lib'); mk(h, 'repo/bin'); mk(h, 'repo/lib'); mk(h, 'repo/.git'); mk(h, '.gem/ruby/3.4.0'); fs.writeFileSync(path.join(h, '.gem/credentials'), ''); const run = mk(h, 'run/app'); mk(run, 'bin'); const tex = mk(h, 'Library/TinyTeX')
    fs.writeFileSync(path.join(h, '.cargo/credentials.toml'), '')
    const got = await toolFolders({ home: h, env: { PATH: ['.elan/bin', '.cargo/bin', 'venv/bin', 'repo/bin', 'none/bin', 'run/app/bin'].map((p) => path.join(h, p)).join(':') }, configDir: cfg, appRoots: [run], texRoot: async () => tex })
    expect(got.sort()).toEqual(['.cargo/bin', '.elan', '.gem/ruby', 'Library/TinyTeX', 'repo/bin', 'venv'].map((p) => path.join(h, p)).sort())
  })

  it('Corepack이 받은 pnpm의 폴더는 읽기로만 열고, 곁의 다른 캐시는 열지 않는다 (12/27 pnpm이 EPERM으로 시작하지 못함)', async () => {
    const h = mk(tmp, 'home4'), pnpm = mk(h, '.cache/node/corepack'); mk(pnpm, 'v1/pnpm/12.13.0'); mk(h, '.cache/node/other'); mk(h, '.cache/huggingface')
    const tools = await toolFolders({ home: h, env: { PATH: '' }, configDir: cfg, texRoot: async () => undefined })
    expect(tools).toEqual([pnpm])
    const wall = wallFor({ cwd: proj, configDir: cfg, home: h, env: {}, folders: { read: [], write: [], files: [] }, tools, readOnly: false, uid, platform: 'darwin' })!
    expect(wall.opened).toContain(pnpm); expect(wall.denyWrite).toContain(pnpm); expect(wall.allowWrite).not.toContain(pnpm)
  })
})
