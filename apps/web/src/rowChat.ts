import { replaceEqualDeep } from '@tanstack/react-query'
import { useRef } from 'react'
import type { Chat } from './api'

/**
 * The conversation as its rows see it: without what changes while the agent works (spec 141).
 * A row that needs one of these gets the answer itself from ChatRows.tsx, so the type refuses a row that would keep showing an old value.
 */
export type RowChat = ReturnType<typeof rowChat>

export function rowChat(chat: Chat) {
  const { items: _i, updated: _u, draft: _d, todos: _t, jobs: _j, tasks: _k, trimmed: _r, older: _o, cutCompacts: _c, since: _s, checks: _h, changed: _g, added: _a, removed: _m, ...rest } = chat
  return rest
}

/** The value of before while the new one has the same content, so that what depends on it is not made again */
export function useSame<T>(now: T): T {
  const last = useRef(now)
  last.current = replaceEqualDeep(last.current, now)
  return last.current
}
