// Codex 연결부(codex-acp)와 codex 사이의 이음쇠 (명세 138 PR 4, ../src/codexBox.ts가 CODEX_PATH로 넘긴다).
// 연결부는 차례마다 옛 샌드박스 값을 실어 앱이 준 권한 묶음을 덮는다. 여기서 그 값을 빼고 묶음의 이름을 싣는다.
// - 묶음 밖으로 나가겠다는 요청은 묻지 않고 거절한다: 허락하면 그 명령은 격리 밖에서 돈다. 앱 MCP 도구의 허락은 전처럼 앱으로 간다.
// - 대화를 열거나 다시 연 답에 우리 묶음이 적혀 있지 않으면 그 답을 오류로 바꾼다: 묶음 없이 도는 대화를 만들지 않는다.
import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

/** @typedef {Record<string, unknown>} Json */
/** @param {unknown} v @returns {Json} */
const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? /** @type {Json} */ (v) : {})

/** 격리 밖 실행 · 규칙 풀기 · 권한 더하기는 묻지 않고 거절, MCP 도구의 허락만 묻는다 */
export const APPROVAL = { granular: { sandbox_approval: false, rules: false, skill_approval: false, request_permissions: false, mcp_elicitations: true } }
const OPENS = new Set(['thread/start', 'thread/resume', 'thread/fork'])
const SETS = new Set(['turn/start', 'thread/settings/update'])
/** 대화의 묶음을 거치지 않고 명령을 돌리거나 파일을 쓰는 요청: 연결부는 쓰지 않는다 */
const OUTSIDE = /^(?:command\/|process\/|fs\/|thread\/shellCommand)/

/** 연결부 → codex. refuse면 넘기지 않고 오류로 답한다. opens면 답에서 묶음을 확인한다 @param {Json} m @param {string} name @returns {{ send?: Json, refuse?: boolean, opens?: boolean }} */
export function toCodex(m, name) {
  const method = typeof m.method === 'string' ? m.method : ''
  if (OUTSIDE.test(method)) return { refuse: true }
  if (!OPENS.has(method) && !SETS.has(method)) return { send: m }
  const { sandbox: _s, sandboxPolicy: _p, ...params } = rec(m.params)
  const config = Object.fromEntries(Object.entries(rec(params.config)).filter(([k]) => !/^(?:sandbox|permissions|default_permissions|approval|shell_environment_policy)/.test(k)))
  return { send: { ...m, params: { ...params, ...(params.config ? { config } : {}), permissions: name, approvalPolicy: APPROVAL, approvalsReviewer: 'user' } }, ...(OPENS.has(method) && { opens: true }) }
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
  const read = (/** @type {string} */ line) => { try { return rec(JSON.parse(line)) } catch { return undefined } }
  const toClient = (/** @type {unknown} */ m) => process.stdout.write(`${JSON.stringify(m)}\n`), toServer = (/** @type {unknown} */ m) => codex.stdin.write(`${JSON.stringify(m)}\n`)
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    const m = read(line)
    if (!m) return
    const { send, refuse, opens } = toCodex(m, name)
    if (refuse) { toClient({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Not available in an isolated conversation' } }); return }
    if (opens) opening.add(m.id)
    toServer(send)
  }).on('close', () => codex.stdin.end())
  readline.createInterface({ input: codex.stdout }).on('line', (line) => {
    if (!opening.size && !line.includes('Approval')) { process.stdout.write(`${line}\n`); return }
    const m = read(line)
    if (!m) return
    const no = typeof m.method === 'string' && m.id !== undefined ? refusalOf(m.method) : undefined
    if (no) { toServer({ jsonrpc: '2.0', id: m.id, result: no }); return }
    if (m.method === undefined && opening.delete(m.id) && !profiled(m, name)) { toClient({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'Codex did not apply the permission profile of this conversation, so it was not opened' } }); return }
    process.stdout.write(`${line}\n`)
  })
  codex.stdin.on('error', () => undefined)
  codex.on('error', (e) => { console.error(e.message); process.exit(1) }).on('exit', (code) => process.exit(code ?? 1))
  for (const s of /** @type {const} */ (['SIGTERM', 'SIGINT', 'SIGHUP'])) process.on(s, () => codex.kill(s))
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main()
