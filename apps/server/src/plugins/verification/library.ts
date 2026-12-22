/**
 * Lean 라이브러리(Mathlib 등) 함께 쓰기 (명세 123 차례 3). 검사에는 인터넷이 없으므로 라이브러리는 따로, 사용자가 누를 때만 받는다.
 * - Lean의 판과 꾸러미의 커밋이 모두 같은 프로젝트는 한 벌을 함께 쓴다: <설정>/verification/library/<열쇠>/packages. 앱만 쓴다.
 * - 검사에는 그 한 벌의 복제본(APFS clone)을 준다. 디스크를 거의 더 쓰지 않으면서, 한 프로젝트의 검사가 남의 라이브러리를 더럽히지 못한다.
 * - 받는 동안 꾸러미의 코드가 돈다(mathlib의 cache). 그래서 허락한 꾸러미 목록(lake-manifest.json)일 때만 받고, 격리 안에서 홈을 읽지 못하게 한다.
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
import { copyForRun, type CheckSetup } from './checkConfig.js'
import { runBoxed, type Job } from './boxedRun.js'

const run = promisify(execFile)
const Manifest = z.object({ packages: z.array(z.object({ name: z.string(), type: z.string(), url: z.string().optional(), rev: z.string().optional(), inputRev: z.string().nullish(), subDir: z.string().nullish() })) })
const Meta = z.object({ at: z.string(), bytes: z.number() })
const TOOLCHAIN = /^[A-Za-z0-9][\w.-]*\/[\w.-]+:v?[\w.-]+$/
const GET_LIMIT = 3 * 60 * 60_000

/** 프로젝트가 쓰는 라이브러리. key = Lean의 판과 꾸러미의 커밋 */
export interface Library { key: string; toolchain: string; packages: string[]; mathlib: boolean }

/** 받을 꾸러미가 없으면 undefined */
export function libraryOf(root: string, setup: CheckSetup): Library | undefined {
  const text = (f: string) => { try { return fs.readFileSync(path.join(root, setup.lean, f), 'utf8') } catch { return '' } }
  let raw: unknown
  try { raw = JSON.parse(text('lake-manifest.json')) } catch { return undefined }
  const got = Manifest.safeParse(raw)
  const git = got.success ? got.data.packages.filter((p) => p.type === 'git') : []
  if (!git.length) return undefined
  const toolchain = text('lean-toolchain').trim()
  const parts = git.map((p) => [p.name, p.url ?? '', p.rev ?? '', p.subDir ?? '']).sort((a, b) => (a.join() < b.join() ? -1 : 1))
  return {
    key: crypto.createHash('sha256').update(JSON.stringify([toolchain, parts])).digest('hex').slice(0, 24), toolchain,
    packages: git.map((p) => [p.name, p.inputRev && /^v?\d+\./.test(p.inputRev) ? p.inputRev : p.rev?.slice(0, 7)].filter(Boolean).join(' ')), mathlib: git.some((p) => p.name === 'mathlib'),
  }
}

const root = (configDir: string) => path.join(configDir, 'verification', 'library')
/** 받아 둔 한 벌. 없으면 undefined */
export function libraryGot(configDir: string, key: string): { packages: string; bytes: number } | undefined {
  const dir = path.join(root(configDir), key)
  try { return { packages: path.join(dir, 'packages'), bytes: Meta.parse(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'))).bytes } } catch { return undefined }
}

/** 받기: 받는 폴더에서 다 끝낸 뒤 이름을 바꿔 제자리에 둔다. 도중에 멈추면 아무것도 남기지 않는다 */
export async function getLibrary(at: { repo: string; configDir: string }, setup: CheckSetup, lib: Library, job: Job, o: { box: Box; on?: (() => boolean) | undefined; limit?: number | undefined; elan?: string }): Promise<void> {
  if (!TOOLCHAIN.test(lib.toolchain)) throw new Error(t(`lean-toolchain을 읽지 못함: ${lib.toolchain}`, `Could not read lean-toolchain: ${lib.toolchain}`))
  fs.mkdirSync(root(at.configDir), { recursive: true, mode: 0o700 })
  const base = fs.realpathSync(root(at.configDir)), elan = o.elan ?? path.join(os.homedir(), '.elan')
  for (const old of fs.readdirSync(base)) if (old.startsWith('get-')) await fs.promises.rm(path.join(base, old), { recursive: true, force: true })
  const dir = fs.mkdtempSync(path.join(base, 'get-')), tree = path.join(dir, 'tree'), tmp = path.join(dir, 'tmp'), home = path.join(dir, 'home')
  try {
    fs.mkdirSync(tmp); fs.mkdirSync(home)
    copyForRun(at.repo, tree, setup)
    if (libraryOf(tree, setup)?.key !== lib.key) throw new Error(t('옮기는 동안 꾸러미 목록이 바뀜', 'The package list changed while being copied'))
    const cwd = path.join(tree, setup.lean), lake = path.join(cwd, '.lake')
    fs.mkdirSync(lake)
    const step = (writable: string[], command: string[]) => {
      const { file, args } = o.box({ tree, writable, configDir: at.configDir, net: { read: [elan] } })
      // 홈을 비운 폴더로 바꿔, git과 cache가 사용자의 설정과 캐시를 읽거나 쓰지 않게 한다
      return runBoxed(job, { file, args: [...args, '/usr/bin/env', ...command], cwd, limit: o.limit ?? GET_LIMIT, on: o.on, env: { HOME: home, ELAN_HOME: elan, TMPDIR: tmp, MATHLIB_CACHE_DIR: path.join(home, 'mathlib'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } })
    }
    const own = [lake, tmp, home]
    // 이 판의 Lean이 없으면 그것부터. ~/.elan 쓰기는 이때만 연다
    if (!fs.existsSync(path.join(elan, 'toolchains', lib.toolchain.replaceAll('/', '--').replaceAll(':', '---')))) await step([...own, elan], ['elan', 'toolchain', 'install', lib.toolchain])
    await step(own, ['lake', 'env', 'true'])
    if (lib.mathlib) await step(own, ['lake', 'exe', 'cache', 'get'])
    const got = path.join(lake, 'packages'), done = path.join(base, lib.key)
    if (!fs.lstatSync(got, { throwIfNoEntry: false })?.isDirectory()) throw new Error(t('꾸러미를 받지 못함', 'No packages were downloaded'))
    const { stdout } = await run('/usr/bin/du', ['-sk', got])
    fs.renameSync(got, path.join(dir, 'packages'))
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ at: new Date().toISOString(), bytes: Number(stdout.split('\t')[0]) * 1024 }))
    for (const x of [tree, tmp, home]) await fs.promises.rm(x, { recursive: true, force: true })
    await fs.promises.rm(done, { recursive: true, force: true })
    fs.renameSync(dir, done)
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }) }
}

const mark = (work: string) => path.join(work, 'library')
/** 검사의 .lake에 이 라이브러리의 복제본을 둔다. work = 그 프로젝트의 검사 폴더 (어느 라이브러리의 복제본인지 적어 둔다) */
export async function giveLibrary(work: string, lake: string, lib: Library, packages: string): Promise<void> {
  const to = path.join(lake, 'packages')
  let was = ''
  try { was = fs.readFileSync(mark(work), 'utf8') } catch { /* 처음 */ }
  if (was === lib.key && fs.lstatSync(to, { throwIfNoEntry: false })?.isDirectory()) return
  fs.rmSync(mark(work), { force: true })
  await fs.promises.rm(to, { recursive: true, force: true })
  await run('/bin/cp', process.platform === 'darwin' ? ['-c', '-R', packages, to] : ['-R', packages, to])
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
    await fs.promises.rm(path.join(work, 'lake', 'packages'), { recursive: true, force: true })
    fs.rmSync(mark(work), { force: true })
  }
  await fs.promises.rm(path.join(root(configDir), key), { recursive: true, force: true })
}
