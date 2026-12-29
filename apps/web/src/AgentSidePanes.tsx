/**
 * 오른쪽 사이드바 「작업 현황」 · 「변경사항」 칸의 대화 종류별 내용 (11/30 사용자 결정, 시안 chat-screen 3절 안 C 「구조 통일」).
 * 모든 대화가 같은 세 칸(이 대화 · 작업 현황 · 변경사항)을 쓰고, 칸 안의 내용만 다르다:
 * - 작업 현황: 보통 대화는 내 차례 · 작업 목록 · 할 일 단계 · 승인한 계획 · 관련 대화 · 백그라운드(하위 에이전트 · 명령), 중앙은 내 차례와 작업 목록(CentralBoard), 토론은 단계와 판정
 * - 변경사항: 보통 대화는 고친 파일과 검토(AgentChats.tsx), 중앙은 하위 대화가 바꾼 것 모음
 */
import { useState } from 'react'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { go } from './router'
import { relativeTime } from './format'
import { StatusDot } from './parts/StatusDot'
import { TodoList } from './AgentChatItems'
import { todosNow } from './agentSeen'
import { BoardError, boardShown, hasTurn, RelatedSection, TurnSection, useBoard, whoOf } from './WorkBoard'
import { WorkSection } from './WorkNote'
import { Delta, stateName, useChatList } from './AgentChatParts'
import { STAGE_NAME, debateStep, debateSteps, stageName } from './Debate'
import { V_NAME, Who } from './CentralRoom'
import { JobsSection } from './AgentJobs'
import { CentralBoard } from './CentralChat'
import { IconButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { Sheet } from './phone/Sheet'
import { jobActive } from './backgroundJobs'

type Plan = Extract<ChatItem, { kind: 'ask' }>

/** 보통 대화의 작업 현황 (12/23 차례, 명세 127): 내 차례 → 작업 목록 → 할 일 단계(에이전트가 세운 목록) → 승인한 계획 → 관련 대화 → 백그라운드(하위 에이전트 · 뒤에서 도는 명령, AgentJobs.tsx) */
export function ChatWorkPane({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const plan = [...chat.items].reverse().find((i): i is Plan => i.kind === 'ask' && i.plan !== undefined && i.answer === 'allow')
  // 다른 컴퓨터의 대화도 받는다: 그 대화의 작업 설명을 읽기만 한다 (맡긴 대화는 서버가 비워 준다)
  const { rows, board, now, error } = useBoard(chat.id)
  const done = chat.todos.filter((x) => x.state === 'completed').length
  const empty = !plan && !chat.todos.length && !chat.tasks && !chat.jobs?.length && !hasTurn(chat) && !boardShown(board, now)
  return <>
    <TurnSection chat={chat} rows={rows} />
    <WorkSection chat={chat.id} board={board} who={whoOf(chat)} turn={hasTurn(chat)} now={now} />
    {chat.todos.length > 0 && (
      <section data-ui="작업 현황 할 일">
        <h3 className="cb-h">{t('할 일', 'To-do')} <span className="muted">{done} / {chat.todos.length}</span></h3>
        <TodoList todos={todosNow(chat)} />
      </section>
    )}
    {plan && (
      <section data-ui="작업 현황 계획">
        <h3 className="cb-h">{t('승인한 계획', 'Approved plan')} <span className="muted">{relativeTime(Date.parse(plan.at))}</span></h3>
        <div className="ac-work-plan"><MemoText text={plan.plan ?? ''} /></div>
      </section>
    )}
    <RelatedSection board={board} now={now} />
    {error && <BoardError error={error} />}
    <JobsSection chat={chat} onError={onError} />
    {/* 무엇이 도는지 모르는 백그라운드(일 사건을 내지 않는 실행기)만 수로 */}
    {!!chat.tasks && !chat.jobs?.some(jobActive) && (
      <section data-ui="작업 현황 뒤에서 도는 명령">
        <div className="ac-work-row"><StatusDot s="in-progress" name={t(`백그라운드 명령 ${chat.tasks}개가 도는 중 · 끝나면 이어서 합니다`, `${chat.tasks} background command${chat.tasks > 1 ? 's' : ''} running · continues when done`)} label /></div>
      </section>
    )}
    {empty && <span className="muted ac-hint">{t('아직 계획이나 할 일이 없습니다. 에이전트가 일을 나누면 단계가 여기에 보입니다', 'No plan or to-dos yet. Steps show here once the agent splits up the work')}</span>}
  </>
}

/** 토론 대화의 작업 현황: 단계(각자 답 → 사회자가 물음 → 정리)와 참가자마다의 판정 */
export function DebateWorkPane({ chat }: { chat: Chat }) {
  const d = chat.debate
  if (!d) return null
  const answers = chat.items.filter((i): i is Extract<ChatItem, { kind: 'member' }> => i.kind === 'member' && !!i.verdict)
  return <>
    <section data-ui="토론 단계 목록">
      <h3>{t('단계', 'Stages')}</h3>
      {debateSteps(d).map((s) => {
        const ran = chat.items.some((x) => x.kind === 'member' && x.stage === s)
        const now = debateStep(d) === s
        return <div key={s} className="ac-work-row">{ran && !now ? <span className="ac-todo-mark done">{Icon.check}</span> : now ? <StatusDot s="in-progress" name={t('지금', 'Now')} /> : <span className="ac-todo-mark box" />}<span>{STAGE_NAME[s]}</span></div>
      })}
    </section>
    <section data-ui="토론 판정 목록">
      <h3>{t('판정', 'Verdicts')}</h3>
      {answers.map((a, i) => <div key={i} className="ac-work-row"><Who agent={a.by} /><span className="muted">{a.stage ? stageName(a.stage, a.round) : ''}</span><Tag className="verdict-tag">{V_NAME[a.verdict!]}</Tag></div>)}
      {!answers.length && <span className="muted ac-hint">{t('아직 판정이 없습니다', 'No verdicts yet')}</span>}
    </section>
  </>
}

/** 중앙의 변경사항: 중앙은 고치지 않으므로, 하위 대화가 바꾼 것을 PR · 파일 수로 모아 읽기만 (누르면 그 하위 대화) */
export function KidChanges({ chat }: { chat: Chat }) {
  const kids = (useChatList().data?.chats ?? []).filter((c) => c.parent === chat.id && (c.added > 0 || c.removed > 0 || c.pr))
  if (!kids.length) return <span className="muted ac-hint">{t('하위 대화가 아직 바꾼 것이 없습니다', 'Sub-conversations have not changed anything yet')}</span>
  return (
    <section data-ui="하위 대화 변경사항">
      {kids.map((c) => (
        <button key={c.id} className="ac-kid-change" data-ui="하위 대화 변경 줄" onClick={() => go({ page: 'agent', id: c.id })}>
          <span className="ac-kid-title" title={c.title}>{c.title}</span>
          <span className="ac-kid-sub">
            <span>{c.rid === APP_RID ? t('앱 수정', 'App fixes') : stateName(c)}</span>
            {c.pr && <span>· PR #{c.pr.number}</span>}
            {(c.added > 0 || c.removed > 0) && <>· <Delta added={c.added} removed={c.removed} /></>}
          </span>
        </button>
      ))}
    </section>
  )
}

/** 작업 현황 칸의 몸: 세부 패널의 칸과, 자리가 없는 폭에서 여는 시트가 함께 쓴다 */
export function WorkTab({ chat, onSaved }: { chat: Chat; onSaved(m: string): void }) {
  if (chat.rid === CENTRAL_RID) return <><CentralBoard titled={false} /><JobsSection chat={chat} onError={onSaved} /></>
  return chat.debate ? <DebateWorkPane chat={chat} /> : <ChatWorkPane chat={chat} onError={onSaved} />
}
/** 폰처럼 좁은 폭의 대화 머리 오른쪽 위: 작업 현황을 시트로 연다 (명세 133 C5). 중앙은 머리의 「작업 현황 n 남음」이 이미 연다 */
export function WorkSheetButton({ chat, onSaved }: { chat: Chat; onSaved(m: string): void }) {
  const [on, set] = useState(false), name = t('작업 현황', 'Work status')
  if (chat.rid === CENTRAL_RID) return null
  return <>
    <IconButton sm data-ui="작업 현황 시트 버튼" data-tip={name} aria-label={name} aria-haspopup="dialog" onClick={() => set(true)}>{Icon.task}</IconButton>
    {on && <Sheet head={name} ui="작업 현황 시트" onClose={() => set(false)}><div className="ac-work"><WorkTab chat={chat} onSaved={onSaved} /></div></Sheet>}
  </>
}
