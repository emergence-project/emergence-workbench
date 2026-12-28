import { createContext } from 'react'

/**
 * 오른쪽 사이드바 머리줄에서 기록 칸의 줄(수 · 필터 · 정렬 · 선택)이 들어갈 자리 (12/28 사용자 결정 「제목 줄로」).
 * RightSidebar가 만들고 RecordBoard가 그 자리에 그린다. 머리줄이 없는 곳(폰의 기록 화면)이면 null이고, 줄은 목록 위에 그대로 있다
 */
export const RecordHeadSlot = createContext<HTMLElement | null>(null)
