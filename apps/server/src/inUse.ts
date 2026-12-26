// 앱이 지금 쓰는 폴더의 표시 (명세 93): 저장 공간 정리(storageTidy.ts)가 쓰는 중인 캐시를 지우지 않게 한다.
// 캐시 폴더에 쓰는 일(컴파일 · 검사 · 열어 둔 색인)이 잡고, 끝나면 놓는다. 이 프로세스 안의 일만 안다.
import path from 'node:path'
import { isInside } from './fsutil.js'

const held = new Map<string, number>()

/** 이 폴더나 파일을 쓰는 중으로 적는다. 돌려준 함수를 부르면 놓는다 (두 번 불러도 한 번만) */
export function hold(target: string): () => void {
  const at = path.resolve(target)
  held.set(at, (held.get(at) ?? 0) + 1)
  let done = false
  return () => {
    if (done) return
    done = true
    const n = (held.get(at) ?? 1) - 1
    if (n > 0) held.set(at, n); else held.delete(at)
  }
}

/** 일이 끝날 때까지 잡는다 (실패해도 놓는다). 받은 약속을 그대로 돌려준다 */
export function holdWhile<T>(target: string, work: Promise<T>): Promise<T> {
  const free = hold(target)
  void work.then(free, free)
  return work
}

/** 그 자리나 그 안 · 그 위를 누가 쓰는 중인가 */
export const inUse = (target: string): boolean => {
  const at = path.resolve(target)
  return [...held.keys()].some((h) => isInside(h, at) || isInside(at, h))
}
