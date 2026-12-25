/**
 * 환경의 폴더 밖이라 막힌 읽기와 명령의 답에 붙이는 한 줄 (명세 138 PR 1): 사용자가 설정 › 에이전트 › 환경에서 폴더를 더할 수 있음을 알린다.
 * 셸은 「Operation not permitted」만, Claude Code의 읽기 벽은 이 앱에 없는 명령(/add-dir)만 알려, 어디에서 풀 수 있는지 알 길이 없다.
 * 알리기만 한다: 막는 것은 격리와 agentPolicy.ts이고, 여기서 잘못 보아도 열리거나 닫히는 것은 없다.
 */
import type { HookCallback, HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk'
import os from 'node:os'
import path from 'node:path'
import { placer } from './agentPlaces.js'
import { t } from './i18n.js'

/** 에이전트가 받는 한 줄 */
export const WALL_LINE = 'If this was refused because the path is outside the folders of this conversation\'s environment: the user can add a folder in Settings › Agents › Environments. Tell the user which folder you need and why, and do not look for another way.'
/** 사용자가 대화에서 보는 한 줄 (명령 결과의 끝) */
export const wallLine = (): string => t('환경의 폴더 밖이라 막혔다면 설정 › 에이전트 › 환경에서 폴더를 추가할 수 있습니다', 'If this was refused for being outside the environment, you can add the folder in Settings › Agents › Environments')

/** 운영체제의 격리가 막은 글 (셸 · 파이썬 · 노드가 모두 이 말을 쓴다) */
export const shellRefused = (text: string): boolean => /operation not permitted/i.test(text)

/** 읽는 도구가 볼 자리 (무늬만 적은 찾기는 별표 앞까지) */
function target(input: unknown, cwd: string): string | undefined {
  const at = (key: string): string | undefined => { const v: unknown = input && typeof input === 'object' ? Reflect.get(input, key) : undefined; return typeof v === 'string' && v ? v : undefined }
  const pattern = at('pattern'), raw = at('file_path') ?? at('path') ?? (pattern && path.isAbsolute(pattern) ? pattern.split(/[*?[{]/)[0] : undefined)
  return raw && path.resolve(cwd, raw.replace(/^~(?=\/|$)/, os.homedir()))
}

/** 벽이 선 대화의 훅. 막힌 명령은 답을 보고, 막힌 읽기는 부르기 전에 자리를 본다 (Claude Code가 막은 읽기에는 끝난 뒤의 훅이 오지 않는다) */
export function wallHooks(cwd: string, open: string[]): { before: HookCallbackMatcher; after: HookCallbackMatcher } {
  const inside = placer([cwd, ...open])
  const before: HookCallback = async (h) => {
    if (h.hook_event_name !== 'PreToolUse') return {}
    const at = target(h.tool_input, cwd)
    return at && !inside(at) ? { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: WALL_LINE } } : {}
  }
  const after: HookCallback = async (h) => {
    if (h.hook_event_name === 'PostToolUse') return shellRefused(JSON.stringify(h.tool_response) ?? '') ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: WALL_LINE } } : {}
    if (h.hook_event_name === 'PostToolUseFailure') return shellRefused(h.error) ? { hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: WALL_LINE } } : {}
    return {}
  }
  return { before: { matcher: 'Read|Grep|Glob', hooks: [before] }, after: { matcher: 'Bash', hooks: [after] } }
}
