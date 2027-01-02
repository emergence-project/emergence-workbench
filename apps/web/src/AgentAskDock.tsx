/**
 * 입력란 위 답할 카드 (11/30 사용자 결정, 시안 chat-screen 2절 안 A):
 * 허락 · 계획 · 시안 · 피드백 카드(12/1) · 프로젝트 제안 카드(12/14) · 프로젝트로 보내기 카드(12/15) · 대화끼리 차례 카드(명세 111) · 확정 카드(명세 95) · 프로젝트 정보 카드(12/23) · 지침 제안 카드(명세 126) · 주제 카드(12/26) · 정본 후보 카드(명세 156) · 작업 카드(12/26) · 폴더 · 사이트 카드(명세 138) · 돈이 드는 계정 카드(명세 140) · 받기 카드(12/27) · 설정 카드(명세 139)는 대화 흐름 속이 아니라 입력란 바로 위에 모아 하나씩 보이고, 여러 개면 「‹ 1 / 3 ›」으로 넘긴다.
 * 답은 그대로 번호 답(1 · 2 · 3 키). 흐름 속 그 자리에는 한 줄(AgentChatItems.tsx AskSpot)만 남고, 누르면 이 카드가 그 카드로 넘어간다.
 */
import { useEffect, useState } from 'react'
import type { Chat, ChatItem } from './api'
import type { Ask } from './AgentAskFrame'
import { t } from './i18n'
import { AcceptCard, acceptCardPending, type AcceptCardItem } from './AgentAcceptCard'
import { AccountCard, accountCardPending, type AccountCardItem } from './AgentAccountCard'
import { AskCard, MockupCard, PlanCard } from './AgentAskCards'
import { askPending, ASK_FOCUS } from './AgentAskFrame'
import { ConfirmCard, confirmCardPending, type ConfirmCardItem } from './AgentConfirmCard'
import { EnvCard, envCardPending, type EnvCardItem } from './AgentEnvCard'
import { FeedbackCard, feedbackCardPending, pruneFeedbackDrafts, type FeedbackCardItem } from './AgentFeedbackCard'
import { GuideCard, guideCardPending, type GuideCardItem } from './AgentGuideCard'
import { InfoCard, infoCardPending, type InfoCardItem } from './AgentInfoCard'
import { ProjectCard, projectCardPending, type ProjectCardItem } from './AgentProjectCard'
import { QuestionCard } from './AgentQuestionCard'
import { SendCard, sendCardPending, type SendCardItem } from './AgentSendCard'
import { SettingCard, settingCardPending, type SettingCardItem } from './AgentSettingCard'
import { TurnsCard, turnsCardPending, type TurnsCardItem } from './AgentTalk'
import { pruneTaskEdits, TaskCard, taskCardPending, taskCardRoot, type TaskCardItem } from './AgentTaskCard'
import { CanonCard, canonCardPending, type CanonCardItem } from './AgentCanonCard'
import { TopicCard, topicCardPending, type TopicCardItem } from './AgentTopicCard'
import { OutsideCard, outsideCardPending, type OutsideCardItem } from './AgentOutsideCard'
import { ProposeCard, proposeCardPending, type ProposeCardItem } from './AgentProposeCard'
import { guideCardsBefore } from './guideCardCarry'
import { CardPager } from './parts/Card'

export type DockItem = TaskCardItem | TopicCardItem | CanonCardItem | Ask | FeedbackCardItem | ProjectCardItem | SendCardItem | TurnsCardItem | ConfirmCardItem | InfoCardItem | GuideCardItem | EnvCardItem | AccountCardItem | ProposeCardItem | OutsideCardItem | AcceptCardItem | SettingCardItem
/** A card the user answers above the input. The one test for it: the work status 「내 차례」 (WorkBoard.tsx) counts with this too, so a new card kind is added here only */
export const dockPending = (x: ChatItem): x is DockItem => taskCardPending(x) || topicCardPending(x) || canonCardPending(x) || confirmCardPending(x) || infoCardPending(x) || guideCardPending(x) || envCardPending(x) || accountCardPending(x) || proposeCardPending(x) || outsideCardPending(x) || acceptCardPending(x) || settingCardPending(x) || askPending(x) || feedbackCardPending(x) || projectCardPending(x) || sendCardPending(x) || turnsCardPending(x)

export function AskDock({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const pending = chat.items.filter(dockPending)
  const [at, setAt] = useState<string | null>(null)
  useEffect(() => {
    const on = (e: Event) => { if (e instanceof CustomEvent && typeof e.detail === 'string') setAt(e.detail) }
    window.addEventListener(ASK_FOCUS, on)
    return () => window.removeEventListener(ASK_FOCUS, on)
  }, [])
  useEffect(() => setAt(null), [chat.id])
  // 더는 답할 카드가 아닌 피드백 · 작업 카드의 고침을 지운다 (다른 창에서 답함 등)
  useEffect(() => { pruneFeedbackDrafts(chat); pruneTaskEdits(chat) }, [chat])
  // 고른 카드에 답해 목록에서 빠지면 다음(없으면 첫) 카드. 새 카드가 대신한 작업 카드 · 지침 제안 카드면 그 새 카드
  const i = Math.max(0, pending.findIndex((x) => x.id === at || x.kind === 'newtask' && taskCardRoot(x) === at || x.kind === 'guide' && guideCardsBefore(chat.items, x).some((old) => old.id === at)))
  const it = pending[i]
  // 보고 있는 작업 카드의 줄기와 지침 제안 카드를 적어 둔다: 새 카드는 목록 끝에 생겨, 적어 두지 않으면 다른 카드로 넘어가 고치던 글이 사라진 듯 보인다
  const seen = it?.kind === 'newtask' ? taskCardRoot(it) : it?.kind === 'guide' ? it.id : null
  useEffect(() => { if (seen) setAt(seen) }, [seen])
  if (!it) return null
  const pager = pending.length > 1 && (
    <CardPager data-ui="답할 카드 넘기기" at={i} count={pending.length} onMove={(n) => setAt(pending[n]!.id)} prev={t('앞 카드', 'Previous card')} next={t('다음 카드', 'Next card')} />
  )
  return (
    <div className="ac-ask-dock" data-ui="답할 카드">
      {it.kind === 'feedback' ? <FeedbackCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'project' ? <ProjectCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'send' ? <SendCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'turns' ? <TurnsCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'confirm' ? <ConfirmCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'info' ? <InfoCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'guide' ? <GuideCard key={it.id} chat={chat} it={it} before={guideCardsBefore(chat.items, it)} onError={onError} dock pager={pager} />
        : it.kind === 'topic' ? <TopicCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.kind === 'canon' ? <CanonCard key={it.id} chat={chat.id} it={it} dock pager={pager} />
        : it.kind === 'newtask' ? <TaskCard key={taskCardRoot(it)} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'env' ? <EnvCard key={it.id} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'account' ? <AccountCard key={it.id} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'propose' ? <ProposeCard key={it.id} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'outside' ? <OutsideCard key={it.id} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'accept' ? <AcceptCard key={it.id} chat={chat} it={it} dock pager={pager} />
        : it.kind === 'setting' ? <SettingCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.questions ?<QuestionCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.mockup ? <MockupCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : it.plan !== undefined ? <PlanCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />
        : <AskCard key={it.id} chat={chat} it={it} onError={onError} dock pager={pager} />}
    </div>
  )
}
