// 파일 · 폴더의 지문을 내는 바탕 (명세 107 PR 1, 규칙은 명세 102 절 6). 작업의 판정 지문(taskMarks.ts)과 흐름의 시도 지문(problemFiles.ts)이 함께 쓴다.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/** 폴더는 이 수까지만 훑는다. 넘으면 지문을 적지 않는다(견주지 않음) */
export const DIR_MAX = 300
/** 나눠 읽는 크기: 수 GB 파일도 메모리에 다 올리지 않는다 (명세 107 C6) */
export const CHUNK = 1 << 20

/** 왜 지문이 없는가 (명세 102 절 6): 없음 · 읽지 못함(권한 등) · 폴더가 너무 큼. 셋을 섞지 않는다 */
export type NoPrint = 'missing' | 'no-access' | 'too-many'
/** 파일 시스템 오류를 「없음」과 「읽지 못함」으로 가른다 */
export const whyNot = (e: unknown): NoPrint => (e instanceof Error && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'missing' : 'no-access')

/** 폴더 안의 파일들 (점 파일 · 링크 · node_modules · __pycache__는 빼고). 너무 많으면 false, 읽지 못하면 예외 */
export function walk(dir: string, out: string[]): boolean {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__') continue
    const abs = path.join(dir, e.name)
    if (e.isDirectory()) { if (!walk(abs, out)) return false } else if (e.isFile()) { out.push(abs); if (out.length > DIR_MAX) return false }
  }
  return true
}

/** 파일 하나의 전체 SHA-256. 비동기로 나눠 읽어 그동안 서버가 다른 요청에 답한다. 캐시를 쓰지 않는다 */
async function fullHash(abs: string): Promise<string> {
  const h = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(abs, { highWaterMark: CHUNK })) h.update(chunk)
  return h.digest('hex')
}

/** 해시할 때의 파일 모습: 다 읽은 뒤에도 그대로인지 견준다 (값을 믿는 캐시가 아니다) */
export const shapeOf = (st: fs.Stats) => `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`
export interface FullPrint { hash?: string; why?: NoPrint; /** 읽은 파일들의 모습 (절대 경로 → shapeOf) */ shapes: Map<string, string> }

/** 파일이나 폴더의 전체 SHA-256 (작업의 판정 지문, taskMarks.ts). 없음 · 읽지 못함 · 너무 큰 폴더를 갈라 알린다 */
export async function fullPrint(abs: string): Promise<FullPrint> {
  const shapes = new Map<string, string>()
  const read = async (f: string) => { const st = await fs.promises.stat(f); shapes.set(f, shapeOf(st)); return fullHash(f) }
  try {
    const st = await fs.promises.stat(abs)
    if (st.isFile()) return { hash: await read(abs), shapes }
    if (!st.isDirectory()) return { why: 'no-access', shapes }
    const files: string[] = []
    if (!walk(abs, files)) return { why: 'too-many', shapes }
    const h = crypto.createHash('sha256')
    // 이름 차례는 컴퓨터의 언어 설정과 상관없이 같게
    const rel = files.map((f) => ({ f, name: path.relative(abs, f).split(path.sep).join('/') })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const { f, name } of rel) h.update(`${name}\0${await read(f)}\n`)
    return { hash: h.digest('hex'), shapes }
  } catch (e) { return { why: whyNot(e), shapes } }
}
