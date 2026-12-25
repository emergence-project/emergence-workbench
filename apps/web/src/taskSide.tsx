import { AgentPanel } from './AgentChats'
import { useChatList, useProjects } from './AgentChatParts'
import { t } from './i18n'
import { PlaceMark } from './PlaceMark'
import { useTaskScan } from './projectQueries'
import { Button } from './parts/Button'
import { HandOverCard, isTask2, openHandOver, useHanding, type Task2 } from './TaskHandOver'

export { TaskInfo } from './TaskInfo'

/** 지금 보는 탭이 형식 2 작업이면 그 작업. 오른쪽 칸이 이것으로 갈린다: 에이전트 칸은 맡은 대화부터, 기록은 프로젝트에 남긴다
 * (형식 2 작업은 기록을 남길 곳이 아니다. 작업에 말하는 길은 5절과 「의견 보내기」다, 명세 107). canWrite = 이 저장소가 형식 2 쓰기를 켰다 */
export function useFormat2Task(rid: string | null | undefined, id: string | undefined): { task: Task2; canWrite: boolean } | undefined {
  const scan = useTaskScan(rid ?? '', !!rid && !!id).data
  const task = id ? scan?.tasks.find((x) => x.id === id) : undefined
  return isTask2(task) ? { task, canWrite: !!scan?.format2 } : undefined
}

/**
 * 작업 문서 옆의 에이전트 칸: 노트 옆과 같은 칸이다. 맡은 대화가 있으면 그 대화를 먼저 열고, 뒤로를 누르면 프로젝트의 대화 목록과 새 대화다 (12/25 피드백 18:56.
 * 그 전에는 맡은 대화 하나만 보였다, 명세 107 C11). 새 대화와 다른 대화의 입력란에는 이 작업 문서가 붙는다. 물어도 맡은 대화는 바뀌지 않는다.
 * 맡은 대화가 없으면 목록 위 한 줄에 「새 대화에 맡기기」가 있고, 누르면 맡길 내용 카드가 이 자리에 뜬다 (12/23 피드백 11:37)
 */
export function TaskAgentPanel({ rid, task, canWrite, onSaved, onBeside, recordTarget }: { rid: string; task: Task2; canWrite: boolean; onSaved(m: string): void; onBeside?(id: string): void; recordTarget?: { target: string; title: string } }) {
  const list = useChatList(rid), chat = task.v2.chat
  const row = list.data?.chats.find((c) => c.id === chat)
  const projects = useProjects()
  const missing = !chat || (list.isSuccess && !row)
  // 넘길 수 있는 때는 본문의 단추와 같다: 닫지 않았고, 맡은 대화가 없거나 이 컴퓨터에 없거나 보관됨
  const can = canWrite && !task.v2.closed && (missing || (!!row?.archived && !row.machine))
  const handing = useHanding(rid, task.id) && can
  if (handing) return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      <div className="rs-head rs-name ac-panel-head" data-ui="오른쪽 사이드바 머리줄"><PlaceMark rid={rid} projects={projects} /><span className="rs-name-t">{t('에이전트 대화', 'Agent conversation')}</span></div>
      <div className="rs-scroll ac-panel-list"><HandOverCard key={task.id} rid={rid} task={task} /></div>
    </div>
  )
  const line = missing && <div className="td-line">
    <span className="muted">{chat ? t('이 작업을 맡은 대화가 이 컴퓨터에 없습니다.', 'The conversation that holds this task is not on this computer.') : t('이 작업을 맡은 대화가 없습니다.', 'No conversation holds this task.')}</span>
    <span className="sp" />
    {can && <Button sm data-ui="새 대화에 맡기기" onClick={() => openHandOver(rid, task.id)}>{t('새 대화에 맡기기', 'Hand to a new conversation')}</Button>}
  </div>
  // 다른 작업으로 옮기거나 새 대화에 맡기면 그 작업의 대화부터 다시 연다 (key)
  return <AgentPanel key={`${task.id}/${chat ?? ''}`} rid={rid} note={{ file: task.file, title: task.title, kind: 'file' }} start={{ chat: chat ?? null, note: line, knows: true }}
    onSaved={onSaved} onBeside={onBeside} recordTarget={recordTarget} terminal />
}
