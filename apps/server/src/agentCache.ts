/**
 * 격리된 연구 대화가 Lean 꾸러미(Mathlib 등)와 도구의 캐시(파이썬 꾸러미 등, 12/25 명세 136)를 두는 저장소 밖의 폴더 (12/23, 명세 125 PR 2).
 * Claude Code의 셸 격리는 작업 폴더 아래 모든 .git/hooks · .git/config 쓰기를 막아, Lake가 .lake/packages 안에 저장소를 받지 못한다.
 * 그 보호는 두고, 격리(agentSandbox.ts)의 쓰기를 이 폴더 하나에만 더 연다. 에이전트는 .lake/packages를 여기로 링크한다.
 * - 작업 폴더마다 따로다 (worktree 도): 한 저장소의 대화가 다른 저장소의 꾸러미를 바꾸면, 거짓 증명이 맞는 것으로 나올 수 있다
 * - 폴더 자체를 링크로 바꿔 놓으면 다음 격리가 그 링크의 자리를 열게 된다. 그래서 고치지 못하는 파일(KEEP)을 안에 두고
 *   (격리는 막은 파일의 위 폴더를 옮기거나 지우지 못하게 한다), 링크인 폴더는 열지 않는다
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isInside, readJsonKeepingCorrupt, writeAtomic } from './fsutil.js'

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

/** 지우고 같은 이름으로 다시 만들면 달라지는 값. 리눅스는 inode 를 곧 다시 쓰므로 만든 시각도 본다 (맥은 inode 를 다시 쓰지 않고, 만든 시각은 touch 로 바뀐다) */
const inode = (s: fs.Stats) => (process.platform === 'darwin' ? `${s.ino}` : `${s.ino}:${s.birthtimeMs}`)
/** 작업 폴더가 그때 그 저장소인지 견주는 값: 폴더와 .git 의 inode (.git 이 링크면 가리키는 곳도). .git 이 없으면 없다고 적는다 */
function repoId(at: string): string {
  const dotGit = path.join(at, '.git'), l = fs.lstatSync(dotGit, { throwIfNoEntry: false })
  const target = l?.isSymbolicLink() ? fs.statSync(dotGit, { throwIfNoEntry: false }) : undefined
  return [inode(fs.statSync(at)), l ? inode(l) : 'none', ...(target ? [inode(target)] : [])].join(' ')
}

/** lean-repos.json 의 한 줄 (열쇠: 작업 폴더의 실제 경로). id: repoId, dir: lean/ 안의 폴더 이름 */
interface LeanPin { id: string; dir: string }

/**
 * 작업 폴더의 Lean 폴더를 만들고 실제 자리를 돌려준다. 만들지 못하거나, 링크거나, 앱 설정 폴더 · 작업 폴더와 겹치면 없음.
 * 규칙은 하나다: 있던 폴더는 기록이 있고 모두 맞을 때만 준다. 그 밖에는(기록 없음 · 깨짐 · 옛 형식 · 다른 저장소) 모두 새 폴더다.
 * - 기록은 에이전트가 읽지도 쓰지도 못하는 앱 설정 폴더의 lean-repos.json 에 둔다
 * - 폴더 이름은 무작위로 짓고 기록에만 있다. 경로에서 계산하지 않으므로, 기록을 잃어도 앞 저장소의 폴더로 돌아가는 길이 없다
 * - .git 의 내용은 읽지 않는다: 에이전트가 고칠 수 있어, 그것을 보고 다른 저장소의 폴더를 주면 꾸며서 열 수 있다. 그래서 worktree 도 본 폴더와 나누지 않는다
 */
export function leanDirFor(cwd: string, configDir: string, root = agentCacheDir()): string | undefined {
  try {
    const at = realNative(cwd), all = path.join(root, 'lean')
    fs.mkdirSync(all, { recursive: true })
    const base = realNative(all)
    const config = fs.existsSync(configDir) ? realNative(configDir) : path.resolve(configDir)
    if (isInside(at, config)) return undefined // 에이전트가 기록을 고칠 수 있는 자리
    if ([config, at].some((d) => isInside(d, base) || isInside(base, d))) return undefined

    const file = path.join(config, 'lean-repos.json'), read = readJsonKeepingCorrupt<Record<string, LeanPin>>(file)
    const pins = read && typeof read === 'object' && !Array.isArray(read) ? read : {}
    const id = repoId(at), old = pins[at]
    const kept = old?.id === id && typeof old.dir === 'string' && /^[\w.-]+-[0-9a-f]{16}$/.test(old.dir) ? old.dir : undefined
    const name = kept ?? `${path.basename(at).replace(/[^\w.-]/g, '-')}-${crypto.randomBytes(8).toString('hex')}`
    if (!kept) writeAtomic(file, `${JSON.stringify({ ...pins, [at]: { id, dir: name } }, null, 2)}\n`)

    const dir = path.join(base, name)
    // 사용자가 폴더를 지운 뒤 남은 링크는 치우고 진짜 폴더로 다시 만든다 (그래야 그 저장소가 영영 막히지 않는다). lean/ 에는 어떤 격리도 쓰지 못해 링크는 사용자만 만들 수 있다
    try { if (fs.lstatSync(dir).isSymbolicLink()) fs.unlinkSync(dir) } catch { /* 없음 */ }
    fs.mkdirSync(dir, { recursive: true })
    if (!fs.lstatSync(dir).isDirectory()) return undefined
    const keep = path.join(dir, KEEP)
    if (!fs.existsSync(keep)) fs.writeFileSync(keep, `Lean packages for ${at}. Delete this whole folder while no conversation is running; it is downloaded again.\n`, { flag: 'wx' })
    return fs.lstatSync(keep).isFile() ? dir : undefined
  } catch { return undefined }
}

/** 명령이 받는 환경 변수. MATHLIB_CACHE_DIR: 미리 지은 Mathlib 파일을 받는 자리 (정하지 않으면 격리가 막는 ~/.cache/mathlib) */
export const leanEnv = (dir: string): Record<string, string> => ({ RW_LEAN_DIR: dir, MATHLIB_CACHE_DIR: path.join(dir, 'mathlib-cache') })

/**
 * 파이썬 도구의 캐시를 같은 폴더로 돌리는 환경 변수 (12/25 명세 136 바꿀 것 3). 격리는 홈을 열지 않아, 꾸러미를 받는 pip · uv가 홈의 캐시에 쓰다 막혔다.
 * 새 폴더를 열지 않고 이 작업 폴더의 폴더(leanDirFor) 안에 둔다: 격리의 쓰기와 읽기가 이미 열려 있고, 다른 저장소의 대화가 받은 꾸러미를 바꿔 놓지 못한다.
 * 캐시만 옮긴다. 깔린 것을 찾는 자리(XDG_CACHE_HOME · PYTHONUSERBASE · uv가 받은 파이썬)는 바꾸지 않는다: 홈에 이미 깔린 꾸러미 · 브라우저 · 모형을 못 찾게 된다.
 * matplotlib은 그대로 둔다: MPLCONFIGDIR은 캐시만이 아니라 설정 폴더도 옮겨, 홈의 matplotlibrc · 스타일을 읽지 않게 된다 (12/25 검토). 캐시를 못 쓰면 경고만 내고 임시 폴더를 쓴다
 * 꾸러미가 깔리는 곳은 작업 폴더 안의 가상 환경이다 (홈에 까는 `pip install --user`는 전처럼 격리가 막는다)
 */
export const toolCacheEnv = (dir: string): Record<string, string> => {
  const at = (sub: string) => path.join(dir, 'tools', sub)
  return { PIP_CACHE_DIR: at('pip'), UV_CACHE_DIR: at('uv') }
}
/** 격리된 쓰는 연구 대화의 명령이 받는 것 모두: Lean과 도구 캐시 */
export const cacheEnv = (dir: string): Record<string, string> => ({ ...leanEnv(dir), ...toolCacheEnv(dir) })

/** Lean 프로젝트인지: 맨 위부터 세 단계 아래까지 lakefile · lean-toolchain이 있다 (예: code/lean/lakefile.lean).
 *  격리 안내의 Lake 문단을 이런 저장소에만 준다 (안내 글이 Lean을 쓰지 않는 연구에 늘지 않게). 숨은 폴더 · 꾸러미 폴더와 링크는 따라가지 않고,
 *  대화를 열 때마다 부르므로 폴더를 LEAN_SCAN개까지만 본다 */
const LEAN_MARKS = ['lakefile.lean', 'lakefile.toml', 'lean-toolchain']
const LEAN_SKIP = new Set(['node_modules', 'build', 'dist', 'venv', '__pycache__'])
const LEAN_DEPTH = 3, LEAN_SCAN = 400
export const isLeanProject = (repo: string): boolean => scanFor(repo, (name) => LEAN_MARKS.includes(name))
/** 폴더를 얕게 훑어 이름이 맞는 파일이 있는지 */
function scanFor(repo: string, hit: (name: string) => boolean): boolean {
  // 너비 우선: 넓은 폴더 하나가 셀 몫을 다 써서 얕은 Lean 폴더를 가리지 않게
  let level = [repo], left = LEAN_SCAN
  for (let depth = 0; depth <= LEAN_DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const dir of level) {
      if (left-- <= 0) return false
      let entries: fs.Dirent[]
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
      if (entries.some((e) => (e.isFile() || e.isSymbolicLink()) && hit(e.name))) return true
      for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && !LEAN_SKIP.has(e.name)) next.push(path.join(dir, e.name))
    }
    level = next
  }
  return false
}

/** 사용자의 말에 Lean이 나오는지: 아직 Lean이 없는 저장소에서 처음 Lean을 놓는 차례 (lake init · Mathlib 받기)에도 Lake 문단을 준다.
 *  대화를 여는 말에만 듣는다 (안내는 대화를 열 때 한 번 만든다) */
export const mentionsLean = (text: string): boolean => /\b(lean4?|lake(file)?|mathlib4?)\b/i.test(text)

/**
 * 파이썬을 쓰는 프로젝트인지: 같은 깊이 안에 .py · 노트북 · 꾸러미 목록이 있거나, 대화를 여는 말에 나온다 (12/25 명세 136 검토).
 * 맥의 격리 안에서 pip의 인증서 확인이 실패하는 것을 이런 대화에만 미리 알린다 (researchBrief.ts PIP_CERT_BRIEF): Lake 문단처럼, 쓰지 않는 연구의 안내가 늘지 않게
 */
export const isPythonProject = (repo: string): boolean => scanFor(repo, (name) => /\.(py|ipynb)$|^(pyproject\.toml|requirements[\w.-]*\.txt|uv\.lock)$/.test(name))
export const mentionsPython = (text: string): boolean => /\b(python3?|pip3?|venv|conda|jupyter|numpy|scipy|pandas|matplotlib)\b|\.(py|ipynb)\b/i.test(text)
/** 대화를 열 때 안내가 받는 것: 이 프로젝트가 쓰는 도구 (agentChatsRun.ts) */
export const projectTools = (repo: string, text: string): { lean: boolean; python: boolean } => ({ lean: isLeanProject(repo) || mentionsLean(text), python: isPythonProject(repo) || mentionsPython(text) })
