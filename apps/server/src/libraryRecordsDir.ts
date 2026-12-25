import fs from 'node:fs'
import path from 'node:path'
import { ANSWER_RE, isCommentState } from './commentFormat.js'
import { HEAD_RE, STATE_RE } from './commentsRead.js'
import { writeAtomic } from './fsutil.js'

/**
 * 지식 라이브러리의 앱 기록 폴더 (명세 86 PR 1, 12/12 「점 폴더로 옮기기」).
 * 라이브러리를 옵시디언 볼트로 열어도 기록 파일이 옵시디언 목록에 보이지 않게 점 폴더에 둔다. git 기록에는 그대로 남는다.
 * 연구 저장소의 기록 폴더는 그대로 `workbench/`다.
 */
export const LIBRARY_RECORDS_DIR = '.workbench'
/** 12/12 전의 자리. 켤 때 `.workbench/`로 옮긴다 (moveLibraryRecordsDir) */
export const OLD_LIBRARY_RECORDS_DIR = 'workbench'

/** 라이브러리의 기록 폴더 (comments/ · log/ · .trash/가 든 곳) */
export const libraryRecordsRoot = (lib: string): string => path.join(lib, LIBRARY_RECORDS_DIR)

export interface RecordsDirMove {
  /** 옮긴 파일 (라이브러리 기록 폴더 기준 경로) */
  moved: string[]
  /** 새 자리의 기록 파일에 없던 카드만 덧붙인 기록 파일 */
  merged: string[]
  /** 새 자리에 다른 글이 있어 옛 자리에 둔 파일 */
  kept: string[]
}

const walk = (dir: string, rel = ''): string[] => {
  let entries: fs.Dirent[]
  try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }) } catch { return [] }
  return entries.flatMap((e) => {
    const r = rel ? path.join(rel, e.name) : e.name
    if (e.isDirectory()) return walk(dir, r)
    return e.isFile() ? [r] : []
  })
}

/** 기록 파일(comments/<대상>.md)을 카드로 나눈다: 머리(첫 카드 앞)와 카드 id → 그 카드의 줄들 */
function cardsOf(text: string): { id: string; text: string }[] {
  const lines = text.split('\n')
  const cards: { id: string; lines: string[] }[] = []
  for (const line of lines) {
    const m = HEAD_RE.exec(line.replace(/\r$/, ''))
    if (m) cards.push({ id: m[1]!, lines: [line] })
    else if (cards.length) cards[cards.length - 1]!.lines.push(line)
  }
  return cards.map((c) => ({ id: c.id, text: c.lines.join('\n').replace(/\n+$/, '') }))
}

/** 카드의 답들: 답 한 토막(머리 · 글 · 상태 줄)과, 상태 줄을 뺀 글(상태는 뒤에 바뀔 수 있어 같은 답인지는 이것으로 본다) */
function repliesOf(card: string): { at: string; text: string; same: string }[] {
  const out: { at: string; lines: string[] }[] = []
  for (const line of card.split('\n')) {
    const m = ANSWER_RE.exec(line.replace(/\r$/, ''))
    if (m) out.push({ at: m[2]!.trim(), lines: [line] })
    else out.at(-1)?.lines.push(line)
  }
  // 상태 줄은 읽을 때와 아는 상태(대기 · 답함 · 끝냄)만: 「- 상태: 확인필요」 같은 줄은 사용자가 쓴 글일 수 있어 파일에서 지우지 않는다
  const isState = (l: string) => isCommentState(STATE_RE.exec(l.replace(/\r$/, ''))?.[1])
  const stateless = (lines: string[]) => lines.filter((l) => !isState(l)).join('\n').trim()
  return out.map((r) => ({ at: r.at, text: r.lines.join('\n').trim(), same: stateless(r.lines) }))
}

/** 옛 카드에만 있는 답. 새 카드의 마지막 답보다 늦게 쓴 것만 상태를 함께 옮긴다 (앞선 답이 지금 상태를 되돌리지 않게) */
function missingReplies(oldCard: string, newCard: string): string {
  const mine = repliesOf(newCard)
  const last = mine.reduce((at, r) => (r.at > at ? r.at : at), '')
  return repliesOf(oldCard).filter((r) => !mine.some((m) => m.same === r.same))
    .map((r) => `\n\n${r.at > last ? r.text : r.same}`).join('')
}

/**
 * 옛 기록 파일의 카드 가운데 새 기록 파일에 없는 것만 덧붙인다. 다른 컴퓨터의 옛 앱이 옛 자리에 카드를 더한 경우.
 * 같은 id의 카드는 새 자리의 것을 두고(덮어쓰지 않는다), 옛 자리에서만 단 답을 그 뒤에 붙인다.
 */
function mergeRecordFile(oldText: string, newText: string): string {
  const old = cardsOf(oldText)
  for (const mine of cardsOf(newText)) {
    const other = old.find((c) => c.id === mine.id)
    const replies = other ? missingReplies(other.text, mine.text) : ''
    if (replies) newText = newText.replace(mine.text, () => mine.text + replies)
  }
  const have = new Set(cardsOf(newText).map((c) => c.id))
  const extra = old.filter((c) => !have.has(c.id))
  if (!extra.length) return newText
  const base = newText.replace(/\n*$/, '\n')
  return `${base}${extra.map((c) => `\n${c.text}\n`).join('')}`
}

const isRecordFile = (rel: string) => {
  const parts = rel.split(path.sep)
  return parts.length === 2 && parts[0] === 'comments' && parts[1]!.endsWith('.md')
}

/** 빈 폴더를 아래에서부터 지운다 (파일이 남은 폴더는 둔다) */
function pruneEmpty(dir: string): void {
  let entries: fs.Dirent[]
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) if (e.isDirectory()) pruneEmpty(path.join(dir, e.name))
  try { if (!fs.readdirSync(dir).length) fs.rmdirSync(dir) } catch { /* 남은 파일이 있으면 둔다 */ }
}

/**
 * 라이브러리에 옛 기록 폴더 `workbench/`가 있으면 그 안의 파일을 같은 자리의 `.workbench/`로 옮긴다.
 * - 새 자리에 없으면 옮긴다. 같은 글이면 옛 것만 지운다.
 * - 기록 파일(comments/*.md)이 둘 다 있으면 새 자리에 없는 카드만 덧붙이고 옛 것을 지운다.
 * - 그 밖의 파일이 다르면 옛 자리에 둔다(지우지 않는다).
 * 다른 컴퓨터의 옛 앱이 `workbench/`에 다시 쓰면 다음에 부를 때 또 옮긴다. 옛 폴더가 없으면 바로 돌아온다.
 */
export function moveLibraryRecordsDir(lib: string | null | undefined): RecordsDirMove {
  const out: RecordsDirMove = { moved: [], merged: [], kept: [] }
  if (!lib) return out
  const from = path.join(lib, OLD_LIBRARY_RECORDS_DIR)
  let st: fs.Stats
  try { st = fs.lstatSync(from) } catch { return out }
  if (!st.isDirectory()) return out
  const to = libraryRecordsRoot(lib)
  for (const rel of walk(from)) {
    const src = path.join(from, rel)
    const dest = path.join(to, rel)
    try {
      if (!fs.existsSync(dest)) {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.renameSync(src, dest)
        out.moved.push(rel)
        continue
      }
      const a = fs.readFileSync(src)
      const b = fs.readFileSync(dest)
      if (a.equals(b)) { fs.rmSync(src); out.moved.push(rel); continue }
      if (isRecordFile(rel)) {
        const next = mergeRecordFile(a.toString('utf8'), b.toString('utf8'))
        if (next !== b.toString('utf8')) writeAtomic(dest, next)
        fs.rmSync(src)
        out.merged.push(rel)
        continue
      }
      out.kept.push(rel)
    } catch {
      // 읽거나 옮기지 못한 파일(권한, iCloud에서 아직 받지 않음)은 옛 자리에 두고 다음에 다시 본다
      out.kept.push(rel)
    }
  }
  pruneEmpty(from)
  if (out.kept.length) console.warn(`[library] ${out.kept.length} file(s) stay in ${OLD_LIBRARY_RECORDS_DIR}/: a different file is already in ${LIBRARY_RECORDS_DIR}/`)
  return out
}
