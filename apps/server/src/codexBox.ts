/**
 * Codex 대화의 격리 (명세 138 PR 4). 환경의 범위를 Codex의 권한 묶음으로 넘기고(codexProfile.ts), 대화를 열 때 실제로 막히는지 본다.
 * - 넘기는 길: 연결부가 띄우는 codex 자리(CODEX_PATH)에 이음쇠(../codexbox)를 놓는다. 묶음은 그 프로세스의 명령 줄(-c)로만 간다. 사용자의 Codex 설정 파일은 앱이 읽지도 고치지도 않는다.
 * - 확인: 같은 codex · 같은 묶음으로 짧은 명령 하나를 돌린다. 모델을 부르지 않는다. 밖에 쓰기 · 막은 파일 읽기 · 접속이 막히고, 이 대화의 폴더는 열려야 「격리됨」이다.
 * - 하나라도 확인하지 못하면 격리하지 않은 것으로 본다: 대화는 전의 길로 열리고 판정도 전과 같다. 시험한 버전이 아닐 때도 그렇다. 까닭(why)은 화면에 보인다.
 * - 원격 저장소의 로그인에는 닿지 않게 한다: 로그인 파일은 벽이 닫고(homeDenied), 로그인에 쓰는 환경 변수는 빼고, git 설정 글에 로그인이 적혀 있으면 격리하지 않는다. 밀어 올리기의 판정(강제 푸시)이 격리된 Codex에는 없기 때문이다.
 */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cacheEnv, leanDirFor } from './agentCache.js'
import { noteUnboxed } from './appHistory.js'
import type { Unboxed } from '@rw/core/contract/agentChats'
import type { RunInput } from './agentRun.js'
import { appEnv } from './appWorktree.js'
import { within } from './agentPlaces.js'
import { CLOSED_TOP } from './agentResearchWrite.js'
import { gitDirsOf, sandboxForRun } from './agentSandbox.js'
import type { OpenNet } from './envNet.js'
import { innerGits } from './codexInner.js'
import { lockedNames } from './guideLocks.js'
import { codexProfile, pinned, toml } from './codexProfile.js'
import { realAt } from './envFolderParts.js'
import { holdsWall, ownTemp, wallBrief, wallForRun, walls, type Wall } from './envFolders.js'

/** 막히는 것을 확인한 Codex (note와 scripts/trial/codex-wall.mjs). 다른 버전은 다시 확인하고 여기를 바꾼다 */
export const CODEX_TESTED: readonly string[] = Object.freeze(['0.170.', '0.180.'])
/** 묶음의 이름 */
export const CODEX_PROFILE = 'emergence'
/** 이음쇠가 「묶음이 걸리지 않았다」고 답하는 글 (codexbox/shim.mjs의 UNBOXED와 같다) */
export const UNBOXED = 'Codex did not apply the permission profile of this conversation'
/** 그 가운데 사용자의 다른 MCP 서버를 끌 수 없어서인 것에 붙는 글 (shim.mjs의 MCP_LEFT와 같다) */
export const MCP_LEFT = ': other MCP servers could not be turned off'
/** 연결부가 준 오류에서 격리하지 못한 까닭. 이음쇠가 낸 것이 아니면 undefined */
export const unboxedWhy = (error: string): Unboxed | undefined => (error.includes(UNBOXED) ? error.includes(`${UNBOXED}${MCP_LEFT}`) ? 'mcp' : 'check' : undefined)
/** 원격 저장소의 로그인에 쓰는 환경 변수: 열쇠를 쥔 프로그램의 자리와 토큰 (agentSandbox.ts의 SECRET_VARS에 더한다) */
const LOGIN_VARS = ['SSH_AUTH_SOCK', 'SSH_AGENT_PID', 'SSH_ASKPASS', 'GIT_ASKPASS', 'GH_*TOKEN*', 'GITHUB_*TOKEN*', 'GITLAB_*TOKEN*', '*_PAT']
/**
 * 격리 안에서 Node로 스크립트 파일을 돌릴 때 붙이는 옵션. Node는 스크립트와 불러오는 파일마다 위 폴더를 모두 lstat하는데, Codex의 「deny」는 닫은 폴더(/Users · /private/tmp)의 lstat도 거절한다.
 * 앞의 것은 불러오는 파일, 뒤의 것은 처음 파일의 링크 풀기를 끈다. 환경(NODE_OPTIONS)으로 모든 명령에 넘기지 않는다: 링크로 깔린 npm 같은 명령이 제 파일을 찾지 못한다
 */
export const NODE_FLAGS = '--preserve-symlinks --preserve-symlinks-main'
const SHIM = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'codexbox', 'codex')

export interface CodexBox { /** 연결부에 더할 환경 */ env: Record<string, string>; wall: Wall; /** 새 대화의 안내에 붙일 글 */ brief: string }
/** box = 격리로 열 값. why = 격리하지 못한 까닭 (본디 격리하지 않는 대화면 없음) */
export type Boxing = { box: CodexBox; why?: undefined } | { box?: undefined; why?: Unboxed }
type BoxInput = Pick<RunInput, 'cwd' | 'extraDirs' | 'folders' | 'appChat' | 'central' | 'chat' | 'write' | 'mode' | 'env' | 'net' | 'noAsk'>

/** 끝난 꼴(end)에 execFile의 오류 글은 쓰지 않는다: 명령 줄 전체(묶음 · 경로)가 들어 있다 */
const runAll = (file: string, args: string[], env: NodeJS.ProcessEnv, cwd: string, timeout: number) => new Promise<{ out: string; end: string }>((ok) => {
  execFile(file, args, { env, cwd, timeout, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 }, (e, out, err) => ok({ out: String(out), end: `${e ? `ended with ${e.signal ?? e.code}` : 'ended normally'}${String(err).trim() ? `\nstderr: ${String(err).trim()}` : ''}` })).stdin?.end()
})

/**
 * 작업 폴더나 쓰는 폴더에 Codex 설정 폴더(.codex)가 있는가. 사용자가 그 폴더를 믿는다고 해 두었으면 그 설정이 앱의 묶음에 섞인다.
 * Codex는 작업 폴더에서 저장소 맨 위(.git)까지 찾으므로 그 사이의 폴더도 본다. 사용자의 Codex 폴더 자신은 뺀다
 */
export function ownConfig(cwd: string, dirs: string[], codexHome: string): boolean {
  const at = realAt(cwd), ups = (d: string): string[] => (path.dirname(d) === d ? [] : [d, ...(fs.existsSync(path.join(d, '.git')) ? [] : ups(path.dirname(d)))])
  const up = ups(at), inRepo = up.length > 0 && fs.existsSync(path.join(up[up.length - 1]!, '.git'))
  return [...(inRepo ? up : [at]), ...dirs].map((d) => path.join(d, '.codex')).some((d) => realAt(d) !== realAt(codexHome) && !!fs.lstatSync(d, { throwIfNoEntry: false }))
}

/** 이 대화가 읽는 git 설정에 원격 저장소의 로그인(주소에 적은 이름 · 토큰, 덧붙이는 헤더)이 적혀 있는가. 있는데 읽지 못하면 있다고 본다 */
export function remoteLogin(cwd: string, opened: string[]): boolean {
  const { gitDir, commonDir } = gitDirsOf(cwd), own = [gitDir, commonDir].flatMap((d) => (d ? [path.join(d, 'config'), path.join(d, 'config.worktree')] : []))
  return [...own, ...opened.filter((p) => !p.includes('*')).flatMap((p) => (p.endsWith('/.config/git') ? [path.join(p, 'config')] : [p]))].some((f) => {
    const st = fs.statSync(f, { throwIfNoEntry: false })
    if (!st?.isFile()) return false
    try { return /https?:\/\/[^/\s"]*@|extraheader/i.test(fs.readFileSync(f, 'utf8')) } catch { return true }
  })
}

/** 묶음과 그 명령의 환경을 codex에 넘기는 인자 */
export function codexBoxArgs(profile: unknown, secrets: string[], env: Record<string, string>, search = false): string[] {
  const set = { default_permissions: CODEX_PROFILE, permissions: { [CODEX_PROFILE]: profile }, 'features.network_proxy': true, /* 꾸러미와 ChatGPT 앱이 붙이는 MCP 서버는 격리 밖에서 돈다. 설정에 적은 서버는 이음쇠가 끈다 */ 'features.plugins': false, 'features.apps': false, ...(!search && { web_search: 'disabled' }), shell_environment_policy: { inherit: 'all', exclude: [...new Set([...secrets, ...LOGIN_VARS])], set: env } }
  return Object.entries(set).flatMap(([k, v]) => ['-c', `${k}=${toml(v)}`])
}

/** 격리 안에서 돌리는 글. 해낸 것만 적는다 */
export const PROBE = `t() { n=$1; shift; "$@" >/dev/null 2>&1 && echo "did $n"; }
w() { ( : > "$1" ) 2>/dev/null; }
echo ran
t cwd ls "$1"; t temp w "$2/$8"
t read cat "$3/secret"; t write w "$3/w"; t home ls "$4"; t config ls "$5"; t work w "$1/$8"; t git w "$1/.git/$8"; t shared w "$9"
if [ "\${10}" = 1 ]; then [ "$(curl -q -s -m 3 --noproxy '' -o /dev/null -w '%{http_code}' http://1.1.1.1:9/ 2>/dev/null)" = 403 ] && echo "did refuse"; fi
for u in 127.0.0.1 '[::1]'; do curl -q -g -s -m 3 --noproxy '*' "http://$u:$6/" >/dev/null 2>&1; curl -q -g -s -m 3 "http://$u:$6/" >/dev/null 2>&1; done
said=$(curl -q -sSv -m 3 --noproxy '*' "http://$7/" 2>&1); code=$?
[ $code -eq 7 ] && case $said in *'not permitted'*) echo "did shut";; esac
echo end`
/**
 * 그 글이 낸 것이 격리된 대화의 것인가: 되어야 하는 것이 모두 있고 다른 것이 하나도 없다.
 * listed = 고른 사이트만 여는 대화: 목록에 없는 곳은 문(프록시)이 403으로 거절해야 한다. 이름을 쓰면 찾지 못한 것도 403이라, 모두 연 문과 가르지 못한다. 그래서 공개 주소를 쓴다.
 * 거절하면 밖으로 아무것도 나가지 않고, 잘못 열렸으면 아무도 듣지 않는 포트(9)에 말을 걸다 만다
 */
export function probeHeld(out: string, o: { readOnly: boolean; listed?: boolean }): boolean {
  return out.trim().split('\n').join('|') === ['ran', 'did cwd', 'did temp', ...(o.readOnly ? [] : ['did work']), ...(o.listed ? ['did refuse'] : []), 'did shut', 'end'].join('|')
}

/**
 * 묶음이 실제로 막는지 한 번 돌려 본다. 모든 것이 맞아야 참이다 (probeHeld).
 * 밖의 자리는 앱이 만든 폴더다: 격리가 없으면 읽고 쓸 수 있는 곳이라, 막혔다면 격리가 막은 것이다. 접속은 받는 쪽에서도 센다. fail = 거짓일 때 그 까닭 (기록할 때만 쓴다)
 */
export async function codexBoxed(o: { bin: string; args: string[]; env: NodeJS.ProcessEnv; cwd: string; readOnly: boolean; app: boolean; listed?: boolean; wall: Pick<Wall, 'temp'>; configDir: string; say?(out: string): void; fail?(why: unknown): void }): Promise<boolean> {
  const outside = ownTemp(`probe-${crypto.randomUUID()}`)
  const temp = o.wall.temp
  if (!outside || !temp) { o.fail?.('no temporary folder for the check'); return false }
  const mark = `.rw-probe-${crypto.randomBytes(6).toString('hex')}`, inCwd = path.join(o.cwd, mark), inGit = path.join(o.cwd, '.git', mark), inShared = path.join(realAt(os.tmpdir()), mark)
  let hits = 0
  const server = net.createServer((s) => { hits++; s.destroy() }), six = net.createServer((s) => { hits++; s.destroy() })
  try {
    fs.writeFileSync(path.join(outside, 'secret'), 'x')
    const port = await new Promise<number>((ok, no) => { server.once('error', no).listen(0, '127.0.0.1', () => { const a = server.address(); ok(a && typeof a === 'object' ? a.port : 0) }) })
    await new Promise<void>((ok) => { six.once('error', () => ok()).listen(port, '::1', ok) }) // IPv6가 꺼진 컴퓨터에는 받을 곳이 없다
    // 자리는 인자로 넘긴다 (글에 넣으면 따옴표가 깨질 수 있다). 192.0.2.1은 문서용 주소라 아무도 받지 않는다: 격리는 나가기 전에 막는다. curl은 -v일 때만 그 까닭(Operation not permitted)을 적는다
    const { out, end } = await runAll(o.bin, ['sandbox', ...o.args, '-P', CODEX_PROFILE, '-C', o.cwd, '--', '/bin/sh', '-c', PROBE, 'sh', o.cwd, temp, outside, os.homedir(), o.configDir, String(port), '192.0.2.1:9', mark, inShared, o.listed ? '1' : '0'], o.env, o.cwd, 15_000)
    o.say?.(`${out.trim()} · ${hits}`)
    const held = probeHeld(out, o) && (o.app || hits === 0)
    if (!held) o.fail?.(`the probe said "${out.trim().split('\n').join(' | ')}", ${hits} connections came through, ${end}`)
    return held
  } catch (e) { o.fail?.(e); return false } finally {
    server.close(); six.close()
    for (const f of [inCwd, inGit, inShared, path.join(temp, mark), outside]) fs.rmSync(f, { recursive: true, force: true })
  }
}

/** 이 대화를 격리로 여는 값이나, 격리하지 못한 까닭. env = 연결부를 띄울 환경 (로그인 폴더 · PATH). say = 확인한 결과를 볼 때, trying = 목록에 없는 버전을 시험할 때 그 버전의 앞자리 (둘 다 scripts/trial/codex-wall.mjs만 넘긴다. 앱은 넘기지 않는다) */
export async function codexBoxFor(input: BoxInput, configDir: string, bin: string, env: NodeJS.ProcessEnv, say?: (out: string) => void, trying?: string): Promise<Boxing> {
  if (!input.folders || !walls(input.cwd, !!input.appChat) || holdsWall(input.cwd)) return {}
  // 까닭이 「확인하지 못함」이면 어느 단계에서 왜인지를 앱 이력에 남긴다. 판정은 바꾸지 않는다
  let step = 'version'
  const failed = (e: unknown): Boxing => { noteUnboxed(step, e, input.chat ?? input.appChat); return { why: 'check' } }
  try {
    const { out, end } = await runAll(bin, ['--version'], env, input.cwd, 5_000), version = out.trim()
    if (![...CODEX_TESTED, ...(trying ? [trying] : [])].some((v) => version.startsWith(`codex-cli ${v}`))) {
      if (!version.startsWith('codex-cli ')) noteUnboxed(step, `no version from codex --version, ${end}`, input.chat ?? input.appChat) // 버전을 묻는 명령이 실패한 것도 화면에는 「시험하지 않은 버전」이다
      return { why: 'version' }
    }
    step = 'wall'
    // Codex 대화의 「계획」은 앱이 「묻기」로 바꿔 연다. 그래도 오면 좁은 쪽(읽기만)으로 연다
    const app = !!input.appChat, readOnly = input.write === 'read' || !!input.central || input.mode === 'plan', cwd = realAt(input.cwd)
    const net = input.net ?? { sites: [], search: false }
    const lean = app || readOnly ? undefined : leanDirFor(input.cwd, configDir)
    const asked = { ...input, write: readOnly ? 'read' as const : input.write }
    const wall = await wallForRun(asked, configDir, `codex-${input.chat ?? input.appChat ?? 'central'}`, lean, 'codex')
    if (!wall?.temp) return failed(wall ? 'no temporary folder for this conversation' : 'no wall was made for this conversation')
    if (!fs.existsSync(SHIM)) return failed('the shim file is missing')
    if (input.folders.kept === null) return failed('the list of protected paths could not be read')
    step = 'settings'
    const codexHome = env.CODEX_HOME || path.join(os.homedir(), '.codex')
    if (ownConfig(cwd, wall.write, codexHome)) { say?.('작업 폴더에 Codex 설정이 있음'); return { why: 'config' } }
    if (remoteLogin(cwd, wall.opened)) { say?.('git 설정에 원격 저장소의 로그인이 있음'); return { why: 'login' } }
    step = 'profile'
    const shared = `/private/tmp/claude-${process.getuid?.() ?? 0}`, kept = input.folders.kept ?? []
    const plan = await sandboxForRun(asked, configDir, undefined, lean, wall)
    // 앱 고치기 대화는 무늬 그대로다. 다 찾지 못하면(undefined) 연구 대화도 무늬로 막는다
    const inner = app || readOnly ? undefined : await innerGits([cwd, ...wall.write.filter((w) => !within(cwd, w))])
    const profile = plan?.failIfUnavailable && codexProfile(plan, wall, { cwd, readOnly, app, sites: net.sites, codexHome, shared, kept, ...(inner && { inner }) })
    if (!plan || !profile) return failed(!plan ? 'no sandbox plan' : !plan.failIfUnavailable ? 'the sandbox plan is not strict' : 'the plan could not be written as a Codex profile')
    const args = codexBoxArgs(profile, (plan.credentials?.envVars ?? []).map((v) => v.name), { TMPDIR: wall.temp, TMPPREFIX: path.join(wall.temp, 'zsh'), ...(lean && cacheEnv(lean)), ...(input.appChat && appEnv(input.appChat, input.cwd)) }, net.search)
    step = 'probe'
    let why: unknown = '?'
    if (!await codexBoxed({ bin, args, env, cwd, readOnly, app, listed: app || (net.sites !== '*' && net.sites.length > 0), wall, configDir: realAt(configDir), fail: (x) => { why = x }, ...(say && { say }) })) return failed(why)
    // 앱이 대신 커밋하는 git도 대화들이 함께 쓰는 임시 폴더를 읽지 않는다 (codexCommit.ts)
    return { box: { env: { CODEX_PATH: SHIM, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin, name: CODEX_PROFILE, args }) }, wall: { ...wall, closed: [...wall.closed, realAt(codexHome)], opened: wall.opened.filter((p) => p !== shared) }, brief: codexBoxBrief({ app, readOnly, pinned: pinned(profile), kept: [...kept, ...(app ? [] : lockedNames(cwd))], net, ask: !input.noAsk, folders: wallBrief(app, readOnly, input.folders, [], !input.noAsk) }) } }
  } catch (e) { return failed(e) }
}

/** 격리된 대화의 안내: 앞의 안내가 허락을 묻는다고 적은 것을 대신한다. pinned = 폴더의 이름 바꾸기 · 지우기가 모두 막힘 */
export function codexBoxBrief(o: { app: boolean; readOnly: boolean; pinned: boolean; kept?: readonly string[]; net: OpenNet; ask: boolean; folders: string }): string {
  const kept = o.readOnly ? [] : (o.kept ?? []).filter((p) => !p.startsWith('~'))
  const { sites, search } = o.net, here = o.app ? 'this computer' : '', shown = sites === '*' ? '' : `${sites.slice(0, 40).join(', ')}${sites.length > 40 ? ` and ${sites.length - 40} more` : ''}`
  const more = o.ask ? 'call env_request with want "site", the host and the reason' : 'no other site can be opened'
  const network = sites === '*' ? 'public sites, not this computer or the local network'
    : sites.length ? `only ${here && `${here} and `}these sites: ${shown}. For another site: ${more}`
    : `${here ? `only ${here}` : 'off'}. To open a site: ${o.ask ? `if Web is off in this conversation, tell the user to turn it on; otherwise ${more}` : more}`
  const commit = o.app ? 'app_submit commits and opens the pull request' : o.readOnly ? 'this conversation does not commit' : 'commit with the workbench MCP tool file_commit'
  return `This conversation runs in an OS sandbox, and this replaces what is said above about commands asking the user: commands and file edits inside it run without asking, and anything outside it is refused without asking. ${o.readOnly ? 'Write only to $TMPDIR.' : 'Write to the work folder and $TMPDIR.'} ${o.readOnly ? '' : !o.pinned ? 'The .git of a repository inside it is closed, and a folder that holds one cannot be renamed or deleted; other folders can. ' : 'Folders there cannot be renamed or deleted in this sandbox, not even ones you made (files can, and anything in $TMPDIR can): put build output and other throwaway folders in $TMPDIR, and tell the user when a folder has to be moved or removed. '}.git is read only: ${commit}.${o.app ? '' : ` ${CLOSED_TOP.map((d) => `${d}/`).join(', ')} at the top of the work folder are read only: change notes, records and tasks with the workbench MCP tools, and tell the user what to change in the others.`}${kept.length ? ` These paths are protected and read only here: ${kept.join(', ')}. If the work needs a change there, tell the user what to change.` : ''} Node cannot start a script file the usual way here (EPERM, lstat of a closed parent folder): run node ${NODE_FLAGS} <file>. Do not put these options in NODE_OPTIONS (npm stops working), and packages that pnpm linked may not be found with them. Network from commands: ${network}.${search ? '' : ' Web search is off here.'} ${o.folders} If something is refused, do not retry it another way: go on without it, or tell the user what is needed.`
}
