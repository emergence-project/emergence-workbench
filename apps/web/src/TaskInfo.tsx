import type { Task, Topic } from './api'
import { BasicInfo, InfoFacts } from './DocInfo'
import { t as tr } from './i18n'
import { go } from './router'
import { agentName, shortStamp } from './taskView'
import { useTasks } from './WorkTasks'

/**
 * 맡긴 일 보고서의 정보 칸 (11/30 사용자 결정 「화면 결정 모음」 8c, 문서 정보 칸 한 양식).
 * 맨 위는 모든 문서가 같이 쓰는 「기본정보」(DocInfo.tsx): 종류(맡긴 일) · 파일 · 고친 때.
 * 이름은 본문에 큰 제목이 있어, 상태 · 맡은 에이전트는 보고서 툴바에 늘 있어 숨긴다.
 * 그 아래 보고서만의 절 「보고서」: 프로젝트 · 주제 · 맡긴 날 · 결과 · 이어받은 일. 한 줄 값뿐이라 접지 않는다(8d).
 * 판단에 쓰는 줄(맡긴 일 · 종결 조건 · 검증)은 본문 맨 위 상자에 남는다(TaskReport.tsx).
 * 보고서 화면(TaskReport)은 따로 받는 화면(lazyPages.tsx)이라 이 칸은 파일을 나눴다.
 */
export function TaskInfo({ rid, id, project, topics }: { rid: string; id: string; project: string; topics: Topic[] }) {
  const { tasks } = useTasks(rid)
  const t = tasks.find((x) => x.id === id)
  if (!t) return null
  const topic = t.topic ? topics.find((x) => x.id === t.topic)?.title ?? t.topic : null
  const changed = lastChange(t)
  const from = fromTasks(t)
  const titleOf = (tid: string) => tasks.find((x) => x.id === tid)?.title ?? tid
  return (
    <div className="note-info task-info" data-ui="보고서 정보">
      <BasicInfo
        kind={tr('맡긴 일', 'Delegated task')}
        file={<code>{t.file}</code>}
        changed={changed && `${shortStamp(changed.at)} · ${changed.who}`}
      />
      <InfoFacts label={tr('보고서', 'Report')} ui="보고서 절" rows={[
        ['프로젝트', tr('프로젝트', 'Project'), project],
        ['주제', tr('주제', 'Topic'), topic && <button type="button" className="a" onClick={() => go({ page: 'topic', rid, tid: t.topic! })}>{topic}</button>],
        ['맡긴 날', tr('맡긴 날', 'Delegated on'), shortStamp(t.created)],
        ['결과', tr('결과', 'Result'), t.resultAt && shortStamp(t.resultAt)],
        ['이어받은 일', tr('이어받은 일', 'Follows from'), from.length > 0 && from.map((f) => (
          <div key={f}><button type="button" className="a" onClick={() => go({ page: 'task', rid, task: f })}>{titleOf(f)}</button></div>
        ))],
      ]} />
    </div>
  )
}

/** 이 일을 낳은 맡긴 일: 참고 자료 가운데 workbench/tasks/<id>.md (다음 지시를 승인해 만든 일) */
export function fromTasks(t: Pick<Task, 'references'>): string[] {
  return t.references.map((r) => /^workbench\/tasks\/(.+)\.md$/.exec(r)?.[1]).filter((x): x is string => !!x)
}

/**
 * 고친 때: 작업 파일에 적힌 마지막 때와 누가. 결과 · 지금 상태 한 줄은 맡은 에이전트, 답 · 판단은 사용자가 적는다.
 * 문서 정보 칸의 「고친 때」는 그 파일의 마지막 커밋이 정본이지만(design-system.md), 그 값을 주는 API가 생기기 전까지 파일에 적힌 때로 둔다
 */
export function lastChange(t: Pick<Task, 'agent' | 'resultAt' | 'checkpointAt' | 'answers' | 'judged'>): { at: string; who: string } | null {
  const me = tr('나', 'Me')
  const events = [
    { at: t.resultAt, who: agentName(t.agent) },
    { at: t.checkpointAt, who: agentName(t.agent) },
    ...t.answers.map((a) => ({ at: a.at, who: me })),
    ...t.judged.map((j) => ({ at: j.at, who: me })),
  ].filter((e): e is { at: string; who: string } => !!e.at)
  return events.reduce<{ at: string; who: string } | null>((last, e) => (!last || e.at > last.at ? e : last), null)
}
