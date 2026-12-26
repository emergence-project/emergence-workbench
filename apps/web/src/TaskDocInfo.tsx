import type { ReactNode } from 'react'
import type { TaskV2 } from '@rw/core/contract/tasks'
import { useChatList } from './AgentChatParts'
import type { Task } from './api'
import { BasicInfo, InfoFacts, type InfoFact } from './DocInfo'
import { t as tr } from './i18n'
import { useClaimNotes, useTaskMarks } from './taskDocData'
import { claimSignals, statusFace } from './taskFacts'
import { shortStamp } from './taskView'

/**
 * 형식 2 작업의 정보 칸 (명세 107 C16): 종류 · 파일 · 형식 · 1절 · 담당 대화 · 상태와 「주장 N개의 세 신호」.
 * 상태와 신호는 저장하지 않고 파일 · 지문 비교에서 계산한다. 노트 편입은 노트의 출처 링크에서 센다 (명세 109).
 */
export function TaskDocInfo({ rid, t, v2, changed }: { rid: string; t: Task; v2: TaskV2; changed: ReactNode }) {
  const { marks } = useTaskMarks(rid, t)
  const chats = useChatList(rid).data?.chats
  const chat = chats?.find((c) => c.id === v2.chat)
  const face = statusFace(marks?.status ?? v2.status, marks?.delivery, v2.chat)
  const notes = useClaimNotes(rid, t.id)
  const put = notes && new Set(notes.map((x) => x.claim)).size
  const inNotes: InfoFact[] = put === undefined ? [] : [['노트 편입', tr('노트 편입', 'In notes'), tr(`${put}개 (노트 링크에서 계산)`, `${put} (from links in notes)`)]]
  const n = claimSignals(v2.claims, t.resultAt, marks?.claims)
  return (
    <div className="note-info task-info" data-ui="작업 정보">
      <BasicInfo kind={tr('작업 (1 · 5절은 사용자, 2–4절은 에이전트)', 'Task (you write sections 1 and 5, the agent writes 2–4)')} file={<code>{t.file}</code>} changed={changed}
        state={<><span className={`g ${face.dot}`} aria-hidden /> {face.name} <span className="muted">· {tr('저장하지 않고 계산', 'computed, not stored')}</span></>} />
      <InfoFacts label={tr('작업', 'Task')} ui="작업 절" rows={[
        ['형식', tr('형식', 'Format'), <code key="f">format: 2</code>],
        ['1절', tr('1절', 'Section 1'), <><code>plan-by: {v2.planBy}</code>{v2.planConfirmedAt && tr(` · 확인 ${shortStamp(v2.planConfirmedAt)}`, ` · confirmed ${shortStamp(v2.planConfirmedAt)}`)}</>],
        ['담당 대화', tr('담당 대화', 'Conversation'), !v2.chat ? tr('없음', 'None') : chat ? `${chat.title}${chat.archived ? tr(' (보관됨)', ' (archived)') : ''}` : chats ? tr(`${v2.chat} (이 컴퓨터에 없음)`, `${v2.chat} (not on this computer)`) : v2.chat],
      ]} />
      {v2.claims.length > 0 && <InfoFacts label={tr(`주장 ${v2.claims.length}개의 세 신호`, `Three signals of ${v2.claims.length} claims`)} ui="세 신호" rows={[
        ['근거의 사실', tr('근거의 사실', 'Evidence'), tr(`계산 ${n.evidence.run} · 문헌 ${n.evidence.lit} · 추론 ${n.evidence.reason} · 사용자 판단 ${n.evidence.user}`, `computation ${n.evidence.run} · literature ${n.evidence.lit} · reasoning ${n.evidence.reason} · your judgment ${n.evidence.user}`)],
        ['사용자 판정', tr('사용자 판정', 'Your verdicts'), tr(`승인 ${n.approve} · 재확인 필요 ${n.recheck} · 판정 대기 ${n.judge}`, `approved ${n.approve} · recheck ${n.recheck} · awaiting ${n.judge}`)],
        ...inNotes,
      ]} />}
    </div>
  )
}
