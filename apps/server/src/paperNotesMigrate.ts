import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter, paperRecordTarget } from '@rw/core'
import { ANSWER_RE, HIGHLIGHT_COLORS, isCommentState, type CommentState, type HighlightColor } from './commentFormat.js'
import { commentsFile, parseComments } from './commentsRead.js'
import { guardBody, RECORDS_GUIDE } from './comments.js'
import { hashOf, writeAtomic } from './fsutil.js'

/**
 * 옛 논문 정리를 기록 형식으로 옮긴다 (11/29 사용자 결정 「논문 정리를 기록으로」, docs/repo-format.md §10.3).
 *
 * 옛 형식: 정리 하나가 파일 하나 `<라이브러리>/comments/<bib 키>/c-….md` (YAML 머리말, 쪽은 0부터, 사각형은 쪽 왼쪽 아래 원점 [x1, y1, x2, y2], Zotero 방식).
 * 새 형식: 논문 하나가 파일 하나 `<라이브러리>/workbench/comments/paper-<bib 키>.md` (§6 연구 기록, 쪽은 1부터, 사각형은 왼쪽 위 원점 [x, y, w, h]).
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
  const f = frontMatter(text)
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
  if (Array.isArray(front.rects) && front.rects.length) {
    const h = front.pageHeight
    if (typeof h !== 'number' || !(h > 0)) return { error: '쪽 높이(pageHeight)가 없어 자리를 바꿀 수 없음' }
    if (!front.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n)))) return { error: '자리(rects)가 숫자 넷의 목록이 아님' }
    rects = (front.rects as number[][]).map((r) => zoteroToScreen(r, h))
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
    id, kind, rects, body: main.trim(), answers,
    ...(state && { state }), ...(color && { color }), ...(page && { page }),
    ...(typeof front.project === 'string' && PROJECT_RE.test(front.project) && { project: front.project }),
    ...(quote?.trim() && { quote }),
    ...(typeof front.created === 'string' && { created: front.created }),
  }
}

/** 새 형식(§6)의 기록 한 덩어리. 앞뒤에 빈 줄 하나씩 */
export function paperRecordChunk(n: OldPaperNote): string {
  const meta: Record<string, unknown> = {
    ...(n.rects.length && { rects: n.rects }), ...(n.color && { color: n.color }),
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

/** 읽지 못한 옛 파일을 알리는 메모 (앱이 씀). id가 정해져 있어 두 컴퓨터가 써도 한 장이다 */
function unreadChunk(key: string, id: string, why: string): string {
  return ['', `## ${id}-unread · 메모 · 전체`, `<!-- rw: ${JSON.stringify({ src: 'app' })} -->`, '',
    guardBody(`옛 논문 정리 파일 comments/${key}/${id}.md를 읽지 못해 옮기지 않았습니다(${why}). 파일은 그 자리에 그대로 있습니다. 고치면 앱이 다음에 옮깁니다.`), ''].join('\n')
}

export interface PaperNotesReport {
  /** 키마다 새 파일에 있는 것을 확인하고 보관으로 옮긴 옛 파일의 id */
  moved: { key: string; ids: string[]; written: string[] }[]
  /** 옮기지 않은 것과 그 까닭 (옛 파일은 그 자리에 있다) */
  skipped: { file: string; why: string }[]
}

/** 라이브러리의 옛 논문 정리를 모두 옮긴다. title: 새 파일을 처음 만들 때 머리에 쓸 이름 (`논문 <제목>`) */
export function migratePaperNotes(lib: string, title: (key: string) => string = (key) => `논문 ${key}`): PaperNotesReport {
  const report: PaperNotesReport = { moved: [], skipped: [] }
  const dir = path.join(lib, OLD_PAPER_NOTES_DIR)
  let keys: string[]
  try { keys = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && KEY_RE.test(d.name) && !d.name.includes('..')).map((d) => d.name).sort() } catch { return report }
  for (const key of keys) migrateKey(lib, key, title, report)
  return report
}

function migrateKey(lib: string, key: string, title: (key: string) => string, report: PaperNotesReport): void {
  const from = path.join(lib, OLD_PAPER_NOTES_DIR, key)
  const names = fs.readdirSync(from).filter((n) => n.endsWith('.md') && !n.startsWith('.') && ID_RE.test(n.slice(0, -3))).sort()
  const rel = (n: string) => `${OLD_PAPER_NOTES_DIR}/${key}/${n}`
  const good: { name: string; text: string; note: OldPaperNote }[] = []
  const bad: { id: string; why: string }[] = []
  for (const name of names) {
    const text = fs.readFileSync(path.join(from, name), 'utf8')
    const r = readOldPaperNote(name, text)
    if ('error' in r) { bad.push({ id: name.slice(0, -3), why: r.error }); report.skipped.push({ file: rel(name), why: r.error }) } else good.push({ name, text, note: r })
  }
  const target = paperRecordTarget(key)
  const file = commentsFile(path.join(lib, 'workbench'), target)
  const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
  const before = read()
  const parsed = parseComments(target, before)
  // bib 키를 대상 이름으로 바꾸면 겹칠 수 있다(a:b와 a_b): 다른 논문의 기록 파일이면 쓰지 않는다
  if (before && parsed.source && parsed.source !== `${key}.pdf`) {
    for (const g of good) report.skipped.push({ file: rel(g.name), why: `기록 파일 ${target}.md가 다른 논문(${parsed.source})의 것` })
    return
  }
  const has = new Set([...parsed.comments, ...parsed.highlights].map((c) => c.id))
  const todo = good.filter((g) => !has.has(g.note.id))
  const chunks = [...todo.map((g) => paperRecordChunk(g.note)), ...bad.filter((b) => !has.has(`${b.id}-unread`)).map((b) => unreadChunk(key, b.id, b.why))]
  if (chunks.length) {
    const head = before || [`# 코멘트 · ${title(key).replace(/\s+/g, ' ').trim()}`, `<!-- rw-source: ${key}.pdf -->`, '', RECORDS_GUIDE].join('\n')
    // 덩어리마다 앞에 빈 줄이 있어 기록 사이가 한 줄 띈다 (앱이 덧붙일 때와 같은 모양)
    const next = head + (head.endsWith('\n') ? '' : '\n') + chunks.join('')
    // 읽은 뒤 바뀌었으면 덮어쓰지 않는다 (다음에 다시 돈다)
    if (hashOf(read()) !== hashOf(before)) { for (const g of todo) report.skipped.push({ file: rel(g.name), why: '기록 파일이 그사이 바뀜' }); return }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    writeAtomic(file, next)
  }
  // 새 파일에 있는지 확인한 것만 옮긴다
  const after = parseComments(target, read())
  const now = new Set([...after.comments, ...after.highlights].map((c) => c.id))
  const done = good.filter((g) => now.has(g.note.id))
  for (const g of good.filter((x) => !now.has(x.note.id))) report.skipped.push({ file: rel(g.name), why: '옮긴 뒤 기록 파일에서 찾지 못함' })
  const archive = path.join(lib, OLD_PAPER_NOTES_DIR, MIGRATED_DIR, key)
  for (const g of done) {
    fs.mkdirSync(archive, { recursive: true })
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

/** 마지막으로 본 옛 폴더의 도장 (라이브러리마다): 그대로면 다시 돌지 않는다 */
const seen = new Map<string, string>()
function stampOf(lib: string): string {
  const dir = path.join(lib, OLD_PAPER_NOTES_DIR)
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => `${d.name}:${fs.statSync(path.join(dir, d.name)).mtimeMs}`).sort().join('|')
  } catch { return '' }
}

/** 옮길 옛 정리가 있으면 옮긴다 (서버를 켤 때 · 라이브러리 기록이나 논문 목록을 읽을 때). 옛 폴더가 그대로면 아무것도 하지 않는다 */
export function ensurePaperNotesMigrated(lib: string, title?: (key: string) => string): PaperNotesReport | null {
  const stamp = stampOf(lib)
  if (seen.get(lib) === stamp) return null
  let report: PaperNotesReport | null = null
  if (stamp) {
    try { report = migratePaperNotes(lib, title) } catch (e) { console.warn(`옛 논문 정리를 옮기지 못했습니다: ${e instanceof Error ? e.message : String(e)}`) }
    if (report?.moved.length) console.info(`옛 논문 정리를 기록으로 옮겼습니다: ${report.moved.map((m) => `${m.key} ${m.ids.length}개`).join(', ')}`)
    for (const s of report?.skipped ?? []) console.warn(`옛 논문 정리를 옮기지 않음: ${s.file} — ${s.why}`)
  }
  seen.set(lib, stampOf(lib))
  return report
}
