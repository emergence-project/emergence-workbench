// 대화의 권한(맡기는 정도)과 저장 값 사이의 바꾸기 (ChatComposer.tsx에서 나눔: AgentPick.tsx도 써서 서로 불러오지 않게)
import type { ChatMode, ChatSettings } from './api'

/** 권한(예전 이름 맡기는 정도): 읽기 전용(write read) 또는 고치는 대화의 모드 셋 */
export type Trust = 'read' | ChatMode

export const trustOf = (c: { write: string; mode: ChatMode }): Trust => (c.write === 'read' ? 'read' : c.mode)
export const settingsOf = (v: Trust): ChatSettings => (v === 'read' ? { write: 'read' } : { write: 'notes', mode: v })
