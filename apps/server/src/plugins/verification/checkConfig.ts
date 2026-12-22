/**
 * 프로젝트의 검사 명령 (명세 123 차례 3): 연구 저장소의 workbench/verification.yaml이 정본이다.
 * 여기서는 읽고 지문을 만들 뿐 돌리지 않는다. 지문에는 명령, 도구 폴더의 모든 파일, Lean 판과 꾸러미를 정하는 파일이 든다:
 * 하나라도 바뀌면 사용자가 다시 허락해야 돈다. 도구는 폴더로만 적는다(같은 폴더에 둔 파일을 도구가 불러올 수 있다).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { z } from 'zod'
import { isInside } from '../../fsutil.js'
import { t } from '../../i18n.js'
import { fileSha } from '../../taskRuns.js'

export const CHECK_CONFIG = 'workbench/verification.yaml'
const Config = z.object({ check: z.array(z.string().min(1).max(1000)).min(1).max(30), tools: z.array(z.string().min(1)).min(1).max(20), lean: z.string().min(1) }).strict()
/** Lean 폴더에서 무엇을 받아 어떻게 지을지 정하는 파일: 검사 도구처럼 허락에 든다 */
const LEAN_SETUP = ['lakefile.lean', 'lakefile.toml', 'lake-manifest.json', 'lean-toolchain']
const MAX_FILES = 5000

/** 명령을 찾는 자리. 사용자의 셸 설정을 따르지 않는다 */
export const commandPath = (home = os.homedir()): string[] => [path.join(home, '.elan/bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']

export interface CheckSetup { command: string[]; /** 명령의 실제 자리 */ program: string; tools: string[]; lean: string; files: Record<string, string>; print: string }
export type ReadCheck = { config: 'missing' } | { config: 'broken'; error: string } | { config: 'ready'; setup: CheckSetup }

class Broken extends Error {}
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

/** 저장소 안의 진짜 폴더. 링크와 저장소 밖은 받지 않는다 */
function folder(repo: string, rel: string): string {
  const at = path.resolve(repo, rel)
  if (path.isAbsolute(rel) || at === path.resolve(repo) || !isInside(repo, at)) throw new Broken(t(`저장소 안의 폴더가 아님: ${rel}`, `Not a folder inside the repository: ${rel}`))
  let st: fs.Stats | undefined
  try { st = fs.statSync(at) } catch { /* 아래에서 알린다 */ }
  if (!st?.isDirectory()) throw new Broken(t(`폴더가 없음: ${rel}`, `No such folder: ${rel}`))
  if (fs.realpathSync(at) !== path.join(fs.realpathSync(repo), path.relative(path.resolve(repo), at))) throw new Broken(t(`링크를 거치는 폴더: ${rel}`, `The folder goes through a link: ${rel}`))
  return at
}

/** 폴더 아래의 파일 모두 (차례대로). 링크가 있으면 거절한다: 지문을 뜬 것과 다른 파일을 돌릴 수 있다 */
export function filesIn(repo: string, dir: string, skip: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = []
  const walk = (at: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (skip.has(e.name)) continue
      const p = path.join(at, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) out.push(path.relative(repo, p).split(path.sep).join('/'))
      else throw new Broken(t(`보통 파일이 아님(링크 등): ${path.relative(repo, p)}`, `Not a regular file (a link?): ${path.relative(repo, p)}`))
      if (out.length > MAX_FILES) throw new Broken(t(`파일이 ${MAX_FILES}개를 넘음: ${path.relative(repo, dir)}`, `More than ${MAX_FILES} files: ${path.relative(repo, dir)}`))
    }
  }
  walk(dir)
  return out
}
const shaOf = (repo: string, rel: string) => fileSha(path.join(repo, rel))?.sha ?? ''

export function readCheck(repo: string, dirs = commandPath()): ReadCheck {
  let text: string
  try { text = fs.readFileSync(path.join(repo, CHECK_CONFIG), 'utf8') } catch { return { config: 'missing' } }
  try {
    const got = Config.safeParse(YAML.parse(text))
    if (!got.success) throw new Broken(got.error.issues.map((i) => `${i.path.join('.') || CHECK_CONFIG}: ${i.message}`).join('; '))
    const { check: command, tools, lean } = got.data
    const roots = tools.map((d) => folder(repo, d)), leanDir = folder(repo, lean)
    const inTools = (p: string) => roots.some((r) => isInside(r, p))
    const [name = '', ...args] = command
    const program = name.includes('/') ? path.resolve(repo, name) : dirs.map((d) => path.join(d, name)).find((p) => fs.existsSync(p))
    if (!program) throw new Broken(t(`명령을 찾을 수 없음: ${name}`, `Command not found: ${name}`))
    if (name.includes('/') && !inTools(program)) throw new Broken(t(`명령이 tools 폴더 밖에 있음: ${name}`, `The command is outside the tools folders: ${name}`))
    // 명령이 가리키는 저장소의 파일은 지문에 들어야 한다
    for (const a of args) {
      const p = path.resolve(repo, a.replace(/^-[^=]*=/, ''))
      if (isInside(repo, p) && fs.existsSync(p) && fs.statSync(p).isFile() && !inTools(p)) throw new Broken(t(`명령이 쓰는 파일이 tools 폴더 밖에 있음: ${a}`, `A file the command uses is outside the tools folders: ${a}`))
    }
    const paths = [...roots.flatMap((r) => filesIn(repo, r, new Set(['__pycache__']))), ...LEAN_SETUP.map((f) => path.posix.join(lean, f)).filter((f) => fs.existsSync(path.join(repo, f)))]
    const files = Object.fromEntries([...new Set(paths)].sort().map((f) => [f, shaOf(repo, f)]))
    return { config: 'ready', setup: { command, program, tools, lean: path.relative(repo, leanDir).split(path.sep).join('/'), files, print: sha(JSON.stringify([command, program, tools, lean, files])) } }
  } catch (e) {
    return { config: 'broken', error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 지어 둔 것(.lake)의 자국: 파일마다 크기 · 바꾼 때 · 상태가 바뀐 때(ctime) · 번호. Lean은 지어 둔 .olean을 그대로 믿으므로,
 * 앱이 마지막으로 본 뒤에 누가 넣거나 바꾼 것을 알아본다. 내용을 읽지 않아 수만 개여도 1초 안팎이다
 */
export function buildStamp(dir: string): string {
  const out: string[] = []
  const walk = (at: string) => {
    let es: fs.Dirent[]
    try { es = fs.readdirSync(at, { withFileTypes: true }) } catch { return }
    for (const e of es.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(at, e.name)
      if (e.isDirectory()) { walk(p); continue }
      const s = fs.lstatSync(p)
      out.push(`${path.relative(dir, p)}|${s.size}|${s.mtimeMs}|${s.ctimeMs}|${s.ino}`)
    }
  }
  walk(dir)
  return sha(out.join('\n'))
}

/** Lean 코드의 지문: 검사한 뒤에 바뀌었는지 본다. 지은 것(.lake)은 뺀다 */
export function leanHash(repo: string, lean: string): string {
  return sha(JSON.stringify(filesIn(repo, path.join(repo, lean), new Set(['.lake', '.git'])).map((f) => [f, shaOf(repo, f)])))
}
