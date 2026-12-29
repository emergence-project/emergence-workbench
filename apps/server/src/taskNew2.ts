// 형식 2 작업을 새로 만들기 (명세 106 C3, 108 C5). 저장소가 스위치(research.yaml의 task-format: 2)를 켰을 때 tasks.ts의 createTask가 부른다
import type { PLAN_BY, Task } from '@rw/core/contract/tasks'
import { writeAtomic } from './fsutil.js'
import { t as tl } from './i18n.js'
import { draftFormat2, nextClaimId } from './taskReport2.js'
import { readTask, taskPath } from './tasks.js'
import type { Workbench } from './workbench.js'

type PlanBy = (typeof PLAN_BY)[number]
/** 새 대화를 열 때 넘기는 것 (taskStart.ts) */
export interface OpenedTask { id: string; title: string; plan: string; planBy: PlanBy; references: readonly string[] }
/** open = 이 작업을 맡을 대화를 열어 그 id를 돌려준다, quote = 전환한 기록의 원문과 1절에 적을 인용 (명세 108) */
export interface CreateWith { open?: ((t: OpenedTask) => string) | undefined; quote?: { text: string; source: string } | undefined; claim?: FirstClaim | undefined; /** 사용자가 작업 카드에서 1절을 보고 만들었다: 완료 조건이 없어도 계획 확인을 다시 기다리지 않는다 (12/26) */ agreed?: boolean }
/** 만들 때부터 확인할 주장 하나 (C-01, 명세 123의 블록 맡기기). more = 새 대화에 더할 안내(영어) */
export interface FirstClaim { statement: string; block: string; more: string; /** 함께 확인할 블록 (C-02부터, 라이브러리에 올리기) */ rest?: { statement: string; block: string }[] }
interface Fields { title: string; task: string; agent: string; topic: string | undefined; references: string[]; slug: string | undefined; end: string | undefined; avoid: string | undefined }

/**
 * 적은 글은 1절에 들어간다. 사용자가 완료 조건까지 적었으면 plan-by: user이고, 비웠으면 none이라 에이전트가 제안하고, 사용자가 확인하기 전까지 고쳐 낸다 (명세 102의 25).
 * 기록에서 전환하면서 원문을 고치지 않았으면 인용만 적는다
 */
export function createTask2(wb: Workbench, f: Fields, now: Date, byAgent: boolean, { open, quote, claim, agreed }: CreateWith): Task {
  const plan = [
    ...(quote && f.task === quote.text ? [] : [`### ${tl('목표', 'Goal')}`, f.task]),
    ...(quote ? [quote.source] : []),
    ...(f.end ? [`### ${tl('완료 조건', 'Done condition')}`, f.end] : []),
    ...(f.avoid ? [`### ${tl('하지 않을 것', "Won't do")}`, f.avoid] : []),
  ].join('\n\n')
  const planBy: PlanBy = byAgent ? 'agent' : f.end || agreed ? 'user' : 'none'
  const { title, slug, agent, topic, references } = f
  const draft = (chat?: string) => draftFormat2(wb, { title, slug, agent, topic, references, planBy, ...(byAgent && !quote && { planFrom: 0 as const }), plan, chat, ...(claim && { claims: [claim, ...(claim.rest ?? [])].reduce<{ id: string; statement: string; block: string; evidence: [] }[]>((all, { statement, block }) => [...all, { id: nextClaimId(all), statement, block, evidence: [] }], []) }) }, now)
  // 글을 먼저 다 검사하고 대화를 연다: 대화를 열지 못하면 작업 파일도 남지 않는다
  const first = draft()
  const d = open ? draft(open({ id: first.id, title, plan, planBy, references })) : first
  writeAtomic(taskPath(wb, d.id), d.content)
  return readTask(wb, d.id)
}
