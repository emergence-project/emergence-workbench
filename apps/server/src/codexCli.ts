// ChatGPT 계정으로 질문에 답하기 (11/8 사용자 "친구가 chatgpt를 유료로 쓴다", "앱에서 간단히 고를 수만 있으면"):
// OpenAI의 Codex CLI는 ChatGPT 계정(Plus 이상)으로 로그인하면 API 크레딧 없이 그 요금제의 사용량을 쓴다.
// 친구 컴퓨터에는 Node · npm이 없으므로 앱이 npm 저장소에서 이 컴퓨터용 Codex 실행 파일 묶음(@openai/codex의 플랫폼판)을 받아
// 앱 설정 폴더 codex/에 풀고(SHA-512를 맞춘다), `codex login`(브라우저가 열린다)과 `codex exec`(읽기 전용)를 그 파일로 부른다.
// 이미 깐 codex(맥의 npm 전역 등)가 있으면 그것을 쓴다. 여럿이면 격리를 시험한 버전이 먼저다. RW_CODEX_BIN이 맨 먼저 (시험은 가짜를 넣는다).
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { OnModel } from './agentRun.js'
import { ownChild, stopChildSurely } from './childStop.js'
import { homeBins, nvmBins } from './homeBins.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { pdfPages } from './pdfText.js'
import { isAppRepo } from './workFolder.js'

export const REGISTRY = 'https://registry.npmjs.org/@openai/codex'
const TIMEOUT_MS = 6 * 60_000
const LOGIN_TIMEOUT_MS = 10 * 60_000

const TRIPLES: Record<string, string> = {
  'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc',
  'darwin-x64': 'x86_64-apple-darwin', 'darwin-arm64': 'aarch64-apple-darwin',
  'linux-x64': 'x86_64-unknown-linux-musl', 'linux-arm64': 'aarch64-unknown-linux-musl',
}
const platformKey = () => `${process.platform}-${process.arch}`
/** 이 컴퓨터의 Codex 묶음 안 폴더 이름 (vendor/<이것>/bin/codex) */
export const codexTriple = () => TRIPLES[platformKey()]
const exe = (name: string) => process.platform === 'win32' ? `${name}.exe` : name

const ownDir = (configDir: string) => path.join(configDir, 'codex')
/** 앱이 받아 둔 codex 실행 파일 */
export function ownCodexBin(configDir: string): string | undefined {
  const triple = TRIPLES[platformKey()]
  if (!triple) return undefined
  const p = path.join(ownDir(configDir), 'package', 'vendor', triple, 'bin', exe('codex'))
  return fs.existsSync(p) ? p : undefined
}

const runnable = (p: string) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() } catch { return false } }

/** 맥의 ChatGPT 앱 안에 든 codex (routes/setup.ts의 BUNDLED_CODEX와 같은 곳) */
const CHATGPT_APP_CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'

/** 쓸 수 있는 codex를 보는 차례대로: 앱이 받은 것 → PATH → npm 전역 · Homebrew → 홈의 다른 설치 폴더 → 맥 ChatGPT 앱 안. 같은 파일을 가리키는 링크는 하나로 (윈도우의 npm 껍데기 codex.cmd는 셸이 있어야 해서 쓰지 않는다) */
function codexBins(configDir: string): string[] {
  const own = ownCodexBin(configDir), home = os.homedir()
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter), path.join(home, '.npm-global/bin'), '/opt/homebrew/bin', '/usr/local/bin', ...homeBins(home), ...nvmBins(home)].filter(Boolean)
  const found = [...dirs.map((d) => path.join(d, exe('codex'))), ...(process.platform === 'darwin' ? [CHATGPT_APP_CODEX] : [])].filter(runnable)
  const seen = new Set<string>()
  return [...(own ? [own] : []), ...found].filter((p) => { const real = fs.realpathSync(p); return !seen.has(real) && !!seen.add(real) })
}

let preferred: readonly string[] = []
/** 먼저 쓸 버전의 앞자리: 앱이 켜질 때 codexBox.ts의 CODEX_TESTED를 넘긴다 (app.ts). 여기서 바로 불러오면 두 파일이 서로 물린다 */
export function preferCodex(versions: readonly string[]): void { preferred = versions }

/**
 * 쓸 codex: RW_CODEX_BIN → 격리를 시험한 버전(preferCodex) 가운데 첫째 → 그런 것이 없으면 그냥 첫째.
 * 서비스의 PATH는 터미널과 달라, 첫째만 보면 옛 Homebrew 판이 잡혀 격리가 풀렸다 (12/30). 여기는 고르기만 하고, 격리해도 되는 버전인지는 codexBoxFor가 다시 본다
 */
export function codexBin(configDir: string): string | undefined {
  if (process.env.RW_CODEX_BIN) return process.env.RW_CODEX_BIN
  const bins = codexBins(configDir)
  return (bins.length > 1 && preferred.length ? bins.find((b) => preferred.some((v) => versionOf(b, Date.now(), PICK_TIMEOUT_MS)?.startsWith(`codex-cli ${v}`))) : undefined) ?? bins[0]
}

/** ChatGPT로 로그인했나: CODEX_HOME(기본 ~/.codex)의 auth.json, 없으면 `codex login status`(키체인에 둔 경우). 5초 동안 기억한다 */
let loginSeen: { bin: string; at: number; ok: boolean } | null = null
/** 로그아웃한 뒤: 5초 동안 기억한 답을 버린다 */
export function forgetCodexLogin(): void { loginSeen = null }
export function codexLoggedIn(bin?: string): boolean {
  if (fs.existsSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'auth.json'))) return true
  if (!bin) return false
  if (loginSeen?.bin === bin && Date.now() - loginSeen.at < 5_000) return loginSeen.ok
  const ok = spawnSync(bin, ['login', 'status'], { timeout: 10_000, windowsHide: true, stdio: 'ignore' }).status === 0
  loginSeen = { bin, at: Date.now(), ok }
  return ok
}

/** 갓 받은 실행 파일은 첫 실행이 느리다(Windows 백신 검사 등). 그래서 30초를 기다리고,
 * 실패는 1분만 기억해 다음 확인에서 다시 묻는다. 성공한 버전은 그 파일이 바뀔 때까지 기억한다(brew upgrade는 같은 자리에 새 판을 놓는다). */
const VERSION_TIMEOUT_MS = 30_000
/** 여럿 가운데 고를 때는 짧게: 답 없는 codex 하나가 앱을 오래 멈추지 않게 */
const PICK_TIMEOUT_MS = 10_000
const VERSION_RETRY_MS = 60_000
const versions = new Map<string, { v: string | undefined; at: number; file: string }>()
const fileMark = (p: string): string => { try { const s = fs.statSync(p); return `${fs.realpathSync(p)}:${s.size}:${s.mtimeMs}:${s.ctimeMs}` } catch { return '' } }
export function versionOf(bin: string, now = Date.now(), timeout = VERSION_TIMEOUT_MS): string | undefined {
  const seen = versions.get(bin), file = fileMark(bin)
  if (seen?.file === file && (seen.v !== undefined || now - seen.at < VERSION_RETRY_MS)) return seen.v
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout, windowsHide: true })
  const v = r.status === 0 ? (r.stdout || '').trim().split('\n')[0]?.slice(0, 60) : undefined
  versions.set(bin, { v, at: now, file })
  return v
}

/** 받기 · 로그인 진행 상태 (앱이 도는 동안만, 한 컴퓨터에 하나) */
interface Busy { step: 'install' | 'login'; received: number; total: number }
let busy: Busy | null = null
let lastError: string | null = null

export interface CodexStatus { installed: boolean; version: string | null; login: boolean; busy: Busy | null; error: string | null }
export function codexStatus(configDir: string): CodexStatus {
  const bin = busy?.step === 'install' ? undefined : codexBin(configDir)
  return { installed: !!bin, version: bin ? versionOf(bin) ?? null : null, login: busy?.step === 'login' ? false : codexLoggedIn(bin), busy, error: lastError }
}

interface Dist { tarball: string; integrity: string }
async function platformDist(fetchFn: typeof fetch): Promise<{ version: string; dist: Dist }> {
  const key = platformKey()
  if (!TRIPLES[key]) throw new WorkbenchError(400, t(`이 컴퓨터(${key})용 Codex가 없습니다`, `There is no Codex build for this computer (${key})`))
  const meta = async (v: string): Promise<{ version?: string; dist?: Partial<Dist> }> => {
    const r = await fetchFn(`${REGISTRY}/${v}`, { signal: AbortSignal.timeout(30_000) })
    if (!r.ok) throw new WorkbenchError(502, t(`Codex 정보를 받지 못했습니다 (${r.status})`, `Could not fetch Codex info (${r.status})`))
    return r.json()
  }
  const latest = await meta('latest')
  if (!latest.version) throw new WorkbenchError(502, t('Codex 정보가 비어 있습니다', 'Codex info is empty'))
  const own = await meta(`${latest.version}-${key}`)
  if (!own.dist?.tarball || !own.dist.integrity?.startsWith('sha512-')) throw new WorkbenchError(502, t('Codex 파일 정보가 없습니다', 'Codex file info is missing'))
  return { version: latest.version, dist: { tarball: own.dist.tarball, integrity: own.dist.integrity } }
}

/** 이 컴퓨터용 Codex를 받아 앱 설정 폴더에 푼다 (약 180MB, 풀면 음성 파일을 빼고 400MB 남짓). 끝나면 실행 파일 경로 */
export async function installCodex(configDir: string, fetchFn: typeof fetch = fetch): Promise<string> {
  if (busy) throw new WorkbenchError(409, t('Codex를 받거나 로그인하는 중입니다', 'Codex is already being installed or signed in'))
  busy = { step: 'install', received: 0, total: 0 }
  lastError = null
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-codex-'))
  try {
    const { dist } = await platformDist(fetchFn)
    const res = await fetchFn(dist.tarball, { signal: AbortSignal.timeout(30 * 60_000) })
    if (!res.ok || !res.body) throw new WorkbenchError(502, t(`Codex를 받지 못했습니다 (${res.status})`, `Could not download Codex (${res.status})`))
    busy.total = Number(res.headers.get('content-length')) || 0
    const file = path.join(tmp, 'codex.tgz')
    const hash = crypto.createHash('sha512')
    const b = busy
    const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream<Uint8Array>)
    body.on('data', (c: Buffer) => { hash.update(c); b.received += c.length })
    await pipeline(body, fs.createWriteStream(file))
    if (`sha512-${hash.digest('base64')}` !== dist.integrity) throw new WorkbenchError(502, t('받은 Codex 파일이 맞지 않습니다(SHA-512). 다시 받아 주세요', 'The downloaded Codex file did not match (SHA-512). Try again'))
    // 새 폴더에 푼 뒤 바꾼다: 도중에 끊겨도 쓰던 것이 남는다
    const next = `${ownDir(configDir)}.new`
    fs.rmSync(next, { recursive: true, force: true })
    fs.mkdirSync(next, { recursive: true })
    // 윈도우 10부터 tar.exe(bsdtar)가 들어 있다. 음성 기능 파일은 쓰지 않는다
    const r = spawnSync('tar', ['-xzf', file, '-C', next, '--exclude', '*/voice/*'], { encoding: 'utf8', windowsHide: true, timeout: 10 * 60_000 })
    if (r.status !== 0) throw new WorkbenchError(500, t(`Codex 파일을 풀지 못했습니다: ${(r.stderr || r.error?.message || '').slice(0, 300)}`, `Could not unpack Codex: ${(r.stderr || r.error?.message || '').slice(0, 300)}`))
    fs.rmSync(ownDir(configDir), { recursive: true, force: true })
    fs.renameSync(next, ownDir(configDir))
    versions.clear()
    const bin = ownCodexBin(configDir)
    if (!bin) throw new WorkbenchError(500, t('풀었지만 codex 실행 파일이 없습니다', 'Unpacked, but the codex executable is missing'))
    if (process.platform !== 'win32') fs.chmodSync(bin, 0o755)
    return bin
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e)
    throw e
  } finally {
    busy = null
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** `codex login`: 브라우저에서 ChatGPT 계정으로 로그인하면 끝난다 (10분 안에) */
export function loginCodex(configDir: string): Promise<void> {
  const bin = codexBin(configDir)
  if (!bin) return Promise.reject(new WorkbenchError(409, t('Codex를 먼저 받아 주세요', 'Install Codex first')))
  if (busy) return Promise.reject(new WorkbenchError(409, t('Codex를 받거나 로그인하는 중입니다', 'Codex is already being installed or signed in')))
  busy = { step: 'login', received: 0, total: 0 }
  lastError = null
  return new Promise<void>((resolve, reject) => {
    const p = spawn(bin, ['login'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let err = ''
    p.stderr.on('data', (d: Buffer) => { err += d.toString() })
    p.stdout.resume()
    const timer = setTimeout(() => p.kill(), LOGIN_TIMEOUT_MS)
    const done = (e?: Error) => { clearTimeout(timer); busy = null; if (e) { lastError = e.message; reject(e) } else resolve() }
    p.on('error', (e) => done(new WorkbenchError(500, t(`codex를 실행하지 못했습니다: ${e.message}`, `Could not run codex: ${e.message}`))))
    p.on('close', (code) => { loginSeen = null; return code === 0 ? done()
      : done(new WorkbenchError(502, t(`ChatGPT 로그인이 끝나지 않았습니다${err.trim() ? `: ${err.trim().slice(-300)}` : ''}`, `ChatGPT sign-in did not finish${err.trim() ? `: ${err.trim().slice(-300)}` : ''}`))) })
  })
}

/** 「다른 계정으로」 (11/9): `codex logout`으로 지금 계정을 풀고 다시 로그인한다 */
export function switchCodex(configDir: string): Promise<void> {
  const bin = codexBin(configDir)
  if (!bin) return Promise.reject(new WorkbenchError(409, t('Codex를 먼저 받아 주세요', 'Install Codex first')))
  if (busy) return Promise.reject(new WorkbenchError(409, t('Codex를 받거나 로그인하는 중입니다', 'Codex is already being installed or signed in')))
  spawnSync(bin, ['logout'], { timeout: 10_000, windowsHide: true, stdio: 'ignore' })
  loginSeen = null
  return loginCodex(configDir)
}

/** PDF는 글을 뽑아 질문에 붙인다 (친구 컴퓨터에는 PDF를 읽을 도구가 없다). 글은 앞 40만 자까지 */
export async function fileText(file: string): Promise<string> {
  const MAX = 400_000
  if (!/\.pdf$/i.test(file)) return fs.readFileSync(file, 'utf8').slice(0, MAX)
  const text = await pdfPages(file)
  return text.map((p, i) => `[${t(`${i + 1}쪽`, `page ${i + 1}`)}]\n${p}`).join('\n\n').slice(0, MAX)
}

/** `codex --version`의 답이 --effort가 생긴 0.180 이후인가 */
const hasEffort = (version = ''): boolean => { const [, major, minor] = /(\d+)\.(\d+)\./.exec(version) ?? []; return Number(major) > 0 || Number(minor) >= 180 }

/**
 * 고른 모델 · 노력을 codex exec 인자로 (토론 자리 · 방 참가자). 모델 값은 ACP 목록과 같은 꼴인 「이름/깊이」나 「이름[깊이]」이고(12/26), 깊이가 없으면 노력을 쓴다.
 * 모델에 붙은 깊이는 Codex가 그 모델에 있다고 알린 것이라 그대로 넘기고(max · ultra까지), 따로 고른 노력의 max만 xhigh로 바꾼다
 * 노력은 전용 인자(--effort, 0.180부터)로 넘긴다. 전의 Codex에는 그 인자가 없어 -c로 넘긴다: -c는 0.175부터 곧 없앨 것으로 적혔다
 */
export function codexPickArgs(o: { model?: string; effort?: string; version?: string }): string[] {
  const [, base = o.model, depth] = /^(.+)\[(minimal|low|medium|high|xhigh|max|ultra)\]$/.exec(o.model ?? '') ?? /^(.+)\/([^/]+)$/.exec(o.model ?? '') ?? []
  const effort = depth ?? (o.effort === 'max' ? 'xhigh' : o.effort)
  return [...(base && base !== 'default' ? ['-m', base] : []), ...(effort && /^(minimal|low|medium|high|xhigh|max|ultra)$/.test(effort) ? hasEffort(o.version) ? ['--effort', effort] : ['-c', `model_reasoning_effort="${effort}"`] : [])]
}

/**
 * codex exec이 stderr 머리(두 `--------` 줄 사이)에 적는, 이 실행이 쓰는 모델과 노력 (12/26, codex-cli 0.170으로 확인).
 * 머리 뒤에는 질문 글이 되받아 적히므로 머리만 읽는다. 머리가 없으면 undefined
 */
export function codexUsed(err: string): { model: string; effort?: string } | undefined {
  const head = /^-{8}\r?\n([\s\S]*?)\r?\n-{8}\r?$/m.exec(err)?.[1]
  const of = (key: string) => (head ? new RegExp(`^${key}: (\\S+)`, 'm').exec(head)?.[1] : undefined)
  const model = of('model'), effort = of('reasoning effort')
  return model ? { model, ...(effort && effort !== 'none' && { effort }) } : undefined
}

/**
 * Codex가 쓰려던 모델을 이 ChatGPT 계정이 못 쓴다는 오류면 그 모델 이름 (12/1 피드백 「기록을 에이전트에게 보낼 수 없음」):
 * 요금제가 바뀌거나 모델이 목록에서 빠지면 codex의 기본 모델(config.toml이나 옛 codex에 박힌 것)이 거절된다.
 * 머리(session id)와 되받아 적힌 질문 글은 보지 않고 오류 줄만 본다. 이름을 못 읽으면 ''
 */
export function unsupportedModel(err: string): string | undefined {
  const lines = err.split('\n').filter((l) => /error/i.test(l) && /model is not supported|model_not_found|model_not_in_accessible_catalog/i.test(l))
  if (!lines.length) return undefined
  return /'([^'\s]+)' model/.exec(lines.join('\n'))?.[1] ?? ''
}

/** 이 계정이 쓸 수 있는 모델 하나: codex가 받아 둔 목록(CODEX_HOME/models_cache.json)에서 고르기 화면에 보이는 첫 모델. 읽지 못하면 없음 */
export function accessibleCodexModel(not?: string): string | undefined {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json'), 'utf8'))
    const models: unknown = v && typeof v === 'object' && 'models' in v ? v.models : undefined
    if (!Array.isArray(models)) return undefined
    const rows = models.flatMap((m: unknown) => m && typeof m === 'object' && 'slug' in m && typeof m.slug === 'string' && /^[\w.-]+$/.test(m.slug) && 'visibility' in m && m.visibility === 'list'
      ? [{ slug: m.slug, priority: 'priority' in m && typeof m.priority === 'number' ? m.priority : Infinity }] : [])
    return rows.filter((m) => m.slug !== not).sort((x, y) => x.priority - y.priority)[0]?.slug
  } catch { return undefined }
}

/** Codex가 AGENTS.md에서 읽는 길이의 기본값 (project_doc_max_bytes) */
const CODEX_DOC_MAX = 32 * 1024
/**
 * Codex가 그 저장소의 AGENTS.md를 스스로 다 읽나 (명세 133 C6): 그러면 서버는 그 글을 넣지 않는다.
 * 너무 길어 잘리거나, AGENTS.override.md가 대신 읽히거나, 아래 설정으로 끈 앱 저장소면 아니다: 규칙이 빠지지 않게 서버가 넣는다
 */
export function codexReadsRules(repo: string): boolean {
  try { return fs.statSync(path.join(repo, 'AGENTS.md')).size <= CODEX_DOC_MAX && !fs.existsSync(path.join(repo, 'AGENTS.override.md')) && !isAppRepo(repo) } catch { return false }
}

/**
 * 앱 저장소에서 도는, 앱을 고치지 않는 Codex(중앙 · 토론 · 묻기)가 개발 지침을 읽지 않게 하는 설정 (명세 133 C11).
 * Codex는 작업 폴더의 AGENTS.md와 .agents/skills를 스스로 읽는다(12/25 codex-cli 0.170으로 확인). 앱 고치기 · 피드백 대화는 그대로 읽게 두므로 부르지 않는다(agentAcp.ts launch).
 * 앱 저장소가 아니면 undefined: 연구 저장소의 AGENTS.md · 스킬은 그대로 읽는다
 */
export function codexAppGuideConfig(cwd: string): { project_doc_max_bytes: number; skills: { config: { path: string; enabled: boolean }[] } } | undefined {
  if (!isAppRepo(cwd)) return undefined
  const dir = path.join(cwd, '.agents', 'skills')
  let names: string[] = []
  try { names = fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'SKILL.md'))).sort() } catch { names = [] }
  return { project_doc_max_bytes: 0, skills: { config: names.map((n) => ({ path: path.join(dir, n, 'SKILL.md'), enabled: false })) } }
}

/** 위 설정을 codex 명령줄의 -c 인자로 (값은 TOML). 이 둘에는 전용 인자가 없고, Codex 0.180도 -c로 받는다 (12/29) */
export function codexAppGuideArgs(cwd: string): string[] {
  const c = codexAppGuideConfig(cwd)
  if (!c) return []
  const skills = c.skills.config.map((s) => `{path=${JSON.stringify(s.path)},enabled=false}`).join(',')
  return ['-c', 'project_doc_max_bytes=0', '-c', `skills.config=[${skills}]`]
}

/** `codex exec`로 답 하나: 읽기 전용 샌드박스, 마지막 답만 파일로 받는다. pick = 고른 모델 · 노력, onModel = 답한 실행이 쓴 모델을 알릴 곳, signal = 멈추면 그 실행을 끝낸다 */
export async function codexAsk(configDir: string, cwd: string, prompt: string, file?: string, pick: { model?: string; effort?: string; env?: Record<string, string>; onModel?: OnModel; signal?: AbortSignal } = {}): Promise<string> {
  const bin = codexBin(configDir)
  if (!bin) throw new WorkbenchError(503, t('Codex가 없습니다. 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄에서 ChatGPT로 다시 연결해 주세요', 'Codex is missing. Connect ChatGPT again in the Codex "This computer" row in Settings › Agents › Accounts'))
  if (!process.env.RW_CODEX_BIN && !codexLoggedIn(bin)) throw new WorkbenchError(401, t('ChatGPT 로그인이 필요합니다. 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄에서 ChatGPT로 연결해 주세요', 'ChatGPT sign-in is needed. Connect ChatGPT in the Codex "This computer" row in Settings › Agents › Accounts'))
  let full = prompt
  if (file && fs.existsSync(file)) {
    const text = await fileText(file).catch(() => '')
    if (text.trim()) full = `${prompt}\n\n${t(`(위 파일 ${path.basename(file)}의 글을 아래에 붙였습니다. PDF를 열 도구가 없어도 이것을 읽고 답하세요.)`, `(The text of ${path.basename(file)} is attached below. Read it and answer even if you have no tool to open the PDF.)`)}\n--- ${path.basename(file)} ---\n${text}\n--- end ---`
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-codex-ask-'))
  const out = path.join(tmp, 'answer.md')
  /** 한 번 돌린다. 답이 없으면 종료 코드와 stderr 끝 */
  const run = (pickArgs: string[]) => new Promise<{ answer: string; used?: ReturnType<typeof codexUsed> } |{ code: number | null; err: string }>((resolve, reject) => {
    fs.rmSync(out, { force: true })
    const stopped = () => new WorkbenchError(409, t('멈췄습니다', 'Stopped'))
    if (pick.signal?.aborted) { reject(stopped()); return }
    const p = ownChild(spawn(bin, ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--color', 'never', ...pickArgs, ...codexAppGuideArgs(cwd), '--cd', cwd, '--output-last-message', out, '-'], { cwd, env: { ...process.env, ...pick.env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }))
    // 머리(모델 · 노력)는 앞에, 오류는 끝에 있다: 앞 8000자와 끝 4000자만 둔다
    let err = '', head = ''
    p.stdout.resume()
    p.stderr.on('data', (d: Buffer) => { const s = d.toString(); if (head.length < 8000) head += s.slice(0, 8000 - head.length); err = (err + s).slice(-4000) })
    const stop = () => { stopChildSurely(p); reject(stopped()) }
    pick.signal?.addEventListener('abort', stop, { once: true })
    const timer = setTimeout(() => { stopChildSurely(p); reject(new WorkbenchError(504, t(`Codex가 ${TIMEOUT_MS / 60_000}분 안에 답하지 못했습니다`, `Codex did not answer within ${TIMEOUT_MS / 60_000} minutes`))) }, TIMEOUT_MS)
    p.on('error', (e) => { clearTimeout(timer); reject(new WorkbenchError(500, t(`codex를 실행하지 못했습니다: ${e.message}`, `Could not run codex: ${e.message}`))) })
    p.on('close', (code) => {
      clearTimeout(timer)
      pick.signal?.removeEventListener('abort', stop)
      const answer = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim() : ''
      resolve(code === 0 && answer ? { answer, used: codexUsed(head) } : { code, err })
    })
    // codex가 입력을 다 읽기 전에 끝나면 쓰기가 EPIPE로 실패한다. 결과는 close에서 판단하므로 여기서는 삼킨다 (CI #406에서 잡힌 처리 안 된 오류)
    p.stdin.on('error', () => {})
    p.stdin.end(full)
  })
  try {
    const args = codexPickArgs({ ...pick, version: pick.effort || pick.model ? versionOf(bin) : undefined })
    let r = await run(args)
    let refused = 'answer' in r ? undefined : unsupportedModel(r.err)
    // 앱이 고르지 않은 기본 모델이 거절되면 이 계정이 쓸 수 있는 모델로 한 번 더 묻는다 (토론 자리에서 사용자가 고른 모델은 바꾸지 않는다)
    if (refused !== undefined && !args.includes('-m')) {
      const other = accessibleCodexModel(refused)
      if (other) { r = await run(['-m', other, ...args]); refused = 'answer' in r ? undefined : unsupportedModel(r.err) ?? refused }
    }
    if ('answer' in r) { if (r.used) pick.onModel?.(r.used); return r.answer }
    const { code, err } = r
    if (refused !== undefined) {
      const name = refused ? `(${refused})` : '', en = refused ? ` ${refused}` : ''
      throw new WorkbenchError(502, args.includes('-m')
        ? t(`Codex 모델${name}을 지금 ChatGPT 요금제로 쓸 수 없습니다. 다른 모델을 골라 주세요`, `The Codex model${en} is not available on this ChatGPT plan. Pick another model`)
        : t(`Codex의 기본 모델${name}을 지금 ChatGPT 요금제로 쓸 수 없습니다. Codex를 새 버전으로 올리거나 Codex 설정(~/.codex/config.toml)의 model 줄을 지운 뒤 다시 보내 주세요. 설정 › 에이전트 › 연결의 「질문에 답할 AI」를 바꿔도 됩니다`,
          `Codex's default model${en} is not available on this ChatGPT plan. Update Codex or remove the model line from the Codex settings (~/.codex/config.toml), then send again. You can also change "AI for questions" in Settings › Agents › Connections`))
    }
    if (/401|unauthori[sz]ed|log ?in/i.test(err)) throw new WorkbenchError(401, t('ChatGPT 로그인이 풀렸습니다. 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄에서 다시 연결해 주세요', 'The ChatGPT sign-in expired. Connect again in the Codex "This computer" row in Settings › Agents › Accounts'))
    if (/usage limit|rate limit|429/i.test(err)) throw new WorkbenchError(429, t('ChatGPT 요금제의 사용 한도에 걸렸습니다. 나중에 다시 해 주세요', 'The ChatGPT plan usage limit was hit. Try again later'))
    throw new WorkbenchError(502, t(`Codex가 답하지 못했습니다${err.trim() ? `: ${err.trim().slice(-300)}` : ` (종료 코드 ${code})`}`, `Codex could not answer${err.trim() ? `: ${err.trim().slice(-300)}` : ` (exit code ${code})`}`))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
