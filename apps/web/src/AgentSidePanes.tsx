/**
 * 오른쪽 사이드바 「작업 현황」 · 「변경사항」 칸의 대화 종류별 내용 (11/30 사용자 결정, 시안 chat-screen 3절 안 C 「구조 통일」).
 * 모든 대화가 같은 세 칸(이 대화 · 작업 현황 · 변경사항)을 쓰고, 칸 안의 내용만 다르다:
 * - 작업 현황: 보통 대화는 승인한 계획 · 할 일 단계 · 백그라운드(하위 에이전트 · 명령) · 답할 카드, 중앙은 하위 대화 현황(CentralBoard), 토론은 단계와 판정
 * - 변경사항: 보통 대화는 고친 파일과 검토(AgentChats.tsx), 중앙은 하위 대화가 바꾼 것 모음
 */
import { APP_RID, type Chat, type ChatItem } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { go } from './router'
import { relativeTime } from './format'
import { StatusDot } from './parts/StatusDot'
import { TodoList } from './AgentChatItems'
import { askPending, ASK_FOCUS } from './AgentAskFrame'
import { Delta, stateName, useChatList } from './AgentChatParts'
import { STAGE_NAME } from './Debate'
import { V_NAME, Who } from './CentralRoom'
import { JobsSection } from './AgentJobs'
import { jobActive } from './backgroundJobs'
import { TextButton } from './parts/Button'

type Plan = Extract<ChatItem, { kind: 'ask' }>

/** 보통 대화의 작업 현황: 답할 카드 → 할 일 단계(에이전트가 세운 목록, 대기 · 진행 · 끝남) → 백그라운드(하위 에이전트 · 뒤에서 도는 명령, AgentJobs.tsx) → 승인한 계획 */
export function ChatWorkPane({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const plan = [...chat.items].reverse().find((i): i is Plan => i.kind === 'ask' && i.plan !== undefined && i.answer === 'allow')
  const pending = chat.items.filter(askPending)
  const done = chat.todos.filter((x) => x.state === 'completed').length
  const empty = !plan && !chat.todos.length && !chat.tasks && !pending.length && !chat.jobs?.length
  return <>
    {pending.length > 0 && (
      <section data-ui="작업 현황 답할 카드">
        <div className="ac-work-row">
          <span className="turn-dot" aria-hidden />
          <span>{t(`답할 카드 ${pending.length}개`, `${pending.length} card${pending.length > 1 ? 's' : ''} to answer`)}</span>
          <TextButton onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: pending[0]!.id }))}>{t('입력란 위에서 답하기 ↓', 'Answer above the input ↓')}</TextButton>
        </div>
      </section>
    )}
    {chat.todos.length > 0 && (
      <section data-ui="작업 현황 할 일">
        <h3>{t('할 일', 'To-do')} <span className="muted">{done} / {chat.todos.length}</span></h3>
        <TodoList todos={chat.todos} />
      </section>
    )}
    <JobsSection chat={chat} onError={onError} />
    {/* 무엇이 도는지 모르는 백그라운드(일 사건을 내지 않는 실행기)만 수로 */}
    {!!chat.tasks && !chat.jobs?.some(jobActive) && (
      <section data-ui="작업 현황 뒤에서 도는 명령">
        <div className="ac-work-row"><StatusDot s="in-progress" name={t(`백그라운드 명령 ${chat.tasks}개가 도는 중 · 끝나면 이어서 합니다`, `${chat.tasks} background command${chat.tasks > 1 ? 's' : ''} running · continues when done`)} label /></div>
      </section>
    )}
    {plan && (
      <section data-ui="작업 현황 계획">
        <h3>{t('승인한 계획', 'Approved plan')} <span className="muted">{relativeTime(Date.parse(plan.at))}</span></h3>
        <div className="ac-work-plan"><MemoText text={plan.plan ?? ''} /></div>
      </section>
    )}
    {empty && <span className="muted ac-hint">{t('아직 계획이나 할 일이 없습니다. 에이전트가 일을 나누면 단계가 여기에 보입니다', 'No plan or to-dos yet. Steps show here once the agent splits up the work')}</span>}
  </>
}

/** 토론 대화의 작업 현황: 단계(각자 답 → 서로 비판 → 고친 답 → 정리)와 참가자마다의 판정 */
export function DebateWorkPane({ chat }: { chat: Chat }) {
  const d = chat.debate
  if (!d) return null
  const answers = chat.items.filter((i): i is Extract<ChatItem, { kind: 'member' }> => i.kind === 'member' && !!i.verdict)
  return <>
    <section data-ui="토론 단계 목록">
      <h3>{t('단계', 'Stages')}</h3>
      {(['answer', 'critique', 'revise', 'sum'] as const).map((s) => {
        const ran = chat.items.some((x) => x.kind === 'member' && x.stage === s)
        const now = d.step === s
        return <div key={s} className="ac-work-row">{ran && !now ? <span className="ac-todo-mark done">{Icon.check}</span> : now ? <StatusDot s="in-progress" name={t('지금', 'Now')} /> : <span className="ac-todo-mark box" />}<span>{STAGE_NAME[s]}</span></div>
      })}
    </section>
    <section data-ui="토론 판정 목록">
      <h3>{t('판정', 'Verdicts')}</h3>
      {answers.map((a, i) => <div key={i} className="ac-work-row"><Who agent={a.by} /><span className="muted">{a.stage ? STAGE_NAME[a.stage] : ''}</span><span className="verdict-chip">{V_NAME[a.verdict!]}</span></div>)}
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
