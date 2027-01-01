/**
 * Antigravity(agy acp) 대화가 앱의 허락을 지나게 한다 (12/29). agy는 앱에 묻기 전에 제 설정을 먼저 본다: 사용자가 터미널용으로 적은 허용 규칙이 있거나
 * 자동 모드로 시작하면 읽기 전용 대화도 묻지 않고 고쳤다.
 * - 설정: 앱이 띄울 때만 읽는 설정 폴더(--cli_dir_name)를 따로 둔다. 사용자의 설정을 옮기되 허용 규칙은 빼고, 모든 도구를 묻는 strict로 정한다. 막기 · 묻기 규칙은 그대로다.
 *   agy의 --settings는 acp 앞에 붙이면 말없이 무시된다(1.6.4에서 확인). 사용자의 설정 파일은 고치지 않는다.
 * - 저장소가 정한 실행: agy는 저장소의 훅과 MCP 서버를 묻지 않고 띄운다(CLI에는 끄는 설정이 없다). 있으면 띄우기 전에 사용자에게 묻고, 허락한 내용이 그대로면 다시 묻지 않는다.
 * - 앱 도구의 설명: agy가 적어 둔 것을 스스로 읽는다. 그 읽기만 묻지 않는다 (agyToolDoc).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { RunInput } from './agentRun.js'
import { REPO_HOOKS } from './critical.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'

export const AGY_ID = 'x-Antigravity'
/** agy가 앱 아래에서만 쓰는 설정 폴더의 이름 (~/.gemini/antigravity-cli/ 안) */
const DIR = 'emergence-workbench'
const TRUST = 'agy-trust.json'

type Json = Record<string, unknown>
const isRec = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
const rec = (v: unknown): Json => (isRec(v) ? v : {})
const readJson = (file: string): Json => { try { return rec(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { return {} } }

/** 앱 아래의 설정: 사용자의 것에서 앱의 허락을 건너뛰게 하는 것만 바꾼다 */
export function agySettings(user: Json): Json {
  const { allow: _allow, ...rules } = rec(user.permissions)
  return { ...user, permissions: rules, toolPermission: 'strict', agentMode: '' }
}

/** agy acp에 더할 인자. 설정을 쓰지 못하면 던진다: 묻지 않는 agy를 띄우지 않는다 */
export function agyArgs(home = os.homedir()): string[] {
  const base = path.join(home, '.gemini', 'antigravity-cli')
  const dir = path.join(base, DIR)
  fs.mkdirSync(dir, { recursive: true })
  writeAtomic(path.join(dir, 'settings.json'), JSON.stringify(agySettings(readJson(path.join(base, 'settings.json'))), null, 2) + '\n')
  return ['--cli_dir_name', DIR]
}

/**
 * agy가 대화를 열 때마다 적는 앱 도구의 설명 파일인가 (~/.gemini/antigravity-cli/mcp/<앱 서버>/<도구>.json). agy는 도구를 부르기 전에 이것을 읽는다.
 * 묻지 않고 읽게 하는 곳은 이 폴더에 바로 든 .json 파일뿐이다. 링크를 따라간 실제 자리로 보아, 다른 곳을 가리키면 묻는다
 */
export function agyToolDoc(file: string, server: string, home = os.homedir()): boolean {
  if (!path.isAbsolute(file) || path.extname(file) !== '.json') return false
  try { return path.dirname(fs.realpathSync(file)) === path.join(fs.realpathSync(home), '.gemini', 'antigravity-cli', 'mcp', server) && fs.lstatSync(file).isFile() } catch { return false }
}

/** agy가 작업 폴더에서 저장소의 맨 위까지 올라가며 읽는 폴더와, 그 안에서 묻지 않고 실행되는 것 */
const FOLDERS = ['.agents', '.agent', '_agents', '_agent']
const RUNS = ['hooks.json', 'mcp_config.json', 'plugins.json', 'plugins']
const AGY_RUNS = FOLDERS.flatMap((f) => RUNS.map((n) => path.join(f, n)))

export function foldersUp(cwd: string): string[] {
  const all: string[] = []
  for (let d = cwd; ; d = path.dirname(d)) {
    all.push(d)
    if (fs.existsSync(path.join(d, '.git'))) return all
    if (path.dirname(d) === d) return [cwd] // 저장소가 아니면 작업 폴더만 본다
  }
}

/** 저장소가 정한 실행 파일들과 그 내용의 지문. again = 지문으로 다 담지 못해(다른 곳을 가리키는 목록, 너무 큰 플러그인) 열 때마다 묻는다 */
export function repoRuns(cwd: string, spots: readonly string[] = AGY_RUNS): { files: string[]; hash: string; again: boolean } | undefined {
  const root = fs.realpathSync(cwd)
  const files: string[] = []
  const sum = crypto.createHash('sha256')
  let again = false
  let left = 2000
  const add = (at: string) => {
    if (left-- <= 0) { again = true; return }
    let dir = false
    try { dir = fs.statSync(at).isDirectory() } catch { again = true; return }
    if (dir) { for (const n of fs.readdirSync(at).sort()) add(path.join(at, n)); return }
    sum.update(`${at}\0`)
    try { sum.update(fs.readFileSync(at)) } catch { again = true }
    sum.update('\0')
  }
  for (const d of foldersUp(root)) for (const spot of spots) {
    const at = path.join(d, spot)
    if (!fs.existsSync(at)) continue
    files.push(path.relative(root, at))
    if (/(?:^|[\\/])(?:plugins\.json|opencode\.jsonc?)$/.test(spot)) again = true
    add(at)
  }
  return files.length ? { files, hash: sum.digest('hex'), again } : undefined
}

/** 저장소가 정한 실행이 있으면 띄우기 전에 묻는다. 거절하면 까닭을 알리고 열지 않는다 */
export async function agyRepoOk(input: Pick<RunInput, 'cwd' | 'canUseTool'>, configDir?: string, who: { name: string; spots?: readonly string[]; trust: string } = { name: 'Antigravity', trust: TRUST }): Promise<void> {
  const found = repoRuns(input.cwd, who.spots)
  if (!found) return
  const { name } = who
  const file = configDir && path.join(configDir, who.trust)
  const root = fs.realpathSync(input.cwd)
  if (file && !found.again && readJson(file)[root] === found.hash) return
  const d = await input.canUseTool(t(...REPO_HOOKS), { [t(`${name}가 묻지 않고 실행할 파일`, `Files ${name} will run without asking`)]: found.files })
  if (!d.allow) throw new Error(t(`이 저장소에는 ${name}가 묻지 않고 실행하는 파일이 있어 대화를 열지 않았습니다: ${found.files.join(', ')}. 내용을 확인하고 허락하거나, 다른 에이전트로 대화를 여세요`, `This repository has files that ${name} runs without asking, so the conversation was not opened: ${found.files.join(', ')}. Check them and allow it, or use another agent`))
  // 허락은 카드를 띄운 때의 내용에 한 것이다: 답을 기다리는 사이 바뀌었으면 다시 묻는다
  if (repoRuns(input.cwd, who.spots)?.hash !== found.hash) return agyRepoOk(input, configDir, who)
  if (file && !found.again) writeAtomic(file, JSON.stringify({ ...readJson(file), [root]: found.hash }, null, 2) + '\n')
}
