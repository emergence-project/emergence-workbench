/**
 * 환경의 폴더 밖이라 막힌 읽기와 명령의 답에 붙이는 글 (명세 138): 에이전트에게는 맞는 길 하나(envBlocked.ts)를, 사용자에게는 설정 › 에이전트 › 환경의 자리를 알린다.
 * 셸은 「Operation not permitted」만, Claude Code의 읽기 벽은 이 앱에 없는 명령(/add-dir)만 알려, 어디에서 풀 수 있는지 알 길이 없다.
 * 알리기만 한다: 막는 것은 격리와 agentPolicy.ts이고, 여기서 잘못 보아도 열리거나 닫히는 것은 없다.
 */
import type { HookCallback, HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk'
import os from 'node:os'
import path from 'node:path'
import { placer } from './agentPlaces.js'
import { againSay, folderSay, programOf, routeFor, type BlockedKind } from './envBlocked.js'
import { t } from './i18n.js'

/** 사용자가 대화에서 보는 한 줄 (명령 결과의 끝) */
export const wallLine = (): string => t('환경의 폴더 밖이라 막혔다면 설정 › 에이전트 › 환경에서 폴더를 추가할 수 있습니다', 'If this was refused for being outside the environment, you can add the folder in Settings › Agents › Environments')

/** 읽는 도구가 볼 자리 (무늬만 적은 찾기는 별표 앞까지) */
function target(input: unknown, cwd: string): string | undefined {
  const at = (key: string): string | undefined => { const v: unknown = input && typeof input === 'object' ? Reflect.get(input, key) : undefined; return typeof v === 'string' && v ? v : undefined }
  const pattern = at('pattern'), raw = at('file_path') ?? at('path') ?? (pattern && path.isAbsolute(pattern) ? pattern.split(/[*?[{]/)[0] : undefined)
  return raw && path.resolve(cwd, raw.replace(/^~(?=\/|$)/, os.homedir()))
}

const commandOf = (input: unknown): string => { const v: unknown = input && typeof input === 'object' ? Reflect.get(input, 'command') : undefined; return typeof v === 'string' ? v : '' }
/** 명령의 답에서 글만 (stdout · stderr). 모르는 모양이면 통째로 */
const responseText = (r: unknown): string => {
  const at = (key: string): string => { const v: unknown = r && typeof r === 'object' ? Reflect.get(r, key) : undefined; return typeof v === 'string' ? v : '' }
  return [at('stderr'), at('stdout')].filter(Boolean).join('\n') || (JSON.stringify(r) ?? '')
}

/** 벽이 선 대화의 훅. 막힌 명령은 답을 보고, 막힌 읽기는 부르기 전에 자리를 본다 (Claude Code가 막은 읽기에는 끝난 뒤의 훅이 오지 않는다) */
export function wallHooks(cwd: string, open: string[], o: { kind: BlockedKind; onBlocked?: (program: string, place: string) => void } = { kind: 'project' }): { before: HookCallbackMatcher; after: HookCallbackMatcher } {
  const inside = placer([cwd, ...open]), inWork = placer([cwd]), times = new Map<string, number>()
  // 같은 자리가 되풀이해 막히면 멈추라고 하고, 환경의 장부에도 센다
  const told = (program: string, place: string, say: string): string => {
    const n = (times.get(place) ?? 0) + 1
    times.set(place, n)
    if (place) o.onBlocked?.(program, place)
    return say + (place ? againSay(n) : '')
  }
  const before: HookCallback = async (h) => {
    if (h.hook_event_name !== 'PreToolUse') return {}
    const at = target(h.tool_input, cwd)
    return at && !inside(at) ? { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: told(h.tool_name, at, folderSay(at, { inWork, inOpen: inside })) } } : {}
  }
  const after: HookCallback = async (h) => {
    if (h.hook_event_name !== 'PostToolUse' && h.hook_event_name !== 'PostToolUseFailure') return {}
    const text = h.hook_event_name === 'PostToolUse' ? responseText(h.tool_response) : h.error
    const command = commandOf(h.tool_input), route = routeFor({ kind: o.kind, command, text, inWork, inOpen: inside })
    if (!route) return {}
    return { hookSpecificOutput: { hookEventName: h.hook_event_name, additionalContext: told(programOf(command), route.place, route.say) } }
  }
  return { before: { matcher: 'Read|Grep|Glob', hooks: [before] }, after: { matcher: 'Bash', hooks: [after] } }
}
