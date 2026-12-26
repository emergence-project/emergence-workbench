// 대화의 계정을 바꿀 때 세션 파일을 새 계정 폴더로 옮겨 적는다 (claudeAccounts.ts carry)
import fs from 'node:fs'
import path from 'node:path'

/** 세션 파일(projects/<폴더>/<세션>.jsonl과 같은 이름의 폴더)을 다른 계정 폴더로 복사한다. 못 찾으면 false (새 세션으로 시작) */
export function moveSession(fromDir: string, toDir: string, sessionId: string): boolean {
  if (!/^[\w-]+$/.test(sessionId) || path.resolve(fromDir) === path.resolve(toDir)) return path.resolve(fromDir) === path.resolve(toDir)
  const root = path.join(fromDir, 'projects')
  let subs: string[] = []
  try { subs = fs.readdirSync(root) } catch { return false }
  for (const sub of subs) {
    const file = path.join(root, sub, `${sessionId}.jsonl`)
    if (!fs.existsSync(file)) continue
    const to = path.join(toDir, 'projects', sub)
    fs.mkdirSync(to, { recursive: true })
    fs.copyFileSync(file, path.join(to, `${sessionId}.jsonl`))
    const side = path.join(root, sub, sessionId)
    if (fs.existsSync(side)) fs.cpSync(side, path.join(to, sessionId), { recursive: true })
    return true
  }
  return false
}

/** Codex 세션(sessions/연/월/일/rollout-…-<세션>.jsonl)을 다른 계정 폴더의 같은 자리로 복사한다. 못 찾으면 false */
export function moveCodexSession(fromDir: string, toDir: string, sessionId: string): boolean {
  if (path.resolve(fromDir) === path.resolve(toDir)) return true
  if (!/^[\w-]+$/.test(sessionId)) return false
  const root = path.join(fromDir, 'sessions')
  const walk = (rel: string): string | undefined => {
    let names: fs.Dirent[] = []
    try { names = fs.readdirSync(path.join(root, rel), { withFileTypes: true }) } catch { return undefined }
    for (const n of names) {
      const r = path.join(rel, n.name)
      if (n.isDirectory()) { const got = walk(r); if (got) return got }
      else if (n.name.endsWith(`${sessionId}.jsonl`)) return r
    }
    return undefined
  }
  const rel = walk('')
  if (!rel) return false
  fs.mkdirSync(path.dirname(path.join(toDir, 'sessions', rel)), { recursive: true })
  fs.copyFileSync(path.join(root, rel), path.join(toDir, 'sessions', rel))
  return true
}
