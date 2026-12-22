import { tasksApi, type Task, type Topic } from './api'
import { BasicInfo, InfoFacts, lastChangeText, useLastChange } from './DocInfo'
import { t as tr } from './i18n'
import { go } from './router'
import { shortStamp } from './taskView'
import { useTasks } from './WorkTasks'
import { TaskDocInfo } from './TaskDocInfo'
import { TextButton } from './parts/Button'

/**
 * 맡긴 일 보고서의 정보 칸 (11/30 사용자 결정 「화면 결정 모음」 8c, 문서 정보 칸 한 양식).
 * 맨 위는 모든 문서가 같이 쓰는 「기본정보」(DocInfo.tsx): 종류(맡긴 일) · 파일 · 고친 때(작업 파일의 마지막 커밋, 8e).
 * 이름은 본문에 큰 제목이 있어, 상태 · 맡은 에이전트는 보고서 머리줄에 늘 있어 숨긴다.
 * 그 아래 보고서만의 절 「보고서」: 프로젝트 · 주제 · 맡긴 날 · 결과 · 이어받은 일. 한 줄 값뿐이라 접지 않는다(8d).
 * 판단에 쓰는 줄(맡긴 일 · 끝낼 조건 · 검증)은 본문 맨 위 상자에 남는다(TaskReport.tsx).
 * 보고서 화면(TaskReport)은 따로 받는 화면(lazyPages.tsx)이라 이 칸은 파일을 나눴다.
 */
export function TaskInfo({ rid, id, project, topics }: { rid: string; id: string; project: string; topics: Topic[] }) {
  const { tasks, format2 } = useTasks(rid)
  const t = tasks.find((x) => x.id === id)
  // 고친 때: 작업 파일이 바뀌면(hash) 다시 받는다
  const last = useLastChange(t ? `${rid}|${id}|${t.hash}` : null, () => tasksApi(rid).lastChange(id))
  if (!t) return null
  const topic = t.topic ? topics.find((x) => x.id === t.topic)?.title ?? t.topic : null
  const from = fromTasks(t)
  const titleOf = (tid: string) => tasks.find((x) => x.id === tid)?.title ?? tid
  if (t.v2) return <TaskDocInfo rid={rid} t={t} v2={t.v2} changed={lastChangeText(last)} />
  if (format2) return (
    <div className="note-info task-info" data-ui="보고서 정보">
      <BasicInfo kind={tr('작업', 'Task')} file={<code>{t.file}</code>} changed={lastChangeText(last)} />
      <InfoFacts label={tr('작업', 'Task')} ui="작업 절" rows={[['형식', tr('형식', 'Format'), tr('옛 형식 (읽기만)', 'Old format (read-only)')]]} />
    </div>
  )
  return (
    <div className="note-info task-info" data-ui="보고서 정보">
      <BasicInfo
        kind={tr('지시', 'Instruction')}
        file={<code>{t.file}</code>}
        changed={lastChangeText(last)}
      />
      <InfoFacts label={tr('보고서', 'Report')} ui="보고서 절" rows={[
        ['프로젝트', tr('프로젝트', 'Project'), project],
        ['주제', tr('주제', 'Topic'), topic && <TextButton type="button" onClick={() => go({ page: 'topic', rid, tid: t.topic! })}>{topic}</TextButton>],
        ['맡긴 날', tr('맡긴 날', 'Delegated on'), shortStamp(t.created)],
        ['결과', tr('결과', 'Result'), t.resultAt && shortStamp(t.resultAt)],
        ['이어받은 일', tr('이어받은 일', 'Follows from'), from.length > 0 && from.map((f) => (
          <div key={f}><TextButton type="button" onClick={() => go({ page: 'task', rid, task: f })}>{titleOf(f)}</TextButton></div>
        ))],
      ]} />
    </div>
  )
}

/** 이 일을 낳은 맡긴 일: 참고 자료 가운데 workbench/tasks/<id>.md (다음 지시를 승인해 만든 일) */
export function fromTasks(t: Pick<Task, 'references'>): string[] {
  return t.references.map((r) => /^workbench\/tasks\/(.+)\.md$/.exec(r)?.[1]).filter((x): x is string => !!x)
}
