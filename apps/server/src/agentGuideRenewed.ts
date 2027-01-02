/**
 * 이어 연 Claude 대화에 바뀐 지침의 줄을 건넨다 (1/2 피드백 「에이전트 › 대화 › 지침」).
 *
 * Claude Code는 첫 요청의 시스템 프롬프트를 세션 기록에 적고, 이어 열면 앱이 새로 준 지침(systemPrompt.append) 대신 적어 둔 것을 요약할 때까지 다시 보낸다.
 * 시스템 프롬프트를 새로 쓰게 하면(snapshot: false) 지침이 바뀔 때마다 대화 전체의 캐시와 앞선 생각을 버린다. 그래서 도구 설명(agentToolsRenewed.ts)처럼
 * 기록에 적힌 지침과 지금의 지침을 견주어 달라진 줄만 첫 지시의 맥락에 덧붙인다.
 *
 * 알린 글에는 그때 지침의 표([guide …])가 남는다. 표가 지금과 같으면 다시 알리지 않고, 또 바뀌면 처음 지침과 견준 글로 앞의 것을 갈음한다
 */
import crypto from 'node:crypto'
import path from 'node:path'
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk'
import { TITLE_BRIEF } from './agentChatTitle.js'
import { get, list, NOTE_MAX, sessionRows } from './agentToolsRenewed.js'

/** 훅 하나의 글에는 상한이 있어(NOTE_MAX) 긴 글은 이만큼까지 나누어 건넨다 */
const PARTS = 6
/** 빠진 줄은 알아볼 만큼만 적는다: 모델은 그 줄의 전체를 이미 안다 */
const GONE_MAX = 160

/** 견줄 때의 줄: 글자는 NFKC로 맞춘다 (Claude Code가 그렇게 바꿔 보낼 수 있다) */
const key = (line: string): string => line.normalize('NFKC').trim()
/** 제목 짓기 안내는 첫 답까지만 붙는다: 빠진 것을 알릴 까닭이 없다 */
const TITLE = key(TITLE_BRIEF).slice(0, 40)
/** 지침의 한 줄. at = 그 줄이 든 절 (위 제목부터 이은 것, 제목 줄이면 그 절 자신), text = 줄 (제목 줄이면 없음) */
interface Line { at: string; text?: string }

/**
 * 지침의 줄들 (열쇠 → 줄). 열쇠는 절과 줄을 묶은 것이라, 같은 줄이 다른 절로 옮겨지거나 한 절에서만 빠진 것도 가린다.
 * 표(markOf)와 달라진 줄(guideNotes)이 모두 이 열쇠의 집합만 본다: 표가 다르면 달라진 줄이 반드시 있다.
 * 줄의 차례는 세지 않는다: 줄마다 홀로 읽히는 규칙이라 뜻이 같고, 알리려면 거의 같은 글을 통째로 다시 보내야 한다
 */
function linesOf(guide: string): Map<string, Line> {
  const out = new Map<string, Line>()
  let heads: { level: number; text: string }[] = []
  for (const raw of guide.split('\n')) {
    const k = key(raw), level = /^(#{1,6}) /.exec(raw)?.[1]?.length
    if (!k || k.startsWith(TITLE)) continue
    if (level) heads = [...heads.filter((h) => h.level < level), { level, text: raw.trim() }]
    const at = heads.map((h) => h.text).join(' › ')
    out.set(JSON.stringify(level ? [key(at)] : [key(at), k]), level ? { at } : { at, text: raw })
  }
  return out
}
const markOf = (guide: string): string => crypto.createHash('sha256').update([...linesOf(guide).keys()].sort().join('\n')).digest('hex').slice(0, 10)

/** 모델이 아는 지침: text = 시스템 프롬프트의 것, mark = 그 뒤에 알린 것까지 친 지금의 판 */
export interface KnownGuide { text: string; mark: string }

/** 세션 기록에서 모델이 아는 지침을 읽는다. 앱의 지침은 시스템 프롬프트의 마지막 조각이다. 기록이 없거나 요약한 뒤면 undefined (다음 요청이 새 지침을 받는다) */
export async function knownGuide(file: string, until?: string): Promise<KnownGuide | undefined> {
  let known: KnownGuide | undefined
  for await (const row of sessionRows(file, until)) {
    if (row === 'compacted') { known = undefined; continue }
    if (row.type === 'hook_additional_context') {
      const told = [...JSON.stringify(get(row.attachment, 'content') ?? '').matchAll(/\[guide ([0-9a-f]{10})\]/g)].at(-1)?.[1]
      if (known && told) known.mark = told
    }
    if (row.type !== 'prompt_snapshot') continue
    const text = list(get(row.attachment, 'systemPrompt')).at(-1)
    // 같은 지침을 다시 적은 줄은 그사이에 알린 것을 지우지 않는다
    if (typeof text === 'string' && known?.text !== text) known = { text, mark: markOf(text) }
  }
  return known
}

/** a에만 있는 줄들. 그 줄이 든 절을 앞에 한 번 적어, 어디의 줄인지 알게 한다 */
function onlyIn(a: ReadonlyMap<string, Line>, b: ReadonlyMap<string, Line>, show: (text: string) => string): string[] {
  const out: string[] = []
  let at = ''
  for (const [k, l] of a) {
    if (b.has(k)) continue
    if (l.at !== at) out.push(l.at || '(before the first heading)')
    at = l.at
    if (l.text !== undefined) out.push(show(l.text))
  }
  return out
}

/** 상한 안에 들게 줄 단위로 나눈다. 한 줄이 상한보다 길면 그 줄도 나눈다 */
function partsOf(lines: readonly string[], max: number): string[] {
  const parts: string[] = []
  for (const l of lines.flatMap((x) => x.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) ?? [])) {
    const last = parts.at(-1)
    if (last !== undefined && last.length + 1 + l.length <= max) parts[parts.length - 1] = `${last}\n${l}`
    else parts.push(l)
  }
  return parts
}

/** 모델이 아는 지침과 달라진 줄의 글 (상한마다 나눈 것). 달라진 것이 없으면 빈 목록 */
export function guideNotes(known: KnownGuide | undefined, guide: string): string[] {
  const mark = markOf(guide)
  if (!known || known.mark === mark) return []
  const was = linesOf(known.text), is = linesOf(guide)
  const added = onlyIn(is, was, (l) => l)
  const gone = onlyIn(was, is, (l) => `- ${l.trim().length > GONE_MAX ? `${l.trim().slice(0, GONE_MAX)} …` : l.trim()}`)
  const body = mark !== markOf(known.text) ? [
    'The app changed its instructions for this conversation after they were written into your system prompt. Your system prompt still shows the old text. Where the two differ, follow this text. It replaces any earlier note of this kind.',
    ...(added.length ? ['', 'New, reworded or moved lines, each under the headings it now belongs to:', ...added] : []),
    ...(gone.length ? ['', 'Lines of your system prompt that no longer apply under the headings shown here; the same line under another heading still applies (only the start of a long line is shown; when a new line above covers the same point, it is the new wording):', ...gone] : []),
  ] : ['The app\'s instructions for this conversation are again the ones in your system prompt. Ignore the earlier notes that said they had changed.']
  const all = partsOf(body, NOTE_MAX - 200), parts = all.slice(0, PARTS)
  return parts.map((p, i) => `[guide ${mark}]${parts.length > 1 ? ` (part ${i + 1} of ${parts.length})` : ''}\n${p}${all.length > PARTS && i === PARTS - 1 ? '\n(The rest did not fit. Call the workbench MCP tool rules for the current rules.)' : ''}`)
}

/** 이어 연 세션의 첫 지시에 한 번 도는 훅들 (조각마다 하나). 기록을 읽지 못해도 대화는 그대로 이어 간다 */
export function renewedGuideHooks(guide: string, from: { sessionId: string; resumeAt?: string | undefined }): HookCallback[] {
  let notes: Promise<string[]> | undefined
  return Array.from({ length: PARTS }, (_, i): HookCallback => {
    let done = false
    return async (h) => {
      if (done || h.hook_event_name !== 'UserPromptSubmit') return {}
      done = true
      // 되돌려 가른 세션도 원래 세션의 기록에서 읽는다 (agentToolsRenewed.ts renewedToolsHook)
      notes ??= knownGuide(path.join(path.dirname(h.transcript_path), `${from.sessionId}.jsonl`), from.resumeAt).then((k) => guideNotes(k, guide)).catch(() => [])
      const note = (await notes)[i]
      return note ? { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: note } } : {}
    }
  })
}
