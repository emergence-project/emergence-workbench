// 프로젝트의 에이전트 화면 (명세 114, 시안 12/23): 가운데에 새 대화 시작란, 그 아래 「최근 대화」와 「최근 작업 · 작업물」.
// 대화는 오른쪽 에이전트 칸에 연다. 레일의 에이전트 화면(#/agent)은 모든 프로젝트의 것이고 이 화면과 따로다
import { useEffect } from 'react'
import type { ChatRow } from './api'
import { NewChat, isLive, stateName, useChatList, waitLine } from './AgentChats'
import { asksMe, inBackground, isUnseen, useSeen } from './agentSeen'
import { agentPanelKey, openChatInSidebar } from './agentPanelOpen'
import { recentChats, recentWork, useChatTasks } from './chatTasks'
import { relativeTime } from './format'
import { t } from './i18n'
import { rightModeNow } from './noteScreen'
import { taskUseOf } from './outputGroups'
import { openOutputTab, useOutputs } from './outputsView'
import { keyOf, NowPanel, NowRow, type NowGroupSpec } from './OverviewWidgets'
import { StatusDot } from './parts/StatusDot'
import { go } from './router'
import { store, str } from './store'
import { useTasks } from './WorkTasks'

const due = (ms: number) => <span className="due">{relativeTime(ms)}</span>
/** 줄 앞 점: 내가 볼 것 주황 · 작업 중 파랑 · 나머지 없음 (대화 목록의 점과 같은 뜻) */
const dotOf = (c: ChatRow) => asksMe(c) || isUnseen(c) ? <StatusDot s="blocked" name={stateName(c)} /> : isLive(c.state) || inBackground(c) ? <StatusDot s="in-progress" name={stateName(c)} /> : undefined

export function ProjectAgentPage({ rid, onFoldRight }: { rid: string; onFoldRight(): void }) {
  const chatList = useChatList(rid, true), chats = chatList.data?.chats
  const tasks = useTasks(rid), outputList = useOutputs(rid), outputs = outputList.data?.outputs
  const taskOf = useChatTasks(rid)
  useSeen() // 대화를 열어 보면 줄의 점이 바로 바뀐다
  // 연 대화가 없으면 오른쪽 칸은 이 화면과 같은 목록이라 접는다. 연 대화는 그대로 둔다
  useEffect(() => { if (rightModeNow() === 'agent' && !store.get<string | null>(agentPanelKey(rid), null, str)) onFoldRight() }, [rid]) // eslint-disable-line react-hooks/exhaustive-deps

  const recent = recentChats(chats ?? []), work = recentWork(tasks.tasks, outputs ?? [])
  const chatGroup: NowGroupSpec = {
    key: 'chats', title: t('최근 대화', 'Recent conversations'), count: recent.length, ui: '최근 대화',
    empty: chats || chatList.error ? t('아직 대화가 없습니다.', 'No conversations yet.') : t('읽는 중…', 'Loading…'),
    rows: recent.map((c) => () => {
      const task = taskOf(c.id)
      const sub = c.waiting ? waitLine(c.waiting) : `${stateName(c)} · ${task ? t(`작업 「${task.task.title}」`, `Task "${task.task.title}"`) : t('작업 없음', 'No task')}`
      return <NowRow key={c.id} ui="최근 대화 줄" item={c.title} mark={dotOf(c)} title={c.title} sub={sub} full={`${c.title}\n${sub}`} end={due(Date.parse(c.updated))} onOpen={() => openChatInSidebar(rid, c.id)} />
    }),
  }
  const chatTitle = (id?: string) => chats?.find((c) => c.id === id)?.title
  const workGroup: NowGroupSpec = {
    key: 'work', title: t('최근 작업 · 작업물', 'Recent tasks and outputs'), count: work.length, ui: '최근 작업 · 작업물',
    empty: (tasks.loaded || tasks.error) && (outputs || outputList.error) ? t('아직 작업과 작업물이 없습니다.', 'No tasks or outputs yet.') : t('읽는 중…', 'Loading…'),
    rows: work.map((w) => () => {
      if (w.task) {
        const { task, text, dot } = w.task, sub = `${t('작업', 'Task')} · ${text}`
        return <NowRow key={`task:${task.id}`} ui="최근 작업 줄" item={task.title} mark={<StatusDot s={dot} name={text} />} title={task.title} sub={sub} full={`${task.title}\n${sub}`} end={due(w.at)} onOpen={() => go({ page: 'task', rid, task: task.id })} />
      }
      const o = w.output, use = taskUseOf(o), from = use ? undefined : chatTitle(o.chat), sub = [t('작업물', 'Output'), use?.label, from && t(`대화 「${from}」`, `Conversation "${from}"`)].filter(Boolean).join(' · ')
      return <NowRow key={`output:${o.id}`} ui="최근 작업물 줄" item={o.name} title={o.name} sub={sub} full={`${o.name}\n${sub}`} end={due(w.at)} onOpen={() => openOutputTab(rid, o.id)} />
    }),
  }
  const failed = (e: string | null | undefined) => e && t(`불러오지 못했습니다: ${e}`, `Could not load: ${e}`)
  return (
    <div className="ws-doc" data-ui="프로젝트 에이전트 화면">
      <section className="pane"><div className="scroll"><div className="page-body ac-start ac-home">
        <h1 className="ac-h">{t('새 대화', 'New conversation')}</h1>
        <NewChat rid={rid} onCreated={(c) => openChatInSidebar(rid, c.id)} />
        <div className="ac-home-two">
          <NowPanel title={chatGroup.title} ui="최근 대화 패널" allUi="대화 목록 열기" allLabel={t('대화 목록 ›', 'Conversations ›')} groups={[chatGroup]} fitKey={keyOf([chatGroup])} filters={false} onAll={() => go({ page: 'agent-chats', rid })} error={failed(chatList.error?.message)} />
          <NowPanel title={workGroup.title} ui="최근 작업 · 작업물 패널" allUi="작업 목록 열기" allLabel={t('작업 ›', 'Tasks ›')} groups={[workGroup]} fitKey={keyOf([workGroup])} filters={false} onAll={() => go({ page: 'tasks', rid })} error={failed(tasks.error ?? outputList.error?.message)} />
        </div>
      </div></div></section>
    </div>
  )
}
