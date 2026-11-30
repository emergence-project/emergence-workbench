// 작업 현황 「백그라운드 n」의 순서와 표시 (11/30 피드백 「백그라운드 작업이 무엇인지 보이게」, 안 A). 그리는 부품은 AgentJobs.tsx, 서버는 apps/server/src/agentJobs.ts
import type { ChatJob } from './api'
import { t } from './i18n'
import { durationText } from './taskView'

/** 줄 앞 점: 허락 기다림 = 사용자 차례 주황 점, 도는 중 = 파랑 진행, 끝남 = 청록 해결, 멈춤 = 회색 고리, 실패만 빨강 */
export type JobDot = 'turn' | 'in-progress' | 'solved' | 'stopped' | 'error'
const DOT: Record<ChatJob['state'], JobDot> = { waiting: 'turn', running: 'in-progress', done: 'solved', stopped: 'stopped', failed: 'error' }
export const jobDot = (j: Pick<ChatJob, 'state'>): JobDot => DOT[j.state]

export const JOB_STATE_NAME: Record<ChatJob['state'], string> = { waiting: t('허락 기다림', 'Waiting for permission'), running: t('도는 중', 'Running'), done: t('끝남', 'Done'), failed: t('실패', 'Failed'), stopped: t('멈춤', 'Stopped') }
export const JOB_KIND_NAME: Record<ChatJob['kind'], string> = { agent: t('하위 에이전트', 'Sub-agent'), shell: t('명령', 'Command'), monitor: t('모니터', 'Monitor'), other: t('작업', 'Task') }

const RANK: Record<ChatJob['state'], number> = { waiting: 0, running: 1, done: 2, failed: 2, stopped: 2 }
const ms = (s?: string) => (s ? Date.parse(s) || 0 : 0)

/** 순서: 허락 기다림 → 도는 중(먼저 시작한 것이 위) → 끝난 것(최근에 끝난 것이 위) */
export function jobOrder(jobs: readonly ChatJob[]): ChatJob[] {
  return [...jobs].sort((a, b) => RANK[a.state] - RANK[b.state] || (RANK[a.state] < 2 ? ms(a.started) - ms(b.started) : ms(b.ended ?? b.started) - ms(a.ended ?? a.started)))
}

/** 걸린 시간: 도는 일은 지금까지, 끝난 일은 끝날 때까지. 1분 안은 초로, 1초도 안 걸려 끝난 일은 비움 */
export function jobElapsed(j: Pick<ChatJob, 'started' | 'ended'>, now = Date.now()): string {
  const d = Math.max(0, (j.ended ? ms(j.ended) : now) - ms(j.started))
  if (j.ended && d < 1000) return ''
  return d < 60_000 ? t(`${Math.floor(d / 1000)}초`, `${Math.floor(d / 1000)} s`) : durationText(d)
}

/** 아직 끝나지 않은 일 (허락 기다림 · 도는 중) */
export const jobActive = (j: Pick<ChatJob, 'state'>) => j.state === 'waiting' || j.state === 'running'
