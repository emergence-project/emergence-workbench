// 한 요청이 실제로 쓴 파일과 그 앞 · 뒤 내용 (에이전트 커밋, exactCommit.ts).
// 커밋할 때 작업 트리를 다시 보면 그사이 다른 사람 · 다른 요청이 쓴 것이 섞인다. 그래서 쓰는 자리가 쓴 것을 여기에 알린다.
// writeAtomic(fsutil.ts)이 저절로 알리고, fs를 직접 부르는 쓰기(복사 · 옮기기 · 덧붙이기 · 지우기)는 tracked · trackedMove로 감싼다.
// 모으는 요청 밖에서는 아무 일도 하지 않는다. 빠진 라우트는 routes/agentFileCommits.test.ts가 잡는다.
import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs'
import path from 'node:path'

/** 그때의 파일 (심볼릭 링크면 data = 가리키는 곳) */
export interface FileSnap { data: Buffer; kind: 'file' | 'exec' | 'link' }
export interface FileWrite {
  file: string
  /** 이 요청이 처음 쓰기 바로 전 (없던 파일이면 null) */
  before: FileSnap | null
  /** 이 요청이 마지막으로 쓴 바로 뒤 (지웠으면 null) */
  after: FileSnap | null
  /** 이 요청의 두 쓰기 사이에 남이 고쳤거나 너무 커서, 이 요청이 쓴 것이라고 할 수 없다 */
  unsure: boolean
  /** 함께 옮긴 폴더: 하나라도 커밋하지 못하면 모두 하지 않는다 (노트의 반만 옮겨진 커밋을 만들지 않게) */
  move?: string
}

/** GitHub가 받지 않는 크기. 이보다 크면 내용을 들고 있지 않고 커밋하지도 않는다 (커밋하면 그 뒤 올리기가 모두 막힌다) */
const TOO_BIG = 100 * 1024 * 1024

function snap(file: string): FileSnap | null | 'unknown' {
  try {
    const st = fs.lstatSync(file)
    if (st.isSymbolicLink()) return { data: Buffer.from(fs.readlinkSync(file)), kind: 'link' }
    if (!st.isFile() || st.size > TOO_BIG) return 'unknown'
    return { data: fs.readFileSync(file), kind: st.mode & 0o100 ? 'exec' : 'file' }
  } catch (e) {
    return e instanceof Error && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? null : 'unknown'
  }
}

export const sameSnap = (a: FileSnap | null, b: FileSnap | null): boolean => a === b || (!!a && !!b && a.kind === b.kind && a.data.equals(b.data))

export class WriteLog {
  private readonly files = new Map<string, FileWrite>()
  private closed = false
  get open(): boolean { return !this.closed }

  add(file: string, before: FileSnap | null | 'unknown', after: FileSnap | null | 'unknown', move?: string): void {
    const had = this.files.get(file)
    const unsure = before === 'unknown' || after === 'unknown' || !!had?.unsure || (!!had && !sameSnap(had.after, before))
    const group = had?.move ?? move
    this.files.set(file, {
      file, unsure, after: after === 'unknown' ? null : after,
      before: had ? had.before : before === 'unknown' ? null : before,
      ...(group && { move: group }),
    })
  }

  /** 지금까지 쓴 것. 그 뒤의 쓰기(응답 뒤 뒷일)는 받지 않는다 */
  take(): FileWrite[] { this.closed = true; return [...this.files.values()] }
}

const store = new AsyncLocalStorage<WriteLog>()

/** run(과 그 안에서 이어지는 비동기 일)이 쓰는 파일을 log에 모은다 */
export const collectInto = <T>(log: WriteLog, run: () => T): T => store.run(log, run)

/** 동기로 끝나는 쓰기 하나를 돌리고 쓴 파일을 함께 돌려준다. 이미 모으는 중이면 바깥에도 알린다 (안에서 모은 쓰기가 에이전트 커밋에서 빠지지 않게) */
export function collectWrites<T>(run: () => T): { result: T; writes: FileWrite[] } {
  const log = new WriteLog(), outer = current()
  const result = collectInto(log, run), writes = log.take()
  for (const w of writes) outer?.add(w.file, w.unsure ? 'unknown' : w.before, w.unsure ? 'unknown' : w.after, w.move)
  return { result, writes }
}

const current = (): WriteLog | undefined => { const log = store.getStore(); return log?.open ? log : undefined }

/** file 하나를 바꾸는 동기 쓰기를 감싼다 */
export function tracked<T>(file: string, write: () => T): T {
  const log = current()
  if (!log) return write()
  const before = snap(file)
  try { return write() } finally { log.add(file, before, snap(file)) }
}

/** 파일이나 폴더를 옮기는 동기 쓰기를 감싼다 (옛 자리는 지운 것, 새 자리는 만든 것) */
export function trackedMove(from: string, to: string, move: () => void): void {
  const log = current()
  if (!log) { move(); return }
  const was = filesUnder(from).map((file) => ({ file, snap: snap(file), over: snap(path.join(to, path.relative(from, file))) }))
  move()
  for (const { file, snap: s, over } of was) {
    log.add(file, s, null, from)
    log.add(path.join(to, path.relative(from, file)), over, s, from)
  }
}

function filesUnder(at: string): string[] {
  try { if (!fs.lstatSync(at).isDirectory()) return [at] } catch { return [] }
  return fs.readdirSync(at).flatMap((f) => filesUnder(path.join(at, f)))
}
