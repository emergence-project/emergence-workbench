// 대화가 오류로 멈춘 까닭을 읽는 곳: 마지막 오류 글과, 사용자가 직접 풀어야 하는 오류인가 (할 일 104)
import type { ChatItem } from '@rw/core/contract/agentChats'
import { isLoginExpired, isLoginNotice } from './claudeLogin.js'

/** 마지막 지시 뒤의 마지막 오류 */
export function lastError(items: readonly ChatItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return undefined
    if (it.kind === 'error') return it.text
  }
  return undefined
}

/** Claude 로그인이 풀린 오류인가 (원문 · 앱이 바꾼 안내) */
export const loginError = (error: string): boolean => isLoginExpired(error) || isLoginNotice(error)

/**
 * 사용자가 로그인해야 풀리는 오류인가: Claude, 그리고 ACP로 도는 에이전트(agentAcp.ts가 내는 「로그인해 주세요」 · 「ChatGPT로 연결해 주세요」, 에이전트가 주는 auth_required).
 * 한도 · 연결 끊김 · 비정상 종료는 기다리거나 다시 보내면 되므로 세지 않는다
 */
export const needsLogin = (error: string): boolean => loginError(error)
  || /한 번 로그인해 주세요|ChatGPT로 연결해 주세요|sign in once:|Connect ChatGPT in the Codex|\bauth(?:entication)?[ _]required\b/i.test(error)
