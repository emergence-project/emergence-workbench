import type { Task } from './api'
import { t as tr } from './i18n'
import { TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { EvidenceList, EvidenceRow, Facts } from './parts/Facts'
import { AgentTag } from './parts/NameTag'
import { Tag } from './parts/Tag'
import { go } from './router'
import { cardConclusion, shortStamp, TASK_DOT, TASK_STATE_LABEL } from './taskView'

const VERDICT = { approve: tr('승인', 'Approved'), 'send-back': tr('의견 보냄', 'Comment sent'), pause: tr('멈춤', 'Paused'), discard: tr('폐기', 'Dropped') }

/**
 * 옛 형식 작업의 읽기 화면 (명세 107 C17): 저장소가 형식 2 쓰기를 켰을 때만 보인다. 쓰기 단추가 없다.
 * 켜지 않은 저장소는 옛 화면(TaskReport.tsx)에서 그대로 답하고 판정한다.
 */
export function TaskOldDoc({ rid, task: t }: { rid: string; task: Task }) {
  const end = t.endCondition ?? t.proposal?.endCondition.join(', ')
  const conclusion = cardConclusion(t)
  const none = <span className="muted">{tr('적지 않음', 'Not written')}</span>
  return (
    <div className="ws-doc" data-ui="작업 문서">
      <section className="pane"><div className="scroll"><div className="page-body cn-body td-body">
        <header className="td-top" data-ui="작업 머리">
          <TextButton muted type="button" data-ui="작업 목록으로" onClick={() => go({ page: 'records', rid })}>← {tr('작업', 'Tasks')}</TextButton>
          <h1>{t.title}</h1>
          <div className="td-line"><Tag data-ui="작업 상태"><span className={`g ${TASK_DOT[t.state]}`} aria-hidden />{TASK_STATE_LABEL[t.state]}</Tag><Tag line>{tr('옛 형식', 'Old format')}</Tag></div>
          <div className="td-line muted"><span className="mono">{t.id}</span>· <AgentTag by={t.agent} /> · <span>{shortStamp(t.resultAt ?? t.created)}</span></div>
        </header>
        <Card data-ui="옛 형식 작업">
          <p className="td-next td-old">{tr('옛 형식 작업입니다. 이 저장소는 작업 형식 2로 쓰므로 여기서는 읽기만 합니다. 끝난 작업은 형식 2로 옮기지 않습니다.', 'This is an old-format task. This repository writes task format 2, so it is read-only here. Finished tasks are not moved to format 2.')}</p>
          <Facts>
            <dt>{tr('작업', 'Task')}</dt><dd>{t.task || none}</dd>
            <dt>{tr('끝낼 조건', 'End condition')}</dt><dd>{end || none}</dd>
            <dt>{tr('결론', 'Conclusion')}</dt><dd>{conclusion || none}</dd>
            <dt>{tr('판정 이력', 'Verdict history')}</dt><dd>
              {t.judged.length ? <EvidenceList>{t.judged.map((j, i) => <EvidenceRow key={i}>{shortStamp(j.at)} {VERDICT[j.verdict]}{j.note ? ` · ${j.note}` : ''}</EvidenceRow>)}<EvidenceRow className="muted">{tr('주장마다의 판정이 아니라 이력으로만 보입니다.', 'Shown as history only, not as verdicts on claims.')}</EvidenceRow></EvidenceList> : none}
            </dd>
          </Facts>
        </Card>
      </div></div></section>
    </div>
  )
}
