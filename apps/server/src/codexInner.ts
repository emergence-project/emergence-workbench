/**
 * 격리된 Codex 연구 대화의 쓰는 폴더 안에 이미 있는 저장소의 `.git`을 찾는다 (명세 138, 12/25 사용자 「연구 대화만 풀기로 하자」).
 * 무늬로 막으면 Codex가 폴더의 이름 바꾸기 · 지우기까지 모두 막는다. 경로를 하나씩 적으면 그 `.git`과 그 위 폴더만 묶인다.
 * 하나라도 확인하지 못하면 undefined: 부르는 쪽이 전처럼 무늬로 막는다 (codexProfile.ts).
 * 못 보는 것: 대화를 연 뒤에 생긴 저장소, 이름이 `.git`이 아니고 가리키는 `.git` 파일도 없는 본체(bare). bare는 무늬로도 막지 못하던 것이다
 */
import fs from 'node:fs'
import path from 'node:path'
import { within } from './agentPlaces.js'
import { gitRun, GIT_TIMEOUT, gitlinksIn } from './git.js'
import { realAt } from './envFolderParts.js'

/** roots = 훑은 폴더. deny = 이미 있는 안쪽 `.git`: 읽지도 못한다 (로그인이 적혀 있을 수 있다). read = 이름이 다른 본체. missing = 등록됐지만 받지 않은 하위 저장소의 자리: `.git`이 생기지 못하게 한다 */
export interface InnerGits { roots: string[]; deny: string[]; read: string[]; missing: string[] }

const LIMIT = { dirs: 10_000, gits: 100 }
const isGit = (name: string) => name.toLowerCase() === '.git'
const strict = (dir: string, p: string) => p !== dir && within(p, dir)

/** `.git` 파일이 가리키는 본체와, 본체가 함께 쓰는 곳. 읽지 못하면 던진다 */
async function bodyOf(file: string): Promise<string[]> {
  if ((await fs.promises.stat(file)).size > 64 * 1024) throw new Error('not a git file')
  const m = /^gitdir:\s*(.+)$/m.exec(await fs.promises.readFile(file, 'utf8'))
  if (!m) return []
  const dir = path.resolve(path.dirname(file), m[1]!.trim())
  const common = await fs.promises.readFile(path.join(dir, 'commondir'), 'utf8').then((s) => [path.resolve(dir, s.trim())], (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e })
  return [dir, ...common]
}

/** 이 폴더가 든 저장소의 `.git` (폴더 자신이나 그 위). 없으면 undefined */
function gitAbove(dir: string): string | undefined {
  for (let d = dir; ; d = path.dirname(d)) {
    const at = path.join(d, '.git')
    if (fs.lstatSync(at, { throwIfNoEntry: false })) return at
    if (d === path.dirname(d)) return undefined
  }
}

export async function innerGits(dirs: string[], limit = LIMIT): Promise<InnerGits | undefined> {
  const roots = [...new Set(dirs)].filter((d, _, all) => !all.some((o) => strict(o, d)))
  const deny: string[] = [], bodies: string[] = []
  try {
    let level = roots, seen = 0
    while (level.length) {
      if ((seen += level.length) > limit.dirs) return undefined
      const next: string[] = []
      for (let i = 0; i < level.length; i += 32) await Promise.all(level.slice(i, i + 32).map(async (dir) => {
        for (const e of await fs.promises.readdir(dir, { withFileTypes: true })) {
          const at = path.join(dir, e.name)
          if (!isGit(e.name)) { if (e.isDirectory()) next.push(at); continue } // 링크는 폴더로 세지 않는다
          const top = roots.includes(dir) // 뿌리의 것은 codexProfile.ts가 이름으로 막는다. 가리키는 본체만 본다
          if (!top) deny.push(at)
          if (e.isSymbolicLink()) bodies.push(await fs.promises.realpath(at))
          else if (e.isFile()) bodies.push(...await bodyOf(at))
        }
      }))
      if (deny.length > limit.gits) return undefined
      level = next
    }
    // 색인에 하위 저장소로 등록된 자리. .gitmodules는 대화가 고칠 수 있어 보지 않는다
    const repos = [...new Set([...roots.map(gitAbove).filter((p): p is string => !!p), ...deny])], missing: string[] = []
    for (let i = 0; i < repos.length; i += 8) await Promise.all(repos.slice(i, i + 8).map(async (at) => {
      const top = path.dirname(at)
      const listed = await gitRun(['-c', 'core.fsmonitor=false', `--git-dir=${at}`, `--work-tree=${top}`, 'ls-files', '-s', '-z'], { timeout: GIT_TIMEOUT.remote, unsetEnv: ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'] })
      for (const link of gitlinksIn(listed)) {
        const sub = path.join(top, link)
        if (roots.some((r) => strict(r, sub)) && !deny.some((d) => path.dirname(d) === sub)) missing.push(sub)
      }
    }))
    const inside = (p: string) => roots.some((r) => strict(r, p))
    const read = [...new Set(bodies.flatMap((p) => [p, realAt(p)]))].filter((p) => inside(p) && !deny.includes(p))
    return deny.length + read.length + missing.length > limit.gits ? undefined : { roots, deny: deny.sort(), read: read.sort(), missing: missing.sort() }
  } catch { return undefined }
}
