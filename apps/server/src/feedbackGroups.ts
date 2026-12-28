/**
 * 피드백 맡기기의 첫 지시 (agentFeedbackTick.ts의 handOff).
 * 피드백 하나에 대화 하나 (12/2 사용자 결정): 11/19에 들인 묶어 맡기기(같은 화면의 수정끼리, 질문 · 제안끼리 한 대화에)는 없앴다.
 * 처리 기록 파일(status.yaml)이 정본이고 대화는 그 항목의 작업 기록이다. 옛 묶음 대화(bundle)는 그대로 읽는다(keysOf).
 */
import fs from 'node:fs'
import path from 'node:path'
import { agentTurnReasons } from '@rw/core'
import type { ImageIn } from '@rw/core/contract/agentChats'
import { feedbackPrompt, pictureImage } from './agentPrompts.js'
import type { FeedbackListItem } from './feedback.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 대화가 맡은 피드백 키 (옛 묶음 대화(11/19 ~ 12/2)면 모두, 아니면 하나) */
export function keysOf(c: { feedback?: string; bundle?: string[] }): string[] {
  return c.bundle?.length ? c.bundle : c.feedback ? [c.feedback] : []
}

/** 사용자가 이 항목들의 지금 처리를 모두 승인했나 */
export const approvedAll = (es: readonly (FeedbackListItem | undefined)[]): boolean =>
  es.length > 0 && es.every((e) => !!e?.review && e.review.verdict === '승인' && (!e.status?.handled_at || e.review.at > e.status.handled_at))

/** 처리들이 이 PR(pr) 말고 다른 PR만 결과로 적었으면(그 뒤에 연 PR 등) 그 PR: 그 승인은 이 PR의 승인이 아니다. 여러 항목 가운데 하나라도 이 PR을 적었으면 없음 (12/27 독립 검토) */
export function otherResultOf(es: readonly (FeedbackListItem | undefined)[], pr: number | undefined): string | undefined {
  const results = es.map((e) => e?.status?.commit)
  return results.includes(`#${pr}`) ? undefined : results.find(Boolean)
}

/** 새로 읽은 항목들(all)에서 이 대화의 PR이 지금 승인되어 있나: 맡은 항목을 모두 승인했고 그 결과가 다른 PR이 아니다 */
export function approvedFor(all: readonly FeedbackListItem[], c: { feedback?: string; bundle?: string[]; pr?: { number: number } }): boolean {
  const es = keysOf(c).map((k) => all.find((e) => e.key === k))
  return approvedAll(es) && !otherResultOf(es, c.pr?.number)
}

/**
 * 맡길 피드백 하나의 첫 지시 · 제목 · 그림.
 * busy = 그 키를 맡아 일하는 대화의 이름 (있으면 거절). 에이전트 차례가 아닌 항목 · 모르는 키도 거절
 */
export function handOffPlan(all: FeedbackListItem[], dir: string, key: string, busy: (key: string) => string | undefined, talks = false): { text: string; title: string; images: ImageIn[] } {
  const who = busy(key)
  if (who) throw new WorkbenchError(409, t(`이 피드백을 맡은 대화(「${who}」)가 일하는 중입니다`, `A conversation ("${who}") is already working on this feedback`))
  const e = all.find((x) => x.key === key)
  if (!e) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
  const reasons = agentTurnReasons(e, undefined, talks)
  if (!reasons.length) throw new WorkbenchError(400, t('에이전트 차례가 아닌 피드백입니다', 'This feedback is not the agent\'s turn'))
  const file = e.picture ? path.join(dir, e.picture) : undefined
  const picture = file && fs.existsSync(file) ? file : undefined
  const title = `${t('피드백', 'Feedback')} · ${(e.status?.clean ?? e.text).replace(/\s+/g, ' ').trim()}`
  return { text: feedbackPrompt(e, reasons, picture), title: title.slice(0, 60), images: (picture && pictureImage(picture)) || [] }
}
