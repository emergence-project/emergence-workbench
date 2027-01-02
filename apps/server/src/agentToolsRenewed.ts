/**
 * 이어 연 Claude 대화에 바뀐 앱 도구의 지금 설명을 건넨다 (1/2 피드백 「confirm_ask」).
 *
 * Claude Code는 모델에 준 도구 정의를 세션 기록에 적고, 같은 세션을 이어 열면 앱이 새로 준 정의 대신 적어 둔 것을 다시 보낸다
 * (앞부분이 같아야 캐시가 산다. ToolSearch로 다시 찾아도 옛것이다). 부르면 지금의 서버가 받으므로, 모델이 모르는 것은 설명뿐이다.
 * 그래서 이어 연 세션의 첫 지시 때 기록에 적힌 정의와 지금의 정의를 견주어 달라진 것만 맥락에 덧붙인다. 정의를 바꿔 끼우지 않으니 캐시는 그대로다.
 *
 * 기록의 줄 모양(prompt_snapshot · deferred_tools_record)은 문서에 없다. 모르는 모양이면 아무것도 덧붙이지 않고, 바뀌면 agentToolsRenewed.test.ts가 떨어진다
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

export interface ToolDef { name: string; description: string; schema: unknown }

/** 덧붙이는 글의 최대 글자 수: Claude Code는 훅의 글이 1만 자를 넘으면 파일로 빼고 앞부분만 보인다 */
export const NOTE_MAX = 9_000

export const get = (o: unknown, key: string): unknown => (o && typeof o === 'object' ? Reflect.get(o, key) : undefined)
export const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])

/** 키의 차례와 $schema는 견주지 않는다. 글은 NFKC로 맞춘다: Claude Code가 그렇게 바꿔 보낸다 (… → ...) */
function plain(x: unknown): unknown {
  if (typeof x === 'string') return x.normalize('NFKC').trim()
  if (Array.isArray(x)) return x.map(plain)
  if (!x || typeof x !== 'object') return x
  return Object.fromEntries(Object.entries(x).filter(([k]) => k !== '$schema').sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, plain(v)]))
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(plain(a)) === JSON.stringify(plain(b))
const markOf = (d: ToolDef): string => crypto.createHash('sha256').update(JSON.stringify(plain([d.description, d.schema]))).digest('hex').slice(0, 10)

/** 서버가 지금 알리는 도구의 정의. 공개 목록 API는 연결한 뒤에만 쓸 수 있어 그 처리기를 바로 부른다 (mcpResearchWrites.ts acceptOldNames와 같다) */
export async function toolDefs(mcp: McpServer): Promise<ToolDef[]> {
  const handlers = get(mcp.server, '_requestHandlers')
  const handler: unknown = handlers instanceof Map ? handlers.get('tools/list') : undefined
  if (typeof handler !== 'function') return [] // 도구를 하나도 등록하지 않은 서버
  const got: unknown = await handler({ method: 'tools/list', params: {} }, {})
  return list(get(got, 'tools')).map((x) => ({ name: String(get(x, 'name')), description: String(get(x, 'description') ?? ''), schema: get(x, 'inputSchema') }))
}

/** 모델이 아는 정의: def = 세션 기록의 것, mark = 그 뒤에 이 글로 알린 것까지 친 지금의 판 */
type Known = Map<string, { def: ToolDef; mark: string }>

/** 세션 기록에서 모델에 준 것을 적은 줄만 차례로 (주 에이전트의 것). compacted = 여기서 요약해 앞의 것은 버린다. until = 그 메시지까지만 (되돌린 뒤) */
export async function* sessionRows(file: string, until?: string): AsyncGenerator<'compacted' | { type: unknown; attachment: unknown }> {
  await using handle = await fs.promises.open(file)
  for await (const line of handle.readLines()) {
    if (until && line.includes(`"uuid":"${until}"`)) break
    if (!/"(?:compact_boundary|prompt_snapshot|deferred_tools_record|hook_additional_context)"/.test(line)) continue
    let row: unknown
    try { row = JSON.parse(line) } catch { continue } // 쓰는 중인 마지막 줄
    if (get(row, 'isSidechain') === true) continue // 하위 에이전트의 것
    if (get(row, 'type') === 'system' && get(row, 'subtype') === 'compact_boundary') { yield 'compacted'; continue }
    const attachment = get(row, 'attachment')
    yield { type: get(attachment, 'type'), attachment }
  }
}

/** 세션 기록에서 모델이 아는 앱 도구의 정의를 읽는다. 요약한 뒤에는 정의를 새로 적으므로 앞의 것은 버린다 */
export async function knownTools(file: string, prefix: string, until?: string): Promise<Known> {
  const known: Known = new Map()
  const told = new RegExp(`${prefix}(\\w+) \\[([0-9a-f]{10})\\]`, 'g')
  for await (const row of sessionRows(file, until)) {
    if (row === 'compacted') { known.clear(); continue }
    const { type, attachment: a } = row
    if (type === 'hook_additional_context') {
      for (const [, name, mark] of JSON.stringify(get(a, 'content') ?? '').matchAll(told)) { const k = known.get(name!); if (k) k.mark = mark! }
    }
    if (type !== 'prompt_snapshot' && type !== 'deferred_tools_record') continue
    for (const x of list(get(a, type === 'prompt_snapshot' ? 'tools' : 'entries'))) {
      // prompt_snapshot은 모델에 보낸 정의를 schema 칸에 한 번 더 싼다
      const sent = type === 'prompt_snapshot' ? get(x, 'schema') : x, full = get(sent, 'name'), schema = get(sent, 'input_schema')
      if (typeof full !== 'string' || !full.startsWith(prefix) || !schema) continue
      const def = { name: full.slice(prefix.length), description: String(get(sent, 'description') ?? ''), schema }
      const had = known.get(def.name)
      // 같은 정의를 다시 적은 줄은 그사이에 알린 것을 지우지 않는다
      if (!had || markOf(had.def) !== markOf(def)) known.set(def.name, { def, mark: markOf(def) })
    }
  }
  return known
}

/** 도구 하나에서 달라진 것: 새로 생기거나 바뀐 칸, 없어진 칸, 설명 */
function changeOf(old: ToolDef, now: ToolDef): { fields: string[]; description: string[] } {
  const fieldsOf = (d: ToolDef) => new Map<string, unknown>(Object.entries(Object(get(d.schema, 'properties'))))
  const was = fieldsOf(old), is = fieldsOf(now), required = list(get(now.schema, 'required'))
  const changed = [...is].filter(([k, v]) => !was.has(k) || !same(was.get(k), v))
  const gone = [...was.keys()].filter((k) => !is.has(k))
  return {
    fields: [
      ...changed.map(([k, v]) => `- ${was.has(k) ? 'changed' : 'new'} field \`${k}\`${required.includes(k) ? ' (required)' : ''}: ${JSON.stringify(plain(v))}`),
      ...(gone.length ? [`- removed fields: ${gone.map((k) => `\`${k}\``).join(', ')}`] : []),
      ...(same(get(old.schema, 'required') ?? [], required) ? [] : [`- required fields now: ${required.map((k) => `\`${String(k)}\``).join(', ') || 'none'}`]),
    ],
    description: same(old.description, now.description) ? [] : [`- description now: ${now.description.trim()}`],
  }
}

/** 모델이 아는 것과 달라진 도구의 글. 달라진 것이 없으면 undefined */
export function renewedNote(known: Known, now: readonly ToolDef[], prefix: string): string | undefined {
  const parts = now.flatMap((d) => {
    const k = known.get(d.name)
    if (!k || k.mark === markOf(d)) return []
    const c = changeOf(k.def, d), head = `## ${prefix}${d.name} [${markOf(d)}]`
    // 알린 뒤 처음 정의로 돌아왔으면 다른 것이 없다
    return [{ name: d.name, head, lines: [...c.fields, ...c.description], fields: c.fields.length ? c.fields : ['- only its description changed'] }]
  })
  if (!parts.length) return undefined
  const intro = 'The app was updated after this conversation received its tool definitions, so the definitions you see for the tools below are out of date. The server already uses the current ones. Where the two differ, follow this text when you call these tools, including fields that your definition does not list.'
  let out = intro
  const left: string[] = []
  for (const p of parts) {
    // 자리가 모자라면 설명을 빼고 칸만, 그것도 안 되면 이름만
    const fit = [p.lines.length ? p.lines : ['- it is again as your definition says'], p.fields].map((l) => `\n\n${[p.head, ...l].join('\n')}`).find((x) => out.length + x.length <= NOTE_MAX)
    if (fit) out += fit
    else left.push(p.name)
  }
  return left.length ? `${out}\n\nThese tools also changed, but there is no room for them here: ${left.join(', ')}. If one refuses a call, read its error for the current fields.` : out
}

/**
 * 이어 연 세션의 첫 지시에 한 번 도는 훅 (도는 동안에는 도구가 바뀌지 않는다). 기록을 읽지 못해도 대화는 그대로 이어 간다.
 * SessionStart는 쓰지 못한다: SDK의 훅으로는 이어 열 때 불리지 않는다 (Claude Code 2.1.358에서 확인)
 */
export function renewedToolsHook(server: string, now: readonly ToolDef[], from: { sessionId: string; resumeAt?: string | undefined }): HookCallback {
  const prefix = `mcp__${server}__`
  let done = false
  return async (h) => {
    if (done || h.hook_event_name !== 'UserPromptSubmit') return {}
    done = true
    let note: string | undefined
    // 되돌려 가른 세션의 기록은 첫 지시 뒤에야 생긴다: 가른 곳까지 원래 세션의 기록을 읽는다
    const file = path.join(path.dirname(h.transcript_path), `${from.sessionId}.jsonl`)
    try { note = renewedNote(await knownTools(file, prefix, from.resumeAt), now, prefix) } catch { note = undefined }
    return note ? { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: note } } : {}
  }
}
