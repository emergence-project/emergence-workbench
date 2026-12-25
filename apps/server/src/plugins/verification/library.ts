/**
 * Lean 라이브러리(Mathlib 등) 함께 쓰기 (명세 123 차례 3). 검사에는 인터넷이 없으므로 라이브러리는 따로, 사용자가 누를 때만 받는다.
 * - Lean의 판과 꾸러미의 커밋이 모두 같은 프로젝트는 한 벌을 함께 쓴다: <설정>/verification/library/<열쇠>/packages. 앱만 쓴다.
 * - 검사에는 그 한 벌의 복제본(APFS clone)을 준다. 디스크를 거의 더 쓰지 않으면서, 한 프로젝트의 검사가 남의 라이브러리를 더럽히지 못한다.
 * - 받는 동안 꾸러미의 코드가 돈다(mathlib의 cache). 그래서 허락한 꾸러미 목록(lake-manifest.json)일 때만 받고, 격리 안에서 홈을 읽지 못하게 한다.
 * - 받을 때는 프로젝트의 파일을 하나도 쓰지 않는다: 열쇠에 든 것만으로 앱이 lake 설정을 만든다. 한 프로젝트가 고친 한 벌로 다른 프로젝트의 증명을 속이지 못한다.
 */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { t } from '../../i18n.js'
import type { Box } from './checkBox.js'
import type { CheckSetup } from './checkConfig.js'
import { runBoxed, type Job } from './boxedRun.js'

const run = promisify(execFile)
const Manifest = z.object({ packages: z.array(z.object({ name: z.string(), type: z.string(), url: z.string().optional(), dir: z.string().optional(), rev: z.string().optional(), inputRev: z.string().nullish(), subDir: z.string().nullish(), scope: z.string().nullish(), configFile: z.string().nullish() })) })
const Meta = z.object({ at: z.string(), bytes: z.number() })
/** stable · nightly처럼 움직이는 이름은 받지 않는다: 받은 때와 검사할 때의 Lean이 달라진다 */
const TOOLCHAIN = /^[A-Za-z0-9][\w.-]*\/[\w.-]+:(v?\d+\.\d+\.\d+(-rc\d+)?|nightly-\d{4}-\d\d-\d\d)$/
/** 커밋이 아닌 이름(main 등)은 움직여서 한 벌의 열쇠가 되지 못한다. 이름은 폴더 이름이 된다 */
const REV = /^[0-9a-f]{40}$/, NAME = /^[\p{L}\p{N}_«»][\p{L}\p{N}_«».-]*$/u
const CONFIGS = ['lakefile.lean', 'lakefile.toml']
const MATHLIB = /^https:\/\/github\.com\/leanprover-community\/mathlib4(\.git)?\/?$/
/** Lean과 mathlib을 만드는 곳. 다른 곳의 꾸러미는 주소까지 보인다 */
const OFFICIAL = /^https:\/\/github\.com\/leanprover(-community)?\//
const GET_LIMIT = 3 * 60 * 60_000

/** 프로젝트가 쓰는 라이브러리. key = Lean의 판과 꾸러미의 커밋 */
export interface Library { key: string; toolchain: string; packages: string[]; mathlib: boolean; /** 받을 꾸러미: 열쇠에 든 것과 같다 */ from: Package[]; /** 받는 꾸러미 안에 든 꾸러미: 따로 받지 않지만 목록에 없으면 lake가 멈춘다 */ inside: Inside[]; /** 받을 수 없는 까닭 */ bad?: string }
interface Package { name: string; url: string; rev: string; subDir: string; scope: string; configFile: string }

interface Inside { name: string; dir: string; configFile: string }
/** 받을 꾸러미(git)의 폴더 아래에 있는 것만. 프로젝트의 폴더와 그 밖을 가리키는 것은 뺀다 */
const insideOf = (all: z.infer<typeof Manifest>['packages'], from: Package[]) => all.flatMap((p): Inside[] => {
  if (p.type !== 'path' || !p.dir || !NAME.test(p.name)) return []
  const dir = path.posix.normalize(p.dir), configFile = p.configFile ?? 'lakefile.lean'
  return CONFIGS.includes(configFile) && from.some((q) => dir.startsWith(`.lake/packages/${q.name}/`) && dir.length > `.lake/packages/${q.name}/`.length) ? [{ name: p.name, dir, configFile }] : []
}).sort((a, b) => (a.name < b.name ? -1 : 1))

/** 받을 꾸러미가 없으면 undefined */
export function libraryOf(root: string, setup: CheckSetup): Library | undefined {
  // 읽은 바이트가 허락의 지문에 든 것과 같은지 본다: 지문을 뜬 뒤 잠깐 바꾸었다가 되돌려도 다른 꾸러미를 받지 않는다
  let moved = false
  const text = (f: string) => {
    let data: Buffer | undefined
    try { data = fs.readFileSync(path.join(root, setup.lean, f)) } catch { /* 없는 파일 */ }
    if ((data && crypto.createHash('sha256').update(data).digest('hex')) !== setup.files[path.posix.join(setup.lean, f)]) moved = true
    return data?.toString('utf8') ?? ''
  }
  let raw: unknown
  try { raw = JSON.parse(text('lake-manifest.json')) } catch { return undefined }
  const got = Manifest.safeParse(raw)
  const git = got.success ? got.data.packages.filter((p) => p.type === 'git') : []
  if (!git.length) return undefined
  const toolchain = text('lean-toolchain').trim()
  const from = git.map((p): Package => ({ name: p.name, url: p.url ?? '', rev: p.rev ?? '', subDir: p.subDir ?? '', scope: p.scope ?? '', configFile: p.configFile ?? 'lakefile.lean' })).sort((a, b) => (a.name < b.name ? -1 : 1))
  const inside = insideOf(got.success ? got.data.packages : [], from)
  const odd = from.find((p) => !NAME.test(p.name) || !REV.test(p.rev) || !p.url.startsWith('https://') || from.some((q) => q !== p && q.name.toLowerCase() === p.name.toLowerCase()) || path.isAbsolute(p.subDir) || !CONFIGS.includes(p.configFile) || p.subDir.split('/').includes('..'))
  const official = (p: { name: string; url?: string | undefined }) => p.name === 'mathlib' && MATHLIB.test(p.url ?? '')
  const version = (p: (typeof git)[number]) => (p.inputRev && /^v?\d+\.\d+\.\d+(-rc\d+)?$/.test(p.inputRev) ? p.inputRev : p.rev?.slice(0, 7))
  return {
    key: crypto.createHash('sha256').update(JSON.stringify([toolchain, from, ...(inside.length ? [inside] : [])])).digest('hex').slice(0, 24), toolchain,
    packages: git.map((p) => [p.name, version(p), OFFICIAL.test(p.url ?? '') ? '' : `(${p.url})`].filter(Boolean).join(' ')), mathlib: git.some(official), from, inside,
    ...(moved ? { bad: t('읽는 동안 꾸러미 목록이 바뀜. 다시 누르세요', 'The package list changed while being read. Try again') }
      : odd && { bad: t(`꾸러미 ${odd.name}의 이름 · 주소(https) · 커밋(40자)을 읽을 수 없음`, `Could not read the name, https address or 40-character commit of the package ${odd.name}`) }),
  }
}

const root = (configDir: string) => path.join(configDir, 'verification', 'library')
/** 받아 둔 한 벌. 없으면 undefined */
export function libraryGot(configDir: string, key: string): { packages: string; bytes: number } | undefined {
  const dir = path.join(root(configDir), key)
  try { return { packages: path.join(dir, 'packages'), bytes: Meta.parse(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'))).bytes } } catch { return undefined }
}

/** 열쇠에 든 꾸러미만 부르는 빈 lake 프로젝트. JSON의 글은 TOML의 글로도 읽힌다 */
function bareProject(tree: string, lib: Library): void {
  const q = JSON.stringify, req = (p: Package) => ['[[require]]', `name = ${q(p.name)}`, ...(p.scope ? [`scope = ${q(p.scope)}`] : []), `git = ${p.subDir ? `{ url = ${q(p.url)}, subDir = ${q(p.subDir)} }` : q(p.url)}`, `rev = ${q(p.rev)}`].join('\n')
  fs.writeFileSync(path.join(tree, 'lean-toolchain'), `${lib.toolchain}\n`)
  fs.writeFileSync(path.join(tree, 'lakefile.toml'), `name = "library"\n\n${lib.from.map(req).join('\n\n')}\n`)
  const packages = lib.from.map((p) => ({ type: 'git', name: p.name, url: p.url, rev: p.rev, inputRev: p.rev, subDir: p.subDir || null, scope: p.scope, inherited: false, configFile: p.configFile, manifestFile: 'lake-manifest.json' }))
  const inside = lib.inside.map((p) => ({ type: 'path', name: p.name, dir: p.dir, scope: '', inherited: true, configFile: p.configFile, manifestFile: 'lake-manifest.json' }))
  fs.writeFileSync(path.join(tree, 'lake-manifest.json'), JSON.stringify({ version: '1.1.0', packagesDir: '.lake/packages', packages: [...packages, ...inside], name: 'library', lakeDir: '.lake' }))
}

/** 지우기. 받거나 검사하던 코드가 잠가 둔 폴더(chmod 000 등)면 풀고 다시 지운다 */
async function wipe(p: string): Promise<void> {
  const rm = () => fs.promises.rm(p, { recursive: true, force: true })
  try { await rm() } catch {
    for (const c of [['/usr/bin/chflags', '-R', 'nouchg'], ['/bin/chmod', '-R', 'u+rwX']]) await run(c[0]!, [...c.slice(1), p]).catch(() => {})
    await rm()
  }
}
const isDir = (p: string) => !!fs.lstatSync(p, { throwIfNoEntry: false })?.isDirectory()
const copyDir = (from: string, to: string) => run('/bin/cp', [...(process.platform === 'darwin' ? ['-c'] : []), '-R', from, to])
/** 받기: 받는 폴더에서 다 끝낸 뒤 이름을 바꿔 제자리에 둔다. 도중에 멈추면 아무것도 남기지 않는다 */
export async function getLibrary(at: { configDir: string }, lib: Library, job: Job, o: { box: Box; on?: (() => boolean) | undefined; limit?: number | undefined; elan?: string }): Promise<void> {
  if (!TOOLCHAIN.test(lib.toolchain)) throw new Error(t(`lean-toolchain을 읽지 못함: ${lib.toolchain}`, `Could not read lean-toolchain: ${lib.toolchain}`))
  if (lib.bad) throw new Error(lib.bad)
  fs.mkdirSync(root(at.configDir), { recursive: true, mode: 0o700 })
  const base = fs.realpathSync(root(at.configDir)), home0 = o.elan ?? path.join(os.homedir(), '.elan'), elan = fs.existsSync(home0) ? fs.realpathSync(home0) : home0
  for (const old of fs.readdirSync(base)) if (old.startsWith('get-')) await wipe(path.join(base, old)).catch(() => {})
  const dir = fs.mkdtempSync(path.join(base, 'get-')), tree = path.join(dir, 'tree'), tmp = path.join(dir, 'tmp'), home = path.join(dir, 'home')
  try {
    const lake = path.join(tree, '.lake')
    for (const d of [tree, tmp, home, lake]) fs.mkdirSync(d)
    bareProject(tree, lib)
    const step = (writable: string[], command: string[]) => {
      const { file, args } = o.box({ tree, writable, configDir: at.configDir, net: { read: [elan] } })
      // 홈을 비운 폴더로 바꿔, git과 cache가 사용자의 설정과 캐시를 읽거나 쓰지 않게 한다
      return runBoxed(job, { file, args: [...args, '/usr/bin/env', ...command], cwd: tree, limit: o.limit ?? GET_LIMIT, on: o.on, env: { HOME: home, ELAN_HOME: elan, TMPDIR: tmp, MATHLIB_CACHE_DIR: path.join(home, 'mathlib'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } })
    }
    const own = [lake, tmp, home]
    // 이 판의 Lean이 없으면 그것부터. ~/.elan 쓰기는 이때만 연다
    if (!fs.existsSync(path.join(elan, 'toolchains', lib.toolchain.replaceAll('/', '--').replaceAll(':', '---')))) await step([...own, elan], ['elan', 'toolchain', 'install', lib.toolchain])
    await step(own, ['lake', 'env', 'true'])
    if (lib.mathlib) await step(own, ['lake', 'exe', 'cache', 'get'])
    // .lake를 쓰기 자리 밖으로 먼저 뺀 뒤에 본다: 받던 코드가 링크로 바꿔 두면 링크만 옮겨지고, 남은 프로세스도 이 자리에는 쓰지 못한다
    const out = path.join(dir, 'out'), got = path.join(out, 'packages'), done = path.join(base, lib.key)
    fs.renameSync(lake, out)
    if (!isDir(out) || !isDir(got)) throw new Error(t('꾸러미를 받지 못함', 'No packages were downloaded'))
    const { stdout } = await run('/usr/bin/du', ['-sk', got])
    // 옮기지 않고 복제한다: 남은 프로세스가 열어 둔 파일로 한 벌을 나중에 고치지 못한다
    await copyDir(got, path.join(dir, 'packages'))
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ at: new Date().toISOString(), bytes: Number(stdout.split('\t')[0]) * 1024 }))
    for (const x of [out, tree, tmp, home]) await wipe(x)
    await wipe(done)
    fs.renameSync(dir, done)
  } finally { await wipe(dir).catch(() => {}) }
}

const mark = (work: string) => path.join(work, 'library')
/** 검사의 .lake에 이 라이브러리의 복제본을 둔다. work = 그 프로젝트의 검사 폴더 (어느 라이브러리의 복제본인지 적어 둔다) */
export async function giveLibrary(work: string, lake: string, lib: Library, packages: string): Promise<void> {
  const to = path.join(lake, 'packages')
  let was = ''
  try { was = fs.readFileSync(mark(work), 'utf8') } catch { /* 처음 */ }
  if (was === lib.key && isDir(to)) return
  fs.rmSync(mark(work), { force: true })
  await wipe(to)
  await copyDir(packages, to)
  fs.writeFileSync(mark(work), lib.key)
}

/** 지우기: 한 벌과 프로젝트마다 둔 복제본. 다시 받을 수 있는 것만 지운다 */
export async function dropLibrary(configDir: string, key: string): Promise<void> {
  const works = path.join(configDir, 'verification', 'work')
  for (const w of fs.existsSync(works) ? fs.readdirSync(works) : []) {
    const work = path.join(works, w)
    let has = ''
    try { has = fs.readFileSync(mark(work), 'utf8') } catch { continue }
    if (has !== key) continue
    await wipe(path.join(work, 'lake', 'packages'))
    fs.rmSync(mark(work), { force: true })
  }
  await wipe(path.join(root(configDir), key))
}
