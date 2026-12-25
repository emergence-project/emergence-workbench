// 시도가 가리키는 파일의 지문 (11/11 "옛 흐름 없애기" 나): 판정할 때 파일마다 해시를 적어 두고, 읽을 때 지금 해시와 견줘 "판정 후 변경"을 알린다.
// 보고할 때의 커밋도 여기서 읽는다(git을 부르지 않고 .git의 파일만 읽어, 서버 없이 도는 명령에서도 같다).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CHUNK, walk, whyNot } from './filePrint.js'
import { isInside } from './fsutil.js'

/** 없는 파일 · 저장소 밖 경로의 지문 */
export const MISSING = '-'
const cache = new Map<string, { mtimeMs: number; size: number; hash: string }>()

function fileHash(abs: string, st: fs.Stats): string {
  const hit = cache.get(abs)
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.hash
  const h = crypto.createHash('sha256'); const buf = Buffer.allocUnsafe(CHUNK); const fd = fs.openSync(abs, 'r')
  try { for (;;) { const n = fs.readSync(fd, buf, 0, CHUNK, null); if (n <= 0) break; h.update(buf.subarray(0, n)) } } finally { fs.closeSync(fd) }
  const hash = h.digest('hex').slice(0, 12)
  cache.set(abs, { mtimeMs: st.mtimeMs, size: st.size, hash })
  return hash
}

/** 저장소 기준 경로 하나의 지문: 파일은 내용 해시, 폴더는 그 안 파일들의 해시를 모은 해시, 없으면 '-', 너무 큰 폴더 · 읽지 못하는 파일은 undefined */
export function fingerprint(repo: string, rel: string): string | undefined {
  const abs = path.resolve(repo, rel)
  if (!isInside(repo, abs)) return MISSING
  try {
    const st = fs.statSync(abs)
    if (st.isFile()) return fileHash(abs, st)
    if (!st.isDirectory()) return MISSING
    const files: string[] = []
    if (!walk(abs, files)) return undefined
    const h = crypto.createHash('sha256')
    for (const f of files) h.update(`${path.relative(abs, f)}\0${fileHash(f, fs.statSync(f))}\n`)
    return h.digest('hex').slice(0, 12)
  } catch (e) { return whyNot(e) === 'missing' ? MISSING : undefined }
}

/** 판정할 때 적는 지문 표 (견줄 수 없는 큰 폴더 · 읽지 못하는 파일은 뺀다) */
export function fingerprints(repo: string, files: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of files) { const h = fingerprint(repo, f); if (h !== undefined) out[f] = h }
  return out
}

/** 적어 둔 지문과 지금이 다른 파일. 지금 지문을 낼 수 없는 것(300개를 넘은 폴더 · 읽기 권한 없음)은 바뀜으로 세지 않는다 (명세 102 절 6) */
export const changedSince = (repo: string, marks: Record<string, string>): string[] =>
  Object.entries(marks).filter(([f, h]) => { const now = fingerprint(repo, f); return now !== undefined && now !== h }).map(([f]) => f)

/** 지금 HEAD 커밋의 앞 12자. git 저장소의 맨 위 폴더가 아니거나 읽지 못하면 undefined */
export function headCommit(from: string): string | undefined {
  try {
    // 저장소 맨 위에 .git이 있을 때만: 다른 저장소 안에 든 예제 폴더는 바깥 저장소의 커밋을 적지 않는다
    const top = from
    let dir = path.join(top, '.git')
    if (fs.statSync(dir).isFile()) { const m = /^gitdir: (.+)$/m.exec(fs.readFileSync(dir, 'utf8')); if (!m) return undefined; dir = path.resolve(top, m[1]!.trim()) }
    const sha = (s: string) => (/^[0-9a-f]{40}$/.test(s) ? s.slice(0, 12) : undefined)
    const head = fs.readFileSync(path.join(dir, 'HEAD'), 'utf8').trim()
    const ref = /^ref: (.+)$/.exec(head)?.[1]
    if (!ref) return sha(head)
    const common = fs.existsSync(path.join(dir, 'commondir')) ? path.resolve(dir, fs.readFileSync(path.join(dir, 'commondir'), 'utf8').trim()) : dir
    for (const d of [dir, common]) { try { const s = sha(fs.readFileSync(path.join(d, ref), 'utf8').trim()); if (s) return s } catch { /* 다음 자리 */ } }
    const packed = fs.readFileSync(path.join(common, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`))
    return packed ? sha(packed.slice(0, 40)) : undefined
  } catch { return undefined }
}
