/**
 * 오른쪽 사이드바 작업 현황의 「백그라운드 n」 (11/30 피드백 10:14 · 10:36, 사용자가 고른 안 A):
 * 하위 에이전트(Agent 도구) · 뒤에서 도는 명령 · 모니터를 한 줄씩. 순서와 점은 backgroundJobs.ts.
 * 허락을 기다리는 일은 둘째 줄에 도구와 명령 머리, 「답하기」는 입력란 위 답할 카드(AgentAskDock)로 데려간다 (허락 화면을 따로 만들지 않는다).
 * 끝난 일은 결과 한 줄, 도는 일은 오른쪽 ×로 그 일만 멈춘다(대화 차례는 그대로).
 */
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type Chat, type ChatJob } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { StatusDot } from './parts/StatusDot'
import { ASK_FOCUS } from './AgentAskFrame'
import { JOB_KIND_NAME, JOB_STATE_NAME, jobActive, jobDot, jobElapsed, jobOrder } from './backgroundJobs'
import { IconButton, TextButton } from './parts/Button'
import { toolCode } from '@rw/core'
import { toolName } from './ToolName'

/** 끝난 일은 이만큼만 보이고 나머지는 접는다 (목록 규칙 11/29 「접힌 완료」) */
const DONE_SHOWN = 3

/** 도는 일이 있으면 걸린 시간을 10초마다 다시 센다 */
export function useTick(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const h = setInterval(() => setNow(Date.now()), 10_000)
    return () => clearInterval(h)
  }, [on])
  return now
}

export function JobsSection({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const jobs = jobOrder(chat.jobs ?? [])
  const active = jobs.filter(jobActive)
  const now = useTick(active.length > 0)
  const [more, setMore] = useState(false)
  if (!jobs.length) return null
  const done = jobs.length - active.length
  const shown = more ? jobs : jobs.slice(0, active.length + DONE_SHOWN)
  return (
    <section data-ui="작업 현황 백그라운드">
      <h3 className="cb-h">{t('백그라운드', 'Background')} <span className="muted">{jobs.length}</span></h3>
      {shown.map((j) => <JobRow key={j.id} chat={chat} job={j} now={now} onError={onError} />)}
      {done > DONE_SHOWN && (
        <TextButton sm className="ac-job-more" onClick={() => setMore(!more)}>
          {more ? t('끝난 일 접기', 'Hide finished') : t(`끝난 일 ${done - DONE_SHOWN}개 더 보기`, `Show ${done - DONE_SHOWN} more finished`)}
        </TextButton>
      )}
    </section>
  )
}

function Dot({ job }: { job: ChatJob }) {
  const d = jobDot(job), name = JOB_STATE_NAME[job.state]
  if (d === 'turn') return <span className="turn-dot" role="img" aria-label={name} title={name} />
  // 실패만 빨강 (오류에만 빨강, 디자인 문서 2절)
  if (d === 'error') return <span className="g ac-job-failed" role="img" aria-label={name} title={name} />
  return <StatusDot s={d} name={name} />
}

function JobRow({ chat, job, now, onError }: { chat: Chat; job: ChatJob; now: number; onError(m: string): void }) {
  const client = useQueryClient()
  const [stopping, setStopping] = useState(false)
  const kind = job.agentType ? `${JOB_KIND_NAME[job.kind]} · ${job.agentType}` : JOB_KIND_NAME[job.kind]
  const title = job.title || job.command || kind
  const stop = async () => {
    setStopping(true)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.stopJob(chat.id, job.id)) } catch (e) { onError(e instanceof Error ? e.message : String(e)); setStopping(false) }
  }
  // 둘째 줄: 허락 기다림은 도구 · 명령 머리와 답하기, 명령은 명령 줄, 끝난 일은 결과 한 줄
  const ask = job.ask
  const sub = ask
    ? <><span className="ac-job-what" title={ask.text}><b title={toolCode(ask.tool)}>{toolName(ask.tool)}</b> <span className="mono">{ask.text}</span></span>
        <TextButton sm data-ui="백그라운드 답하기" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: ask.id }))}>{t('답하기', 'Answer')}</TextButton></>
    : job.summary ? <span className={`ac-job-what${job.state === 'failed' ? ' error-text' : ''}`} title={job.summary}>{job.summary}</span>
      : job.command && job.command !== title ? <span className="ac-job-what mono" title={job.command}>{job.command}</span> : null
  return (
    <div className="ac-job" data-ui="백그라운드 줄" data-ui-item={title}>
      <div className="ac-job-main">
        <Dot job={job} />
        <span className="ac-job-title" title={`${kind} · ${title}`}><span className="ac-job-kind">{kind}</span> {title}</span>
        <span className="muted ac-job-time" title={JOB_STATE_NAME[job.state]}>{jobElapsed(job, now)}</span>
        {job.stoppable && job.state === 'running' && (
          <IconButton sm data-ui="백그라운드 멈추기" data-tip={t('이 일만 멈추기 (대화는 그대로)', 'Stop only this job (the conversation goes on)')} aria-label={t('멈추기', 'Stop')} disabled={stopping} onClick={() => void stop()}>{Icon.x}</IconButton>
        )}
      </div>
      {sub && <div className="ac-job-sub">{sub}</div>}
    </div>
  )
}
