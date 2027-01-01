/**
 * 대화의 링크 칸을 종류로 나눈 것 (2027-01-01 사용자 승인 시안 pr-links-f): 머리줄의 단추로 종류 하나를 골라 본다.
 * 연구 대화는 작업 · 노트와 작업물, 앱을 고치는 대화는 피드백 · PR. 고르기 전에는 든 것이 있는 첫 종류를 보인다
 */
import { useState, type ReactNode } from 'react'
import type { ChatPr } from '@rw/core/contract/chatPrs'
import { APP_RID, type Chat } from './api'
import { ExternalLink } from './AppLinkText'
import { useChatPrs } from './chatPrs'
import { ChatFeedback, useChatFeedback } from './FeedbackLinks'
import { Icon } from './icons'
import { t } from './i18n'
import { MoreList, ViewTabs, type InfoViewTab } from './InfoViews'
import { Card, CardThread } from './parts/Card'
import { ChatNotes, ChatTasks, useChatLinks } from './RelatedLinks'
import { SpecLink } from './specLink'

type Kind = 'tasks' | 'notes' | 'feedback' | 'prs'
interface KindView { v: Kind; icon: ReactNode; name: string; ui: string; /** 아직 받지 못했으면 없음 */ count: number | undefined; body: ReactNode }

const STATE: Record<NonNullable<ChatPr['state']>, string> = { open: t('열림', 'Open'), merged: t('합침', 'Merged'), closed: t('닫힘', 'Closed') }

/** PR 하나: 번호 ↗ · 만듦이나 언급 · 상태, 제목 전문, 맡은 명세는 「ㄴ」으로 */
function PrCard({ pr }: { pr: ChatPr }) {
  return <Card className="pr-card" data-ui="대화의 PR" top={<>
    <ExternalLink data-ui="PR 링크" to={pr.url} title={t(`PR #${pr.number} (GitHub)`, `PR #${pr.number} (GitHub)`)}>#{pr.number}</ExternalLink>
    <span className="rel-role" title={pr.made ? t('이 대화가 낸 PR', 'A pull request this conversation opened') : t('이 대화의 글에 나온 PR', 'A pull request named in this conversation')}>{pr.made ? t('만듦', 'Opened') : t('언급', 'Mentioned')}</span>
    {pr.state && <span className="rel-meta">{STATE[pr.state]}</span>}
  </>}>
    {(pr.title || pr.spec) && <>
      {pr.title && <div className="pr-card-title">{pr.title}</div>}
      {pr.spec && <CardThread><span className="kcard-thread-line"><SpecLink path={pr.spec.path} unit={pr.spec.unit} /></span></CardThread>}
    </>}
  </Card>
}

export const ChatPrList = ({ prs }: { prs: ChatPr[] }) => prs.length
  ? <div data-ui="관련 PR"><MoreList items={prs} empty="" render={(pr) => <PrCard pr={pr} />} /></div>
  : <span className="muted ac-hint" data-ui="이 대화 링크 없음">{t('이 대화가 만들거나 말한 PR이 없습니다', 'This conversation has not opened or named a pull request')}</span>

/** 처음에 보일 종류: 고른 것이 없으면 든 것이 있는 첫 종류. 앞 종류를 아직 받는 중이면 거기서 기다린다 (보던 것이 바뀌지 않게) */
export const shownKind = <V,>(views: readonly { v: V; count: number | undefined }[], chosen: V | undefined): V | undefined =>
  (views.find((x) => x.v === chosen) ?? views.find((x) => x.count !== 0) ?? views[0])?.v

/** 링크 칸의 머리줄 이름 · 단추와 내용. 링크 칸을 볼 때(shown)만 받는다. 링크가 없는 대화면 없음 */
export function useLinkKinds(chat: Chat | undefined, shown: boolean): { name: ReactNode; tabs: ReactNode; body: ReactNode } | undefined {
  const [chosen, choose] = useState<Kind>()
  const links = useChatLinks(chat, shown), feedback = useChatFeedback(chat, shown), prs = useChatPrs(chat, shown && chat?.rid === APP_RID)
  if (!shown || !chat) return undefined
  const views: KindView[] = chat.rid === APP_RID ? [
    { v: 'feedback', icon: Icon.feedback, name: t('피드백', 'Feedback'), ui: '피드백 링크 보기', count: feedback?.count, body: feedback && <ChatFeedback chat={chat} links={feedback} /> },
    { v: 'prs', icon: Icon.pull, name: 'PR', ui: 'PR 링크 보기', count: prs?.length, body: prs && <ChatPrList prs={prs} /> },
  ] : links ? [
    { v: 'tasks', icon: Icon.task, name: t('작업', 'Tasks'), ui: '작업 링크 보기', count: links.tasks.length, body: <ChatTasks chat={chat} links={links} /> },
    { v: 'notes', icon: Icon.block, name: t('노트와 작업물', 'Notes and outputs'), ui: '노트와 작업물 링크 보기', count: links.notes.length + links.outputs.length, body: <ChatNotes chat={chat} links={links} /> },
  ] : []
  const on = shownKind(views, chosen), view = views.find((x) => x.v === on)
  if (!view || !on) return undefined
  const tabs = views.map((x): InfoViewTab<Kind> => ({ v: x.v, icon: x.icon, ui: x.ui, label: () => (x.count === undefined ? x.name : `${x.name} ${x.count}`) }))
  return {
    name: <> · {view.name}{view.count !== undefined && <span className="rs-name-n">{view.count}</span>}</>,
    tabs: <ViewTabs views={tabs} on={on} onChoose={(v: Kind) => choose(v)} label={t('링크의 종류', 'Kinds of links')} />,
    body: view.body,
  }
}
