/**
 * 검사 명령의 허락 · 실행 · 결과 (명세 123 차례 3).
 * - 허락과 봉인은 이 컴퓨터의 앱 설정 폴더(<설정>/verification/checks.json)에 둔다. 연구 대화는 격리가 그 폴더를 막아 허락을 스스로 적지 못한다.
 * - 결과는 연구 저장소의 workbench/verification/lean.json(git)에 두고, 그 글의 해시를 봉인으로 적는다. 누가 그 파일을 고치면 해시가 달라 「증명됨」이 사라진다.
 * - 저장소에서 바로 돌리지 않는다. 설정 · 도구 · Lean 코드를 설정 폴더의 사본(<설정>/verification/work/<프로젝트>/run-…)으로 옮기고, 그 사본의 지문이 허락과 같은 때만 사본을 돌린다.
 *   빌드 결과도 거기에 있어, 에이전트는 도는 것을 바꾸거나 지어 둔 결과를 심지 못한다.
 * - 막지 못하는 것: 검사하는 동안 도는 Lean 코드 자체가 속이는 것(결과 파일을 먼저 쓰고 끝내기, 다른 묶음의 프로세스를 남기기). 그 코드는 보고 도구와 같은 격리 안에서 돈다.
 * - 한 번에 하나만 돌린다. 셸을 거치지 않고, 격리(checkBox.ts) 안에서 새 프로세스 묶음으로 띄워 끝나면 묶음을 모두 멈춘다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import { LeanReport, type CheckStatus, type LeanItem } from '@rw/core/contract/verification'
import type { LentPlace } from '../../agentLent.js'
import { writeAtomic } from '../../fsutil.js'
import { t } from '../../i18n.js'
import { hold } from '../../inUse.js'
import { WorkbenchError } from '../../workbench.js'
import { newJob, runBoxed, tail, type Job } from './boxedRun.js'
import { boxBlocked, elanHome, macBox, type Box } from './checkBox.js'
import { CHECK_CONFIG, commandPath, copyForRun, leanHash, NO_LINKS, readCheck, type CheckSetup } from './checkConfig.js'
import { dropLibrary, getLibrary, giveLibrary, libraryGot, libraryOf } from './library.js'

export const LEAN_RESULT = 'workbench/verification/lean.json'
const STANDARD = new Set(['propext', 'Classical.choice', 'Quot.sound'])
const TIME_LIMIT = 60 * 60_000, OUT_MAX = 8 * 1024 * 1024

const Saved = z.object({ format: z.literal(1), at: z.string(), print: z.string(), code: z.string(), report: LeanReport })
type Saved = z.infer<typeof Saved>
const Ledger = z.record(z.string(), z.object({
  approved: z.object({ print: z.string(), at: z.string(), command: z.array(z.string()), files: z.record(z.string(), z.string()) }).optional(),
  seal: z.string().optional(),
  /** 수정 권한: 켤 때의 저장소와 사용자가 본 폴더. 설정 파일이 바뀌거나 같은 이름으로 다른 저장소를 등록해도 넓어지지 않는다 */
  edit: z.object({ at: z.string(), repo: z.string(), dirs: z.array(z.string()) }).optional(),
  last: z.object({ at: z.string(), seconds: z.number(), error: z.string().optional() }).optional(),
  /** 라이브러리를 받다 난 오류 */
  libraryError: z.string().optional(),
}))
type Entry = z.infer<typeof Ledger>[string]

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const ledgerFile = (configDir: string) => path.join(configDir, 'verification', 'checks.json')
function ledger(configDir: string): z.infer<typeof Ledger> {
  try { const g = Ledger.safeParse(JSON.parse(fs.readFileSync(ledgerFile(configDir), 'utf8'))); return g.success ? g.data : {} } catch { return {} }
}
function note(configDir: string, rid: string, change: Partial<Entry>): void {
  const all = ledger(configDir)
  fs.mkdirSync(path.dirname(ledgerFile(configDir)), { recursive: true })
  writeAtomic(ledgerFile(configDir), `${JSON.stringify({ ...all, [rid]: { ...all[rid], ...change } }, null, 1)}\n`, { mode: 0o600 })
}

/** 저장한 결과. trusted = 이 컴퓨터의 앱이 적은 그대로 */
function saved(at: CheckAt): (Saved & { trusted: boolean }) | undefined {
  let text: string
  try { text = fs.readFileSync(path.join(at.repo, LEAN_RESULT), 'utf8') } catch { return undefined }
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return undefined }
  const got = Saved.safeParse(raw)
  return got.success ? { ...got.data, trusted: ledger(at.configDir)[at.rid]?.seal === sha(text) } : undefined
}

export interface CheckAt { rid: string; repo: string; configDir: string }
/** 도는 검사나 받기 (앱에 하나) */
let running: { rid: string; at: string; what: 'check' | 'library' | 'remove'; job: Job } | undefined
/** 도는 동안 저장 공간 정리가 라이브러리와 작업 폴더를 지우지 않게 */
const holdPlace = (at: CheckAt) => hold(path.join(at.configDir, 'verification'))

const staleOf = (repo: string, s: Saved, setup: CheckSetup | undefined) => { try { return !setup || s.print !== setup.print || leanHash(repo, setup.lean) !== s.code } catch { return true } }

export function checkStatus(at: CheckAt, blocked = boxBlocked()): CheckStatus {
  const read = readCheck(at.repo), mine = ledger(at.configDir)[at.rid] ?? {}, s = saved(at)
  const setup = read.config === 'ready' ? read.setup : undefined, was = mine.approved
  const approval = !setup || !was ? 'none' : was.print === setup.print ? 'ok' : 'changed'
  const changed = approval !== 'changed' || !setup || !was ? [] : [
    ...(JSON.stringify(was.command) === JSON.stringify(setup.command) ? [] : ['command']),
    ...[...new Set([...Object.keys(was.files), ...Object.keys(setup.files)])].filter((f) => was.files[f] !== setup.files[f]).sort(),
  ]
  const lib = setup && libraryOf(at.repo, setup), got = lib && libraryGot(at.configDir, lib.key)
  const library = lib && {
    packages: lib.packages, lean: lib.toolchain, mathlib: lib.mathlib,
    state: running?.rid === at.rid && running.what === 'library' ? 'getting' as const : got ? 'ready' as const : 'missing' as const,
    ...(got && { bytes: got.bytes }), ...(!got && mine.libraryError !== undefined && { error: mine.libraryError }),
  }
  return {
    config: read.config, ...(read.config === 'broken' && { error: read.error }),
    ...(setup && { command: setup.command, lean: setup.lean, files: Object.keys(setup.files), print: setup.print }),
    approval, ...(approval === 'changed' && { changed }), ...(blocked && { blocked }),
    ...(library && { library }),
    ...(mine.edit && sameRepo(at.repo, mine.edit.repo) ? { edit: { on: true, dirs: mine.edit.dirs } } : setup && { edit: { on: false, dirs: editDirs(setup) } }),
    ...(running?.rid === at.rid && running.what === 'check' && { running: { at: running.at } }), ...(mine.last && { last: mine.last }),
    ...(s && { result: { at: s.at, trusted: s.trusted, stale: staleOf(at.repo, s, setup), items: s.report.items.length, problems: s.report.problems } }),
  }
}

/** 이름표마다 Lean 결과. 봉인이 맞지 않으면 아무것도 말하지 않는다 */
export function leanByLabel(at: CheckAt): Map<string, Omit<LeanItem, 'label'> & { at: string; stale?: true }> {
  const s = saved(at)
  if (!s?.trusted) return new Map()
  const read = readCheck(at.repo), stale = staleOf(at.repo, s, read.config === 'ready' ? read.setup : undefined)
  return new Map(s.report.items.map(({ label, ...x }) => [label, { ...x, at: s.at, ...(stale && { stale: true as const }) }]))
}

/** 사용자의 허락. print = 화면이 보인 것의 지문: 그 사이에 바뀌었으면 거절한다 */
export function approveCheck(at: CheckAt, print: string, now = new Date()): void {
  const read = readCheck(at.repo)
  if (read.config !== 'ready') throw new WorkbenchError(409, t('검사 명령을 읽지 못했습니다', 'The check command could not be read'))
  if (read.setup.print !== print) throw new WorkbenchError(409, t('보는 동안 검사 명령이나 도구가 바뀌었습니다. 다시 확인하세요', 'The check command or its tools changed while you were looking. Look again'))
  note(at.configDir, at.rid, { approved: { print, at: now.toISOString(), command: read.setup.command, files: read.setup.files } })
}
export const revokeCheck = (at: CheckAt): void => note(at.configDir, at.rid, { approved: undefined })

const sameRepo = (repo: string, was: string) => { try { return fs.realpathSync(repo) === was } catch { return false } }
const editDirs = (s: CheckSetup) => [...new Set([s.lean, ...s.tools].map((d) => path.posix.normalize(d).replace(/\/$/, '')))]
/** 앱 고치기 대화가 이 프로젝트의 검증 코드를 고치게 켜고(화면이 본 지문 print) 끈다(undefined). 검사 명령의 허락과는 따로다 */
export function lendEdit(at: CheckAt, print: string | undefined, now = new Date()): void {
  if (print === undefined) { note(at.configDir, at.rid, { edit: undefined }); return }
  const read = readCheck(at.repo)
  if (read.config !== 'ready') throw new WorkbenchError(409, t('검사 명령을 읽지 못했습니다', 'The check command could not be read'))
  if (read.setup.print !== print) throw new WorkbenchError(409, t('보는 동안 검사 명령이나 도구가 바뀌었습니다. 다시 확인하세요', 'The check command or its tools changed while you were looking. Look again'))
  const dirs = editDirs(read.setup)
  // 노트와 기록이 든 폴더, 점으로 시작하는 폴더(.git · .claude처럼 다른 도구의 설정)는 빌려주지 않는다
  if (dirs.some((d) => /^workbench(\/|$)|(^|\/)\./i.test(d))) throw new WorkbenchError(409, t('도구나 Lean 폴더가 workbench 안이거나 점으로 시작해 켤 수 없습니다', 'Cannot be turned on: a tools or Lean folder is inside workbench or starts with a dot'))
  note(at.configDir, at.rid, { edit: { at: now.toISOString(), repo: fs.realpathSync(at.repo), dirs } })
}
export function lentPlaces(configDir: string, projects: { rid: string; repo: string }[]): LentPlace[] {
  const all = ledger(configDir)
  return projects.flatMap(({ rid, repo }) => { const e = all[rid]?.edit; return e && sameRepo(repo, e.repo) ? [{ rid, repo, dirs: e.dirs, files: [CHECK_CONFIG] }] : [] })
}

/** 도구가 적은 단계를 그대로 믿지 않고 공리와 가정으로 한 번 더 낮춘다. 이름표가 겹치면 어느 것도 고르지 않는다 */
export function settle(report: LeanReport): LeanReport {
  const problems = [...report.problems], count = new Map<string, number>()
  for (const i of report.items) count.set(i.label, (count.get(i.label) ?? 0) + 1)
  const items = report.items.flatMap((i): LeanItem[] => {
    if ((count.get(i.label) ?? 0) > 1) return []
    if (i.stage !== 'proved' && i.stage !== 'conditional') return [i]
    if (i.axioms.includes('sorryAx')) return [{ ...i, stage: 'statement' }]
    const outside = i.axioms.filter((x) => !STANDARD.has(x))
    if (outside.length) { problems.push(t(`${i.name}: 허용 공리 밖 ${outside.join(', ')}`, `${i.name}: outside the allowed axioms ${outside.join(', ')}`)); return [{ ...i, stage: 'conditional', assumes: [...new Set([...i.assumes, ...outside])] }] }
    return [i.assumes.length ? { ...i, stage: 'conditional' } : i]
  })
  for (const [label, n] of count) if (n > 1) problems.push(t(`이름표 ${label}이 ${n}곳에 있음`, `Label ${label} is on ${n} declarations`))
  return { ...report, items, problems }
}


/** 도구가 적은 결과. 앱은 격리 밖에서 읽으므로, 링크로 바깥 파일을 가리켜 놓은 것은 읽지 않는다 */
function readResult(out: string, said: string): string {
  if (!fs.lstatSync(out, { throwIfNoEntry: false })?.isFile()) throw new Error(tail(`${t('검사 도구가 결과를 적지 않음', 'The check tool wrote no result')}\n${said}`))
  const linked = () => new Error(t('결과가 링크라 읽지 않음', 'Not read: the result is a link'))
  let fd: number
  try { fd = fs.openSync(out, fs.constants.O_RDONLY | NO_LINKS) } catch (e) { throw e instanceof Error && 'code' in e && e.code === 'ELOOP' ? linked() : e }
  try {
    const st = fs.fstatSync(fd)
    if (!st.isFile() || st.nlink !== 1 || fs.realpathSync(out) !== out) throw linked()
    if (st.size > OUT_MAX) throw new Error(t('결과가 너무 큼', 'The result is too large'))
    return fs.readFileSync(fd, 'utf8')
  } finally { fs.closeSync(fd) }
}

/** 허락한 명령을 한 번 돌린다. 도는 동안 켜져 있는지(on)를 보고, 확장을 끄면 멈춘다 */
interface RunOptions { on?: () => boolean; box?: Box; blocked?: string | undefined; limit?: number; now?: () => Date }
/** 돌리기 전에 볼 것: 격리 · 하나만 · 허락 · 남은 공간. 허락한 설정을 돌려준다 */
function ready(at: CheckAt, o: RunOptions, free: number): CheckSetup {
  const blocked = 'blocked' in o ? o.blocked : boxBlocked()
  if (blocked) throw new WorkbenchError(409, blocked)
  if (running) throw new WorkbenchError(409, running.what === 'library' ? t('Lean 라이브러리를 받는 중입니다. 끝난 뒤에 돌립니다', 'A Lean library is being downloaded. Try again when it is done') : t('다른 검사가 도는 중입니다. 한 번에 하나만 돌립니다', 'Another check is running. Only one runs at a time'))
  const read = readCheck(at.repo)
  if (read.config !== 'ready') throw new WorkbenchError(409, read.config === 'missing' ? t('검사 명령이 없습니다', 'There is no check command') : read.error)
  if (ledger(at.configDir)[at.rid]?.approved?.print !== read.setup.print) throw new WorkbenchError(403, t('허락하지 않았거나 허락한 뒤 바뀐 검사 명령입니다. 사용자가 기계 검증 화면에서 허락해야 합니다', 'This check command is not approved, or changed since. The user has to approve it on the Machine verification screen'))
  fs.mkdirSync(path.join(at.configDir, 'verification'), { recursive: true })
  const { bavail, bsize } = fs.statfsSync(path.join(at.configDir, 'verification'))
  if (bavail * bsize < free * 1024 ** 3) throw new WorkbenchError(409, t(`남은 공간이 ${free}GB보다 적어 돌리지 않습니다`, `Not running: less than ${free} GB free`))
  return read.setup
}

/** Lean 라이브러리 받기. 사용자만 부른다 (용량을 화면에서 보고 누른다) */
export async function fetchLibrary(at: CheckAt, o: RunOptions = {}): Promise<void> {
  const setup = ready(at, o, 15), lib = libraryOf(at.repo, setup)
  if (!lib) throw new WorkbenchError(409, t('받을 라이브러리가 없습니다', 'There is no library to download'))
  const job = newJob()
  running = { rid: at.rid, at: new Date().toISOString(), what: 'library', job }
  const free = holdPlace(at)
  let error: string | undefined
  try { await getLibrary(at, lib, job, { box: o.box ?? macBox, on: o.on, limit: o.limit }) } catch (e) { error = e instanceof Error ? e.message : String(e) } finally {
    running = undefined
    free()
    note(at.configDir, at.rid, { libraryError: error })
  }
}
/** 함께 쓰는 한 벌을 지운다. 이것을 쓰는 다른 프로젝트도 다시 받아야 검사한다 */
export async function removeLibrary(at: CheckAt): Promise<void> {
  if (running) throw new WorkbenchError(409, t('검사나 받기가 도는 중에는 지우지 않습니다', 'Not removed while a check or download is running'))
  const read = readCheck(at.repo), lib = read.config === 'ready' ? libraryOf(at.repo, read.setup) : undefined
  if (!lib) return
  running = { rid: at.rid, at: new Date().toISOString(), what: 'remove', job: newJob() }
  const free = holdPlace(at)
  try { await dropLibrary(at.configDir, lib.key) } finally { running = undefined; free() }
}

export async function runCheck(at: CheckAt, o: RunOptions = {}): Promise<void> {
  const now = o.now ?? (() => new Date()), setup = ready(at, o, 5), lib = libraryOf(at.repo, setup), got = lib && libraryGot(at.configDir, lib.key)
  if (lib && !got) throw new WorkbenchError(409, t('Lean 라이브러리를 아직 받지 않았습니다. 사용자가 「검사 설정」에서 받아야 합니다', 'The Lean library is not downloaded yet. The user has to download it in Check settings'))
  const folder = path.join(at.configDir, 'verification', 'work', sha(path.resolve(at.repo)).slice(0, 16))
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const base = fs.realpathSync(folder), kept = path.join(base, 'lake')
  const started = now(), job = newJob()
  running = { rid: at.rid, at: started.toISOString(), what: 'check', job }
  const free = holdPlace(at)
  let error: string | undefined, putBack = () => {}
  try {
    // 검사마다 새 이름의 폴더에서 돌린다: 앞 검사가 남긴 프로세스의 격리는 옛 이름만 연다. 앱이 도중에 꺼져 남은 것도 치운다
    for (const old of fs.readdirSync(base)) if (old.startsWith('run-')) await fs.promises.rm(path.join(base, old), { recursive: true, force: true }).catch(() => {})
    const run = fs.mkdtempSync(path.join(base, 'run-')), tree = path.join(run, 'tree'), tmp = path.join(run, 'tmp'), home = path.join(tmp, 'home'), elan = elanHome()
    fs.mkdirSync(home, { recursive: true })
    copyForRun(at.repo, tree, setup)
    const copy = readCheck(tree)
    if (copy.config !== 'ready' || copy.setup.print !== setup.print) throw new Error(t('옮기는 동안 검사 명령이나 도구가 바뀜', 'The check command or its tools changed while being copied'))
    // 받은 한 벌은 저장소를 읽어 골랐다. 돌릴 사본이 같은 것을 말하는지 본다
    if (libraryOf(tree, setup)?.key !== lib?.key) throw new Error(t('옮기는 동안 꾸러미 목록이 바뀜', 'The package list changed while being copied'))
    const code = leanHash(tree, setup.lean), out = path.join(tmp, 'report.json'), lake = path.join(tree, setup.lean, '.lake')
    // 지어 둔 것은 사본을 다 만든 뒤에 옮겨 넣고, 끝나면 도로 뺀다: 저장소에서 온 파일이 섞일 자리가 없다
    if (fs.lstatSync(kept, { throwIfNoEntry: false })?.isDirectory()) fs.renameSync(kept, lake)
    else { fs.rmSync(kept, { force: true }); fs.mkdirSync(lake) }
    putBack = () => { if (fs.lstatSync(lake, { throwIfNoEntry: false })?.isDirectory()) fs.renameSync(lake, kept); fs.rmSync(run, { recursive: true, force: true }) }
    if (lib && got) await giveLibrary(base, lake, lib, got.packages)
    const { file, args } = (o.box ?? macBox)({ tree, writable: [lake, tmp], configDir: at.configDir, read: [elan] })
    const said = await runBoxed(job, {
      file, args: [...args, path.resolve(tree, setup.program), ...setup.command.slice(1)], cwd: tree, limit: o.limit ?? TIME_LIMIT, on: o.on,
      // 홈을 읽지 못하므로 빈 폴더를 준다: 그대로 두면 git이 사용자의 설정을 열다 멈춘다
      env: { HOME: home, ELAN_HOME: elan, GIT_CONFIG_NOSYSTEM: '1', TMPDIR: tmp, RW_CHECK_OUT: out, RW_CHECK_LEAN: setup.lean, PYTHONPYCACHEPREFIX: path.join(tmp, 'pycache'), PYTHONNOUSERSITE: '1' },
    })
    const report = LeanReport.parse(JSON.parse(readResult(out, said)))
    // 도는 동안 저장소의 코드가 바뀌었으면 결과는 사본의 것이고, 지문이 달라 「다시 확인」이 붙는다
    const text = `${JSON.stringify({ format: 1, at: now().toISOString(), print: setup.print, code, report: settle(report) } satisfies Saved, null, 1)}\n`
    const dir = path.join(fs.realpathSync(at.repo), path.dirname(LEAN_RESULT))
    fs.mkdirSync(dir, { recursive: true })
    if (fs.realpathSync(dir) !== dir) throw new Error(t('결과 폴더가 링크라 적지 않음', 'Not written: the result folder is a link'))
    writeAtomic(path.join(dir, path.basename(LEAN_RESULT)), text)
    note(at.configDir, at.rid, { seal: sha(text) })
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  } finally {
    running = undefined
    try { putBack() } catch { /* 다음 검사가 치우고 다시 짓는다 */ }
    free()
    note(at.configDir, at.rid, { last: { at: started.toISOString(), seconds: Math.round((now().getTime() - started.getTime()) / 1000), ...(error !== undefined && { error }) } })
  }
}
/** 이 프로젝트의 도는 일을 멈춘다. 없으면 아무 일도 없다. 받기를 멈추면 받은 것을 모두 버리므로 사용자만 멈춘다 */
export const stopCheck = (rid: string, agent = false): void => {
  if (running?.rid !== rid) return
  if (agent && running.what !== 'check') throw new WorkbenchError(403, t('라이브러리 받기는 사용자만 멈춥니다', 'Only the user stops a library download'))
  running.job.stop()
}
