/**
 * 격리된 Codex 연구 대화의 쓰는 폴더 안에 이미 있는 저장소의 `.git`을 찾는다 (명세 138, 12/25 사용자 「연구 대화만 풀기로 하자」).
 * 무늬로 막으면 Codex가 폴더의 이름 바꾸기 · 지우기까지 모두 막는다. 경로를 하나씩 적으면 그 `.git`과 그 위 폴더만 묶인다.
 * 하나라도 확인하지 못하면 undefined: 부르는 쪽이 전처럼 무늬로 막는다 (codexProfile.ts).
 * 못 보는 것: 대화를 연 뒤에 생긴 저장소, 안쪽 저장소가 등록만 한 하위 저장소의 자리, 이름이 `.git`이 아니고 가리키는 `.git` 파일도 없는 본체(bare). bare는 무늬로도 막지 못하던 것이다
 *
 * 여기서 본 저장소는 뿌리의 것도 앞선 대화가 썼을 수 있다(커밋하는 대화, 폴더를 다르게 연 대화). 그래서 어느 저장소의 설정으로도 git을 돌리지 않는다:
 * 뿌리의 색인 파일만 빈 저장소의 git에게 읽힌다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { within } from './agentPlaces.js'
import { gitRun, GIT_TIMEOUT, gitlinksIn } from './git.js'
import { realAt } from './envFolderParts.js'

/** roots = 훑은 폴더. deny = 이미 있는 안쪽 `.git`: 읽지도 못한다 (로그인이 적혀 있을 수 있다). read = 이름이 다른 본체. missing = 뿌리의 저장소에 등록됐지만 받지 않은 하위 저장소의 자리: `.git`이 생기지 못하게 한다 */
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

/** 이 `.git`의 색인에 하위 저장소로 등록된 경로. 읽지 못하면 던진다. 접힌 색인(sparse)의 폴더는 펴지 못하지만, git은 하위 저장소가 든 폴더를 접지 않는다 */
async function linksOf(at: string, empty: string): Promise<string[]> {
  const [dir, common = dir] = (await fs.promises.stat(at)).isFile() ? await bodyOf(at) : [at]
  if (!dir || !common) throw new Error('not a git file')
  await fs.promises.access(path.join(dir, 'HEAD'))
  // 빈 저장소는 SHA-1이다: 다른 해시의 색인은 틀리게 읽고도 성공한다
  if (/objectformat\s*=\s*"?(?!sha1\b)/i.test(await fs.promises.readFile(path.join(common, 'config'), 'utf8'))) throw new Error('other object format')
  const index = path.join(dir, 'index')
  if (!fs.lstatSync(index, { throwIfNoEntry: false })) return []
  const unsetEnv = Object.keys(process.env).filter((k) => k.toUpperCase().startsWith('GIT_'))
  return gitlinksIn(await gitRun(['-c', 'core.fsmonitor=false', '--literal-pathspecs', `--git-dir=${empty}`, `--work-tree=${empty}`, 'ls-files', '-s', '-z'], {
    timeout: GIT_TIMEOUT.read, unsetEnv, env: { GIT_INDEX_FILE: index, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
  }))
}

/** 디스크에 있는 데까지는 디스크의 이름으로 (맥은 대소문자가 달라도 같은 폴더다) */
function onDisk(p: string): string {
  if (fs.lstatSync(p, { throwIfNoEntry: false }) || p === path.dirname(p)) return realAt(p)
  return path.join(onDisk(path.dirname(p)), path.basename(p))
}

async function missingIn(repos: string[], roots: string[], deny: string[]): Promise<string[]> {
  if (!repos.length) return []
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-inner-'))
  try {
    for (const d of ['objects', 'refs']) fs.mkdirSync(path.join(empty, d))
    fs.writeFileSync(path.join(empty, 'HEAD'), 'ref: refs/heads/main\n')
    const subs = (await Promise.all(repos.map(async (at) => (await linksOf(at, empty)).map((l) => onDisk(path.join(path.dirname(at), l)))))).flat()
    return [...new Set(subs)].filter((s) => roots.some((r) => strict(r, s)) && !deny.some((d) => path.dirname(d) === s))
  } finally { fs.rmSync(empty, { recursive: true, force: true }) }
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
    // 뿌리의 색인에 하위 저장소로 등록된 자리. .gitmodules는 대화가 고칠 수 있어 보지 않는다
    const missing = await missingIn([...new Set(roots.map(gitAbove).filter((p): p is string => !!p))], roots, deny)
    const inside = (p: string) => roots.some((r) => strict(r, p))
    const read = [...new Set(bodies.flatMap((p) => [p, realAt(p)]))].filter((p) => inside(p) && !deny.includes(p))
    return deny.length + read.length + missing.length > limit.gits ? undefined : { roots, deny: deny.sort(), read: read.sort(), missing: missing.sort() }
  } catch { return undefined }
}
