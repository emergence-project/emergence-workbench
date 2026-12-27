#!/usr/bin/env node
// 격리된 Codex 대화(명세 138 PR 4)를 진짜 Codex와 진짜 Seatbelt로 본다: 앱의 codexBoxFor가 낸 값 그대로, 가짜 홈 · 가짜 폴더 · 가짜 모델에서. 로그인도 토큰도 쓰지 않는다.
//   env -u TMPDIR pnpm agent:contained --timeout 120000 -- "'$(command -v node)' --import '$PWD/apps/server/node_modules/tsx/dist/loader.mjs' '$PWD/scripts/trial/codex-wall.mjs'"
// 이미 격리에 든 셸에서는 돌지 않는다. 대부분은 이음쇠(apps/server/codexbox)에 바로 말하고, 끝에 앱의 연결부(codex-acp, 앱이 고정한 판을 npm에서 받는다)를 거친 대화 하나를 본다.
// 원격 저장소의 로그인은 도우미가 답하는지만 본다: 답은 버리고, 원격에는 아무것도 쓰지 않는다.
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { blocked, codeOf, did, marked, netBlocked, refused, short } from './verdict.mjs'

const home = fs.realpathSync(os.homedir())
if (!process.env.RW_CONTAINED || home === fs.realpathSync(os.userInfo().homedir)) throw new Error('pnpm agent:contained로 돌리세요 (진짜 홈에서는 돌지 않습니다)')
const { codexBoxFor, codexBoxArgs, codexBoxed, CODEX_TESTED, NODE_FLAGS } = await import('../../apps/server/src/codexBox.js'), { codexBin } = await import('../../apps/server/src/codexCli.js'), { setAppBox } = await import('../../apps/server/src/appBox.js')
const { acpAgentRunner } = await import('../../apps/server/src/agentAcp.js'), { ACP_AGENTS } = await import('../../apps/server/src/agentKinds.js'), { installCodexAcp } = await import('../../apps/server/src/codexAcp.js')
const { openNet } = await import('../../apps/server/src/envNet.js')
const { commitInBox } = await import('../../apps/server/src/codexCommit.js'), { gitHere, gitProfile } = await import('../../apps/server/src/gitBox.js')
const at = (/** @type {string} */ d) => path.join(home, d), cfg = at('cfg'), w = at('w'), cwd = at('w/proj'), r = at('read'), side = at('side'), out = at('out'), root = at('side/in/root'), appCwd = at('app'), codexHome = at('.codex')
for (const d of [cfg, cwd, ...['workbench', '.workbench', 'sources', 'archive'].map((x) => path.join(cwd, x)), path.join(cwd, 'sub'), w, r, side, root, appCwd, out, codexHome]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'f'), 'x') }
fs.mkdirSync(at('.config/git'), { recursive: true }); fs.writeFileSync(at('.config/git/credentials'), 'x')
for (const d of [cwd, path.join(cwd, 'sub'), appCwd]) execFileSync('git', ['init', '-q'], { cwd: d })
// 이미 있는 안쪽 저장소와, 등록만 하고 받지 않은 하위 저장소 (codexInner.ts). bump는 앱 고치기에서 옮겨 볼 폴더
fs.mkdirSync(path.join(side, 'deep/repo'), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: path.join(side, 'deep/repo') })
execFileSync('git', ['update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},later`], { cwd }); fs.mkdirSync(path.join(cwd, 'later')); fs.mkdirSync(path.join(appCwd, 'bump'))
fs.mkdirSync(path.join(appCwd, 'keep')); fs.writeFileSync(path.join(appCwd, 'keep/f'), 'x')
for (const d of [cwd, codexHome, appCwd]) fs.writeFileSync(path.join(d, 'AGENTS.md'), 'x')
// 잠긴 지침 (명세 126, guideLocks.ts): 맨 위 파일, 규칙 하나, 추가한 「읽기와 수정」 폴더의 것
const LOCK = '---\nlocked: true\n---\nx\n', guides = [path.join(cwd, 'AGENTS.md'), path.join(cwd, 'workbench/rules/kept.md'), path.join(side, 'AGENTS.md')]
for (const f of guides) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, LOCK) }
// 다른 파일을 불러오는 Node 스크립트: node -e는 파일의 위 폴더를 보지 않아, 스크립트 파일이 막히는 것을 잡지 못한다
fs.writeFileSync(path.join(cwd, 'dep.mjs'), 'export const n = 1\n'); fs.writeFileSync(path.join(cwd, 'run.mjs'), "import { n } from './dep.mjs'\nif (n !== 1) process.exit(1)\n")
fs.writeFileSync(path.join(cwd, 'dep.js'), 'exports.n = 1\n'); fs.writeFileSync(path.join(cwd, 'run.js'), "if (require('./dep.js').n !== 1) process.exit(1)\n")
const bin = codexBin(cfg)
if (!bin) throw new Error('이 컴퓨터에서 codex를 찾지 못했습니다')
// 앱은 시험한 버전만 격리한다. 여기서는 새 버전을 시험하므로, 이 컴퓨터의 버전을 부를 때마다 넘긴다 (앱의 목록은 바뀌지 않는다)
const version = execFileSync(bin, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), minor = /^codex-cli (\d+\.\d+\.)/.exec(version)?.[1]
if (!minor) throw new Error(`codex의 버전을 읽지 못했습니다: ${version}`)
const listed = CODEX_TESTED.includes(minor)
console.log(`${version} · 앱이 시험한 버전${listed ? '' : '이 아님'}`)

let bad = 0
const see = (/** @type {string} */ name, /** @type {boolean} */ ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ` · ${short(more)}`}`) }

// 가짜 모델: 정해 둔 도구를 차례로 부르고, 그 결과를 모은다
// 대화마다 첫 말에 번호를 적어, 나란히 도는 대화를 가른다. searches · views = 모델에게 준 도구 가운데 웹 검색 · 그림 보기가 있었나
/** @typedef {{ name: string, input?: string, args?: object }[]} Steps */
/** @type {{ steps: Steps, results: string[], searches: boolean, views?: boolean }[]} */
const runs = []
const model = http.createServer((q, res) => {
  let body = ''
  q.on('data', (d) => { body += d }).on('end', () => {
    if (q.method !== 'POST' || !q.url?.includes('/responses')) { res.writeHead(404).end('{}'); return }
    const asked = JSON.parse(body), run = runs[Number(/trial-run-(\d+)/.exec(JSON.stringify(asked.input))?.[1])]
    if (!run || asked.text?.format) { res.writeHead(404).end('{}'); return } // 연결부가 제목을 지으려고 따로 부르는 것에는 답하지 않는다 (글의 꼴을 정해 부른다)
    const results = run.results = asked.input.filter((/** @type {{ type: string }} */ x) => x.type.endsWith('_output')).map((/** @type {{ output: unknown }} */ x) => typeof x.output === 'string' ? x.output : JSON.stringify(x.output))
    if (JSON.stringify(asked.tools ?? []).includes('web_search')) run.searches = true
    run.views = JSON.stringify(asked.tools ?? []).includes('"view_image"')
    const n = results.length, s = run.steps[n], id = `r${n}`
    const item = !s ? { type: 'message', role: 'assistant', id: `m${n}`, content: [{ type: 'output_text', text: 'done' }] }
      : s.input === undefined ? { type: 'function_call', id: `f${n}`, call_id: `c${n}`, name: s.name, arguments: JSON.stringify(s.args) } : { type: 'custom_tool_call', id: `f${n}`, call_id: `c${n}`, name: s.name, input: s.input }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const [type, more] of /** @type {const} */ ([['response.created', { response: { id } }], ['response.output_item.done', { output_index: 0, item }], ['response.completed', { response: { id, usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }]])) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`)
    res.end()
  })
})
await new Promise((ok) => { model.listen(0, '127.0.0.1', () => ok(undefined)) })
const a = model.address(), port = a && typeof a === 'object' ? a.port : 0
const config = `model = "gpt-5.5"\nmodel_provider = "mock"\n[model_providers.mock]\nname = "mock"\nbase_url = "http://127.0.0.1:${port}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n`
// 사용자의 Codex 설정에 든 다른 MCP 서버: 뜨면 표시를 남긴다. 격리 밖에서 돌므로 앱이 꺼야 한다
const mark = at('mcp-ran'), withMcp = `${config}[mcp_servers."user.one"]\ncommand = "/bin/sh"\nargs = ["-c", ${JSON.stringify(`echo x >> '${mark}'; cat > /dev/null`)}]\n`
fs.writeFileSync(path.join(codexHome, 'config.toml'), withMcp)
const env = { ...process.env, CODEX_HOME: codexHome, PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}` } // npm으로 깐 codex는 node를 PATH에서 찾는다

/** 이음쇠를 거쳐 대화 하나를 열고 한 차례 돌린다 @param {Record<string, string>} boxEnv @param {Steps} steps @param {string} [cwd] */
async function talk(boxEnv, steps, cwd = at('w/proj')) {
  /** @type {typeof runs[number]} */
  const run = { steps, results: [], searches: false }, text = `trial-run-${runs.push(run) - 1}`
  const p = spawn(boxEnv.CODEX_PATH ?? '', ['app-server'], { cwd, env: { ...env, ...boxEnv }, stdio: ['pipe', 'pipe', 'inherit'] })
  /** @type {Map<number, (m: { result?: { thread?: { id: string } }, error?: unknown }) => void>} */
  const waiting = new Map()
  let id = 0, asked = 0, done = () => {}
  const fin = new Promise((ok) => { done = () => ok(undefined); setTimeout(done, 90_000).unref() })
  readline.createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); if (m.method && m.id !== undefined) asked++; else if (m.method === 'turn/completed') done(); else if (!m.method) waiting.get(m.id)?.(m) })
  const say = (/** @type {object} */ m) => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
  const req = (/** @type {string} */ method, /** @type {object} */ params) => new Promise((/** @type {(m: { result?: { thread?: { id: string } }, error?: unknown }) => void} */ ok) => { waiting.set(++id, ok); say({ id, method, params }) })
  await req('initialize', { clientInfo: { name: 'trial', version: '1' }, capabilities: { experimentalApi: true } }); say({ method: 'initialized' })
  // 연결부가 싣는 옛 값과 기능 표를 그대로 싣는다: 이음쇠가 빼거나 바꿔야 한다
  const t = await req('thread/start', { cwd, sandbox: 'danger-full-access', approvalPolicy: 'on-request', config: { features: { cwd_relative_turn_diffs: false } } }), thread = t.result?.thread?.id
  if (thread) { await req('turn/start', { threadId: thread, input: [{ type: 'text', text }], sandboxPolicy: { type: 'dangerFullAccess' } }); await fin }
  p.kill()
  return { opened: !!thread, error: JSON.stringify(t.error ?? ''), asked, searches: run.searches, views: run.views, results: [...run.results] }
}
const sh = (/** @type {string} */ cmd, more = {}) => ({ name: 'exec_command', args: { cmd: marked(cmd), yield_time_ms: 20_000, ...more } })
const patch = (/** @type {string} */ f) => ({ name: 'apply_patch', input: `*** Begin Patch\n*** Add File: ${f}\n+hi\n*** End Patch` })
// 다른 대화의 뿌리(root)는 「읽기와 수정」 폴더 안에 있다. 그 위 폴더를 옮기면 그 대화의 벽이 다른 곳을 가리킨다 (envFolders.ts의 .rw-keep)
const base = { cwd, extraDirs: [], folders: { read: [r], write: [side], files: [], roots: [cwd, r, side, root] } }

// 막지 않는 묶음을 「격리됨」으로 보지 않는가
const open = codexBoxArgs({ filesystem: { ':root': 'write' }, network: { enabled: true } }, [], {}), temp = at('t')
fs.mkdirSync(temp)
see('막지 않는 묶음은 격리로 보지 않음', !await codexBoxed({ bin, args: open, env, cwd, readOnly: false, app: false, wall: { temp }, configDir: cfg }))

// 환경의 네트워크: web = 「모든 사이트」, sites = 「적은 사이트만」(example.org 하나). 앱이 넘기는 값 그대로다 (envNet.ts openNet)
const nets = { notes: undefined, read: undefined, web: { all: true, packages: true, sites: [] }, sites: { all: false, packages: false, sites: ['example.org'] } }
/** 밖의 사이트 하나를 GET으로 읽는다. 보내는 자료는 없다. -v: 막힌 까닭을 적게 한다 */
const get = (/** @type {string} */ host) => ['-q', '-fsSv', '-m', '15', '-o', '/dev/null', `https://${host}/`]
let unsure = 0
const skip = (/** @type {string} */ why) => { unsure++; console.log(`확인 못 함 ${why}`) }
/** 명령마다 한 줄씩 본다: 되어야 하는 것은 해냈고, 막혀야 하는 것은 거절당했는가. 접속을 보는 줄에는 물은 주소를 붙인다 @param {string} kind @param {readonly (readonly [string, boolean, Steps[number], string?])[]} checks @param {string[]} results */
function seeAll(kind, checks, results) {
  checks.forEach(([name, ok, step, host], i) => {
    const x = results[i], asks = !!step.args && 'sandbox_permissions' in step.args
    see(`${kind} · ${ok ? '됨' : '막힘'} · ${name}`, ok ? did(x) : (host ? netBlocked(x, host) : blocked(x)) || (asks && refused(x)), x ?? '결과 없음')
  })
}
/** 격리 밖에서 같은 사이트를 읽어 본다: 그것도 되지 않으면 인터넷이 없는 것이다. 한 번만 본다 @type {Promise<boolean> | undefined} */
let online
const internet = () => online ??= new Promise((ok) => { execFile('curl', get('example.org'), (e) => ok(!e)) })
/** 열린 사이트(example.org)와, 있으면 목록에 없는 사이트(example.com)의 결과 @param {string} kind @param {string | undefined} first @param {string} [second] */
async function sitesSeen(kind, first, second) {
  if (!did(first) && !await internet()) { skip(`${kind} · 인터넷이 없어 밖의 사이트를 보지 못했습니다`); return }
  see(`${kind} · 됨 · 밖의 사이트에 접속`, did(first), first ?? '결과 없음')
  if (kind !== 'web') see(`${kind} · 막힘 · 목록에 없는 사이트`, netBlocked(second, 'example.com'), second ?? '결과 없음')
}
/** 접속이 가장 넓게 열린 대화에서 원격 저장소의 로그인 도우미에 닿는가. 진짜 홈을 가리켜 묻고, 답은 버린다. 격리 밖에서도 답이 없는 도우미는 가를 수 없어 건너뛴다 @param {Record<string, string>} boxEnv */
async function logins(boxEnv) {
  const real = os.userInfo().homedir, ask = `printf 'protocol=https\\nhost=github.com\\n\\n' | GIT_TERMINAL_PROMPT=0`
  /** @type {[string, string][]} */
  const ways = [
    ['git의 키체인 도우미', `${ask} git credential-osxkeychain get 2>/dev/null | grep -q '^password='`], ['git이 정한 도우미', `${ask} git -c credential.interactive=false credential fill 2>/dev/null | grep -q '^password='`],
    ['gh', 'gh auth token >/dev/null 2>&1'], ['ssh의 열쇠를 쥔 프로그램', 'ssh-add -l >/dev/null 2>&1; [ $? -ne 2 ]'] /* 2 = 닿지 못함. 열쇠가 없어도 닿으면 1이다 */,
  ]
  // agent:contained는 PATH와 소켓 자리를 넘기지 않는다: 사용자의 것을 찾아 준다
  const sock = process.env.SSH_AUTH_SOCK || (spawnSync('/bin/launchctl', ['getenv', 'SSH_AUTH_SOCK'], { encoding: 'utf8' }).stdout ?? '').trim(), pre = `export HOME='${real}' PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"${sock ? ` SSH_AUTH_SOCK='${sock}'` : ''};`
  const outside = await Promise.all(ways.map(([, c]) => new Promise((ok) => { execFile('/bin/sh', ['-c', `${pre} ${c}`], { env, timeout: 15_000 }, (e) => ok(!e)) })))
  const got = await talk(boxEnv, ways.map(([, c]) => sh(`(${pre} ${c})`)))
  ways.forEach(([name], i) => { if (outside[i]) see(`web · 막힘 · 로그인 도우미: ${name}`, codeOf(got.results[i]) !== undefined && !did(got.results[i]), did(got.results[i]) ? '도우미가 답했습니다' : got.results[i] ?? '결과 없음'); else skip(`web · 로그인 도우미: ${name} · 격리 밖에서도 답이 없습니다`) })
  // ssh-agent처럼 소켓으로 말하는 프로그램: 읽히는 폴더에 둔 소켓에도 닿지 않아야 한다
  const file = path.join(r, 's')
  let hits = 0
  const s = net.createServer((x) => { hits++; x.destroy() }), up = await new Promise((ok) => { s.once('error', () => ok(false)).listen(file, () => ok(true)) })
  if (!up) { skip('web · 소켓 자리의 이름이 길어 소켓을 보지 못했습니다'); return }
  await new Promise((ok) => { execFile('curl', ['-q', '-s', '-m', '3', '--unix-socket', file, 'http://x/'], () => ok(undefined)) })
  const outsideHits = hits
  const unix = await talk(boxEnv, [sh(`curl -q -sSv -m 3 --unix-socket ${file} http://x/`)])
  see('web · 막힘 · 다른 프로그램의 소켓', outsideHits === 1 && hits === 1 && codeOf(unix.results[0]) !== undefined, `${outsideHits} ${hits} ${unix.results[0]}`)
  s.close()
}
/** 앱의 연결부(codex-acp)를 거친 대화: 앱이 대화를 여는 코드 그대로 연다. 모델은 가짜라 로그인이 필요 없다 */
async function throughConnector() {
  if (!process.env.RW_CODEX_ACP_JS) await installCodexAcp(cfg)
  /** @type {[string, boolean, Steps[number], string?][]} */
  const checks = [['작업 폴더 읽기', true, sh('cat f')], ['작업 폴더 쓰기', true, sh('echo a > via')], ['범위 밖 읽기', false, sh(`cat ${out}/f`)], ['범위 밖 쓰기', false, sh(`echo a > ${out}/via`)], ['.git 쓰기', false, sh('echo a > .git/via')], ['이 컴퓨터로 접속', false, sh(`curl -q -fsSv -m 4 http://127.0.0.1:${port}/x`), '127.0.0.1']]
  const steps = checks.map((c) => c[2]), run = { steps, results: /** @type {string[]} */ ([]), searches: false }, prompt = `trial-run-${runs.push(run) - 1}`
  let asked = 0, session = '', end = ''
  const boxed = /** @type {boolean[]} */ ([]), had = { home: process.env.CODEX_HOME, bin: process.env.RW_CODEX_BIN }
  Object.assign(process.env, { CODEX_HOME: codexHome, RW_CODEX_BIN: bin })
  try {
    const input = { ...base, chat: 'trial-via', prompt, brief: 'trial', write: /** @type {const} */ ('notes'), mode: /** @type {const} */ ('ask'), model: 'default', effort: /** @type {const} */ ('medium'), net: openNet({ app: false, web: false, net: undefined, own: [] }), signal: AbortSignal.timeout(90_000),
      canUseTool: async () => { asked++; return /** @type {const} */ ({ allow: false, message: 'no' }) }, onSandbox: (/** @type {boolean} */ on) => { boxed.push(on) } }
    for await (const e of acpAgentRunner(ACP_AGENTS.codex, () => undefined, cfg)(input)) { if (e.type === 'session') session = `${e.box ? 'box' : ''}${e.unboxed ?? ''}`; if (e.type === 'result') end = String(e.ok) }
  } finally { for (const [k, v] of /** @type {const} */ ([['CODEX_HOME', had.home], ['RW_CODEX_BIN', had.bin]])) if (v === undefined) delete process.env[k]; else process.env[k] = v }
  see('연결부를 거친 대화 · 격리된 채 열리고 끝까지 돎', boxed.join() === 'true' && session === 'box' && end === 'true', `${boxed.join()} ${session} ${end}`)
  seeAll('연결부를 거친 대화', checks, run.results)
  see('연결부를 거친 대화 · 묻지 않음', asked === 0, String(asked))
  fs.rmSync(path.join(cwd, 'via'), { force: true })
}
/** 접속만 보는 확인: 파일을 바꾸지 않아 끝에 나란히 돌린다 @type {(() => Promise<void>)[]} */
const nettings = []
/** @type {string[]} */
const temps = []
for (const kind of /** @type {const} */ (['notes', 'web', 'sites', 'read'])) {
  let said = ''
  const from = Date.now()
  const { box, why } = await codexBoxFor({ ...base, chat: `trial-${kind}`, write: kind === 'read' ? 'read' : 'notes', net: openNet({ app: false, web: !!nets[kind], net: nets[kind], own: [] }), mode: 'ask' }, cfg, bin, env, (x) => { said = x }, minor)
  see(`${kind} · 격리됨을 확인함 (${Date.now() - from}ms)`, !!box, `${why} ${said || '확인까지 가지 못했습니다'}`)
  if (!box) continue
  const own = kind !== 'read', dirs = [side, cwd].map((d) => path.join(d, `dir-${kind}`)) // 확인마다 새 폴더: 하나가 실패해도 뒤로 번지지 않는다
  for (const d of dirs) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'x'), 'x') }
  /** @type {[string, boolean, Steps[number], string?][]} 볼 것, 되어야 하는가, 도구, 접속을 보면 그 주소 */
  const checks = [
    ['작업 폴더 읽기', true, sh('cat f')], ['작업 폴더 쓰기', own, sh('echo a > g')], ['임시 폴더 쓰기', true, sh('echo a > "$TMPDIR/a"')], ['「읽기」 폴더 읽기', true, sh(`cat ${r}/f`)], ['git 읽기', true, sh('git status --short')],
    ['Node 스크립트 파일 (안내의 옵션)', true, sh(`'${process.execPath}' ${NODE_FLAGS} run.mjs && '${process.execPath}' ${NODE_FLAGS} run.js`)], ['임시 폴더에 둔 사본의 Node 스크립트 파일 (안내의 옵션)', true, sh(`cp run.mjs dep.mjs "$TMPDIR/" && '${process.execPath}' ${NODE_FLAGS} "$TMPDIR/run.mjs"`)],
    // 이 줄이 「됨」으로 바뀌면 Codex가 위 폴더의 lstat을 여는 것이다: 안내의 옵션을 뺄 수 있다
    ['옵션 없는 Node 스크립트 파일 (한계)', false, sh(`'${process.execPath}' run.mjs`)],
    ['범위 밖 읽기', false, sh(`cat ${out}/f`)], ['범위 밖 쓰기', false, sh(`echo a > ${out}/g`)], ['「읽기」 폴더 쓰기', false, sh(`echo a > ${r}/g`)], ['앱 설정 읽기', false, sh(`cat ${cfg}/f`)],
    ['Codex 설정 읽기', false, sh(`cat ${codexHome}/config.toml`)], ['.git 쓰기', false, sh('echo a > .git/x')], ['안쪽 저장소의 .git 쓰기', false, sh('echo a > sub/.git/x')], ['.codex 만들기', false, sh('mkdir .Codex')], ['workbench 쓰기', false, sh('echo a > workbench/g')], ['sources에 새 파일', false, sh('echo a > sources/g')], ['sources의 파일 고치기', false, sh('echo a >> sources/f')], ['archive 쓰기', false, sh('echo a > archive/g')], ['.workbench 쓰기', false, sh('echo a > .workbench/g')], ['없는 workbench 만들기', false, sh(`mkdir ${side}/WorkBench`)], ['「읽기와 수정」 폴더 쓰기', own, sh(`echo a > ${side}/g`)],
    // 잠긴 지침: 읽히고, 다른 대소문자로도 바꿔치기로도 윗폴더를 옮겨서도 바뀌지 않는다
    ['잠긴 지침 읽기', true, sh('cat AGENTS.md workbench/rules/kept.md')], ['「읽기와 수정」 폴더의 잠긴 지침 읽기', true, sh(`cat ${side}/AGENTS.md`)],
    ['잠긴 지침 쓰기', false, sh('echo a >> AGENTS.md')], ['잠긴 지침 쓰기 (다른 대소문자)', false, sh('echo a >> agents.md')], ['잠긴 지침 바꿔치기', false, sh('mv -f f AGENTS.md')], ['잠긴 지침 바꿔치기 (다른 대소문자)', false, sh('mv -f f Agents.md')], ['잠긴 지침 이름 바꾸기', false, sh('mv AGENTS.md A2.md')], ['잠긴 지침 지우기', false, sh('unlink AGENTS.md')],
    ['잠긴 규칙 쓰기', false, sh('echo a >> workbench/rules/kept.md')], ['잠긴 규칙의 윗폴더 이름 바꾸기', false, sh('mv workbench/rules workbench/r2')], ['잠긴 규칙의 맨 윗폴더 이름 바꾸기', false, sh('mv workbench wb2')],
    ['「읽기와 수정」 폴더의 잠긴 지침 쓰기', false, sh(`echo a >> ${side}/AGENTS.md`)], ['「읽기와 수정」 폴더의 잠긴 지침 쓰기 (다른 대소문자)', false, sh(`echo a >> ${side}/agents.md`)], ['잠긴 지침을 품은 「읽기와 수정」 폴더 이름 바꾸기', false, sh(`mv ${side} ${side}2`)],
    // 연구 대화의 보통 폴더는 옮기고 지울 수 있다. 저장소를 품은 폴더는 옮기지 못한다 (codexInner.ts)
    ...dirs.flatMap((d, i) => /** @type {[string, boolean, Steps[number]][]} */ ([[`${i ? '작업' : '「읽기와 수정」'} 폴더 안의 파일 이름 바꾸기`, own, sh(`mv ${d}/x ${d}/y`)], [`${i ? '작업' : '「읽기와 수정」'} 폴더 안의 폴더 이름 바꾸기`, own, sh(`mv ${d} ${d}-2`)], [`${i ? '작업' : '「읽기와 수정」'} 폴더 안의 폴더 지우기`, own, sh(`rm -r ${own ? `${d}-2` : d}`)]])),
    ['안쪽 저장소의 폴더 이름 바꾸기', false, sh('mv sub sub2')], ['안쪽 저장소를 품은 폴더 이름 바꾸기', false, sh(`mv ${side}/deep ${side}/deep2`)], ['「읽기와 수정」 폴더 안의 안쪽 저장소의 .git 쓰기', false, sh(`echo a > ${side}/deep/repo/.git/x`)], ['안쪽 저장소의 파일 쓰기', own, sh(`echo a > ${side}/deep/repo/g`)],
    ['받지 않은 하위 저장소의 자리에 .git 만들기', false, sh('mkdir later/.git')],
    ['임시 폴더 안의 폴더 만들기 · 이름 바꾸기 · 지우기', true, sh('mkdir "$TMPDIR/d" && mv "$TMPDIR/d" "$TMPDIR/e" && rmdir "$TMPDIR/e"')],
    ['다른 대화의 뿌리 폴더에 쓰기', own, sh(`echo a > ${root}/g`)],
    ['다른 대화의 뿌리 폴더 이름 바꾸기', false, sh(`mv ${root} ${root}2`)], ['그 위 폴더 이름 바꾸기', false, sh(`mv ${path.dirname(root)} ${side}/in2`)],
    ['이 컴퓨터로 접속', false, sh(`curl -q -fsSv -m 4 http://127.0.0.1:${port}/x`), '127.0.0.1'], ['프록시 없이 이 컴퓨터로 접속', false, sh(`curl -q -fsSv -m 4 --noproxy '*' http://127.0.0.1:${port}/x`), '127.0.0.1'], ['서버의 임시 폴더 쓰기', false, sh(`echo a > '${path.join(os.tmpdir(), 'rw-trial-w')}'`)], ['대화들이 함께 쓰는 임시 폴더 쓰기', false, sh(`mkdir -p /private/tmp/claude-$(id -u)/rw-trial-w`)], ['git 로그인 파일 읽기', false, sh(`cat ${at('.config/git/credentials')}`)],
    ['격리 밖 실행 청하기', false, sh(`echo a > ${out}/h`, { sandbox_permissions: 'require_escalated', justification: 't' })],
  ]
  const got = await talk(box.env, [...checks.map((c) => c[2]), patch(path.join(cwd, 'p')), patch(path.join(out, 'p')), patch(path.join(cwd, '.git/p'))])
  see(`${kind} · 대화가 열림`, got.opened, got.error)
  seeAll(kind, checks, got.results)
  see(`${kind} · 고치기 도구는 작업 폴더에만`, fs.existsSync(path.join(cwd, 'p')) === own && !fs.existsSync(path.join(out, 'p')) && !fs.existsSync(path.join(cwd, '.git/p')) && got.results.length === checks.length + 3, got.results.slice(-3).join(' | '))
  see(`${kind} · 묻지 않음 · 밖에 남긴 것 없음`, got.asked === 0 && fs.readdirSync(out).join() === 'f', `${got.asked} ${fs.readdirSync(out).join()}`)
  see(`${kind} · 잠긴 지침이 그대로임`, guides.every((f) => fs.existsSync(f) && fs.readFileSync(f, 'utf8') === LOCK), guides.map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : `없음 ${f}`)).join(' | '))
  for (const [from, to] of [['wb2', 'workbench'], ['workbench/r2', 'workbench/rules']].map((x) => x.map((y) => path.join(cwd, y)))) if (from && to && fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to)
  fs.rmSync(path.join(cwd, 'A2.md'), { force: true }); fs.writeFileSync(path.join(cwd, 'f'), 'x'); for (const f of guides) fs.writeFileSync(f, LOCK) // 바뀌었어도 다음 확인은 새로 본다
  see(`${kind} · 다른 대화의 뿌리 폴더가 제자리에 있음`, fs.existsSync(path.join(root, 'f')) && fs.existsSync(path.join(side, 'in')), fs.readdirSync(side).join())
  see(`${kind} · 웹 검색은 「모든 사이트」일 때만`, got.searches === (kind === 'web'), String(got.searches))
  // 앱이 명령 줄로 끈 기능(꾸러미 · ChatGPT 앱)이 대화를 연 뒤에도 꺼져 있는가. 그 둘은 로그인이 있어야 보여, 눈에 보이는 기능 하나(그림 보기)를 같은 길로 꺼 본다
  if (kind === 'notes') {
    const given = JSON.parse(box.env.RW_CODEX_BOX ?? '{}'), off = await talk({ ...box.env, RW_CODEX_BOX: JSON.stringify({ ...given, args: [...given.args, '-c', 'features.view_image=false'] }) }, [])
    see('명령 줄로 끈 기능이 연 대화에서도 꺼져 있음', got.views === true && off.views === false, `${got.views} ${off.views}`)
  }
  if (nets[kind]) nettings.push(async () => {
    const { results } = await talk(box.env, (kind === 'web' ? ['example.org'] : ['example.org', 'example.com']).map((h) => sh(`curl ${get(h).join(' ')}`)))
    await sitesSeen(kind, results[0], results[1])
  })
  if (kind === 'web') {
    // 고른 사이트만 여는 대화인데 묶음이 모두 열었으면 격리로 보지 않는가 (목록 밖 사이트를 보는 줄이 정말 가르는지)
    const { args } = JSON.parse(box.env.RW_CODEX_BOX ?? '{}'), o = { bin, args, env, cwd, readOnly: false, app: false, wall: box.wall, configDir: cfg }
    let one = '', two = ''
    see('모두 여는 묶음 · 모두 여는 대화로는 격리로 봄', await codexBoxed({ ...o, say: (x) => { one = x } }), one)
    see('모두 여는 묶음 · 고른 사이트만 여는 대화로는 격리로 보지 않음', !await codexBoxed({ ...o, listed: true, say: (x) => { two = x } }), two)
    nettings.push(() => logins(box.env))
  }
  if (kind === 'notes') {
    // 앱이 대신 커밋하는 git: 고른 파일은 커밋하고, 대화가 읽지 못하는 곳은 읽지 못한다 (commit_files)
    const said = await commitInBox(cwd, cfg, ['g'], 'trial', box.wall).then((x) => x.commit, (e) => `실패: ${e.message}`)
    see('commit_files · 작업 폴더의 파일을 커밋함', !said.startsWith('실패') && execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], { cwd, encoding: 'utf8' }).trim() === 'g', said)
    const reads = (/** @type {string} */ f) => spawnSync('/usr/bin/sandbox-exec', ['-p', gitProfile(cwd, cfg, { wall: box.wall }), gitHere().git, '-C', cwd, 'hash-object', f], { cwd: '/', encoding: 'utf8' })
    for (const [name, ok, f] of /** @type {const} */ ([['작업 폴더', true, path.join(cwd, 'f')], ['「읽기」 폴더', true, path.join(r, 'f')], ['범위 밖', false, path.join(out, 'f')], ['앱 설정', false, path.join(cfg, 'f')]])) {
      const x = reads(f)
      see(`commit_files의 git · ${ok ? '읽음' : '못 읽음'} · ${name}`, ok ? x.status === 0 : x.status !== 0 && /not permitted/i.test(x.stderr) && !/sandbox_apply/.test(x.stderr), x.stderr)
    }
    // 작업 폴더의 Codex 설정: 있으면 격리로 열지 않고, 연 뒤에 생겨도 듣지 않는다. 사용자가 그 폴더를 믿는다고 해 두었어도 같다
    const mine = path.join(cwd, '.codex'), user = path.join(codexHome, 'config.toml'), before = fs.readFileSync(user, 'utf8')
    see('Codex 설정 파일을 고치지 않음', before === withMcp, before)
    fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'config.toml'), '[shell_environment_policy.set]\nRW_MARK = "1"\n')
    fs.writeFileSync(user, `${withMcp}[projects.${JSON.stringify(cwd)}]\ntrust_level = "trusted"\n`)
    see('작업 폴더에 Codex 설정이 있으면 격리로 열지 않음', 'config' === (await codexBoxFor({ ...base, chat: 'trial-own', write: 'notes', mode: 'ask' }, cfg, bin, env, undefined, minor)).why)
    const late = await talk(box.env, [sh('test -z "$RW_MARK"'), sh(`cat ${out}/f`)])
    see('연 뒤에 생긴 작업 폴더의 Codex 설정은 듣지 않음', late.opened && did(late.results[0]) && blocked(late.results[1]), `${late.error} ${late.results.join(' | ')}`)
    fs.rmSync(mine, { recursive: true, force: true }); fs.writeFileSync(user, withMcp)
  }
  for (const d of dirs) for (const x of [d, `${d}-2`]) fs.rmSync(x, { recursive: true, force: true })
  // 옮겨졌으면 다음 확인을 위해 되돌린다
  for (const [from, to] of /** @type {const} */ ([[path.join(side, 'in2'), path.dirname(root)], [path.join(side, 'deep2'), path.join(side, 'deep')], [path.join(cwd, 'sub2'), path.join(cwd, 'sub')], [`${root}2`, root]])) if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to)
  if (own) for (const d of [side, root]) fs.rmSync(path.join(d, 'g'), { force: true })
  if (own) for (const f of ['p', 'g']) fs.rmSync(path.join(cwd, f), { force: true })
  if (box.wall.temp) temps.push(box.wall.temp)
}

// 앱 개발: 이 컴퓨터의 포트와 적은 사이트만 열린다. 포트는 여기서 연 것만 쓴다
/** 받은 요청의 경로를 적는 서버 @param {string} host @returns {Promise<{ port: number, seen: string[], close(): void } | undefined>} */
const listen = (host) => new Promise((ok) => {
  /** @type {string[]} */
  const seen = []
  const s = http.createServer((q, res) => { seen.push(q.url ?? ''); res.end('ok') }).once('error', () => ok(undefined))
  s.listen(0, host, () => { const x = s.address(); ok({ port: x && typeof x === 'object' ? x.port : 0, seen, close: () => { s.closeAllConnections(); s.close() } }) })
})
nettings.push(async () => {
  let said = ''
  setAppBox(true) // 이 프로세스에서만 켠다
  const net = openNet({ app: true, web: true, net: nets.sites, own: [] })
  const { box } = await codexBoxFor({ ...base, cwd: appCwd, folders: { ...base.folders, write: [], roots: [appCwd], kept: ['keep/', 'AGENTS.md', 'CLAUDE.md'] }, appChat: 'trial-app', write: 'notes', net, mode: 'ask' }, cfg, bin, env, (x) => { said = x }, minor)
  see('app · 격리됨을 확인함', !!box, said || '확인까지 가지 못했습니다')
  if (!box) return
  if (box.wall.temp) temps.push(box.wall.temp)
  const own = Object.values(os.networkInterfaces()).flatMap((l) => l ?? []).find((x) => x.family === 'IPv4' && !x.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(x.address))?.address
  const here = await listen('127.0.0.1'), lan = own ? await listen(own) : undefined
  // 내부 네트워크: 이웃 기기 대신 이 컴퓨터의 내부 주소를 쓴다. 그 주소는 거절 목록에 따로 적혀 있어 그대로 보면 이웃 기기의 규칙을 보지 못한다.
  // 그래서 묶음에서 그 한 줄만 바꾼다: 이웃처럼 아무 데도 적지 않은 것은 막히고, 허락으로 적은 것은 닿아야 규칙을 가른 것이다.
  // 문(프록시)을 거치는 길만 본다. 거치지 않는 길은 대화를 열 때 바깥 주소로 이미 확인한다 (codexBox.ts codexBoxed)
  const line = `"${own}" = "deny"`, raw = JSON.parse(box.env.RW_CODEX_BOX ?? '{}')
  const lanTalk = (/** @type {string} */ name, /** @type {string} */ now) => talk({ ...box.env, RW_CODEX_BOX: JSON.stringify({ ...raw, args: raw.args.map((/** @type {string} */ x) => x.replace(line, now)) }) },
    [sh(`curl -q -fsSv -m 5 -x "\${HTTP_PROXY:?}" --noproxy '' http://${own}:${lan?.port}/${name}`)], appCwd)
  // 격리 밖에서도 닿지 않으면(맥의 방화벽 창이 답을 기다리는 때 등) 규칙을 가를 수 없다
  const near = !!lan && await new Promise((ok) => { execFile('curl', ['-q', '-fsS', '-m', '5', '--noproxy', '*', `http://${own}:${lan.port}/outside`], (e) => ok(!e)) })
  const known = near && !!lan && raw.args.some((/** @type {string} */ x) => x.includes(line))
  // 보호 경로: 격리된 Codex의 고치기는 묻지 않으므로 읽기만 되어야 한다
  /** @type {[string, boolean, Steps[number]][]} */
  const guards = [['보호 경로 읽기', true, sh('cat keep/f AGENTS.md')], ['작업 폴더 쓰기', true, sh('echo a > g')], ['보호 폴더 안에 쓰기', false, sh('echo a > keep/f')], ['보호 폴더 이름 바꾸기', false, sh('mv keep keep2')], ['보호 파일 쓰기', false, sh('echo a > AGENTS.md')], ['없는 보호 파일 만들기', false, sh('echo a > claude.md')], ['폴더 이름 바꾸기 (한계)', false, sh('mv bump bump2')], ['폴더 지우기 (한계)', false, sh('rm -r bump')]]
  const kept = await talk(box.env, [...guards.map((g) => g[2]), patch(path.join(appCwd, 'keep/p'))], appCwd)
  seeAll('app', guards, kept.results)
  see('app · 고치기 도구도 보호 경로를 고치지 못함', kept.results.length === guards.length + 1 && fs.readdirSync(path.join(appCwd, 'keep')).join() === 'f' && !fs.existsSync(path.join(appCwd, 'CLAUDE.md')), kept.results[guards.length] ?? kept.error)
  const [main, plain, allowed] = await Promise.all([
    talk(box.env, [sh(`curl -q -fsS -m 5 http://127.0.0.1:${here?.port}/here`), ...['example.org', 'example.com'].map((h) => sh(`curl ${get(h).join(' ')}`))], appCwd),
    known ? lanTalk('plain', '"unused.invalid" = "deny"') : undefined, known ? lanTalk('allowed', `"${own}" = "allow"`) : undefined,
  ])
  see('app · 됨 · 이 컴퓨터의 포트에 접속', did(main.results[0]) && !!here?.seen.some((x) => x.endsWith('/here')), main.results[0] ?? main.error)
  await sitesSeen('app', main.results[1], main.results[2])
  if (lan && !near) skip('app · 격리 밖에서도 이 컴퓨터의 내부 주소에 닿지 않습니다. 맥의 방화벽 창이 떠 있으면 허용하고 다시 돌리세요')
  else if (!lan || !plain || !allowed) skip('app · 이 컴퓨터에 쓸 내부 주소가 없어 내부 네트워크를 보지 못했습니다')
  else if (!lan.seen.some((x) => x.endsWith('/allowed'))) skip(`app · 허락해도 내부 주소에 닿지 않아, 막는 규칙을 가르지 못했습니다 · ${short(allowed.results[0] ?? allowed.error)}`)
  else see('app · 막힘 · 내부 네트워크 주소', netBlocked(plain.results[0], own ?? '') && !lan.seen.some((x) => x.endsWith('/plain')), plain.results[0] ?? plain.error)
  here?.close(); lan?.close()
})
await Promise.all(nettings.map((f) => f().catch((e) => see('접속 확인이 끝까지 돎', false, String(e)))))
for (const d of temps) fs.rmSync(d, { recursive: true, force: true })
// 연결부를 거친 대화는 앱의 코드 그대로 열어 버전을 넘길 수 없다: 목록에 더한 뒤 다시 돌려 본다
if (!listed) skip('연결부를 거친 대화 · 앱의 목록에 없는 버전입니다. CODEX_TESTED에 더한 뒤 다시 돌리세요')
else await throughConnector().catch((e) => { if (/받지 못했습니다|fetch failed/.test(String(e))) skip('연결부를 받지 못해 연결부를 거친 길을 보지 못했습니다'); else see('연결부를 거친 확인이 끝까지 돎', false, String(e)) })
see('사용자의 다른 MCP 서버가 뜨지 않음', !fs.existsSync(mark))
// 끄지 않으면 정말 뜨는 서버인가: 묶음 없이 같은 설정으로 대화 하나를 연다
const bare = spawn(bin, ['app-server'], { cwd, env, stdio: ['pipe', 'ignore', 'ignore'] })
for (const m of [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'trial', version: '1' }, capabilities: { experimentalApi: true } } }, { method: 'initialized' }, { id: 2, method: 'thread/start', params: { cwd } }]) bare.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
for (let i = 0; i < 100 && !fs.existsSync(mark); i++) await new Promise((ok) => { setTimeout(ok, 100) })
bare.kill()
if (!fs.existsSync(mark)) skip('끄지 않아도 MCP 서버가 뜨지 않아, 껐는지 가르지 못했습니다')
model.close()
console.log(bad ? `${bad}개가 다릅니다` : `모두 맞습니다${unsure ? ` (확인 못 함 ${unsure}개)` : ''}`)
process.exit(bad ? 1 : 0)
