import type { Task } from './api'
import { t as tr } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { EvidenceList, EvidenceRow, Facts } from './parts/Facts'
import { AgentTag } from './parts/NameTag'
import { RefChips } from './RefsField'
import { Tag } from './parts/Tag'
import { go } from './router'
import { ConvertButton } from './TaskConvert'
import { cardConclusion, shortStamp, TASK_DOT, TASK_STATE_LABEL } from './taskView'

const VERDICT = { approve: tr('승인', 'Approved'), 'send-back': tr('의견 보냄', 'Comment sent'), pause: tr('멈춤', 'Paused'), discard: tr('폐기', 'Dropped') }

/**
 * 옛 형식 작업의 읽기 화면 (명세 107 C17): 저장소가 형식 2 쓰기를 켰을 때만 보인다. 쓰는 단추는 없고, 끝나지 않은 작업은 새 형식으로 옮긴다(TaskConvert.tsx).
 * 켜지 않은 저장소는 옛 화면(TaskReport.tsx)에서 그대로 답하고 판정한다.
 * The fields the old screen showed (avoid, references, asks and answers, issues, next, outputs, check) are rows here too, each only when the file has it:
 * a finished old task is never converted, so this is the only place in the app to read them.
 */
export function TaskOldDoc({ rid, task: t }: { rid: string; task: Task }) {
  const end = t.endCondition ?? t.proposal?.endCondition.join(', ')
  const conclusion = cardConclusion(t)
  // 앱이 적어 둔 안내 주석은 보이지 않는다
  const body = t.body.replace(/<!--[^]*?-->/g, '').trim()
  const none = <span className="muted">{tr('적지 않음', 'Not written')}</span>
  const answerOf = (n: number) => t.answers.find((a) => a.n === n)
  // an answer whose question is no longer in the file is still shown
  const strays = t.answers.filter((a) => a.n < 1 || a.n > t.asks.length)
  const answerText = (a: { answer: string; note?: string }) => `${tr('답', 'Answer')}: ${a.answer}${a.note ? ` · ${a.note}` : ''}`
  const checks = [[tr('기계', 'Machine'), t.check.machine], [tr('재현', 'Reproduced'), t.check.repro], [tr('사람', 'Human'), t.check.human]].filter((x): x is [string, string] => !!x[1])
  return (
    <div className="ws-doc" data-ui="작업 문서">
      <section className="pane"><div className="scroll"><div className="page-body cn-body td-body">
        <header className="td-top" data-ui="작업 머리">
          <TextButton muted type="button" data-ui="작업 목록으로" onClick={() => go({ page: 'records', rid })}>← {tr('작업', 'Tasks')}</TextButton>
          <h1>{t.title}</h1>
          <div className="td-line"><Tag data-ui="작업 상태"><span className={`g ${t.state === 'paused' ? 'stopped' : TASK_DOT[t.state]}`} aria-hidden />{TASK_STATE_LABEL[t.state]}</Tag><Tag line>{tr('옛 형식', 'Old format')}</Tag></div>
          <div className="td-line muted"><span className="mono">{t.id}</span>· <AgentTag by={t.agent} /> · <span>{shortStamp(t.resultAt ?? t.created)}</span></div>
        </header>
        <Card data-ui="옛 형식 작업">
          <p className="td-next td-old">{t.state === 'done' || t.state === 'stopped' ? tr('옛 형식 작업입니다. 읽기만 합니다. 끝난 작업은 새 형식으로 옮기지 않습니다.', 'This is an old-format task and is read-only. Finished tasks are not converted to the new format.')
            : t.state === 'working' || t.state === 'paused' ? tr('옛 형식 작업입니다. 읽기만 하고, 새 형식으로 옮기면 새 대화가 이어서 할 수 있습니다.', 'This is an old-format task and is read-only. Convert it to the new format so that a new conversation can go on with it.')
            : tr('옛 형식 작업입니다. 읽기만 하고, 새 형식으로 옮기면 주장마다 판정할 수 있습니다.', 'This is an old-format task and is read-only. Convert it to the new format to judge each claim.')}</p>
          <ConvertButton rid={rid} task={t} />
          <Facts>
            <dt>{tr('작업', 'Task')}</dt><dd>{t.task || none}</dd>
            <dt>{tr('완료 조건', 'Done condition')}</dt><dd>{end || none}</dd>
            {t.avoid && <><dt>{tr('하지 않을 것', 'Out of scope')}</dt><dd data-ui="옛 작업 하지 말 것">{t.avoid}</dd></>}
            {t.references.length > 0 && <><dt>{tr('참고 자료', 'References')}</dt><dd data-ui="옛 작업 참고 자료"><RefChips rid={rid} list={t.references} /></dd></>}
            <dt>{tr('결론', 'Conclusion')}</dt><dd>{conclusion || none}</dd>
            {t.asks.length + strays.length > 0 && <><dt>{tr('확인 요청과 답', 'Questions and answers')}</dt><dd data-ui="옛 작업 확인 요청">
              <EvidenceList>
                {t.asks.map((a, k) => { const got = answerOf(k + 1); return <EvidenceRow key={k}><span>{k + 1}. {a.q}</span>{a.options.length > 0 && <span className="muted">{a.options.join(' / ')}</span>}{got ? <span>{answerText(got)}</span> : <span className="muted">{tr('답하지 않음', 'Not answered')}</span>}</EvidenceRow> })}
                {strays.map((a, k) => <EvidenceRow key={`s${k}`}><span>{a.n}. {answerText(a)}</span></EvidenceRow>)}
              </EvidenceList></dd></>}
            {t.issues.length > 0 && <><dt>{tr('미확인', 'Not checked')}</dt><dd data-ui="옛 작업 남은 문제">
              <EvidenceList>{t.issues.map((x, k) => <EvidenceRow key={k}><span>{x.text}</span>{(x.impact || x.next) && <span className="muted">{[x.impact, x.next ? tr(`남은 일 ${x.next}`, `Remaining work ${x.next}`) : ''].filter(Boolean).join(' · ')}</span>}</EvidenceRow>)}</EvidenceList></dd></>}
            {t.next.length > 0 && <><dt>{tr('남은 일', 'Remaining work')}</dt><dd data-ui="옛 작업 다음 지시">
              <EvidenceList>{t.next.map((n, k) => <EvidenceRow key={k}>
                <span>{k + 1}. {n.task}</span>{n.endCondition && <span className="muted">{tr('완료 조건', 'Done condition')} · {n.endCondition}</span>}
                {n.started ? <TextButton sm type="button" onClick={() => go({ page: 'task', rid, task: n.started! })}>{tr('맡김', 'Delegated')} ›</TextButton> : n.dropped ? <Tag line>{tr('제거함', 'Removed')}</Tag> : null}
              </EvidenceRow>)}</EvidenceList></dd></>}
            {t.outputs.length > 0 && <><dt>{tr('산출물', 'Outputs')}</dt><dd data-ui="옛 작업 산출물"><EvidenceList>{t.outputs.map((o) => <EvidenceRow key={o}><code>{o}</code></EvidenceRow>)}</EvidenceList></dd></>}
            {checks.length > 0 && <><dt>{tr('검증', 'Verification')}</dt><dd data-ui="옛 작업 검증"><EvidenceList>{checks.map(([name, value]) => <EvidenceRow key={name}><span className="muted">{name}</span><span>{value}</span></EvidenceRow>)}</EvidenceList></dd></>}
            <dt>{tr('판정 이력', 'Verdict history')}</dt><dd>
              {t.judged.length ? <EvidenceList>{t.judged.map((j, i) => <EvidenceRow key={i}>{shortStamp(j.at)} {VERDICT[j.verdict]}{j.note ? ` · ${j.note}` : ''}</EvidenceRow>)}<EvidenceRow className="muted">{tr('주장마다의 판정이 아니라 이력으로만 보입니다.', 'Shown as history only, not as verdicts on claims.')}</EvidenceRow></EvidenceList> : none}
            </dd>
          </Facts>
        </Card>
        {body && <section data-ui="옛 작업 본문"><ObsidianMarkdown text={body} /></section>}
      </div></div></section>
    </div>
  )
}
