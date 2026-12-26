import fs from 'node:fs'
import path from 'node:path'
import { isOutside } from './fsutil.js'

/**
 * base 아래 target까지의 칸이 모두 링크가 아닌 폴더인가 (target 포함, base 자체는 믿는다). 정리(storageTidy.ts)와 되살리기(appTrash.ts)가
 * 저장소 안의 링크를 따라 바깥 파일을 지우거나 바깥에 쓰지 않게 한다. missing이면 아직 없는 칸은 괜찮다
 */
export function realBelow(base: string, target: string, missing = false): boolean {
  const rel = path.relative(base, target)
  if (isOutside(rel)) return false
  let at = base
  for (const seg of rel.split(path.sep).filter(Boolean)) {
    at = path.join(at, seg)
    const st = fs.lstatSync(at, { throwIfNoEntry: false })
    if (!st) return missing
    if (!st.isDirectory()) return false
  }
  return true
}
