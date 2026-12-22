/**
 * 검사 명령의 허락 · 실행 · 결과 (명세 123 차례 3).
 * - 허락과 봉인은 이 컴퓨터의 앱 설정 폴더(<설정>/verification/checks.json)에 둔다. 연구 대화는 격리가 그 폴더를 막아 허락을 스스로 적지 못한다.
 * - 결과는 연구 저장소의 workbench/verification/lean.json(git)에 두고, 그 글의 해시를 봉인으로 적는다. 누가 그 파일을 고치면 해시가 달라 「증명됨」이 사라진다.
 * - 저장소에서 바로 돌리지 않는다. 설정 · 도구 · Lean 코드를 설정 폴더의 사본(<설정>/verification/work/<프로젝트>/run-…)으로 옮기고, 그 사본의 지문이 허락과 같은 때만 사본을 돌린다.
 *   빌드 결과도 거기에 있어, 에이전트는 도는 것을 바꾸거나 지어 둔 결과를 심지 못한다.
 * - 막지 못하는 것: 검사하는 동안 도는 Lean 코드 자체가 속이는 것(결과 파일을 먼저 쓰고 끝내기, 다른 묶음의 프로세스를 남기기). 그 코드는 보고 도구와 같은 격리 안에서 돈다.
 * - 한 번에 하나만 돌린다. 셸을 거치지 않고, 격리(checkBox.ts) 안에서 새 프로세스 묶음으로 띄워 끝나면 묶음을 모두 멈춘다.
 */
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import { LeanReport, type CheckStatus, type LeanItem } from '@rw/core/contract/verification'
import { writeAtomic } from '../../fsutil.js'
import { t } from '../../i18n.js'
import { WorkbenchError } from '../../workbench.js'
import { boxBlocked, macBox, type Box } from './checkBox.js'
import { commandPath, copyForRun, leanHash, readCheck, type CheckSetup } from './checkConfig.js'

export const LEAN_RESULT = 'workbench/verification/lean.json'
const STANDARD = new Set(['propext', 'Classical.choice', 'Quot.sound'])
const TIME_LIMIT = 60 * 60_000, OUT_MAX = 8 * 1024 * 1024, FREE_MIN = 5 * 1024 ** 3, TAIL = 4000

const Saved = z.object({ format: z.literal(1), at: z.string(), print: z.string(), code: z.string(), report: LeanReport })
type Saved = z.infer<typeof Saved>
const Ledger = z.record(z.string(), z.object({
  approved: z.object({ print: z.string(), at: z.string(), command: z.array(z.string()), files: z.record(z.string(), z.string()) }).optional(),
  seal: z.string().optional(),
  last: z.object({ at: z.string(), seconds: z.number(), error: z.string().optional() }).optional(),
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
/** 도는 검사 (앱에 하나) */
let running: { rid: string; at: string; stop(): void } | undefined

const staleOf = (repo: string, s: Saved, setup: CheckSetup | undefined) => { try { return !setup || s.print !== setup.print || leanHash(repo, setup.lean) !== s.code } catch { return true } }

export function checkStatus(at: CheckAt, blocked = boxBlocked()): CheckStatus {
  const read = readCheck(at.repo), mine = ledger(at.configDir)[at.rid] ?? {}, s = saved(at)
  const setup = read.config === 'ready' ? read.setup : undefined, was = mine.approved
  const approval = !setup || !was ? 'none' : was.print === setup.print ? 'ok' : 'changed'
  const changed = approval !== 'changed' || !setup || !was ? [] : [
    ...(JSON.stringify(was.command) === JSON.stringify(setup.command) ? [] : ['command']),
    ...[...new Set([...Object.keys(was.files), ...Object.keys(setup.files)])].filter((f) => was.files[f] !== setup.files[f]).sort(),
  ]
  return {
    config: read.config, ...(read.config === 'broken' && { error: read.error }),
    ...(setup && { command: setup.command, lean: setup.lean, files: Object.keys(setup.files), print: setup.print }),
    approval, ...(approval === 'changed' && { changed }), ...(blocked && { blocked }),
    ...(running?.rid === at.rid && { running: { at: running.at } }), ...(mine.last && { last: mine.last }),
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

const tail = (s: string) => (s.length > TAIL ? `…${s.slice(-TAIL)}` : s).trim()

/** 허락한 명령을 한 번 돌린다. 도는 동안 켜져 있는지(on)를 보고, 확장을 끄면 멈춘다 */
export async function runCheck(at: CheckAt, o: { on?: () => boolean; box?: Box; blocked?: string | undefined; limit?: number; now?: () => Date } = {}): Promise<void> {
  const now = o.now ?? (() => new Date()), blocked = 'blocked' in o ? o.blocked : boxBlocked()
  if (blocked) throw new WorkbenchError(409, blocked)
  if (running) throw new WorkbenchError(409, t('다른 검사가 도는 중입니다. 한 번에 하나만 돌립니다', 'Another check is running. Only one runs at a time'))
  const read = readCheck(at.repo)
  if (read.config !== 'ready') throw new WorkbenchError(409, read.config === 'missing' ? t('검사 명령이 없습니다', 'There is no check command') : read.error)
  const { setup } = read
  if (ledger(at.configDir)[at.rid]?.approved?.print !== setup.print) throw new WorkbenchError(403, t('허락하지 않았거나 허락한 뒤 바뀐 검사 명령입니다. 사용자가 기계 검증 화면에서 허락해야 합니다', 'This check command is not approved, or changed since. The user has to approve it on the Machine verification screen'))
  const folder = path.join(at.configDir, 'verification', 'work', sha(path.resolve(at.repo)).slice(0, 16))
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const { bavail, bsize } = fs.statfsSync(folder)
  if (bavail * bsize < FREE_MIN) throw new WorkbenchError(409, t('남은 공간이 5GB보다 적어 돌리지 않습니다', 'Not running: less than 5 GB free'))
  const base = fs.realpathSync(folder), kept = path.join(base, 'lake')
  let stopped: string | undefined, kill = () => {}
  const started = now(), mine = { rid: at.rid, at: started.toISOString(), stop: () => { stopped ??= t('멈춤', 'Stopped'); kill() } }
  running = mine
  let error: string | undefined, putBack = () => {}
  try {
    // 검사마다 새 이름의 폴더에서 돌린다: 앞 검사가 남긴 프로세스의 격리는 옛 이름만 연다. 앱이 도중에 꺼져 남은 것도 치운다
    for (const old of fs.readdirSync(base)) if (old.startsWith('run-')) fs.rmSync(path.join(base, old), { recursive: true, force: true })
    const run = fs.mkdtempSync(path.join(base, 'run-')), tree = path.join(run, 'tree'), tmp = path.join(run, 'tmp')
    fs.mkdirSync(tmp)
    copyForRun(at.repo, tree, setup)
    const copy = readCheck(tree)
    if (copy.config !== 'ready' || copy.setup.print !== setup.print) throw new Error(t('옮기는 동안 검사 명령이나 도구가 바뀜', 'The check command or its tools changed while being copied'))
    const code = leanHash(tree, setup.lean), out = path.join(tmp, 'report.json'), lake = path.join(tree, setup.lean, '.lake')
    // 지어 둔 것은 사본을 다 만든 뒤에 옮겨 넣고, 끝나면 도로 뺀다: 저장소에서 온 파일이 섞일 자리가 없다
    if (fs.lstatSync(kept, { throwIfNoEntry: false })?.isDirectory()) fs.renameSync(kept, lake)
    else { fs.rmSync(kept, { force: true }); fs.mkdirSync(lake) }
    putBack = () => { if (fs.lstatSync(lake, { throwIfNoEntry: false })?.isDirectory()) fs.renameSync(lake, kept); fs.rmSync(run, { recursive: true, force: true }) }
    const { file, args } = (o.box ?? macBox)({ tree, writable: [lake, tmp], configDir: at.configDir })
    const child = spawn(file, [...args, path.resolve(tree, setup.program), ...setup.command.slice(1)], {
      cwd: tree, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      // 앱의 환경(열쇠)을 넘기지 않는다
      env: { PATH: commandPath().join(path.delimiter), HOME: os.homedir(), TMPDIR: tmp, LANG: 'en_US.UTF-8', RW_CHECK_OUT: out, RW_CHECK_LEAN: setup.lean, PYTHONPYCACHEPREFIX: path.join(tmp, 'pycache'), PYTHONNOUSERSITE: '1' },
    })
    kill = () => { if (child.pid) try { process.kill(-child.pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }
    const onExit = () => kill()
    process.once('exit', onExit)
    const limit = setTimeout(() => { stopped ??= t('시간 한도를 넘어 멈춤', 'Stopped at the time limit'); kill() }, o.limit ?? TIME_LIMIT)
    const watch = setInterval(() => { if (o.on && !o.on()) mine.stop() }, 1000)
    let said = ''
    const hear = (b: Buffer) => { said = (said + b.toString('utf8')).slice(-TAIL * 2) }
    child.stdout.on('data', hear); child.stderr.on('data', hear)
    const exit = await new Promise<string>((done) => { child.on('error', (e) => done(e.message)); child.on('exit', (c, sig) => done(c === 0 ? '' : sig ?? `exit ${c}`)) })
    clearTimeout(limit); clearInterval(watch); process.off('exit', onExit); kill()
    if (stopped) throw new Error(stopped)
    if (exit) throw new Error(tail(`${exit}\n${said}`))
    const st = fs.lstatSync(out, { throwIfNoEntry: false })
    if (!st?.isFile()) throw new Error(tail(`${t('검사 도구가 결과를 적지 않음', 'The check tool wrote no result')}\n${said}`))
    if (st.size > OUT_MAX) throw new Error(t('결과가 너무 큼', 'The result is too large'))
    const report = LeanReport.parse(JSON.parse(fs.readFileSync(out, 'utf8')))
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
    note(at.configDir, at.rid, { last: { at: started.toISOString(), seconds: Math.round((now().getTime() - started.getTime()) / 1000), ...(error !== undefined && { error }) } })
  }
}
/** 이 프로젝트의 도는 검사를 멈춘다. 없으면 아무 일도 없다 */
export const stopCheck = (rid: string): void => { if (running?.rid === rid) running.stop() }
