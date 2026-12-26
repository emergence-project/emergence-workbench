import fs from 'node:fs'
import path from 'node:path'
import { currentLang, type Lang } from './i18n.js'

export const REFRESH_MS = 1000

/** 파일이 바뀌었는지 보는 도장: 고친 때 · 크기 · 바뀐 때 · inode (원자적 쓰기는 inode가 바뀐다) */
export const statStamp = (stat: fs.Stats) => `${stat.mtimeMs}:${stat.size}:${stat.ctimeMs}:${stat.ino}`
/** 막 바뀐 파일로 보는 시간 */
export const SETTLE_MS = 3000
/**
 * 막 바뀐 파일인가. 파일 시각의 단위가 거친 곳(리눅스는 몇 ms, FAT는 2초)에서는 같은 순간에 두 번 쓰면 도장이 같을 수 있다(git의 "racy clean"과 같은 문제).
 * 그런 파일은 캐시에 넣지 않고 늘 다시 읽는다: 캐시에 넣는 파일은 SETTLE_MS보다 오래되었으니, 그 뒤에 쓰면 시각이 반드시 달라진다
 */
export const settling = (stat: fs.Stats, now = Date.now()) => now - Math.max(stat.mtimeMs, stat.ctimeMs) < SETTLE_MS
/** 지금 그 파일의 도장. 없으면 'missing', 막 바뀌어 믿을 수 없으면 null */
export function settledStamp(file: string): string | null {
  let stat: fs.Stats
  try { stat = fs.statSync(file) } catch { return 'missing' }
  return settling(stat) ? null : statStamp(stat)
}

/** fileCache가 돌려주는 읽기. forget: keep이 아니라고 한 파일을 잊는다 · size: 지금 기억한 파일 수 */
export type FileCache<T> = ((file: string) => T) & { forget(keep: (file: string) => boolean): void; size(): number }

/**
 * 읽기 전용 파생 자료. 삭제·재생성도 감지하며 원본을 절대 쓰지 않는다. 도장을 먼저 보고 읽으므로, 읽는 사이에 바뀌면 다음에 다시 읽는다.
 * settle: 막 바뀐 파일(settling)은 캐시에 넣지 않는다 (쓰고 바로 읽는 기록처럼 틀리면 안 되는 것)
 * max: 기억할 파일 수의 상한. 넘으면 가장 오래 안 쓴 것부터 잊는다
 */
export function fileCache<T>(parse: (text: string, file: string, stat: fs.Stats) => T, opts: { settle?: boolean; max?: number } = {}): FileCache<T> {
  const cache = new Map<string, { stamp: string; value: T }>()
  const read = (file: string): T => {
    let stat: fs.Stats
    try { stat = fs.statSync(file) } catch (e) { cache.delete(file); throw e }
    const stamp = statStamp(stat)
    const hit = cache.get(file)
    if (hit?.stamp === stamp) {
      // 쓴 차례를 뒤로 (Map은 넣은 차례를 지킨다)
      if (opts.max) { cache.delete(file); cache.set(file, hit) }
      return hit.value
    }
    const value = parse(fs.readFileSync(file, 'utf8'), file, stat)
    cache.delete(file)
    if (!(opts.settle && settling(stat))) {
      cache.set(file, { stamp, value })
      if (opts.max) for (const old of cache.keys()) { if (cache.size <= opts.max) break; cache.delete(old) }
    }
    return value
  }
  return Object.assign(read, {
    forget: (keep: (file: string) => boolean) => { for (const file of [...cache.keys()]) if (!keep(file)) cache.delete(file) },
    size: () => cache.size,
  })
}

/**
 * A fileCache per language of the request, for parsed values that carry messages written with t() (a task's diagnostics).
 * One shared cache would hand a Korean screen the English message that an earlier request left.
 */
export function langFileCache<T>(parse: (text: string, file: string, stat: fs.Stats) => T, opts: { settle?: boolean; max?: number } = {}): FileCache<T> {
  const by: Record<Lang, FileCache<T>> = { ko: fileCache(parse, opts), en: fileCache(parse, opts) }
  return Object.assign((file: string) => by[currentLang()](file), {
    forget: (keep: (file: string) => boolean) => { by.ko.forget(keep); by.en.forget(keep) },
    size: () => by.ko.size() + by.en.size(),
  })
}

/**
 * 내용은 읽지 않고 폴더 추가·삭제와 파일 교체를 감지한다. 숨김·빌드 폴더는 제외.
 * skip: 빼는 경로(절대). dirStats: false면 폴더는 이름만 적는다 — 빼 둔 파일을 바꿔 써도(rename) 부모 폴더의 mtime 때문에 바뀐 것으로 보지 않게.
 * 폴더 안 항목의 추가·삭제는 항목 이름으로 잡힌다.
 */
export function treeStamp(roots: string[], opts: { skip?: string[]; dirStats?: boolean } = {}): string {
  const parts: string[] = []
  const seen = new Set<string>(opts.skip)
  const dirStats = opts.dirStats ?? true
  const walk = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    try {
      const s = fs.statSync(file)
      parts.push(s.isDirectory() && !dirStats ? `${file}/` : `${file}:${s.mtimeMs}:${s.size}:${s.ctimeMs}:${s.ino}:${s.blocks}`)
      if (s.isDirectory()) {
        // 디렉터리 심볼릭 링크는 순환하지 않는다. 파일 심볼릭 링크는 stat으로 바뀜을 감지한다.
        for (const e of fs.readdirSync(file, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          if ((e.name.startsWith('.') && !e.name.endsWith('.icloud')) || ['node_modules', 'build', 'dist'].includes(e.name)) continue
          if (e.isSymbolicLink()) {
            try { if (fs.statSync(path.join(file, e.name)).isDirectory()) continue } catch { continue }
          }
          walk(path.join(file, e.name))
        }
      }
    } catch { parts.push(`${file}:missing`) }
  }
  roots.forEach(walk)
  return parts.join('\n')
}

/** 최대 1초 간격으로 의존 파일의 mtime/size를 점검하고, 바뀌었을 때만 다시 계산한다. */
export class DerivedCache<T> {
  private stamp: string | undefined
  private checked = -Infinity
  private value: T | undefined
  invalidate(): void { this.checked = -Infinity }
  get(dependencies: () => string, build: () => T): T {
    const now = Date.now()
    if (this.stamp !== undefined && now - this.checked < REFRESH_MS) return this.value!
    const stamp = dependencies()
    if (stamp !== this.stamp) {
      const value = build()
      this.value = value
      this.stamp = stamp
    }
    this.checked = Date.now()
    return this.value!
  }
}
