import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter, paperRecordTarget } from '@rw/core'
import { ANSWER_RE, HIGHLIGHT_COLORS, isCommentState, type CommentState, type HighlightColor } from './commentFormat.js'
import { commentsFile, parseComments } from './commentsRead.js'
import type { CommentEntry, NoteHighlight } from '@rw/core/contract/comments'
import { guardBody, RECORDS_GUIDE } from './comments.js'
import { writeAtomic } from './fsutil.js'
import { libraryRecordsRoot } from './libraryRecordsDir.js'

/**
 * 옛 논문 정리를 기록 형식으로 옮긴다 (11/29 사용자 결정 「논문 정리를 기록으로」, docs/repo-format.md §10.3).
 *
 * 옛 형식: 정리 하나가 파일 하나 `<라이브러리>/comments/<bib 키>/c-….md` (YAML 머리말, 쪽은 0부터, 사각형은 쪽 왼쪽 아래 원점 [x1, y1, x2, y2], Zotero 방식).
 * 새 형식: 논문 하나가 파일 하나 `<라이브러리>/.workbench/comments/paper-<bib 키>.md` (§6 연구 기록, 쪽은 1부터, 사각형은 왼쪽 위 원점 [x, y, w, h]).
 *
 * 옮기는 차례 (키마다):
 * 1. 옛 파일을 읽는다. 읽지 못한 파일은 건너뛰고 그 자리에 둔 채, 새 파일에 앱이 쓴 메모 한 장으로 알린다.
 * 2. 새 파일에 아직 없는 id만 덧붙인다(id로 겹침을 가린다. 두 컴퓨터가 같은 옛 파일을 각각 옮겨도, 나중에 받기로 옛 파일이 다시 와도 두 번 쓰지 않는다).
 *    같은 옛 파일이면 두 컴퓨터가 같은 바이트를 쓰도록 시각 같은 그때의 값을 쓰지 않는다.
 * 3. 다시 읽어 옮긴 id가 모두 있는지 확인한다.
 * 4. 확인한 옛 파일만 `<라이브러리>/comments/.migrated/<bib 키>/`로 옮긴다(지우지 않는다). 같은 이름이 이미 보관에 있으면 내용이 같을 때만 옛 자리의 것을 뺀다.
 * 어디서 멈춰도 정리는 옛 자리나 새 파일 가운데 적어도 한 곳에 있고, 다음에 돌면 남은 차례부터 잇는다.
 */

export const OLD_PAPER_NOTES_DIR = 'comments'
export const MIGRATED_DIR = '.migrated'
const ID_RE = /^c-[\w-]{1,60}$/
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_:.+-]{0,120}$/
const PROJECT_RE = /^[\w.-]{1,80}$/

/** 옛 정리 하나를 새 형식의 칸으로 (쪽은 1부터, 사각형은 왼쪽 위 원점) */
export interface OldPaperNote {
  id: string
  kind: '메모' | '질문' | '하이라이트'
  state?: CommentState
  color?: HighlightColor
  project?: string
  page?: number
  rects: number[][]
  /** 자리가 있을 때 쪽 높이 (Zotero 좌표로 되돌릴 때 쓴다) */
  pageHeight?: number
  /** 바꿀 수 없던 옛 자리 (쪽 높이가 없거나 모양이 틀림): 왼쪽 아래 원점 그대로 */
  oldRects?: unknown
  quote?: string
  created?: string
  body: string
  answers: { by: string; at: string; body: string }[]
}

const round = (n: number) => Math.round(n * 100) / 100
/** 왼쪽 아래 원점 [x1, y1, x2, y2] → 왼쪽 위 원점 [x, y, w, h] (h = 쪽 높이) */
export const zoteroToScreen = (r: number[], h: number) => [round(r[0]!), round(h - r[3]!), round(r[2]! - r[0]!), round(r[3]! - r[1]!)]
/** 왼쪽 위 원점 [x, y, w, h] → 왼쪽 아래 원점 [x1, y1, x2, y2]: Zotero로 내보낼 때 */
export const screenToZotero = (r: number[], h: number) => [round(r[0]!), round(h - r[1]! - r[3]!), round(r[0]! + r[2]!), round(h - r[1]!)]

/** 옛 파일 하나를 읽는다. 머리말이 없거나 깨졌거나 자리를 바꿀 수 없으면 까닭을 돌려준다 */
export function readOldPaperNote(name: string, text: string): OldPaperNote | { error: string } {
  const id = name.replace(/\.md$/, '')
  const f = frontMatter(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))
  if (!f) return { error: '머리말(---)이 없음' }
  let front: Record<string, unknown>
  try {
    const v = YAML.parse(f.yaml) as unknown
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: '머리말이 키: 값 모양이 아님' }
    front = v as Record<string, unknown>
  } catch { return { error: '머리말을 YAML로 읽을 수 없음' } }
  const kind = front.kind === '하이라이트' ? '하이라이트' : front.kind === '질문' ? '질문' : '메모'
  let page: number | undefined
  if (front.page !== undefined) {
    if (typeof front.page !== 'number' || !Number.isInteger(front.page) || front.page < 0) return { error: `쪽(page)이 0 이상의 정수가 아님: ${String(front.page)}` }
    page = front.page + 1
  }
  let rects: number[][] = []
  let pageHeight: number | undefined
  let oldRects: unknown
  if (Array.isArray(front.rects) && front.rects.length) {
    const h = front.pageHeight
    const valid = front.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n)))
    // 쪽 높이가 없거나 자리 모양이 틀리면 자리 없이 옮긴다(옛 화면도 자리 없이 보였다). 원래 값은 oldRects로 그대로 남긴다
    if (typeof h === 'number' && h > 0 && valid) {
      rects = (front.rects as number[][]).map((r) => zoteroToScreen(r, h))
      pageHeight = round(h)
    } else oldRects = front.rects
  }
  const quote = typeof front.quote === 'string' ? front.quote : front.quote && typeof front.quote === 'object' && typeof (front.quote as { exact?: unknown }).exact === 'string' ? (front.quote as { exact: string }).exact : undefined
  const color = HIGHLIGHT_COLORS.find((c) => c === front.color) ?? (kind === '하이라이트' ? 'yellow' : undefined)
  const [main = '', ...rest] = f.body.split(/^(?=### 답 · )/m)
  const answers = rest.map((a) => {
    const [head = '', ...lines] = a.split('\n')
    const m = ANSWER_RE.exec(head)
    // 머리를 읽지 못한 답은 그 줄을 본문 맨 앞에 남긴다 (글을 잃지 않게)
    return m ? { by: m[1]!.trim(), at: m[2]!.trim(), body: lines.join('\n').trim() } : { by: '?', at: '?', body: a.trim() }
  })
  const state: CommentState | undefined = kind === '질문'
    ? (isCommentState(front.state) ? front.state : answers.length ? '답함' : '대기')
    : kind === '메모' && front.state === '끝냄' ? '끝냄' : undefined
  return {
    id, kind, rects, body: main.trim(), answers, ...(pageHeight && { pageHeight }), ...(oldRects !== undefined && { oldRects }),
    ...(state && { state }), ...(color && { color }), ...(page && { page }),
    ...(typeof front.project === 'string' && PROJECT_RE.test(front.project) && { project: front.project }),
    ...(quote?.trim() && { quote }),
    ...(typeof front.created === 'string' && { created: front.created }),
  }
}

/** 새 형식(§6)의 기록 한 덩어리. 앞뒤에 빈 줄 하나씩 */
export function paperRecordChunk(n: OldPaperNote): string {
  const meta: Record<string, unknown> = {
    ...(n.rects.length && { rects: n.rects }), ...(n.rects.length && n.pageHeight && { pageHeight: n.pageHeight }), ...(n.oldRects !== undefined && { oldRects: n.oldRects }), ...(n.color && { color: n.color }),
    ...(n.quote?.includes('\n') && { quoteMultiline: true }),
    src: 'user', ...(n.project && { project: n.project }), ...(n.created && { created: n.created }),
  }
  const out = ['', `## ${n.id} · ${n.kind} · ${n.page ? `p.${n.page}` : '전체'}`, `<!-- rw: ${JSON.stringify(meta)} -->`]
  if (n.quote) out.push(...`"${n.quote.replace(/\r\n?/g, '\n')}"`.split('\n').map((l) => `> ${l}`))
  if (n.state) out.push(`- 상태: ${n.state}`)
  const body = guardBody(n.body).replace(/^> /, '\\> ')
  if (body) out.push('', body)
  for (const a of n.answers) out.push('', `### 답 · ${a.by} · ${a.at}`, '', guardBody(a.body))
  out.push('')
  return out.join('\n')
}

/** 앱이 쓰는 알림 메모. id가 정해져 있어 두 컴퓨터가 써도 한 장이다 */
const appMemo = (id: string, text: string) => ['', `## ${id} · 메모 · 전체`, `<!-- rw: ${JSON.stringify({ src: 'app' })} -->`, '', guardBody(text), ''].join('\n')
const unreadChunk = (key: string, id: string, why: string) => appMemo(`${id}-unread`,
  `옛 논문 정리 파일 comments/${key}/${id}.md를 읽지 못해 옮기지 않았습니다(${why}). 파일은 그 자리에 그대로 있습니다. 고치면 앱이 다음에 옮깁니다.`)
const changedChunk = (key: string, id: string) => appMemo(`${id}-changed`,
  `옮긴 옛 논문 정리 ${id}가 다른 컴퓨터(옛 앱)에서 글이나 답이 바뀐 채 다시 왔습니다. 그 글은 보관 폴더 comments/.migrated/${key}/의 ${id}로 시작하는 파일에 있습니다. 이 기록에는 더하지 않았으니 필요하면 옮겨 적어 주세요.`)

/**
 * 옮긴 옛 정리의 id 목록: 기록 파일 머리(첫 기록 앞)의 한 줄 `<!-- rw-migrated: <id> <id> … -->`.
 * 옮긴 기록을 지우거나 보관(archive/)으로 옮겨도, 커밋되지 않은 옛 폴더가 다른 컴퓨터 · 새 clone에서 다시 보여도 되살리지 않는다
 */
const MIGRATED_RE = /^<!-- rw-migrated: (.*) -->$/
function migratedIds(text: string): Set<string> {
  const out = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('## ')) break
    const m = MIGRATED_RE.exec(line)
    if (m) for (const id of m[1]!.trim().split(/\s+/)) if (id) out.add(id)
  }
  return out
}
/** 머리의 id 목록 줄을 새로 쓴다 (없으면 rw-source 줄 · 제목 줄 다음에) */
function withMigratedIds(text: string, ids: Set<string>): string {
  const line = `<!-- rw-migrated: ${[...ids].sort().join(' ')} -->`
  const lines = text.split('\n')
  const first = lines.findIndex((l) => l.startsWith('## '))
  const headEnd = first < 0 ? lines.length : first
  const at = lines.findIndex((l, i) => i < headEnd && MIGRATED_RE.test(l.replace(/\r$/, '')))
  if (at >= 0) { lines[at] = line; return lines.join('\n') }
  let after = -1
  for (let i = 0; i < headEnd; i++) if (/^<!-- rw-source: /.test(lines[i]!) || (after < 0 && lines[i]!.startsWith('# '))) after = i
  lines.splice(after + 1, 0, line)
  return lines.join('\n')
}

const errorCode = (e: unknown): string => (e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : '읽기 오류')

/** 머리에 rw-source가 없으면(에이전트가 먼저 만든 파일) 제목 줄 다음에 넣는다 */
function withSource(text: string, key: string): string {
  const lines = text.split('\n')
  const first = lines.findIndex((l) => l.startsWith('## '))
  const headEnd = first < 0 ? lines.length : first
  if (lines.slice(0, headEnd).some((l) => /^<!-- rw-source: /.test(l))) return text
  const title = lines.findIndex((l, i) => i < headEnd && l.startsWith('# '))
  lines.splice(title + 1, 0, `<!-- rw-source: ${key}.pdf -->`)
  return lines.join('\n')
}

/** 비교할 모양: 본문과 답(쓴 이 · 시각 · 글). 같은 쓰기 규칙을 거친 것끼리 비교한다 */
function shapeOf(n: OldPaperNote, target: string): { body: string; answers: string[] } | undefined {
  const parsed = parseComments(target, paperRecordChunk(n))
  const c = [...parsed.comments, ...parsed.highlights][0]
  return c && { body: c.body ?? '', answers: c.answers.map((a) => JSON.stringify([a.by, a.at, a.body])) }
}

/**
 * 다시 온 옛 정리가 옮길 때와 달라졌는가. 보관에 옮긴 때의 옛 파일이 있으면 그것과, 없으면(다른 컴퓨터 · 새 clone) 기록 파일의 그 기록과 견준다:
 * 본문이 다르거나 기록에 없는 답(쓴 이 · 시각 · 글)이 있으면 바뀐 것. 기록을 지웠으면 견줄 것이 없어 바뀌지 않은 것으로 본다
 */
function changedSince(g: { name: string; text: string; note: OldPaperNote }, rec: CommentEntry | NoteHighlight | undefined, archived: string, target: string): boolean {
  const now = shapeOf(g.note, target)
  if (!now) return false
  if (fs.existsSync(archived)) {
    const was = fs.readFileSync(archived, 'utf8')
    if (was === g.text) return false
    const old = readOldPaperNote(g.name, was)
    const then = 'error' in old ? undefined : shapeOf(old, target)
    return !then || then.body !== now.body || then.answers.join('\n') !== now.answers.join('\n')
  }
  if (!rec) return false
  const have = new Set(rec.answers.map((a) => JSON.stringify([a.by, a.at, a.body])))
  return (rec.body ?? '') !== now.body || now.answers.some((a) => !have.has(a))
}

/** 보관 폴더. 그 안에 `*` 한 줄의 .gitignore를 두어 git이 보지 않게 한다(라이브러리의 .gitignore는 고치지 않는다) */
function ensureArchive(lib: string, archive: string): void {
  fs.mkdirSync(archive, { recursive: true })
  const ignore = path.join(lib, OLD_PAPER_NOTES_DIR, MIGRATED_DIR, '.gitignore')
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n')
}

export interface PaperNotesReport {
  /** 키마다 새 파일에 있는 것을 확인하고 보관으로 옮긴 옛 파일의 id */
  moved: { key: string; ids: string[]; written: string[] }[]
  /** 옮기지 않은 것과 그 까닭 (옛 파일은 그 자리에 있다) */
  skipped: { file: string; why: string }[]
  /** 키를 옮기다 멈춘 오류 (그 키의 남은 옛 파일은 그 자리에 있고, 다음에 다시 돈다) */
  failed: { key: string; why: string }[]
}

/**
 * 라이브러리의 옛 논문 정리를 모두 옮긴다. 키 하나가 실패해도 다른 키는 옮기고, 실패는 report.failed에 남는다.
 * 새로 만드는 기록 파일의 머리는 bib 키만 쓴다(`# 코멘트 · 논문 <키>`): 두 컴퓨터의 references.bib가 달라도 같은 바이트가 되게
 */
export function migratePaperNotes(lib: string): PaperNotesReport {
  const report: PaperNotesReport = { moved: [], skipped: [], failed: [] }
  const dir = path.join(lib, OLD_PAPER_NOTES_DIR)
  let keys: string[]
  try { keys = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && KEY_RE.test(d.name) && !d.name.includes('..')).map((d) => d.name).sort() } catch { return report }
  for (const key of keys) {
    try { migrateKey(lib, key, report) } catch (e) { report.failed.push({ key, why: errorCode(e) }) }
  }
  return report
}

function migrateKey(lib: string, key: string, report: PaperNotesReport): void {
  const from = path.join(lib, OLD_PAPER_NOTES_DIR, key)
  const names = fs.readdirSync(from).filter((n) => n.endsWith('.md') && !n.startsWith('.') && ID_RE.test(n.slice(0, -3))).sort()
  const rel = (n: string) => `${OLD_PAPER_NOTES_DIR}/${key}/${n}`
  const good: { name: string; text: string; note: OldPaperNote }[] = []
  const bad: { id: string; why: string }[] = []
  for (const name of names) {
    let text: string
    // 읽기 오류(권한 · iCloud에서 아직 받지 않음 · 디스크)는 고치면 풀리는 것이라 메모를 쓰지 않고 실패로 남겨 다시 돈다. 까닭은 오류 이름만 (경로를 남기지 않는다)
    try { text = fs.readFileSync(path.join(from, name), 'utf8') } catch (e) { report.failed.push({ key, why: `${name}: ${errorCode(e)}` }); continue }
    const r = readOldPaperNote(name, text)
    if ('error' in r) { bad.push({ id: name.slice(0, -3), why: r.error }); report.skipped.push({ file: rel(name), why: r.error }) } else good.push({ name, text, note: r })
  }
  const target = paperRecordTarget(key)
  const file = commentsFile(libraryRecordsRoot(lib), target)
  const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
  const before = read()
  const parsed = parseComments(target, before)
  // bib 키를 대상 이름으로 바꾸면 겹칠 수 있다(a:b와 a_b): 다른 논문의 기록 파일이면 쓰지 않는다
  // rw-source가 없는 파일(에이전트가 add_record로 먼저 만든 것)은 키와 대상 이름이 같을 때만 이 논문의 것으로 본다
  if (before && (parsed.source ? parsed.source !== `${key}.pdf` : target !== `paper-${key}`)) {
    for (const g of good) report.skipped.push({ file: rel(g.name), why: parsed.source ? `기록 파일 ${target}.md가 다른 논문(${parsed.source})의 것` : `기록 파일 ${target}.md에 원본(rw-source)이 없어 어느 논문의 것인지 알 수 없음` })
    return
  }
  const records = new Map([...parsed.comments, ...parsed.highlights].map((c) => [c.id, c]))
  // 지금 기록 파일에 있는 것 + 전에 옮긴 것(지웠거나 보관으로 옮겼어도): 다시 쓰지 않는다
  const moved = migratedIds(before)
  const has = (id: string) => records.has(id) || moved.has(id)
  const todo = good.filter((g) => !has(g.note.id))
  // 옮긴 뒤 옛 앱에서 글이나 답이 바뀌어 다시 온 정리: 기록을 고치지 않고 메모로 알린다
  const archive = path.join(lib, OLD_PAPER_NOTES_DIR, MIGRATED_DIR, key)
  const grown = good.filter((g) => has(g.note.id) && !records.has(`${g.note.id}-changed`) && changedSince(g, records.get(g.note.id), path.join(archive, g.name), target))
  for (const g of grown) report.skipped.push({ file: rel(g.name), why: '옮긴 뒤 글이나 답이 바뀌어 다시 옴 (보관 폴더에 따로 두고 메모로 알림)' })
  const chunks = [...todo.map((g) => paperRecordChunk(g.note)), ...grown.map((g) => changedChunk(key, g.note.id)),
    ...bad.filter((b) => !records.has(`${b.id}-unread`)).map((b) => unreadChunk(key, b.id, b.why))]
  const ledger = new Set([...moved, ...good.map((g) => g.note.id)])
  if (chunks.length || ledger.size !== moved.size) {
    const head = before ? withSource(before, key) : [`# 코멘트 · 논문 ${key}`, `<!-- rw-source: ${key}.pdf -->`, '', RECORDS_GUIDE].join('\n')
    // 덩어리마다 앞에 빈 줄이 있어 기록 사이가 한 줄 띈다 (앱이 덧붙일 때와 같은 모양). 파일 전체를 임시 파일로 써서 바꾼다(중간에 멈춰도 반쯤 쓴 파일이 없다)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    writeAtomic(file, withMigratedIds(head + (head.endsWith('\n') ? '' : '\n') + chunks.join(''), ledger))
  }
  // 기록 파일에 있거나(이번에 쓴 것) 전에 옮겼다고 적힌 것만 옮긴다
  const afterText = read()
  const after = parseComments(target, afterText)
  const now = new Set([...after.comments, ...after.highlights].map((c) => c.id))
  const ledgerNow = migratedIds(afterText)
  const done = good.filter((g) => ledgerNow.has(g.note.id) && (now.has(g.note.id) || moved.has(g.note.id)))
  for (const g of good.filter((x) => !done.includes(x))) report.skipped.push({ file: rel(g.name), why: '옮긴 뒤 기록 파일에서 찾지 못함' })
  for (const g of done) {
    ensureArchive(lib, archive)
    const src = path.join(from, g.name)
    let dest = path.join(archive, g.name)
    if (fs.existsSync(dest)) {
      // 받기로 같은 옛 파일이 다시 왔다: 보관에 같은 글이 있으면 옛 자리의 것만 뺀다. 글이 다르면 둘 다 남긴다
      if (fs.readFileSync(dest, 'utf8') === g.text) { fs.rmSync(src); continue }
      for (let i = 2; fs.existsSync(dest); i++) dest = path.join(archive, `${g.name.slice(0, -3)}.${i}.md`)
    }
    fs.renameSync(src, dest)
  }
  try { if (!fs.readdirSync(from).length) fs.rmdirSync(from) } catch { /* 남은 파일이 있으면 폴더를 둔다 */ }
  if (done.length || todo.length) report.moved.push({ key, ids: done.map((g) => g.note.id), written: todo.filter((g) => now.has(g.note.id)).map((g) => g.note.id) })
}

/** 마지막으로 본 옛 폴더의 도장 (라이브러리마다): 그대로면 다시 돌지 않는다. 오류로 멈춘 것은 1분 뒤 다시 돈다 */
const seen = new Map<string, { stamp: string; failedAt?: number }>()
const RETRY_MS = 60_000
function stampOf(lib: string): string {
  const dir = path.join(lib, OLD_PAPER_NOTES_DIR)
  try {
    // 키 폴더마다 그 안 파일의 이름 · 바뀐 때 · 크기 (그 자리에서 고친 파일도 다시 보게)
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => {
      const sub = path.join(dir, d.name)
      return `${d.name}/${fs.readdirSync(sub).sort().map((f) => { const st = fs.statSync(path.join(sub, f)); return `${f}:${st.mtimeMs}:${st.size}` }).join(',')}`
    }).sort().join('|')
  } catch { return '' }
}

/** 옮길 옛 정리가 있으면 옮긴다 (서버를 켤 때 · 라이브러리 기록이나 논문 목록을 읽을 때). 옛 폴더가 그대로면 아무것도 하지 않는다 */
export function ensurePaperNotesMigrated(lib: string): PaperNotesReport | null {
  const stamp = stampOf(lib)
  const last = seen.get(lib)
  if (last?.stamp === stamp && (last.failedAt === undefined || Date.now() - last.failedAt < RETRY_MS)) return null
  let report: PaperNotesReport | null = null
  let failed = false
  if (stamp) {
    try { report = migratePaperNotes(lib) } catch (e) { failed = true; console.warn(`옛 논문 정리를 옮기지 못했습니다: ${e instanceof Error ? e.message : String(e)}`) }
    if (report?.moved.length) console.info(`옛 논문 정리를 기록으로 옮겼습니다: ${report.moved.map((m) => `${m.key} ${m.ids.length}개`).join(', ')}`)
    for (const s of report?.skipped ?? []) console.warn(`옛 논문 정리를 옮기지 않음: ${s.file} — ${s.why}`)
    for (const f of report?.failed ?? []) console.warn(`옛 논문 정리를 옮기다 멈춤: comments/${f.key}/ — ${f.why}`)
    failed ||= !!report?.failed.length
  }
  seen.set(lib, { stamp: stampOf(lib), ...(failed && { failedAt: Date.now() }) })
  return report
}
