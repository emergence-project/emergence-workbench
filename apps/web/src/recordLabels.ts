import { t } from './i18n'

/** 아래 입력란으로 적는 기록의 종류 (파일 값). 작업 탭의 기록 필터 */
export type RecordFilter = '메모' | '할 일' | '질문' | '지시'

/** 기록 종류·필터의 영어 이름. 파일에는 한국어 값 그대로 두고 보일 때만 바꾼다 */
const KIND_EN: Record<string, string> = {
  전체: 'All', 자동: 'Auto', 메모: 'Memo', '할 일': 'To-do', 질문: 'Question', 지시: 'Instruction', 코멘트: 'Comment', 하이라이트: 'Highlight',
  판단: 'To decide', '맡긴 일': 'Delegated',
}
/** 기록 상태의 영어 이름 */
const STATE_EN: Record<string, string> = { 대기: 'Waiting', 답함: 'Answered', 끝냄: 'Done' }
/** 화면에 보일 상태 이름: 파일 값 "끝냄"은 "완료"로 보인다 (10/18 결정 "진행 중 | 완료") */
const STATE_KO: Record<string, string> = { 끝냄: '완료' }

export const kindLabel = (k: string) => t(k, KIND_EN[k] ?? k)
export const stateLabel = (s: string) => t(STATE_KO[s] ?? s, STATE_EN[s] ?? s)

/**
 * 기록 파일 머리의 대상 이름(commentStore.ts · 서버가 「노트 제목」처럼 한국어 앞말을 붙여 적는다)을 보일 때만 영어로.
 * 파일에는 한국어 그대로 둔다 (2026-12-02 영어 화면 점검)
 */
const TITLE_EN: [string, string][] = [
  ['원고 PDF', 'Manuscript PDF'], ['작업', 'Task'], ['맡긴 일', 'Task'], ['개념노트', 'Concept note'], ['노트', 'Note'],
  ['논문', 'Paper'], ['주제', 'Topic'], ['자료', 'Source'], ['진술', 'Statement'],
]
export const recordTitleLabel = (title: string): string => {
  const hit = TITLE_EN.find(([ko]) => title === ko || title.startsWith(`${ko} `))
  return hit ? t(hit[0] === '맡긴 일' ? `작업${title.slice(hit[0].length)}` : title, title === hit[0] ? hit[1] : `${hit[1]}:${title.slice(hit[0].length)}`) : title
}

/** 앱이 일지에 적는 상태 줄의 앞말 (agentEdits.ts). 일지 파일은 한국어 그대로, 보일 때만 영어로 */
const JOURNAL_EN: [string, string][] = [['에이전트 고침 되돌림 · ', 'Reverted an agent edit · ']]
export const journalTextLabel = (text: string): string => {
  const hit = JOURNAL_EN.find(([ko]) => text.startsWith(ko))
  return hit ? t(text, `${hit[1]}${text.slice(hit[0].length)}`) : text
}
