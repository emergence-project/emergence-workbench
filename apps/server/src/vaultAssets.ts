import fs from 'node:fs'
import path from 'node:path'
import { assertRealInside } from './workbench.js'

/** 노트에 넣는 그림 확장자 (옵시디언 ![[이름.png]]) */
export const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i

/** 다시 훑는 간격: 없는 그림이 많은 노트 하나가 볼트를 그림 수만큼 훑지 않게 */
const REBUILD_MS = 2000
const indexes = new Map<string, { at: number; files: Map<string, string> }>()

function build(root: string): Map<string, string> {
  const files = new Map<string, string>()
  const walk = (dir: string) => {
    let names: string[]
    try { names = fs.readdirSync(dir) } catch { return }
    for (const n of names) {
      if (n.startsWith('.') || n.startsWith('_')) continue
      const p = path.join(dir, n)
      let st: fs.Stats
      try { st = fs.lstatSync(p) } catch { continue }
      // 폴더 링크는 따라가지 않는다(볼트 밖으로 나가거나 돌고 돈다)
      if (st.isDirectory()) walk(p)
      else if (IMAGE.test(n) && !files.has(n)) files.set(n, p)
    }
  }
  walk(root)
  indexes.set(root, { at: Date.now(), files })
  return files
}

/**
 * 그림을 볼트(root) 어디에 있든 파일 이름으로 찾는다. 옵시디언이 ![[이름.png]]를 찾는 방식이다 (명세 86-7).
 * 그림 확장자만 찾고, 점 · _로 시작하는 폴더는 건너뛴다. 못 찾으면 볼트를 다시 훑는다(REBUILD_MS에 한 번까지).
 * 링크를 따라간 실제 파일이 볼트 밖이면 내보내지 않는다 (보안 검토 L1).
 */
export function findVaultImage(root: string | undefined, name: string): string | null {
  if (!root || !IMAGE.test(name) || /[/\\]/.test(name) || name.includes('..')) return null
  const hit = indexes.get(root)
  let found = (hit ?? { files: build(root) }).files.get(name)
  if (!found && hit && Date.now() - hit.at >= REBUILD_MS) found = build(root).get(name)
  try { return found ? assertRealInside(root, found, '') : null } catch { return null }
}
