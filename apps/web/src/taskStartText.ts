import { planHasEnd } from '@rw/core'
import type { TaskV2 } from '@rw/core/contract/tasks'
import type { TaskNext } from './api'
import { t } from './i18n'

/**
 * 「새 대화에 맡기기」 카드의 할 말 초안: 작업의 지금 상태에서 정해진 문장으로 만든다(에이전트를 부르지 않는다).
 * 결과가 있으면 이어서, 완료 조건이 없으면 먼저 제안, 아니면 1절대로 시작
 */
export function sayDraft(v2: Pick<TaskV2, 'claims' | 'sections'>, plan: string): string {
  const ids = (xs: { id: string }[]) => xs.map((c) => c.id).join(' · ')
  const claims = v2.claims.filter((c) => !c.replacedBy)
  const waiting = claims.filter((c) => !c.verdict), told = claims.filter((c) => c.verdict === 'send-back' && !c.sentAt)
  const first = claims.length || v2.sections?.summary.trim() ? t('지금까지의 결론과 미확인 · 남은 일을 읽고 이어서 해 줘.', 'Read the conclusions, what is not checked and the remaining work so far, then continue.')
    : planHasEnd(plan) ? t('1절의 목표와 완료 조건대로 시작해 줘. 계획에서 바꿀 것이 있으면 시작하기 전에 먼저 알려 줘.', 'Start on the goal and done condition in section 1. If the plan needs a change, tell me before you start.')
      : t('완료 조건과 계획을 먼저 제안해 줘.', 'Propose the done condition and plan first.')
  return [first,
    ...(told.length ? [t(`${ids(told)}에 남긴 의견부터 고쳐 줘.`, `Begin with my comments on ${ids(told)}.`)] : []),
    ...(waiting.length ? [t(`판정을 기다리는 ${ids(waiting)}은 그대로 둬.`, `Leave ${ids(waiting)} as is; I have not judged ${waiting.length === 1 ? 'it' : 'them'} yet.`)] : []),
  ].join('\n')
}

/** 기록 · 다음 일의 글에서 작업 제목의 처음 값: 첫 줄에서 80자까지 */
export const taskTitleOf = (text: string): string => [...(text.trim().split('\n')[0] ?? '').replace(/^[#>\s-]+/, '').trim()].slice(0, 80).join('')

/** 다음 일을 새 작업의 목표로: 주제 후보면 네 칸(가까운 연구 · 빈자리 · 기대는 주장 · 첫 걸음)을 줄로 붙여 새 대화가 잃지 않게 한다 */
export const nextGoal = (n: TaskNext): string => {
  const more = [[t('가까운 연구', 'Close work'), n.near], [t('빈자리', 'Gap'), n.gap], [t('기대는 주장', 'Rests on'), n.rests?.join(', ')], [t('첫 걸음', 'First step'), n.first]].filter(([, v]) => v)
  return [n.task, ...(more.length ? ['', ...more.map(([k, v]) => `- ${k}: ${v}`)] : [])].join('\n')
}
