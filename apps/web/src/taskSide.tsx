import { useState, type ReactNode } from 'react'
import { AgentPanel } from './AgentChats'
import { useChatList } from './AgentChatParts'
import { t } from './i18n'
import { useTaskScan } from './projectQueries'
import { isTask2, type Task2 } from './TaskHandOver'
import { holderGone, taskMain } from './taskHolder'

export { TaskInfo } from './TaskInfo'

/** 지금 보는 탭이 형식 2 작업이면 그 작업. 오른쪽 칸이 이것으로 갈린다: 에이전트 칸은 맡은 대화부터, 기록은 프로젝트에 남긴다
 * (형식 2 작업은 기록을 남길 곳이 아니다. 작업에 말하는 길은 5절과 「의견 보내기」다, 명세 107) */
export function useFormat2Task(rid: string | null | undefined, id: string | undefined): Task2 | undefined {
  const scan = useTaskScan(rid ?? '', !!rid && !!id).data
  const task = id ? scan?.tasks.find((x) => x.id === id) : undefined
  return isTask2(task) ? task : undefined
}

interface PanelProps { rid: string; task: Task2; onSaved(m: string): void; onBeside?(id: string): void; recordTarget?: { target: string; title: string } }

/**
 * 작업 문서 옆의 에이전트 칸: 노트 옆과 같은 칸이다. 맡은 대화가 있으면 그 대화를, 없으면 프로젝트의 주 대화를 먼저 열고(12/26 피드백), 뒤로를 누르면 프로젝트의 대화 목록과 새 대화다.
 * 맡은 대화 밖의 입력란에는 이 작업 문서가 붙는다. 주 대화가 직접 하거나 하위 대화에 넘긴다(chat_open의 taskId). 열 주 대화도 없으면 목록부터 보인다
 */
export function TaskAgentPanel(p: PanelProps) {
  const list = useChatList(p.rid), chat = p.task.v2.chat
  // 목록을 받기 전에는 맡은 대화가 일할 수 있는지, 주 대화가 있는지 모른다
  if (list.isPending) return <div className="rs ac-panel" data-ui="에이전트 패널" />
  const row = list.data?.chats.find((c) => c.id === chat), gone = list.isSuccess && (!!row || !list.data.partial) ? holderGone(chat, row) : !chat
  const main = gone ? taskMain(list.data?.chats, p.rid) : undefined
  const line = gone && !row && <div className="td-line">
    <span className="muted">{chat ? t('이 작업을 맡은 대화가 이 컴퓨터에 없습니다.', 'The conversation that holds this task is not on this computer.') : t('이 작업을 맡은 대화가 없습니다.', 'No conversation holds this task.')}</span>
  </div>
  return <Opened key={p.task.id} {...p} first={main?.id ?? chat ?? null} line={line} />
}

/** 처음 연 대화는 작업을 옮길 때까지 그대로 둔다: 주 대화가 작업을 하위 대화에 넘겨도 보던 주 대화가 바뀌지 않는다 */
function Opened({ rid, task, onSaved, onBeside, recordTarget, first, line }: PanelProps & { first: string | null; line: ReactNode }) {
  const [chat] = useState(first)
  return <AgentPanel rid={rid} note={{ file: task.file, title: task.title, kind: 'file' }} start={{ chat, note: line, knows: !!chat && chat === task.v2.chat }}
    onSaved={onSaved} onBeside={onBeside} recordTarget={recordTarget} terminal />
}
