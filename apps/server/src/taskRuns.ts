// 실행 기록 (명세 106 PR 2, 설계는 명세 102 절 4 · 5): 작업 옆 workbench/tasks/<id>.runs.jsonl에 한 줄씩 덧붙인다.
// - 덧붙이기만 한다: 있는 줄을 고치거나 지우지 않는다. 틀린 실행은 supersedes로 잇는다.
// - 줄마다 format: 1. 모르는 판의 줄 · 읽지 못한 줄은 건너뛰고 수만 센다(다른 줄은 읽는다).
// - 이 파일의 함수는 모두 동기다(await 없음): 같은 대화의 첫 보고와 첫 실행 기록이 함께 와도 작업이 하나만 생기고, 실행 id가 겹치지 않는다.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { z } from 'zod'
import { proofText } from '@rw/core'
import * as C from '@rw/core/contract/tasks'
import type { RunRecord } from '@rw/core/contract/tasks'
import { isInside, writeAtomic } from './fsutil.js'
import { gitlinksIn, stayOut } from './git.js'
import { tracked } from './writeLog.js'
import { t as tl } from './i18n.js'
import { outputsRoot, OUTPUT_YAML, parseOutput } from './outputFile.js'
import { RUN_OVERFLOW_DIR } from './taskId.js'
import { draftFormat2, taskOfChat } from './taskReport2.js'
import { readTask, stamp, taskPath, TASKS_DIR } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

type Run = z.output<typeof C.RunBody>
type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)

export const runsPath = (wb: Workbench, taskId: string) => path.join(wb.root, TASKS_DIR, `${taskId}.runs.jsonl`)
/** 환경에 적는 잠금 파일: 저장소 맨 위와, 실행이 가리킨 파일(입력 · 출력 · 명령에 적힌 경로)의 폴더에서 맨 위까지 (environment) */
const LOCK_FILES = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'uv.lock', 'poetry.lock', 'requirements.txt', 'Pipfile.lock', 'environment.yml', 'Manifest.toml', 'Cargo.lock', 'lake-manifest.json', 'lean-toolchain']

/** 파일 전체의 SHA-256. 나눠 읽는다(큰 데이터 파일을 한 번에 메모리에 올리지 않는다) */
export function fileSha(abs: string): { sha: string; bytes: number } | null {
  let fd: number
  try { if (!fs.statSync(abs).isFile()) return null; fd = fs.openSync(abs, 'r') } catch { return null }
  try {
    const hash = createHash('sha256'); const buf = Buffer.allocUnsafe(1 << 20); let bytes = 0
    for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (n <= 0) break; hash.update(buf.subarray(0, n)); bytes += n }
    return { sha: hash.digest('hex'), bytes }
  } finally { fs.closeSync(fd) }
}
const textSha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

const gitOut = (repo: string, args: string[]): string | null => {
  try { return execFileSync('git', stayOut(args), { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }) } catch { return null }
}

/**
 * 실행 기록 파일이 링크이거나 보통 파일이 아니면 읽지도 덧붙이지도 않는다. 넘친 원문을 둘 폴더가 링크를 타고 저장소 밖으로 나가도 쓰지 않는다.
 * 남이 만든 저장소의 `<id>.runs.jsonl → ~/.zshrc` 같은 링크로 저장소 밖 파일에 덧붙이지 않게 (fsutil.ts의 writeAtomic과 같은 까닭, PR #1351 검토).
 */
export function plainFile(file: string): void {
  let st: fs.Stats
  try { st = fs.lstatSync(file) } catch { return }
  if (st.isSymbolicLink() || !st.isFile()) throw new WorkbenchError(409, tl(`실행 기록 파일이 보통 파일이 아닙니다(링크 등). 쓰지 않았습니다: ${path.basename(file)}. 사용자에게 알리세요.`, `The run record file is not a regular file (a link, for example). Nothing was written: ${path.basename(file)}. Tell the user.`))
}
function insideRepo(wb: Workbench, dir: string): void {
  let at = dir
  while (!fs.existsSync(at)) at = path.dirname(at)
  const real = fs.realpathSync(at); const repo = fs.realpathSync(wb.codeRepo)
  if (!isInside(repo, real)) throw new WorkbenchError(409, tl('넘친 결과를 둘 폴더가 저장소 밖을 가리킵니다(링크). 쓰지 않았습니다. 사용자에게 알리세요.', 'The folder for overflow results points outside the repository (a link). Nothing was written. Tell the user.'))
}

/** 한 작업의 실행 기록을 읽는다. 파일이 없으면 빈 목록 */
/** lines = 실행 id → 파일의 그 줄 원문 (두 기기가 같은 id를 만들었으면 여럿). 판정 지문이 쓴다 (taskMarks.ts) */
export function readRuns(wb: Workbench, taskId: string): C.TaskRuns & { reviews: C.ReviewRecord[]; lastId: number; lines: Map<string, string[]> } {
  let text = ''
  plainFile(runsPath(wb, taskId))
  try { text = fs.readFileSync(runsPath(wb, taskId), 'utf8') } catch { /* 아직 실행 기록이 없다 */ }
  const runs: RunRecord[] = []; const reviews: C.ReviewRecord[] = []; const seen = new Set<string>(); const duplicates = new Set<string>(); const lines = new Map<string, string[]>(); let skipped = 0; let lastId = 0
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { skipped++; continue }
    if (!isRec(raw)) { skipped++; continue }
    // 번호는 모든 줄에서 센다: 읽지 못하는 줄(새 판 · 증명 검토 기록)의 id와도 겹치지 않게
    const n = Number(/^R(\d+)$/.exec(String(raw.id))?.[1] ?? 0)
    if (n > lastId) lastId = n
    if (raw.format !== 1) { skipped++; continue }
    // 같은 파일에 덧붙는 증명 검토(kind: review, 명세 110)는 실행이 아니다
    if (raw.kind === 'review') { const v = C.ReviewRecord.safeParse(raw); if (v.success) reviews.push(v.data); else skipped++; continue }
    // 실행의 kind는 calc · formal · build이고 없으면 calc다. 모르는 kind(뒤 판이 더한 줄)도 실행으로 세지 않는다
    if (raw.kind !== undefined && !C.RUN_KINDS.some((k) => k === raw.kind)) continue
    const parsed = C.RunRecord.safeParse(raw)
    if (!parsed.success) { skipped++; continue }
    if (seen.has(parsed.data.id)) duplicates.add(parsed.data.id)
    seen.add(parsed.data.id)
    runs.push(parsed.data)
    lines.set(parsed.data.id, [...(lines.get(parsed.data.id) ?? []), line])
  }
  return { runs, duplicates: [...duplicates], skipped, reviews, lastId, lines }
}

/** 실행 기록의 out이 가리키는 작업물 id와 경로. 작업물 목록이 읽을 때마다 모든 작업에서 부르므로 out이 있는 줄만 읽는다. 읽지 못하는 줄은 건너뛴다 */
export function runOuts(wb: Workbench, taskId: string): string[] {
  let text: string
  try { plainFile(runsPath(wb, taskId)); text = fs.readFileSync(runsPath(wb, taskId), 'utf8') } catch { return [] }
  return text.split(/\r?\n/).flatMap((line) => {
    if (!line.includes('"out"')) return []
    let raw: unknown
    try { raw = JSON.parse(line) } catch { return [] }
    if (!isRec(raw) || !Array.isArray(raw.out)) return []
    return raw.out.flatMap((o: unknown) => (isRec(o) ? [o.output, o.path].filter((x) => typeof x === 'string') : []))
  })
}

/** 같은 요청인가를 가리는 글: 에이전트가 넘긴 칸만 (서버가 채운 시각 · 커밋 · sha는 빼고) */
const fingerprint = (b: Run) => JSON.stringify([b.cmd, b.result, b.out ?? [], b.checks ?? null, b.in ?? [], b.ext ?? [], b.compare ?? null, b.supersedes ?? null, b.lean ?? null, ...(b.kind && b.kind !== 'calc' ? [b.kind] : []), ...(b.finding ? [b.finding] : [])])

/** 저장소 안의 경로로 고른다. 저장소 밖 · 절대 경로는 거절한다 */
function repoRel(wb: Workbench, raw: string, what: string): string {
  const abs = path.resolve(wb.codeRepo, raw)
  if (path.isAbsolute(raw) || !isInside(wb.codeRepo, abs) || abs === wb.codeRepo) throw new WorkbenchError(400, tl(`${what}: 저장소 기준 경로만 받습니다 (${raw})`, `${what}: only paths relative to the repository are accepted (${raw})`))
  return path.relative(wb.codeRepo, abs).split(path.sep).join('/')
}

/** out의 한 칸: 작업물 id면 지금 판 번호와 sha, 아니면 파일의 sha와 크기. 없으면 missing */
function outEntry(wb: Workbench, raw: string): NonNullable<RunRecord['out']>[number] {
  if (/^[^/\\]+$/.test(raw) && fs.existsSync(path.join(outputsRoot(wb), raw, OUTPUT_YAML))) {
    let last: { n: number; sha?: string; size: number } | undefined
    try { last = parseOutput(fs.readFileSync(path.join(outputsRoot(wb), raw, OUTPUT_YAML), 'utf8'))?.versions.at(-1) } catch { /* 아래에서 missing */ }
    return last ? { output: raw, version: last.n, ...(last.sha ? { sha: last.sha } : {}), bytes: last.size } : { output: raw, missing: true }
  }
  const rel = repoRel(wb, raw, 'out')
  const h = fileSha(path.join(wb.codeRepo, rel))
  return h ? { path: rel, sha: h.sha, bytes: h.bytes } : { path: rel, missing: true }
}

/** in의 한 칸: 경로#sha. sha는 서버가 붙인다 (에이전트가 붙여 보냈으면 그대로 둔다) */
function inEntry(wb: Workbench, raw: string): string {
  if (raw.includes('#')) return raw
  const rel = repoRel(wb, raw, 'in')
  const h = fileSha(path.join(wb.codeRepo, rel))
  return h ? `${rel}#${h.sha}` : rel
}

/**
 * The folders to look for lock files in: the top first, then every folder from a touched path up to the top.
 * touched = repository paths the run named (inputs, outputs, words of the command). A project that keeps its lock file in a subfolder had none recorded.
 * A path that is missing, or that leaves the repository (by `..` or through a link), is skipped.
 */
function lockFolders(dir: string, touched: string[]): string[] {
  const rels = new Set<string>([''])
  let top: string
  try { top = fs.realpathSync.native(dir) } catch { return [''] }
  for (const raw of touched) {
    let real: string, folder: boolean
    try { real = fs.realpathSync.native(path.resolve(dir, raw)); folder = fs.statSync(real).isDirectory() } catch { continue }
    const rel = path.relative(top, folder ? real : path.dirname(real))
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    for (let at = rel; at && at !== '.'; at = path.dirname(at)) rels.add(at.split(path.sep).join('/'))
  }
  return [...rels]
}
/** The words of a command that may be repository paths: quotes off, options out. Most are not paths, and lockFolders skips what does not exist */
const cmdWords = (cmd: string): string[] => cmd.split(/\s+/).slice(0, 64).map((w) => w.replace(/^['"]|['"]$/g, '')).filter((w) => w && !w.startsWith('-'))

function environment(dir: string, touched: string[] = []): RunRecord['env'] {
  const locks = lockFolders(dir, touched).flatMap((d) => LOCK_FILES.flatMap((f) => { const rel = d ? `${d}/${f}` : f, h = fileSha(path.join(dir, rel)); return h ? [`${rel}#${h.sha}`] : [] }))
  return { host: `${process.platform} ${process.arch}`, locks }
}

/** 넘친 원문을 data-space/에 둔다 (같은 실행을 다시 받으면 같은 글이라 덮어도 같다) */
function overflow(wb: Workbench, taskId: string, runId: string, name: string, text: string): { path: string; sha: string; bytes: number } {
  const rel = `${RUN_OVERFLOW_DIR}/${taskId}/${runId}-${name}.txt`
  const abs = path.join(wb.codeRepo, rel)
  insideRepo(wb, path.dirname(abs))
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  writeAtomic(abs, text)
  return { path: rel, sha: textSha(text), bytes: Buffer.byteLength(text) }
}

/**
 * 실행 기록 하나를 덧붙인다. by = 부른 에이전트 이름.
 * copy = 독립 검산이 다시 돌린 커밋과 그 사본(명세 110): 프로젝트 폴더의 지금 커밋이 아니라 그 커밋을 적는다.
 * taskId가 있으면 그 작업에(만들지 않는다, 닫은 작업도 받는다), 없으면 지금 대화(chat)의 작업에 적고 없으면 그때 만든다.
 */
export function recordRun(wb: Workbench, body: Run, by: string | undefined, now = new Date(), model?: string, copy?: { commit: string; dir: string }): C.RunReply {
  if (body.checks && !body.taskId) throw new WorkbenchError(400, tl('checks가 있는 실행(검산)은 taskId가 필요합니다: 검산한 실행을 어느 작업에 적을지 밝히세요.', 'A run with checks (a re-run) needs taskId: say which task the checking run is recorded on.'))
  if (!body.taskId && !body.chat) throw new WorkbenchError(400, tl('taskId가 필요합니다. 앱 밖 에이전트는 task_report로 작업을 먼저 만들고 그 taskId를 넘기세요.', 'taskId is required. An agent outside the app creates the task with task_report first and passes its taskId.'))
  if (body.finding && body.kind && body.kind !== 'calc') throw new WorkbenchError(400, tl('finding은 계산(kind calc)에만 적습니다. 형식 검증의 출력은 lean에 적으세요.', 'finding is only for a calculation (kind calc). Put the output of a formal check in lean.'))
  const existing = body.taskId ? readTask(wb, body.taskId) : taskOfChat(wb, body.chat ?? '')
  if (existing?.readOnly) throw new WorkbenchError(422, tl('읽기 전용 작업입니다. 실행 기록을 덧붙이지 않습니다.', 'This task is read-only. No run record is appended.'))
  if (existing && existing.format !== 2) throw new WorkbenchError(409, tl('옛 형식 작업에는 실행 기록을 적지 않습니다.', 'Run records are not kept on old-format tasks.'))
  const draft = existing ? undefined : draftFormat2(wb, { title: body.title, slug: body.slug, agent: by, chat: body.chat }, now)
  const taskId = existing?.id ?? draft!.id
  const had = existing ? readRuns(wb, taskId) : { runs: [], duplicates: [], skipped: 0, reviews: [], lastId: 0, lines: new Map<string, string[]>() }

  // 멱등: 같은 키 같은 내용이면 앞의 id, 내용이 다르면 거절 (AIP-155)
  const same = had.runs.find((r) => r.requestId === body.requestId)
  if (same) {
    if (same.fingerprint !== textSha(fingerprint(body))) throw new WorkbenchError(409, tl(`requestId ${body.requestId}는 이미 다른 내용의 실행(${same.id})에 썼습니다. 새 실행이면 새 requestId를, 정정이면 supersedes를 쓰세요.`, `requestId ${body.requestId} was already used for a run with different content (${same.id}). Use a new requestId for a new run, or supersedes for a correction.`))
    return { taskId, runId: same.id, existing: true }
  }
  if (body.supersedes && !had.runs.some((r) => r.id === body.supersedes)) throw new WorkbenchError(400, tl(`supersedes: 이 작업에 없는 실행 ${body.supersedes}`, `supersedes: no run ${body.supersedes} on this task`))
  if (body.checks) {
    // 검산 대상은 같은 프로젝트의 작업과 그 실행이어야 한다 (readTask가 없는 작업을 404로 거절한다)
    readTask(wb, body.checks.taskId)
    if (!readRuns(wb, body.checks.taskId).runs.some((r) => r.id === body.checks!.runId)) throw new WorkbenchError(400, tl(`checks: ${body.checks.taskId}에 없는 실행 ${body.checks.runId}`, `checks: no run ${body.checks.runId} on ${body.checks.taskId}`))
  }

  const runId = `R${had.lastId + 1}`
  const out = body.out?.map((o) => outEntry(wb, o))
  const inputs = body.in?.map((i) => inEntry(wb, i))
  const big = [...body.result].length > C.RUN_RESULT_MAX
  const bigLean = body.lean !== undefined && Buffer.byteLength(body.lean) > C.RUN_LEAN_MAX
  const commit = copy?.commit ?? gitOut(wb.codeRepo, ['rev-parse', 'HEAD'])?.trim()
  // 커밋 안 한 코드로 돌렸는가: 워크벤치 폴더(작업 · 기록 파일)는 빼고 본다. 앱이 쓰는 파일만으로 늘 dirty가 되지 않게
  const status = copy ? '' : commit ? gitOut(wb.codeRepo, ['status', '--porcelain', '--', '.', `:(exclude)${path.basename(wb.root)}`, ':(exclude)workbench']) : null
  // 하위 저장소 안의 고침은 보지 않는다 (git.ts stayOut). 받아 둔 것이 있거나 목록을 읽지 못하면 깨끗하다고 적지 않고 비워 둔다
  const listed = !copy && status?.trim() === '' ? gitOut(wb.codeRepo, ['ls-files', '-s', '-z']) : ''
  const inner = listed === null || gitlinksIn(listed).some((p) => fs.existsSync(path.join(wb.codeRepo, p, '.git')))
  const record = {
    format: 1, id: runId, at: stamp(now), agent: by?.trim() || 'agent', ...(body.chat ? { chat: body.chat } : {}), requestId: body.requestId,
    // kind는 보낸 때만 적는다(없으면 calc로 읽는다). model은 앱이 아는 때만: 에이전트가 보낸 값은 계약이 받지 않는다
    ...(body.kind ? { kind: body.kind } : {}), ...(model?.trim() ? { model: model.trim() } : {}),
    cmd: body.cmd,
    ...(big ? { resultFile: overflow(wb, taskId, runId, 'result', body.result) } : { result: body.result }),
    ...(out?.length ? { out } : {}), ...(inputs?.length ? { in: inputs } : {}), ...(body.ext?.length ? { ext: body.ext } : {}),
    ...(body.checks ? { checks: body.checks } : {}), ...(body.compare !== undefined ? { compare: body.compare } : {}), ...(body.supersedes ? { supersedes: body.supersedes } : {}),
    ...(body.lean === undefined ? {} : bigLean ? { leanFile: overflow(wb, taskId, runId, 'lean', body.lean) } : { lean: body.lean }),
    ...(body.finding ? { finding: body.finding } : {}),
    ...(commit ? { commit } : {}), ...(status !== null && !inner ? { dirty: status.trim() !== '' } : {}),
    env: environment(copy?.dir ?? wb.codeRepo, [...(inputs ?? []).map((i) => i.split('#')[0]!), ...(out ?? []).flatMap((o) => ('path' in o && typeof o.path === 'string' ? [o.path] : [])), ...cmdWords(body.cmd)]),
  }
  // 쓰기 전에 읽는 쪽 계약으로 한 번 본다: 읽지 못할 줄을 덧붙이지 않는다
  C.RunRecord.parse(record)
  if (draft) writeAtomic(taskPath(wb, taskId), draft.content)
  appendLine(wb, taskId, { ...record, fingerprint: textSha(fingerprint(body)) })
  return { taskId, runId }
}

/** 기록 파일의 끝에 한 줄을 덧붙인다 */
const appendLine = (wb: Workbench, taskId: string, record: object): void => appendJsonl(runsPath(wb, taskId), record)
/** 덧붙이기만 하는 JSON 줄 파일(실행 기록 · 시도 기록)에 한 줄. 끝에 줄바꿈이 없으면 먼저 넣는다 */
export function appendJsonl(file: string, record: object): void {
  plainFile(file)
  let prefix = ''
  try { const old = fs.readFileSync(file, 'utf8'); if (old && !old.endsWith('\n')) prefix = '\n' } catch { /* 새 파일 */ }
  tracked(file, () => fs.appendFileSync(file, `${prefix}${JSON.stringify(record)}\n`))
}

/** 증명 검토 하나를 덧붙인다 (명세 110). 무엇을 검토했는지(o)는 앱이 대화를 열 때 적은 것이다 */
export function recordReview(wb: Workbench, o: { task: string; claim: string; part?: string | undefined; seen: C.ReviewSeen }, body: z.output<typeof C.ReviewBody>, by: { agent: string; model?: string | undefined }, now = new Date()): C.RunReply {
  const had = readRuns(wb, o.task)
  const same = had.reviews.find((r) => r.requestId === body.requestId && r.chat === body.chat)
  if (same) {
    if (same.result !== body.result || same.note !== body.note) throw new WorkbenchError(409, tl(`requestId ${body.requestId}는 이미 다른 내용의 검토(${same.id})에 썼습니다.`, `requestId ${body.requestId} was already used for a review with different content (${same.id}). To correct it, send a new requestId with supersedes.`))
    return { taskId: o.task, runId: same.id, existing: true }
  }
  if (body.supersedes !== undefined && !had.reviews.some((r) => r.id === body.supersedes && r.chat === body.chat)) throw new WorkbenchError(403, tl('자기가 적은 검토만 정정합니다.', 'A review can correct only one this conversation recorded.'))
  const id = `R${had.lastId + 1}`
  appendLine(wb, o.task, C.ReviewRecord.parse({
    format: 1, id, kind: 'review', at: stamp(now), agent: by.agent, ...(by.model?.trim() ? { model: by.model.trim() } : {}), chat: body.chat, requestId: body.requestId,
    claim: o.claim, ...(o.part === undefined ? {} : { part: o.part }), seen: o.seen, result: body.result, note: body.note, ...(body.supersedes ? { supersedes: body.supersedes } : {}),
  }))
  return { taskId: o.task, runId: id }
}

/** 검토한 글의 해시 */
export const reviewSeen = (claim: Pick<C.Claim, 'statement' | 'condition'>, proof: string): C.ReviewSeen => ({ statement: textSha(claim.statement), condition: textSha(claim.condition ?? ''), proof: textSha(proof) })
/** 검토한 뒤 주장 · 조건 · 증명이 바뀌었는가. process가 null이면 3절을 읽지 못한 것이다: 증명은 견주지 않는다(반론을 말없이 빼지 않게) */
export function reviewOld(r: C.ReviewRecord, claim: Pick<C.Claim, 'statement' | 'condition'> | undefined, process: string | null): boolean {
  if (!claim) return true
  const proof = process === null ? null : proofText(process, r.part)
  if (process !== null && proof === null) return true
  const now = reviewSeen(claim, proof ?? '')
  return now.statement !== r.seen.statement || now.condition !== r.seen.condition || (proof !== null && now.proof !== r.seen.proof)
}
