import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { tracked, type FileWrite } from './writeLog.js'

/**
 * 여러 파일을 한 번에 바꾸고 되돌리기 (12/28, 노트 옮기기 · 프로젝트 노트의 제목 바꾸기).
 * 바꾸기 전에 모든 파일을 대 보고 하나라도 다르면 아무것도 쓰지 않는다. 쓰다가 실패하면 쓴 것을 되돌린다.
 * 만드는 파일 → 고치는 파일 → 지우는 파일 차례로 쓴다: 중간에 앱이 꺼져도 글이 사라지지 않게.
 */
export interface FileChange {
  file: string
  /** null이면 없던 파일 */
  before: Buffer | null
  /** null이면 지운다 */
  after: Buffer | null
  mode?: number
}

const same = (a: Buffer | null, b: Buffer | null) => a === b || (!!a && !!b && a.equals(b))
/** 지금 내용. 없으면 null. 폴더나 링크면 거절한다 (링크가 가리키는 파일을 고치지 않게) */
export function bytesOf(file: string): Buffer | null {
  const st = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!st) return null
  if (!st.isFile()) throw new WorkbenchError(409, t(`보통 파일이 아니라 고치지 않았습니다: ${path.basename(file)}`, `Not changed: not a regular file: ${path.basename(file)}`))
  return fs.readFileSync(file)
}

function put(c: FileChange, to: Buffer | null): void {
  if (to) writeAtomic(c.file, to, c.mode === undefined ? {} : { mode: c.mode })
  else if (fs.existsSync(c.file)) tracked(c.file, () => fs.rmSync(c.file))
}

/** 빈 폴더만 지운다 (안쪽부터) */
function pruneEmpty(dir: string): void {
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmpty(path.join(dir, e.name))
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir)
  } catch { /* 없거나 남은 파일이 있는 폴더는 그대로 */ }
}

const rank = (c: FileChange) => (c.before === null ? 0 : c.after === null ? 2 : 1)

export function applyChanges(changes: readonly FileChange[], folders: readonly string[] = []): void {
  for (const c of changes) if (!same(bytesOf(c.file), c.before)) throw changedMeanwhile()
  const done: FileChange[] = []
  try {
    for (const c of [...changes].sort((a, b) => rank(a) - rank(b))) { done.push(c); put(c, c.after) }
  } catch (e) {
    for (const c of done.reverse()) try { put(c, c.before) } catch (undoError) { console.error('[file-changes] 되돌리지 못함', c.file, undoError) }
    folders.forEach(pruneEmpty)
    throw e
  }
  folders.forEach(pruneEmpty)
}

export const changedMeanwhile = () => new ConflictError(t('그사이 바뀐 노트가 있어 아무것도 바꾸지 않았습니다. 바뀔 것을 다시 확인해 주세요', 'A note changed in the meantime, so nothing was changed. Check what will change again'), '')

/** 모은 쓰기(writeLog)를 바꾼 것으로. 되돌릴 수 없는 쓰기가 섞였으면 null */
export function changesOf(writes: readonly FileWrite[]): FileChange[] | null {
  if (writes.some((w) => w.unsure || w.before?.kind === 'link' || w.after?.kind === 'link')) return null
  return writes.map((w) => ({ file: w.file, before: w.before?.data ?? null, after: w.after?.data ?? null, ...((w.before?.kind === 'exec' || w.after?.kind === 'exec') && { mode: 0o755 }) }))
}

export interface UndoItem {
  changes: readonly FileChange[]
  /** 비면 지울 폴더 */
  folders: readonly string[]
  /** 이 파일(들)이 그사이 바뀌었으면 되돌리지 않는다 (사용자가 새로 쓴 글을 잃지 않게) */
  main: string | readonly string[]
  /** 되돌리기 바로 전에 보는 것: 되돌리면 안 되면 던진다 */
  check?: () => void
  /** 되돌린 뒤 열 노트 */
  back: { rid: string; doc: string }
  /** 파일마다 사용자에게 보일 이름 */
  names: ReadonlyMap<string, string>
}
/** 되돌리기 표. 앱을 다시 켜면 없어진다. 에이전트가 노트 여럿을 이어서 옮겨도 하나씩 되돌리게 최근 100번까지, 그림이 커도 메모리를 다 쓰지 않게 모두 합쳐 300MB까지 (마지막 것은 늘 남는다) */
const store = new Map<string, UndoItem>()
const UNDO_MAX = 100, UNDO_BYTES = 300 * 1024 * 1024
const sizeOf = (item: UndoItem) => item.changes.reduce((sum, c) => sum + (c.before?.length ?? 0) + (c.after === c.before ? 0 : c.after?.length ?? 0), 0)
export function keepUndo(item: UndoItem): string {
  const token = crypto.randomUUID()
  store.set(token, item)
  let bytes = [...store.values()].reduce((sum, x) => sum + sizeOf(x), 0)
  for (const [key, x] of store) {
    if (key === token || (store.size <= UNDO_MAX && bytes <= UNDO_BYTES)) break
    store.delete(key)
    bytes -= sizeOf(x)
  }
  return token
}

/** 아직 되돌릴 수 있는 표인가: 이미 되돌렸거나, 앱을 다시 켰거나, 오래되어 버렸으면 아니다 */
export const canUndo = (token: string): boolean => store.has(token)

/** 노트 하나의 머리말 · 폴더를 바꾼 쓰기의 되돌리기 표. 폴더를 옮겼으면 새 본문 파일이 그사이 바뀌었을 때 멈춘다 */
export function undoOfWrites(changes: readonly FileChange[], back: UndoItem['back'], title: string, names: ReadonlyMap<string, string> = new Map()): string {
  const made = changes.filter((c) => c.before === null)
  const main = made.find((c) => c.file.endsWith('.md')) ?? changes.find((c) => path.basename(c.file) === 'note.yaml') ?? changes[0]
  return keepUndo({ changes, folders: [...new Set(made.map((c) => path.dirname(c.file)))], main: main?.file ?? '', back, names: new Map(changes.map((c) => [c.file, names.get(c.file) ?? title])) })
}

/** 되돌린다. 그사이 또 바뀐 파일은 그대로 두고 이름을 돌려준다 */
export function undoChanges(token: string): { back: UndoItem['back']; skipped: string[] } {
  const item = store.get(token)
  if (!item) throw new WorkbenchError(404, t('되돌릴 기록이 없습니다 (이미 되돌렸거나 앱을 다시 켰습니다)', 'Nothing to undo (already undone, or the app restarted)'))
  const now = (c: FileChange) => { try { return same(bytesOf(c.file), c.after) } catch { return false } }
  const { main } = item
  if (typeof main === 'string') {
    if (item.changes.some((c) => c.file === main && !now(c))) throw new WorkbenchError(409, t('그 뒤에 이 노트를 고쳐서 되돌리지 않았습니다', 'Not undone: this note was edited afterwards'))
  } else {
    const edited = item.changes.find((c) => main.includes(c.file) && !now(c)), name = edited && (item.names.get(edited.file) ?? path.basename(edited.file))
    if (name) throw new WorkbenchError(409, t(`그 뒤에 바뀐 것이 있어 되돌리지 않았습니다: ${name}`, `Not undone: this was changed afterwards: ${name}`))
  }
  item.check?.()
  // 되살릴 자리에 다른 파일이 생겼으면 멈춘다: 옮긴 쪽만 지워 글을 잃지 않게
  const taken = item.changes.find((c) => c.after === null && !now(c))
  if (taken) throw new WorkbenchError(409, t(`원래 자리에 다른 파일이 생겨 되돌리지 않았습니다: ${path.basename(taken.file)}`, `Not undone: another file is now at the original place: ${path.basename(taken.file)}`))
  const keep = item.changes.filter(now)
  applyChanges(keep.map((c) => ({ ...c, before: c.after, after: c.before })), item.folders)
  store.delete(token)
  const skipped = item.changes.filter((c) => !keep.includes(c)).map((c) => item.names.get(c.file) ?? path.basename(c.file))
  return { back: item.back, skipped: [...new Set(skipped)] }
}
