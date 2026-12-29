// 작업물 (12/2 사용자 결정 「작업물 · Outputs」): 노트와 원고를 뺀, 여기서 만든 파일(계산 결과 · 데이터 · 그림 · 보고서 · 시안).
// 폴더 하나 = 작업물 하나: workbench/outputs/<YYYY-MM-DD>-<이름>/ 안에 output.yaml, 지금 판의 파일, .versions/<n>/<파일>(판 사본).
// 형식은 docs/repo-format.md §17. 앱은 작업물을 저절로 지우지 않는다: 삭제는 사용자가 확인 창에서 누를 때만(deleteOutput)
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { archiveLock, deleteLock, isUsed, localDate, stamp } from '@rw/core'
import { OUTPUT_KINDS, OUTPUT_TEXT_EDIT, type OutputAddBody, type OutputTextBody, type OutputInbox, type OutputGroup, type OutputKind, type OutputList, type OutputPatchBody, type OutputPreview, type OutputRow, type OutputStored, type OutputUse } from '@rw/core/contract/outputs'
import { cloneFile, hashOf, isInside, writeAtomic } from './fsutil.js'
import { tracked } from './writeLog.js'
import { startSlides } from './slideStart.js'
import { outputUses, type OutputLibrary } from './outputUses.js'
import { t } from './i18n.js'
import type { Registry } from './registry.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

export const OUTPUTS_DIR = 'outputs'
export const OUTPUT_YAML = 'output.yaml'
/** 판 사본 폴더 (점으로 시작해 파일 감시 · 폴더 목록에 걸리지 않는다) */
export const VERSIONS_DIR = '.versions'
export const OUTPUT_FORMAT = 1
/** 이보다 큰 파일은 git에 올리지 않고(폴더의 .gitignore 한 줄), 지금 판의 사본을 두지 않으며, 사용자 고침을 판으로 받지 않는다 */
export const BIG = 10 * 1024 * 1024
/** 「정리해도 될 것」: 보관한 지 이 날수가 넘고 근거로 쓰이지 않는 것 (알림만) */
export const TIDY_DAYS = 30
/** 사용자의 판 */
export const ME = 'me'

const ID_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,60}$/
/** 파일 이름: 경로 구분자 · 제어 글자 · 앞의 점이 없고 120자까지. 폴더의 자기 파일 이름은 쓰지 못한다 */
const NAME_RE = /^(?![.\s])[^/\\\u0000-\u001f:*?"<>|]{1,120}$/
const RESERVED = new Set([OUTPUT_YAML, '.gitignore', VERSIONS_DIR])
const isName = (n: string) => NAME_RE.test(n) && !RESERVED.has(n) && !n.endsWith(' ') && !n.endsWith('.')

const KIND_BY_EXT: Record<string, OutputKind> = {
  ...Object.fromEntries(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'tikz', 'eps'].map((e) => [e, 'figure' as const])),
  ...Object.fromEntries(['csv', 'tsv', 'json', 'jsonl', 'parquet', 'h5', 'hdf5', 'npz', 'npy', 'feather', 'arrow', 'xlsx', 'xls', 'nc', 'sqlite', 'db', 'pkl'].map((e) => [e, 'data' as const])),
  ...Object.fromEntries(['md', 'txt', 'tex', 'pdf', 'docx'].map((e) => [e, 'report' as const])),
  html: 'mockup', htm: 'mockup',
}
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'])
const TEXT = new Set(['md', 'txt', 'tex', 'json'])
const TABLE = new Set(['csv', 'tsv'])
const extOf = (name: string) => path.extname(name).slice(1).toLowerCase()
export const kindOfName = (name: string): OutputKind => KIND_BY_EXT[extOf(name)] ?? 'other'
/** 갈래: 데이터 확장자면 데이터, 나머지는 파일 (12/9) */
export const groupOfExt = (ext: string): OutputGroup => (KIND_BY_EXT[ext] === 'data' ? 'data' : 'file')

/** output.yaml의 판 한 줄 */
export interface RawVersion { n: number; at: string; by: string; title?: string; agent?: string; note?: string; size: number; sha?: string }
/** output.yaml (모르는 칸은 extra로 남겨 쓸 때 그대로 둔다) */
export interface RawOutput {
  name: string; description?: string; kind?: OutputKind; chat?: string; state: OutputStored; archived?: string; created: string
  /** 아직 보지 않은 새 판이 올 때 이 작업물을 쓰던 노트의 본문 파일 (명세 114 「새 판 알림」) */
  changed?: string[]
  versions: RawVersion[]; extra: Record<string, unknown>
}
const KNOWN = new Set(['format', 'name', 'description', 'kind', 'chat', 'state', 'archived', 'changed', 'created', 'versions'])

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined)

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

export function parseOutput(text: string): RawOutput | null {
  let o: unknown
  try { o = YAML.parse(text) } catch { return null }
  if (!isRecord(o)) return null
  const name = str(o.name)
  if (!name) return null
  const state = (['waiting', 'checked', 'archived'] as const).find((s) => s === o.state) ?? 'waiting'
  const kind = OUTPUT_KINDS.find((k) => k === o.kind)
  const versions: RawVersion[] = []
  if (Array.isArray(o.versions)) for (const v of o.versions) {
    if (!isRecord(v)) continue
    const r = v
    const n = Number(r.n), size = Number(r.size)
    if (!Number.isInteger(n) || n < 1) continue
    versions.push({ n, at: str(r.at) ?? '', by: str(r.by) ?? ME, size: Number.isFinite(size) ? size : 0,
      ...(str(r.title) && { title: str(r.title) }), ...(str(r.agent) && { agent: str(r.agent) }), ...(str(r.note) && { note: str(r.note) }), ...(str(r.sha) && { sha: str(r.sha) }) })
  }
  versions.sort((a, b) => a.n - b.n)
  const changed = Array.isArray(o.changed) ? o.changed.filter((x): x is string => typeof x === 'string') : []
  const extra = Object.fromEntries(Object.entries(o).filter(([k]) => !KNOWN.has(k)))
  return { name, state, created: str(o.created) ?? versions[0]?.at ?? '', versions, extra,
    ...(str(o.description) && { description: str(o.description) }), ...(kind && { kind }), ...(str(o.chat) && { chat: str(o.chat) }), ...(str(o.archived) && { archived: str(o.archived) }), ...(changed.length && { changed }) }
}

export function dumpOutput(o: RawOutput): string {
  const value = {
    format: OUTPUT_FORMAT, name: o.name, ...(o.description && { description: o.description }), ...(o.kind && { kind: o.kind }), ...(o.chat && { chat: o.chat }),
    state: o.state, ...(o.archived && { archived: o.archived }), ...(o.changed?.length && { changed: o.changed }), created: o.created,
    versions: o.versions.map((v) => ({ n: v.n, at: v.at, by: v.by, ...(v.title && { title: v.title }), ...(v.agent && { agent: v.agent }), ...(v.note && { note: v.note }), size: v.size, ...(v.sha && { sha: v.sha }) })),
    ...o.extra,
  }
  return YAML.stringify(value, { lineWidth: 0 })
}

export const outputsRoot = (wb: Workbench) => path.join(wb.root, OUTPUTS_DIR)

/** 작업물 폴더 (있고, 링크가 아닌 진짜 폴더일 때만) */
function folderOf(wb: Workbench, id: string): string {
  if (!ID_RE.test(id)) throw new WorkbenchError(400, t(`작업물 이름이 아님: ${id}`, `Not an output id: ${id}`))
  const dir = path.join(outputsRoot(wb), id)
  let st: fs.Stats
  try { st = fs.lstatSync(dir) } catch { throw new WorkbenchError(404, t(`작업물이 없음: ${id}`, `No such output: ${id}`)) }
  if (!st.isDirectory() || st.isSymbolicLink()) throw new WorkbenchError(404, t(`작업물이 없음: ${id}`, `No such output: ${id}`))
  return dir
}

function load(dir: string): { raw: RawOutput; text: string } {
  let text: string
  try { text = fs.readFileSync(path.join(dir, OUTPUT_YAML), 'utf8') } catch { throw new WorkbenchError(404, t('output.yaml이 없습니다', 'output.yaml is missing')) }
  const raw = parseOutput(text)
  if (!raw) throw new WorkbenchError(400, t('output.yaml을 읽지 못했습니다', 'Could not read output.yaml'))
  return { raw, text }
}

function save(dir: string, raw: RawOutput): string {
  const text = dumpOutput(raw)
  writeAtomic(path.join(dir, OUTPUT_YAML), text)
  return text
}

const size = (file: string): number | null => { try { const s = fs.statSync(file); return s.isFile() ? s.size : null } catch { return null } }
const versionFile = (dir: string, n: number, name: string) => path.join(dir, VERSIONS_DIR, String(n), name)

/** 내용 sha256 앞 12자 (같은 파일을 목록마다 다시 읽지 않게 크기 · 시각으로 기억) */
const shaCache = new Map<string, { mtime: number; size: number; sha: string }>()
function shaOf(file: string): string | null {
  let st: fs.Stats
  try { st = fs.statSync(file) } catch { return null }
  if (!st.isFile() || st.size > BIG) return null
  const hit = shaCache.get(file)
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.sha
  const sha = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12)
  shaCache.set(file, { mtime: st.mtimeMs, size: st.size, sha })
  return sha
}

/** 폴더의 .gitignore에 그 이름 한 줄 (10MB가 넘는 파일, 모든 판 사본에도 걸린다) */
function ignoreBig(dir: string, name: string) {
  const file = path.join(dir, '.gitignore')
  const line = name.replace(/[\\*?[\]!#]/g, (c) => `\\${c}`).replace(/^\s|\s$/g, (c) => `\\${c}`)
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  if (now.split('\n').includes(line)) return
  writeAtomic(file, `${now}${now && !now.endsWith('\n') ? '\n' : ''}${line}\n`)
}
const ignored = (dir: string) => fs.existsSync(path.join(dir, '.gitignore'))

/**
 * 사용자가 폴더에서 직접 고친 지금 판을 「나」의 새 판으로 받는다 (10MB 이하만: 지금 판의 사본과 내용이 다르면).
 * 기다림이면 확인함으로 센다. 받았으면 true
 */
export function takeUserEdit(dir: string, raw: RawOutput, note?: string): boolean {
  const last = raw.versions.at(-1)
  const cur = path.join(dir, raw.name)
  if (!last?.sha) return false
  const sha = shaOf(cur)
  if (!sha || sha === last.sha) return false
  const n = last.n + 1
  const copy = versionFile(dir, n, raw.name)
  fs.mkdirSync(path.dirname(copy), { recursive: true })
  tracked(copy, () => cloneFile(cur, copy))
  raw.versions.push({ n, at: stamp('t'), by: ME, ...(note && { note }), size: size(cur) ?? 0, sha })
  if (raw.state === 'waiting') raw.state = 'checked'
  return true
}

/** 글마다 주소(data-text-path)가 있는 슬라이드가 머리(앞 4KB)에 적는 표시 */
const SLIDES = /<meta\s[^>]*name=["']hz:slide-selector["']/i
/** 이름이 슬라이드인 웹 쪽. 이름만 본다 (명세 169) */
const DECK_NAME = /슬라이드|발표|(?<![a-z])slides?(?![a-z])|(?<![a-z])deck(?![a-z])/i
const BEAMER = /^[^%\n]*\\documentclass\s*(?:\[[^\]]*\])?\s*\{beamer\}/m
/** 명세 169: 앱이 고칠 글을 찾아 주는 HTML과 tex 슬라이드. 보고서로 건넨 웹 쪽은 아니다 */
function pageOf(raw: RawOutput, ext: string, p: { preview: OutputPreview; text?: string; slides?: true }): { page?: 'slides' | 'mockup'; beamer?: true } {
  if (ext === 'tex') return BEAMER.test(p.text ?? '') ? { beamer: true } : {}
  if (p.preview !== 'html' || p.slides || (raw.kind && raw.kind !== 'mockup')) return {}
  return { page: DECK_NAME.test(raw.name) ? 'slides' : 'mockup' }
}

function previewOf(ext: string, file: string, bytes: number | null): { preview: OutputPreview; text?: string; slides?: true } {
  if (bytes === null) return { preview: 'none' }
  if (IMAGE.has(ext)) return bytes <= 20 * 1024 * 1024 ? { preview: 'image' } : { preview: 'none' }
  const html = ext === 'html' || ext === 'htm'
  if (!html && !TEXT.has(ext) && !TABLE.has(ext)) return { preview: 'none' }
  const buf = Buffer.alloc(Math.min(bytes, 4096))
  const fd = fs.openSync(file, 'r')
  try { fs.readSync(fd, buf, 0, buf.length, 0) } finally { fs.closeSync(fd) }
  // 잘린 마지막 글자(UTF-8 중간)는 버린다
  const head = buf.toString('utf8')
  const text = head.replace(/�+$/, '').slice(0, 1500)
  // 웹 쪽(시안)은 화면이 틀을 띄우지 않고 앞부분의 글만 보인다: 스크립트 · 바깥 요청 없이
  return { preview: html ? 'html' : TABLE.has(ext) ? 'table' : 'text', text, ...(html && SLIDES.test(head) && { slides: true as const }) }
}

const daysSince = (at: string | undefined, now: Date) => {
  const d = at ? new Date(at.length === 10 ? `${at}T00:00` : at) : null
  return d && !Number.isNaN(d.getTime()) ? (now.getTime() - d.getTime()) / 86_400_000 : 0
}

/** 이 프로젝트의 노트가 작업물 파일을 바로 가리킨다. 공용 그림을 거친 것은 사본이라 새 판이 와도 바뀌지 않는다 */
const inPlace = (u: OutputUse) => u.kind === 'note' && !u.via

function rowOf(wb: Workbench, id: string, dir: string, raw: RawOutput, text: string, uses: OutputUse[]): OutputRow {
  const cur = path.join(dir, raw.name)
  const bytes = size(cur)
  const ext = extOf(raw.name)
  const latest = raw.versions.at(-1)?.n ?? 0
  const seen = previewOf(ext, cur, bytes)
  const versions = raw.versions.map((v) => ({
    n: v.n, at: v.at, by: v.by, size: v.size, kept: v.n === latest ? bytes !== null : size(versionFile(dir, v.n, raw.name)) !== null,
    ...(v.title && { title: v.title }), ...(v.agent && { agent: v.agent }), ...(v.note && { note: v.note }),
  }))
  let total = bytes ?? 0
  for (const v of raw.versions) total += size(versionFile(dir, v.n, raw.name)) ?? 0
  // 새 판이 노트까지 바꿨고 아직 보지 않았으면 쓰임보다 기다림이 앞선다 (명세 114). 확인함으로 넘기면 쓰임으로 돌아간다
  const changed = new Set(raw.state === 'waiting' ? raw.changed : [])
  const marked = uses.map((u): OutputUse => (inPlace(u) && changed.has(u.ref) ? { ...u, changed: true } : u))
  const state = isUsed(uses) && !marked.some((u) => u.changed) ? 'used' : raw.state
  return {
    id, folder: `${path.relative(wb.repo, dir).split(path.sep).join('/')}/`, name: raw.name, kind: raw.kind ?? kindOfName(raw.name), group: groupOfExt(ext), ext,
    state, stored: raw.state, size: bytes ?? raw.versions.at(-1)?.size ?? 0, total, outsideGit: ignored(dir), versions, uses: marked,
    created: raw.created, updated: raw.versions.at(-1)?.at ?? raw.created, hash: hashOf(text),
    ...seen, ...pageOf(raw, ext, seen),
    ...(bytes === null && { missing: true as const }),
    ...(raw.description && { description: raw.description }), ...(raw.archived && { archived: raw.archived }), ...(raw.chat && { chat: raw.chat }),
  }
}

/** 작업물 폴더들 (이름 차례). 링크 · 점 폴더는 세지 않는다 */
function folders(wb: Workbench): string[] {
  try {
    return fs.readdirSync(outputsRoot(wb), { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith('.')).map((e) => e.name).sort()
  } catch { return [] }
}

/** 프로젝트의 작업물 (최근 판부터). 읽는 김에 사용자가 폴더에서 고친 것을 판으로 받는다 */
/** lib: 공용 그림으로 가져와 쓰는 노트도 쓰임으로 센다 (outputUses) */
/** fresh가 아니면 쓰임을 노트 · 작업의 캐시로 센다 (화면의 목록 · 받은편지함: 알림마다 다시 받는다) */
export function listOutputs(wb: Workbench, now = new Date(), lib?: OutputLibrary, fresh = true): OutputList {
  const loaded: { id: string; dir: string; raw: RawOutput; text: string }[] = []
  const diagnostics: { id: string; error: string }[] = []
  for (const id of folders(wb)) {
    const dir = path.join(outputsRoot(wb), id)
    try {
      const l = load(dir)
      if (takeUserEdit(dir, l.raw)) l.text = save(dir, l.raw)
      loaded.push({ id, dir, ...l })
    } catch (e) { diagnostics.push({ id, error: e instanceof Error ? e.message : String(e) }) }
  }
  const uses = outputUses(wb, new Set(loaded.map((l) => l.id)), lib, fresh)
  const outputs = loaded.map((l) => rowOf(wb, l.id, l.dir, l.raw, l.text, uses.get(l.id) ?? [])).sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id))
  const tidy = outputs.filter((o) => o.state === 'archived' && daysSince(o.archived, now) > TIDY_DAYS && !deleteLock(o.uses))
  return {
    outputs, size: outputs.reduce((n, o) => n + o.total, 0),
    tidy: { ids: tidy.map((o) => o.id), size: tidy.reduce((n, o) => n + o.total, 0), days: TIDY_DAYS },
    ...(diagnostics.length && { diagnostics }),
  }
}

/**
 * 에이전트 › 작업물 받은편지함 (12/8): 프로젝트마다 listOutputs를 모아, 기다림인 것(최근 판부터)과 작업물이 있는 곳마다의 수 · 크기.
 * 읽지 못한 프로젝트(없는 폴더 등)는 건너뛴다
 */
export function outputInbox(projects: readonly { rid: string; title: string; wb: () => Workbench }[], registry?: Registry): OutputInbox {
  const waiting: OutputInbox['waiting'] = []
  const places: OutputInbox['places'] = []
  for (const p of projects) {
    let list: OutputList
    try { list = listOutputs(p.wb(), undefined, registry && { registry, rid: p.rid }, false) } catch { continue }
    if (!list.outputs.length) continue
    const mine = list.outputs.filter((o) => o.state === 'waiting')
    waiting.push(...mine.map((output) => ({ rid: p.rid, output })))
    places.push({ rid: p.rid, title: p.title, waiting: mine.length, count: list.outputs.length, size: list.size })
  }
  waiting.sort((a, b) => b.output.updated.localeCompare(a.output.updated) || a.rid.localeCompare(b.rid) || a.output.id.localeCompare(b.output.id))
  return { waiting, places }
}

export function readOutput(wb: Workbench, id: string, lib?: OutputLibrary): OutputRow {
  const dir = folderOf(wb, id)
  const { raw, text } = load(dir)
  return rowOf(wb, id, dir, raw, text, outputUses(wb, new Set([id]), lib).get(id) ?? [])
}

/** 판 하나의 파일 (없으면 지금 판). 링크를 따라 폴더 밖으로 나가지 않는다 */
export function outputFile(wb: Workbench, id: string, v?: number): string {
  const dir = folderOf(wb, id)
  const { raw } = load(dir)
  const latest = raw.versions.at(-1)?.n
  const file = v === undefined || v === latest ? path.join(dir, raw.name) : versionFile(dir, v, raw.name)
  if (v !== undefined && !raw.versions.some((x) => x.n === v)) throw new WorkbenchError(404, t(`판 ${v}이 없습니다`, `No version ${v}`))
  let real: string
  try { real = fs.realpathSync(file) } catch { throw new WorkbenchError(404, t('이 판의 파일이 이 컴퓨터에 없습니다', 'The file of this version is not on this computer')) }
  if (!isInside(fs.realpathSync(dir), real) || !fs.statSync(real).isFile()) throw new WorkbenchError(403, t('작업물 폴더 밖의 파일', 'File outside the output folder'))
  return real
}

/** 상태(사용자만) · 설명 고치기 */
export function patchOutput(wb: Workbench, id: string, body: OutputPatchBody, byUser: boolean, lib?: OutputLibrary): OutputRow {
  const dir = folderOf(wb, id)
  const { raw, text } = load(dir)
  if (hashOf(text) !== body.baseHash) throw new ConflictError(t('읽은 뒤 작업물이 바뀌었습니다. 다시 읽고 고르세요', 'The output changed after you read it. Read it again'), hashOf(text))
  // 쓰임은 한 번만 센다 (새로 읽어서): 보관의 잠금과 돌려주는 줄이 함께 쓴다. 상태 · 설명을 바꿔도 쓰임은 그대로다
  const uses = outputUses(wb, new Set([id]), lib).get(id) ?? []
  if (body.state !== undefined && body.state !== raw.state) {
    if (!byUser) throw new WorkbenchError(403, t('작업물의 상태(확인함 · 보관)는 사용자가 화면에서 바꿉니다', 'The user changes the state of an output (checked, archived) on the screen'))
    const lock = body.state === 'archived' ? archiveLock(uses) : null
    if (lock === 'used') throw new WorkbenchError(400, t('근거로 쓰이는 작업물은 보관하지 않습니다. 근거에서 빼면 보관할 수 있습니다', 'An output used as evidence is not archived. Remove it from the evidence first'))
    if (lock) throw new WorkbenchError(400, t('진행 중인 작업이 가리키는 작업물은 보관하지 않습니다. 작업이 끝나거나 작업을 닫으면 보관할 수 있습니다', 'An output that an open task points to is not archived. Finish or close the task first'))
    raw.state = body.state
    if (body.state === 'archived') raw.archived = stamp('t')
    else delete raw.archived
  }
  if (body.description !== undefined) {
    const d = body.description.trim()
    if (d) raw.description = d
    else delete raw.description
  }
  if (body.name !== undefined && body.name.normalize('NFC').trim() !== raw.name) {
    if (!byUser) throw new WorkbenchError(403, t('작업물의 이름은 사용자가 화면에서 바꿉니다', 'The user renames outputs on the screen'))
    renameFiles(dir, raw, body.name.normalize('NFC').trim(), uses)
  }
  const next = save(dir, raw)
  return rowOf(wb, id, dir, raw, next, uses)
}

/** 사용자가 앱에서 만든 작업물: 첫 판이 「나」 (에이전트가 건넨 것은 그 이름으로 다음 판을 찾으므로 이름을 바꾸지 않는다) */
const mine = (raw: RawOutput) => raw.versions[0]?.by === ME

/** 지금 판과 판 사본의 파일 이름을 바꾼다. 하나라도 못 바꾸면 바꾼 것을 되돌린다 */
function renameFiles(dir: string, raw: RawOutput, name: string, uses: OutputUse[]): void {
  if (!isName(name) || extOf(name) !== extOf(raw.name)) throw new WorkbenchError(400, t(`파일 이름으로 쓸 수 없음: ${name}`, `Cannot be used as a file name: ${name}`))
  if (!mine(raw) || ignored(dir)) throw new WorkbenchError(400, t('앱에서 만든 작업물만 이름을 바꿉니다', 'Only outputs made in the app are renamed'))
  if (uses.length) throw new WorkbenchError(400, t('노트나 작업이 이 이름을 가리키고 있어 바꾸지 않습니다', 'A note or a task points to this name, so it is not renamed'))
  const files = [path.join(dir, raw.name), ...raw.versions.map((v) => versionFile(dir, v.n, raw.name))].filter((f) => fs.existsSync(f))
  const done: [string, string][] = []
  try {
    for (const from of files) {
      const to = path.join(path.dirname(from), name)
      // 대소문자만 바꿀 때는 같은 파일이 「있다」고 나온다
      if (fs.existsSync(to) && fs.statSync(to).ino !== fs.statSync(from).ino) throw new WorkbenchError(400, t(`같은 이름의 파일이 있습니다: ${name}`, `A file with this name exists: ${name}`))
      tracked(to, () => tracked(from, () => fs.renameSync(from, to)))
      done.push([from, to])
    }
  } catch (e) {
    for (const [from, to] of done.reverse()) fs.renameSync(to, from)
    throw e
  }
  raw.name = name
}

/**
 * 새 HTML 슬라이드 (사용자만, 12/28): 빈 슬라이드, 또는 from의 지금 판을 그대로 옮긴 사본. 「나」의 판 1이고 확인함이다.
 * 이름은 고치는 화면에서 정한다 (patchOutput의 name)
 */
export function newSlides(wb: Workbench, from: string | undefined, byUser: boolean): OutputRow {
  if (!byUser) throw new WorkbenchError(403, t('새 슬라이드는 사용자가 화면에서 만듭니다. 에이전트는 output_add로 건넵니다', 'The user makes new slides on the screen. An agent hands them over with output_add'))
  let name = t('제목 없는 슬라이드.html', 'Untitled slides.html'), text: string
  if (from === undefined) text = startSlides(name.replace(/\.html$/, ''))
  else {
    const src = readOutput(wb, from)
    if (!src.slides || src.missing || src.size > BIG) throw new WorkbenchError(400, t('10MB 이하의 HTML 슬라이드만 사본을 만듭니다', 'Only HTML slides up to 10 MB are copied'))
    text = fs.readFileSync(outputFile(wb, from), 'utf8')
    const ext = path.extname(src.name)
    name = `${[...path.basename(src.name, ext)].slice(0, 100).join('')} ${t('사본', 'copy')}${ext}`
  }
  const id = newId(wb, from === undefined ? 'slides.html' : name), dir = path.join(outputsRoot(wb), id), copy = versionFile(dir, 1, name)
  fs.mkdirSync(path.dirname(copy), { recursive: true })
  writeAtomic(path.join(dir, name), text)
  writeAtomic(copy, text)
  const at = stamp('t'), sha = shaOf(copy)
  const raw: RawOutput = { name, state: 'checked', created: at, versions: [{ n: 1, at, by: ME, size: Buffer.byteLength(text), ...(sha && { sha }) }], extra: {} }
  return rowOf(wb, id, dir, raw, save(dir, raw), [])
}

/**
 * 앱 안 편집기로 지금 판을 고친다 (사용자만, 명세 92): 파일에 글을 쓰고 폴더에서 고친 것처럼 「나」의 새 판으로 받는다.
 * 글 형식 · 10MB 이하 · 사본이 있는 판만. 읽은 뒤 output.yaml이나 파일이 바뀌었으면 409
 */
export function editOutputText(wb: Workbench, id: string, body: OutputTextBody, byUser: boolean, lib?: OutputLibrary): OutputRow {
  if (!byUser) throw new WorkbenchError(403, t('작업물은 사용자가 화면에서 고칩니다. 에이전트는 output_add로 다음 판을 건넵니다', 'The user edits outputs on the screen. An agent hands over the next version with output_add'))
  const dir = folderOf(wb, id)
  const { raw, text } = load(dir)
  if (!(OUTPUT_TEXT_EDIT as readonly string[]).includes(extOf(raw.name))) throw new WorkbenchError(400, t('앱에서 고치는 형식이 아닙니다 (md · txt · tex · tikz · svg · csv · tsv · html)', 'This format is not edited in the app (md, txt, tex, tikz, svg, csv, tsv, html)'))
  if (hashOf(text) !== body.baseHash) throw new ConflictError(t('읽은 뒤 작업물이 바뀌었습니다. 다시 읽고 고치세요', 'The output changed after you read it. Read it again'), hashOf(text))
  const cur = path.join(dir, raw.name)
  const last = raw.versions.at(-1)
  if (!last || ignored(dir) || Buffer.byteLength(body.text) > BIG) throw new WorkbenchError(400, t('10MB가 넘는 작업물은 앱에서 고치지 않습니다', 'Outputs over 10 MB are not edited in the app'))
  const real = outputFile(wb, id)
  // sha를 적기 전에 만든 판(옛 작업물): 지금 파일을 그 판으로 본다. 편집기는 지금 파일을 읽어 고치므로 폴더에서 고친 글도 새 판에 들어간다
  const legacy = !last.sha
  if (legacy) {
    const sha = shaOf(real)
    if (!sha) throw new WorkbenchError(400, t('10MB가 넘는 작업물은 앱에서 고치지 않습니다', 'Outputs over 10 MB are not edited in the app'))
    last.sha = sha
  }
  if (shaOf(real) !== last.sha) throw new ConflictError(t('폴더에서 고친 내용이 있습니다. 다시 읽고 고치세요', 'The file was changed in its folder. Read it again'), hashOf(text))
  writeAtomic(cur, body.text)
  const took = takeUserEdit(dir, raw, body.note?.trim())
  // 옛 판의 sha는 비교에만 쓰고 적지 않는다 (그 판의 사본과 다를 수 있다)
  if (legacy) delete last.sha
  const next = took ? save(dir, raw) : text
  return rowOf(wb, id, dir, raw, next, outputUses(wb, new Set([id]), lib).get(id) ?? [])
}

/**
 * 작업물 삭제 (사용자가 확인 창에서 누를 때만): 폴더와 모든 판이 사라진다. git에 올렸던 판은 지난 커밋에만 남는다.
 * 근거로 쓰이는 것은 지우지 않는다. 앱이 저절로 부르는 곳은 없다
 */
export function deleteOutput(wb: Workbench, id: string, baseHash: string, byUser: boolean, lib?: OutputLibrary): void {
  if (!byUser) throw new WorkbenchError(403, t('작업물은 사용자가 화면에서 삭제합니다. 에이전트 도구로는 삭제하지 못합니다', 'The user deletes outputs on the screen. An agent tool cannot delete them'))
  const dir = folderOf(wb, id)
  const { text } = load(dir)
  if (hashOf(text) !== baseHash) throw new ConflictError(t('읽은 뒤 작업물이 바뀌었습니다. 다시 읽고 고르세요', 'The output changed after you read it. Read it again'), hashOf(text))
  const lock = deleteLock(outputUses(wb, new Set([id]), lib).get(id) ?? [])
  if (lock === 'used') throw new WorkbenchError(400, t('근거로 쓰이는 작업물은 삭제하지 않습니다. 근거에서 빼면 삭제할 수 있습니다', 'An output used as evidence is not deleted. Remove it from the evidence first'))
  if (lock) throw new WorkbenchError(400, t('작업이 가리키는 작업물은 삭제하지 않습니다. 그 작업을 버리거나 멈춰 닫으면 삭제할 수 있습니다', 'An output that a task points to is not deleted. Close that task as dropped or paused first'))
  // 폴더가 정말 outputs/ 바로 아래인지 (링크로 다른 곳을 가리키지 않는지) 한 번 더
  const real = fs.realpathSync(dir)
  if (path.dirname(real) !== fs.realpathSync(outputsRoot(wb))) throw new WorkbenchError(403, t('작업물 폴더가 아닙니다', 'Not an output folder'))
  fs.rmSync(real, { recursive: true })
}

/** 이름에서 폴더 이름의 뒷부분 (영문 · 숫자, 40자. 없으면 output) */
export const outputSlug = (name: string) => name.replace(/\.[^.]*$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'output'

function newId(wb: Workbench, name: string): string {
  const base = `${localDate()}-${outputSlug(name)}`
  let id = base
  for (let i = 2; fs.existsSync(path.join(outputsRoot(wb), id)); i++) id = `${base}-${i}`
  return id
}

/** 옮기기: 같은 디스크면 이름 바꾸기, 아니면 복사 뒤 원본 지우기 */
function moveFile(src: string, dest: string) {
  try { fs.renameSync(src, dest) } catch (e) {
    if (!(isRecord(e) && e.code === 'EXDEV')) throw e
    fs.copyFileSync(src, dest)
    fs.unlinkSync(src)
  }
}

export interface AddDeps {
  /** 저장소 밖에서 건넬 수 있는 폴더 (임시 폴더) */
  tmpRoots: string[]
  /** 공용 그림으로 가져와 쓰는 노트도 쓰임으로 센다 (outputUses) */
  lib?: OutputLibrary
}

/**
 * 대화가 만든 파일을 작업물로 건넨다 (MCP output_add). 같은 대화(대화 밖이면 같은 에이전트)가 같은 이름을 다시 건네면 새 판.
 * 저장소 안의 파일은 커밋 전이어도 원본을 두고 복사한다 (스크립트가 data-space/에 만든 결과가 제자리에 남게, 12/23). 임시 폴더의 파일은 옮긴다
 */
export async function addOutput(wb: Workbench, body: OutputAddBody, actor: string, deps: AddDeps): Promise<OutputRow> {
  const src = path.isAbsolute(body.path) ? body.path : path.join(wb.repo, body.path)
  let st: fs.Stats
  try { st = fs.lstatSync(src) } catch { throw new WorkbenchError(404, t(`파일이 없음: ${body.path}`, `No such file: ${body.path}`)) }
  if (st.isSymbolicLink() || !st.isFile()) throw new WorkbenchError(400, t('보통 파일 하나만 건넵니다 (폴더 · 링크는 안 됨)', 'Only a single regular file can be handed over (no folders or links)'))
  const real = fs.realpathSync(src)
  const repo = fs.realpathSync(wb.repo)
  const tmp = deps.tmpRoots.flatMap((r) => { try { return [fs.realpathSync(r)] } catch { return [] } })
  const inRepo = isInside(repo, real)
  if (!inRepo && !tmp.some((r) => isInside(r, real))) throw new WorkbenchError(403, t('저장소나 임시 폴더 밖의 파일은 건네지 않습니다', 'Files outside the repository or the temporary folder are not handed over'))
  const rel = inRepo ? path.relative(repo, real) : ''
  if (inRepo && (rel.split(path.sep).includes('.git') || isInside(path.join(fs.realpathSync(wb.root), OUTPUTS_DIR), real))) {
    throw new WorkbenchError(400, t('이미 작업물이거나 git 폴더 안의 파일입니다', 'The file is already an output or inside the git folder'))
  }
  const target = body.output === undefined ? undefined : load(folderOf(wb, body.output)).raw
  if (target && extOf(target.name) !== extOf(body.path)) throw new WorkbenchError(400, t(`같은 형식의 파일만 새 판이 됩니다: ${target.name}`, `Only a file of the same format becomes a new version: ${target.name}`))
  const name = target?.name ?? (body.name ?? path.basename(src)).normalize('NFC').trim()
  if (!isName(name)) throw new WorkbenchError(400, t(`파일 이름으로 쓸 수 없음: ${name}`, `Cannot be used as a file name: ${name}`))
  const by = body.chat?.trim() || actor
  const bytes = st.size

  // 같은 대화 · 같은 이름이면 그 작업물의 새 판
  if (target && !mine(target) && (target.chat ?? target.versions[0]?.by) !== by) throw new WorkbenchError(403, t('다른 대화가 건넨 작업물에는 새 판을 붙이지 않습니다', 'A version is not added to an output of another conversation'))
  let id: string | undefined = body.output, dir: string, raw: RawOutput, uses: OutputUse[] | undefined
  if (!id) for (const f of folders(wb).reverse()) {
    const d = path.join(outputsRoot(wb), f)
    try { const l = load(d); if (l.raw.name === name && (l.raw.chat ?? l.raw.versions[0]?.by) === by) { id = f; break } } catch { /* 못 읽는 폴더는 건너뛴다 */ }
  }
  const at = stamp('t')
  if (id) {
    dir = path.join(outputsRoot(wb), id)
    raw = load(dir).raw
    takeUserEdit(dir, raw)
    const last = raw.versions.at(-1)
    // 노트는 판 번호 없이 지금 파일을 가리킨다: 이 판으로 함께 바뀌는 노트를 적어 둔다. 앞 판도 아직 보지 않았으면 그때 적은 것에 더한다
    // 쓰임은 한 번만 센다: 새 판을 받아도 가리키는 곳은 그대로라, 돌려주는 줄도 이것을 쓴다. 공용 그림을 거친 것(via)은 inPlace가 거른다
    uses = outputUses(wb, new Set([id]), deps.lib).get(id) ?? []
    const notes = uses.filter(inPlace).map((u) => u.ref)
    raw.changed = [...new Set([...(raw.state === 'waiting' ? raw.changed ?? [] : []), ...notes])]
    const cur = path.join(dir, name)
    // 지금 판의 사본이 없으면(10MB가 넘는 파일) 덮기 전에 사본 자리로 옮겨 둔다
    if (last && fs.existsSync(cur) && !fs.existsSync(versionFile(dir, last.n, name))) {
      fs.mkdirSync(path.dirname(versionFile(dir, last.n, name)), { recursive: true })
      const kept = versionFile(dir, last.n, name)
      tracked(kept, () => tracked(cur, () => fs.renameSync(cur, kept)))
    }
  } else {
    id = newId(wb, name)
    dir = path.join(outputsRoot(wb), id)
    fs.mkdirSync(dir, { recursive: true })
    raw = { name, state: 'waiting', created: at, versions: [], extra: {}, ...(body.chat?.trim() && { chat: body.chat.trim() }) }
  }
  const dest = path.join(dir, name)
  if (bytes > BIG) ignoreBig(dir, name)
  const tmpDest = path.join(dir, `.${name}.incoming`)
  if (inRepo) cloneFile(real, tmpDest)
  else moveFile(real, tmpDest)
  tracked(dest, () => fs.renameSync(tmpDest, dest))
  const n = (raw.versions.at(-1)?.n ?? 0) + 1
  const sha = bytes <= BIG ? shaOf(dest) ?? undefined : undefined
  if (sha) {
    const copy = versionFile(dir, n, name)
    fs.mkdirSync(path.dirname(copy), { recursive: true })
    tracked(copy, () => cloneFile(dest, copy))
  }
  raw.versions.push({ n, at, by, size: bytes, ...(body.chatTitle?.trim() && { title: body.chatTitle.trim() }), ...(actor !== ME && actor !== 'user' && { agent: actor }), ...(body.note?.trim() && { note: body.note.trim() }), ...(sha && { sha }) })
  if (body.description?.trim()) raw.description = body.description.trim()
  if (body.kind) raw.kind = body.kind
  raw.state = 'waiting'
  delete raw.archived
  const text = save(dir, raw)
  return rowOf(wb, id, dir, raw, text, uses ?? outputUses(wb, new Set([id]), deps.lib).get(id) ?? [])
}
