/**
 * 격리된 연구 대화가 Lean 꾸러미(Mathlib 등)를 두는 저장소 밖의 폴더 (12/23, 명세 125 PR 2).
 * Claude Code의 셸 격리는 작업 폴더 아래 모든 .git/hooks · .git/config 쓰기를 막아, Lake가 .lake/packages 안에 저장소를 받지 못한다.
 * 그 보호는 두고, 격리(agentSandbox.ts)의 쓰기를 이 폴더 하나에만 더 연다. 에이전트는 .lake/packages를 여기로 링크한다.
 * - 저장소마다 따로다: 한 저장소의 대화가 다른 저장소의 꾸러미를 바꾸면, 거짓 증명이 맞는 것으로 나올 수 있다. 같은 저장소의 본 폴더와 worktree 는 한 폴더를 함께 쓴다 (agentSandbox.ts leanRepoFor)
 * - 폴더 자체를 링크로 바꿔 놓으면 다음 격리가 그 링크의 자리를 열게 된다. 그래서 고치지 못하는 파일(KEEP)을 안에 두고
 *   (격리는 막은 파일의 위 폴더를 옮기거나 지우지 못하게 한다), 링크인 폴더는 열지 않는다
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isInside } from './fsutil.js'

/** 폴더 안의, 격리가 쓰기를 막는 파일 */
export const KEEP = '.keep'

/** 이 컴퓨터에서 에이전트의 캐시를 두는 자리: RW_AGENT_CACHE_DIR, 맥은 ~/Library/Caches, 그 밖은 XDG_CACHE_HOME 또는 ~/.cache 아래 */
export function agentCacheDir(o: { env?: NodeJS.ProcessEnv; home?: string; platform?: NodeJS.Platform } = {}): string {
  const env = o.env ?? process.env, home = o.home ?? os.homedir()
  if (env.RW_AGENT_CACHE_DIR) return path.resolve(env.RW_AGENT_CACHE_DIR)
  const base = (o.platform ?? process.platform) === 'darwin' ? path.join(home, 'Library', 'Caches') : env.XDG_CACHE_HOME ? path.resolve(env.XDG_CACHE_HOME) : path.join(home, '.cache')
  return path.join(base, 'emergence-workbench', 'agents')
}

/** 실제 자리. 맥의 대소문자 접기까지 (격리 규칙과 맞게, fs.realpathSync.native) */
const realNative = (p: string) => fs.realpathSync.native(p)

/**
 * 저장소 하나의 Lean 폴더를 만들고 실제 자리를 돌려준다. 만들지 못하거나, 링크거나, 앱 설정 폴더 · 작업 폴더와 겹치면 없음.
 * repo 와 own 은 agentSandbox.leanRepoFor 의 답이다 (repo: 실제 경로, worktree 면 본 폴더. own: 같은 경로에 다른 저장소가 왔을 때 폴더를 가르는 이름).
 * worktree 의 작업 폴더는 cwd 로 따로 받아 겹침을 본다
 */
export function leanDirFor(repo: string, configDir: string, root = agentCacheDir(), cwd = repo, own = ''): string | undefined {
  try {
    const key = realNative(repo), all = path.join(root, 'lean')
    if (key !== repo) return undefined // 저장소를 정한 뒤에 그 자리가 링크로 바뀌었다
    fs.mkdirSync(all, { recursive: true })
    const base = realNative(all)
    const config = fs.existsSync(configDir) ? realNative(configDir) : path.resolve(configDir)
    if ([config, key, realNative(cwd)].some((d) => isInside(d, base) || isInside(base, d))) return undefined
    const dir = path.join(base, `${path.basename(key).replace(/[^\w.-]/g, '-')}-${crypto.createHash('sha256').update(key + own).digest('hex').slice(0, 10)}`)
    // 사용자가 폴더를 지운 뒤 남은 링크는 치우고 진짜 폴더로 다시 만든다 (그래야 그 저장소가 영영 막히지 않는다). lean/ 에는 어떤 격리도 쓰지 못해 링크는 사용자만 만들 수 있다
    try { if (fs.lstatSync(dir).isSymbolicLink()) fs.unlinkSync(dir) } catch { /* 없음 */ }
    fs.mkdirSync(dir, { recursive: true })
    if (!fs.lstatSync(dir).isDirectory()) return undefined
    const keep = path.join(dir, KEEP)
    if (!fs.existsSync(keep)) fs.writeFileSync(keep, `Lean packages for ${key}. Delete this whole folder while no conversation is running; it is downloaded again.\n`, { flag: 'wx' })
    return fs.lstatSync(keep).isFile() ? dir : undefined
  } catch { return undefined }
}

/** 명령이 받는 환경 변수. MATHLIB_CACHE_DIR: 미리 지은 Mathlib 파일을 받는 자리 (정하지 않으면 격리가 막는 ~/.cache/mathlib) */
export const leanEnv = (dir: string): Record<string, string> => ({ RW_LEAN_DIR: dir, MATHLIB_CACHE_DIR: path.join(dir, 'mathlib-cache') })
