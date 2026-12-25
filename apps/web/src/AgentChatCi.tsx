/** 「이 대화」 기본정보의 CI 줄 (12/23 피드백, 시안 ci-basic-info): 도는 중 · 걸린 시간 / 통과 / 실패 · 떨어진 검사(누르면 GitHub 기록). 값은 서버 agentCi.ts */
import type { ChatChecks } from '@rw/core/contract/agentCi'
import { useTick } from './AgentJobs'
import { jobElapsed } from './backgroundJobs'
import { t } from './i18n'
import { StatusDot } from './parts/StatusDot'
import { TextButton } from './parts/Button'

/** 떨어진 검사는 이만큼만 이름을 보이고 나머지는 수로 */
const FAILED_SHOWN = 3

export function ChatCi({ checks }: { checks: ChatChecks }) {
  const { state, since, failed = [] } = checks
  const now = useTick(state === 'pending')
  return <><dt>CI</dt><dd data-ui="대화 CI">
    {state === 'pending' ? <><StatusDot s="in-progress" name={t('도는 중', 'Running')} label />{since && <span className="muted"> · {jobElapsed({ started: since }, now)}</span>}</>
      : state === 'passed' ? <StatusDot s="solved" name={t('통과', 'Passed')} label />
        : <><span className="g ac-job-failed" aria-hidden="true" /><span className="g-name error-text">{t('실패', 'Failed')}</span>
          {failed.slice(0, FAILED_SHOWN).map((x, i) => <span key={i}> · {x.link
            ? <TextButton data-ui="떨어진 검사" data-tip={t('GitHub에서 기록 열기', 'Open the log on GitHub')} href={x.link} target="_blank" rel="noreferrer">{x.name}</TextButton> : x.name}</span>)}
          {failed.length > FAILED_SHOWN && <span className="muted"> · {t(`외 ${failed.length - FAILED_SHOWN}개`, `${failed.length - FAILED_SHOWN} more`)}</span>}</>}
  </dd></>
}
