import type { ReactNode } from 'react'
import { Icon } from './icons'

/** 종류 아이콘 (12/1 「카드 통일」): 질문 물음표 말풍선 · 메모 접힌 종이 · 할 일 목록 · 지시 종이비행기. 접힌 한 줄(RecordBoard)도 같이 쓴다 */
export const RECORD_KIND_ICON: Record<string, ReactNode> = { 질문: Icon.ask, 지시: Icon.send, '할 일': Icon.todo, 메모: Icon.memo }
