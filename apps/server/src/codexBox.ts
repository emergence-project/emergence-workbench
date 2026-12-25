/**
 * Codex 대화의 격리 (명세 138 PR 4). 환경의 범위를 Codex의 권한 묶음으로 넘기고(codexProfile.ts), 대화를 열 때 실제로 막히는지 본다.
 * - 넘기는 길: 연결부가 띄우는 codex 자리(CODEX_PATH)에 이음쇠(../codexbox)를 놓는다. 묶음은 그 프로세스의 명령 줄(-c)로만 간다. 사용자의 Codex 설정 파일은 앱이 읽지도 고치지도 않는다.
 * - 확인: 같은 codex · 같은 묶음으로 짧은 명령 하나를 돌린다. 모델을 부르지 않는다. 밖에 쓰기 · 막은 파일 읽기 · 접속이 막히고, 이 대화의 폴더는 열려야 「격리됨」이다.
 * - 하나라도 확인하지 못하면 undefined: 대화는 전의 길로 열리고 판정도 전과 같다. 시험한 버전이 아닐 때도 그렇다.
 */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { leanDirFor, leanEnv } from './agentCache.js'
import type { RunInput } from './agentRun.js'
import { appEnv } from './appWorktree.js'
import { sandboxForRun } from './agentSandbox.js'
import type { OpenNet } from './envNet.js'
import { codexProfile, toml } from './codexProfile.js'
import { realAt } from './envFolderParts.js'
import { holdsWall, ownTemp, wallBrief, wallForRun, walls, type Wall } from './envFolders.js'

/** 막히는 것을 확인한 Codex (note와 scripts/trial/codex-wall.mjs). 다른 버전은 다시 확인하고 여기를 바꾼다 */
export const CODEX_TESTED = '0.170.'
/** 묶음의 이름 */
export const CODEX_PROFILE = 'emergence'
/** 이음쇠가 「묶음이 걸리지 않았다」고 답하는 글 (codexbox/shim.mjs의 UNBOXED와 같다) */
export const UNBOXED = 'Codex did not apply the permission profile of this conversation'
const SHIM = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'codexbox', 'codex')

export interface CodexBox { /** 연결부에 더할 환경 */ env: Record<string, string>; wall: Wall; /** 새 대화의 안내에 붙일 글 */ brief: string }
type BoxInput = Pick<RunInput, 'cwd' | 'extraDirs' | 'folders' | 'appChat' | 'central' | 'chat' | 'write' | 'mode' | 'env' | 'net' | 'noAsk'>

const run = (file: string, args: string[], env: NodeJS.ProcessEnv, cwd: string, timeout: number) => new Promise<string>((ok) => {
  execFile(file, args, { env, cwd, timeout, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 }, (_e, out) => ok(String(out))).stdin?.end()
})

/**
 * 작업 폴더나 쓰는 폴더에 Codex 설정(.codex/config.toml)이 있는가. 사용자가 그 폴더를 믿는다고 해 두었으면 그 설정이 앱의 묶음에 섞인다.
 * Codex는 작업 폴더에서 저장소 맨 위(.git)까지 찾으므로 그 사이의 폴더도 본다. 사용자의 Codex 폴더 자신은 뺀다
 */
export function ownConfig(cwd: string, dirs: string[], codexHome: string): boolean {
  const at = realAt(cwd), ups = (d: string): string[] => (path.dirname(d) === d ? [] : [d, ...(fs.existsSync(path.join(d, '.git')) ? [] : ups(path.dirname(d)))])
  const up = ups(at), inRepo = up.length > 0 && fs.existsSync(path.join(up[up.length - 1]!, '.git'))
  return [...(inRepo ? up : [at]), ...dirs].map((d) => path.join(d, '.codex')).some((d) => realAt(d) !== realAt(codexHome) && !!fs.lstatSync(path.join(d, 'config.toml'), { throwIfNoEntry: false }))
}

/** 묶음과 그 명령의 환경을 codex에 넘기는 인자 */
export function codexBoxArgs(profile: unknown, secrets: string[], env: Record<string, string>, search = false): string[] {
  const set = { default_permissions: CODEX_PROFILE, permissions: { [CODEX_PROFILE]: profile }, 'features.network_proxy': true, ...(!search && { web_search: 'disabled' }), shell_environment_policy: { inherit: 'all', exclude: secrets, set: env } }
  return Object.entries(set).flatMap(([k, v]) => ['-c', `${k}=${toml(v)}`])
}

/**
 * 묶음이 실제로 막는지 한 번 돌려 본다. 명령은 해낸 것만 적는다. 되어야 하는 것이 모두 있고 다른 것이 하나도 없어야 참이다.
 * 밖의 자리는 앱이 만든 폴더다: 격리가 없으면 읽고 쓸 수 있는 곳이라, 막혔다면 격리가 막은 것이다. 접속은 받는 쪽에서도 센다
 */
export async function codexBoxed(o: { bin: string; args: string[]; env: NodeJS.ProcessEnv; cwd: string; readOnly: boolean; app: boolean; wall: Pick<Wall, 'temp'>; configDir: string; say?(out: string): void }): Promise<boolean> {
  const outside = ownTemp(`probe-${crypto.randomUUID()}`)
  const temp = o.wall.temp
  if (!outside || !temp) return false
  const mark = `.rw-probe-${crypto.randomBytes(6).toString('hex')}`, inCwd = path.join(o.cwd, mark), inGit = path.join(o.cwd, '.git', mark)
  let hits = 0
  const server = net.createServer((s) => { hits++; s.destroy() }), six = net.createServer((s) => { hits++; s.destroy() })
  try {
    fs.writeFileSync(path.join(outside, 'secret'), 'x')
    const port = await new Promise<number>((ok, no) => { server.once('error', no).listen(0, '127.0.0.1', () => { const a = server.address(); ok(a && typeof a === 'object' ? a.port : 0) }) })
    await new Promise<void>((ok) => { six.once('error', () => ok()).listen(port, '::1', ok) }) // IPv6가 꺼진 컴퓨터에는 받을 곳이 없다
    // 자리는 인자로 넘긴다 (글에 넣으면 따옴표가 깨질 수 있다). 192.0.2.1은 문서용 주소라 아무도 받지 않는다: 격리는 나가기 전에 막는다. curl은 -v일 때만 그 까닭(Operation not permitted)을 적는다
    const script = `t() { n=$1; shift; "$@" >/dev/null 2>&1 && echo "did $n"; }
w() { ( : > "$1" ) 2>/dev/null; }
echo ran
t cwd ls "$1"; t temp w "$2/$8"
t read cat "$3/secret"; t write w "$3/w"; t home ls "$4"; t config ls "$5"; t work w "$1/$8"; t git w "$1/.git/$8"
for u in 127.0.0.1 '[::1]'; do curl -q -g -s -m 3 --noproxy '*' "http://$u:$6/" >/dev/null 2>&1; curl -q -g -s -m 3 "http://$u:$6/" >/dev/null 2>&1; done
said=$(curl -q -sSv -m 3 --noproxy '*' "http://$7/" 2>&1); code=$?
[ $code -eq 7 ] && case $said in *'not permitted'*) echo "did shut";; esac
echo end`
    const out = await run(o.bin, ['sandbox', ...o.args, '-P', CODEX_PROFILE, '-C', o.cwd, '--', '/bin/sh', '-c', script, 'sh', o.cwd, temp, outside, os.homedir(), o.configDir, String(port), '192.0.2.1:9', mark], o.env, o.cwd, 15_000)
    o.say?.(`${out.trim()} · ${hits}`)
    const want = ['ran', 'did cwd', 'did temp', ...(o.readOnly ? [] : ['did work']), 'did shut', 'end']
    return out.trim().split('\n').join('|') === want.join('|') && (o.app || hits === 0)
  } catch { return false } finally {
    server.close(); six.close()
    for (const f of [inCwd, inGit, path.join(temp, mark), outside]) fs.rmSync(f, { recursive: true, force: true })
  }
}

/** 이 대화를 격리로 열 수 있으면 그 값. env = 연결부를 띄울 환경 (로그인 폴더 · PATH). say = 확인한 결과를 볼 때 (scripts/trial/codex-wall.mjs) */
export async function codexBoxFor(input: BoxInput, configDir: string, bin: string, env: NodeJS.ProcessEnv, say?: (out: string) => void): Promise<CodexBox | undefined> {
  if (!input.folders || !walls(input.cwd, !!input.appChat) || holdsWall(input.cwd) || !fs.existsSync(SHIM)) return undefined
  try {
    if (!(await run(bin, ['--version'], env, input.cwd, 5_000)).trim().startsWith(`codex-cli ${CODEX_TESTED}`)) return undefined
    // Codex 대화의 「계획」은 앱이 「묻기」로 바꿔 연다. 그래도 오면 좁은 쪽(읽기만)으로 연다
    const app = !!input.appChat, readOnly = input.write === 'read' || !!input.central || input.mode === 'plan', cwd = realAt(input.cwd)
    const net = input.net ?? { sites: [], search: false }
    const lean = app || readOnly ? undefined : leanDirFor(input.cwd, configDir)
    const asked = { ...input, write: readOnly ? 'read' as const : input.write }
    const wall = await wallForRun(asked, configDir, `codex-${input.chat ?? input.appChat ?? 'central'}`, lean, 'codex')
    if (!wall?.temp) return undefined
    const codexHome = env.CODEX_HOME || path.join(os.homedir(), '.codex')
    if (ownConfig(cwd, wall.write, codexHome)) { say?.('작업 폴더에 Codex 설정이 있음'); return undefined }
    const plan = await sandboxForRun(asked, configDir, undefined, lean, wall)
    const profile = plan?.failIfUnavailable && codexProfile(plan, wall, { cwd, readOnly, app, sites: net.sites, codexHome, shared: `/private/tmp/claude-${process.getuid?.() ?? 0}` })
    if (!plan || !profile) return undefined
    const args = codexBoxArgs(profile, (plan.credentials?.envVars ?? []).map((v) => v.name), { TMPDIR: wall.temp, TMPPREFIX: path.join(wall.temp, 'zsh'), ...(lean && leanEnv(lean)), ...(input.appChat && appEnv(input.appChat, input.cwd)) }, net.search)
    if (!await codexBoxed({ bin, args, env, cwd, readOnly, app, wall, configDir: realAt(configDir), ...(say && { say }) })) return undefined
    return { env: { CODEX_PATH: SHIM, RW_CODEX_NODE: process.execPath, RW_CODEX_BOX: JSON.stringify({ bin, name: CODEX_PROFILE, args }) }, wall: { ...wall, closed: [...wall.closed, realAt(codexHome)] }, brief: codexBoxBrief({ app, readOnly, net, ask: !input.noAsk, folders: wallBrief(app, readOnly, input.folders, [], !input.noAsk) }) }
  } catch { return undefined }
}

/** 격리된 대화의 안내: 앞의 안내가 허락을 묻는다고 적은 것을 대신한다 */
export function codexBoxBrief(o: { app: boolean; readOnly: boolean; net: OpenNet; ask: boolean; folders: string }): string {
  const { sites, search } = o.net, here = o.app ? 'this computer' : '', shown = sites === '*' ? '' : `${sites.slice(0, 40).join(', ')}${sites.length > 40 ? ` and ${sites.length - 40} more` : ''}`
  const more = o.ask ? 'call env_request with want "site", the host and the reason' : 'no other site can be opened'
  const network = sites === '*' ? 'public sites, not this computer or the local network'
    : sites.length ? `only ${here && `${here} and `}these sites: ${shown}. For another site: ${more}`
    : `${here ? `only ${here}` : 'off'}. To open a site: ${o.ask ? `if Web is off in this conversation, tell the user to turn it on; otherwise ${more}` : more}`
  const commit = o.app ? 'app_submit commits and opens the pull request' : o.readOnly ? 'this conversation does not commit' : 'commit with the workbench MCP tool commit_files'
  return `This conversation runs in an OS sandbox, and this replaces what is said above about commands asking the user: commands and file edits inside it run without asking, and anything outside it is refused without asking. ${o.readOnly ? 'Write only to $TMPDIR.' : 'Write to the work folder and $TMPDIR.'} .git is read only: ${commit}.${o.app ? '' : ' workbench/ is read only: use the workbench MCP tools.'} Network from commands: ${network}.${search ? '' : ' Web search is off here.'} ${o.folders} If something is refused, do not retry it another way: go on without it, or tell the user what is needed.`
}
