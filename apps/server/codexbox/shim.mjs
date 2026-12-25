// Codex 연결부(codex-acp)와 codex 사이의 이음쇠 (명세 138 PR 4, ../src/codexBox.ts가 CODEX_PATH로 넘긴다).
// 연결부는 차례마다 옛 샌드박스 값을 실어 앱이 준 권한 묶음을 덮는다. 여기서 그 값을 빼고 묶음의 이름을 싣는다.
// - 연결부가 쓰는 요청만 넘긴다. 모르는 요청과 묶음을 바꿀 수 있는 설정은 넘기지 않는다.
// - 묶음 밖으로 나가겠다는 요청은 묻지 않고 거절한다: 허락하면 그 명령은 격리 밖에서 돈다. 앱 MCP 도구의 허락은 전처럼 앱으로 간다.
// - 대화를 열거나 다시 연 답에 우리 묶음이 적혀 있지 않으면 그 답을 오류로 바꾼다: 묶음 없이 도는 대화를 만들지 않는다. 앱은 그 오류를 보고 격리 없이 다시 연다.
// - 읽지 못한 줄이 있으면 끝낸다: 무엇을 놓쳤는지 모르는 채로 잇지 않는다.
import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** @typedef {Record<string, unknown>} Json */
/** @param {unknown} v @returns {v is Json} */
const isRec = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
/** @param {unknown} v @returns {Json} */
const rec = (v) => (isRec(v) ? v : {})

/** 묶음이 걸리지 않았다는 오류의 글 (../src/codexBox.ts의 UNBOXED와 같다) */
export const UNBOXED = 'Codex did not apply the permission profile of this conversation'
/** 격리 밖 실행 · 규칙 풀기 · 권한 더하기는 묻지 않고 거절, MCP 도구의 허락만 묻는다 */
export const APPROVAL = { granular: { sandbox_approval: false, rules: false, skill_approval: false, request_permissions: false, mcp_elicitations: true } }
const OPENS = new Set(['thread/start', 'thread/resume', 'thread/fork'])
const SETS = new Set(['turn/start', 'thread/settings/update'])
/** 그 밖에 연결부(codex-acp 2.5.0)가 쓰는 요청. 사용자의 Codex 설정 파일을 고치는 config/batchWrite는 뺀다 (훅을 믿는다고 적을 때만 쓰고, 앱은 부르지 않는다) */
const PASSES = new Set(['initialize', 'initialized', 'turn/interrupt', 'turn/steer', 'review/start', 'thread/name/set', 'thread/list', 'thread/loaded/list', 'thread/read', 'thread/turns/list', 'thread/items/list',
  'thread/archive', 'thread/unarchive', 'thread/delete', 'thread/unsubscribe', 'thread/compact/start', 'thread/backgroundTerminals/list', 'thread/backgroundTerminals/terminate', 'thread/goal/set', 'thread/goal/get', 'thread/goal/clear',
  'mcpServerStatus/list', 'config/mcpServer/reload', 'mcpServer/oauth/login', 'account/login/start', 'account/login/cancel', 'account/logout', 'account/read', 'account/rateLimits/read', 'config/read', 'hooks/list', 'model/list', 'skills/extraRoots/set', 'skills/list'])
/** 대화마다 실어도 되는 설정. 나머지(권한 · 기능 · 셸 환경 …)는 앱이 명령 줄로 준 값만 듣는다 */
const CONFIG = new Set(['mcp_servers', 'model_provider', 'model_providers', 'skills', 'project_doc_max_bytes'])

/** 바이트를 「\n」으로만 나눈다. node:readline은 글 안의 U+2028 · U+2029에서도 나눠 메시지를 쪼갠다. 글자가 조각 사이에 걸려도 줄이 다 온 뒤에 읽는다 @param {(line: string) => void} onLine */
export function splitter(onLine) {
  /** @type {Buffer[]} */
  let held = []
  return (/** @type {Buffer} */ chunk) => {
    let from = 0
    for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, from)) {
      const line = Buffer.concat([...held, chunk.subarray(from, at)]).toString('utf8')
      held = []; from = at + 1
      if (line.trim()) onLine(line)
    }
    if (from < chunk.length) held.push(chunk.subarray(from))
  }
}

/** 연결부 → codex. send = 바꿔서 보낼 것(없으면 그대로), refuse면 넘기지 않고 오류로 답한다, opens면 답에서 묶음을 확인한다 @param {Json} m @param {string} name @returns {{ send?: Json, refuse?: boolean, opens?: boolean }} */
export function toCodex(m, name) {
  if (m.method === undefined) return {} // codex가 물은 것의 답
  const method = String(m.method), opens = OPENS.has(method)
  if (!opens && !SETS.has(method)) return PASSES.has(method) ? {} : { refuse: true }
  const { sandbox: _s, sandboxPolicy: _p, config: given, ...params } = rec(m.params)
  const asked = rec(given), config = Object.fromEntries(Object.entries(asked).filter(([k]) => CONFIG.has(k)))
  // 기능은 바뀐 글의 경로를 적는 꼴 하나만 넘긴다
  const turnDiffs = rec(asked.features).cwd_relative_turn_diffs
  if (typeof turnDiffs === 'boolean') config.features = { cwd_relative_turn_diffs: turnDiffs }
  // 연결부는 작업 폴더를 믿는다고 적는다: 그러면 그 폴더의 Codex 설정이 묶음에 섞인다. 빼기만 하면 Codex가 스스로 믿는다고 정할 수 있어 믿지 않는다고 적는다
  const roots = opens ? [...new Set([...Object.keys(rec(asked.projects)), ...(typeof params.cwd === 'string' ? [params.cwd] : [])])] : []
  if (roots.length) config.projects = Object.fromEntries(roots.map((r) => [r, { trust_level: 'untrusted' }]))
  return { send: { ...m, params: { ...params, ...(Object.keys(config).length && { config }), permissions: name, approvalPolicy: APPROVAL, approvalsReviewer: 'user' } }, ...(opens && { opens }) }
}

/** codex가 묻는 허락의 거절. 우리가 답할 것이 아니면 undefined @param {string} method @returns {Json | undefined} */
export function refusalOf(method) {
  if (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') return { decision: 'decline' }
  if (method === 'item/permissions/requestApproval') return { permissions: {}, scope: 'turn' }
  if (method === 'execCommandApproval' || method === 'applyPatchApproval') return { decision: 'denied' }
  return undefined
}

/** 대화를 연 답에 우리 묶음이 걸렸는가 @param {Json} m @param {string} name */
export const profiled = (m, name) => !!m.error || rec(rec(m.result).activePermissionProfile).id === name

function main() {
  const { RW_CODEX_BOX: raw, RW_CODEX_NODE: _n, ...env } = process.env
  const box = rec(JSON.parse(raw ?? '{}')), name = String(box.name), extra = Array.isArray(box.args) ? box.args.map(String) : []
  const [first = '', ...rest] = process.argv.slice(2)
  const codex = spawn(String(box.bin), first === 'app-server' ? [first, ...extra, ...rest] : [first, ...rest], { env, stdio: ['pipe', 'pipe', 'inherit'] })
  /** @type {Set<unknown>} */
  const opening = new Set()
  /** 읽지 못한 줄이면 끝낸다 @param {string} line @param {string} from @returns {Json} */
  const read = (line, from) => {
    try { const m = JSON.parse(line); if (isRec(m)) return m } catch { /* 아래에서 끝낸다 */ }
    console.error(`The Codex shim could not read a message from ${from}, so it stopped`)
    codex.kill()
    process.exit(1)
  }
  const toClient = (/** @type {Json} */ m) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`), toServer = (/** @type {string} */ line) => codex.stdin.write(`${line}\n`)
  process.stdin.on('data', splitter((line) => {
    const m = read(line, 'the connector'), { send, refuse, opens } = toCodex(m, name)
    if (refuse) { if (m.id !== undefined) toClient({ id: m.id, error: { code: -32601, message: 'Not available in an isolated conversation' } }); return }
    if (opens) opening.add(m.id)
    toServer(send ? JSON.stringify(send) : line)
  })).on('end', () => codex.stdin.end())
  codex.stdout.on('data', splitter((line) => {
    const m = read(line, 'Codex'), no = typeof m.method === 'string' && m.id !== undefined ? refusalOf(m.method) : undefined
    if (no) { toServer(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: no })); return }
    if (m.method === undefined && opening.delete(m.id) && !profiled(m, name)) { toClient({ id: m.id, error: { code: -32603, message: UNBOXED } }); return }
    process.stdout.write(`${line}\n`)
  }))
  codex.stdin.on('error', () => undefined)
  codex.on('error', (e) => { console.error(e.message); process.exit(1) }).on('close', (code) => { process.exitCode = code ?? 1; process.stdin.destroy() })
  for (const s of /** @type {const} */ (['SIGTERM', 'SIGINT', 'SIGHUP'])) process.on(s, () => codex.kill(s))
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main()
