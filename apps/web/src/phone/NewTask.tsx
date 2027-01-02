import { flash } from '../flash'
import { useTopicList } from '../projectQueries'
import { TaskStartDialog } from '../TaskStart'
import { TaskDialog, useTasks } from '../WorkTasks'

/** 폰의 「작업 맡기기」 (2027-01-02 사용자 승인 시안 phone-places): 맥의 작업 목록(TaskListPage.tsx)과 같은 창을 연다. 작업 형식 2를 쓰는 프로젝트는 대화로 시작하는 창이다 */
export function NewTask({ rid, onClose }: { rid: string; onClose(): void }) {
  const { loaded, error, format2, reload } = useTasks(rid), topics = useTopicList(rid).data ?? []
  // 형식을 알아야 어느 창인지 정한다. 읽지 못했으면 맡기는 창에서 그 까닭을 다시 만난다
  if (!loaded && !error) return null
  return format2 ? <TaskStartDialog rid={rid} onClose={onClose} /> : <TaskDialog rid={rid} topics={topics} draft={{}} onClose={onClose} onSaved={flash} reload={reload} />
}
