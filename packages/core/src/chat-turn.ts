/**
 * 답할 대화 (11/27 결정, 명세 194에서 화면의 agentSeen.ts에서 옮김): 화면의 알림 종 · 레일의 수와 서버가 폰에 보내는 알림(phoneAlerts.ts)이 같은 규칙으로 센다.
 */
import type { ChatRow } from './contract/agentChats.js'

/** 에이전트가 묻고 끝낸 대화: 읽기만 해서는 풀리지 않고 답해야 풀린다 (11/24, 서버의 asks) */
export const asksMe = (c: Partial<Pick<ChatRow, 'asks' | 'archived'>>): boolean => !!c.asks && !c.archived
/** 사용자가 직접 풀어야 하는 오류(로그인)로 멈춘 대화: 풀 때까지 내 차례다. 그 밖의 오류는 끝난 대화처럼 열어 보면 내 차례에서 빠진다 (할 일 104) */
export const fixesMe = (c: Partial<Pick<ChatRow, 'fix' | 'archived'>>): boolean => !!c.fix && !c.archived
/** 답할 대화: 허락 · 계획을 기다림, 에이전트가 묻고 끝냄, 사용자가 풀어야 하는 오류. 레일 · 알림 종의 주황 수 (11/27 결정) */
export const toAnswer = (c: Pick<ChatRow, 'state'> & Partial<Pick<ChatRow, 'wait' | 'asks' | 'fix' | 'archived'>>): boolean => c.state === 'waiting' || !!c.wait || asksMe(c) || fixesMe(c)
