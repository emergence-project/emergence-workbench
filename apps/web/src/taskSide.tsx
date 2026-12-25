import { AgentPanel } from './AgentChats'
import { useChatList, useProjects } from './AgentChatParts'
import { t } from './i18n'
import { PlaceMark } from './PlaceMark'
import { useTaskScan } from './projectQueries'
import { Button } from './parts/Button'
import { EmptyBox } from './parts/Empty'
import { HandOverCard, isTask2, openHandOver, useHanding, type Task2 } from './TaskHandOver'

export { TaskInfo } from './TaskInfo'

/** 지금 보는 탭이 형식 2 작업이면 그 작업. 오른쪽 칸이 이것으로 갈린다: 에이전트 칸은 맡은 대화 하나, 기록은 프로젝트에 남긴다
 * (형식 2 작업은 기록을 남길 곳이 아니다. 작업에 말하는 길은 5절과 「의견 보내기」다, 명세 107). canWrite = 이 저장소가 형식 2 쓰기를 켰다 */
export function useFormat2Task(rid: string | null | undefined, id: string | undefined): { task: Task2; canWrite: boolean } | undefined {
  const scan = useTaskScan(rid ?? '', !!rid && !!id).data
  const task = id ? scan?.tasks.find((x) => x.id === id) : undefined
  return isTask2(task) ? { task, canWrite: !!scan?.format2 } : undefined
}

/**
 * 작업 문서 옆의 에이전트 칸: 그 작업을 맡은 대화 하나만 보인다 (C11). 다른 대화를 고르지 않는다.
 * 맡은 대화가 없으면 「새 대화에 맡기기」가 있고, 누르면 맡길 내용 카드가 이 자리에 뜬다 (12/23 피드백 11:37)
 */
export function TaskAgentPanel({ rid, task, canWrite, onSaved }: { rid: string; task: Task2; canWrite: boolean; onSaved(m: string): void }) {
  const list = useChatList(rid), chat = task.v2.chat
  const row = list.data?.chats.find((c) => c.id === chat)
  const projects = useProjects()
  const missing = !chat || (list.isSuccess && !row)
  // 넘길 수 있는 때는 본문의 단추와 같다: 닫지 않았고, 맡은 대화가 없거나 이 컴퓨터에 없거나 보관됨
  const can = canWrite && !task.v2.closed && (missing || (!!row?.archived && !row.machine))
  const handing = useHanding(rid, task.id) && can
  if (chat && !missing && !handing) return <AgentPanel key={chat} rid={rid} only={chat} onSaved={onSaved} terminal />
  return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      <div className="rs-head rs-name ac-panel-head" data-ui="오른쪽 사이드바 머리줄"><PlaceMark rid={rid} projects={projects} /><span className="rs-name-t">{t('에이전트 대화', 'Agent conversation')}</span></div>
      {handing ? <div className="rs-scroll ac-panel-list"><HandOverCard key={task.id} rid={rid} task={task} /></div>
        : <EmptyBox center>
          <p>{chat ? t('이 작업을 맡은 대화가 이 컴퓨터에 없습니다.', 'The conversation that holds this task is not on this computer.') : t('이 작업을 맡은 대화가 없습니다.', 'No conversation holds this task.')}</p>
          {can && <Button data-ui="새 대화에 맡기기" onClick={() => openHandOver(rid, task.id)}>{t('새 대화에 맡기기', 'Hand to a new conversation')}</Button>}
        </EmptyBox>}
    </div>
  )
}
