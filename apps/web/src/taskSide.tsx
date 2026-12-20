import { AgentPanel } from './AgentChats'
import { t } from './i18n'
import { useTaskScan } from './projectQueries'
import { EmptyBox } from './parts/Empty'

export { TaskInfo } from './TaskInfo'

/** 지금 보는 탭이 형식 2 작업이면 그 작업. 오른쪽 칸이 이것으로 갈린다: 에이전트 칸은 맡은 대화 하나, 기록은 프로젝트에 남긴다
 * (형식 2 작업은 기록을 남길 곳이 아니다. 작업에 말하는 길은 5절과 「의견 보내기」다, 명세 107) */
export function useFormat2Task(rid: string | null | undefined, id: string | undefined) {
  const tasks = useTaskScan(rid ?? '', !!rid && !!id).data?.tasks
  const task = id ? tasks?.find((x) => x.id === id) : undefined
  return task?.v2 ? { id: task.id, chat: task.v2.chat } : undefined
}

/** 작업 문서 옆의 에이전트 칸: 그 작업을 맡은 대화 하나만 보인다 (C11). 새 대화를 열거나 다른 대화를 고르지 않는다 */
export function TaskAgentPanel({ rid, chat, onSaved }: { rid: string; chat: string | undefined; onSaved(m: string): void }) {
  return chat ? <AgentPanel key={chat} rid={rid} only={chat} onSaved={onSaved} terminal />
    : <div className="rs ac-panel" data-ui="에이전트 패널"><EmptyBox center>{t('이 작업을 맡은 대화가 없습니다.', 'No conversation holds this task.')}</EmptyBox></div>
}
