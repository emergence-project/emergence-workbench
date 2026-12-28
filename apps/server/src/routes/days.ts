// 홈 「한 일 달력」의 날짜별 모아 보기 (12/1, dayDigest.ts): 보이는 기간의 날마다 한 일 · 피드백 · 기록 · 메모 · 다시 볼 것. 읽기만 한다
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/days'
import { appFile } from '../agentPaths.js'
import { replies } from '../contract.js'
import { daysBetween, digestDays, feedbackItems, memoItems, mergedUpdates, recordItems, reviewItems, workItems, type FeedbackRow } from '../dayDigest.js'
import { listMemos } from '../looseMemos.js'
import { REGISTRY_FILE, readRegistry } from '../ruleRegistry.js'
import type { DayItem } from '@rw/core/contract/days'
import type { RouteContext } from './context.js'

/**
 * feedback: 피드백 전부를 읽는 것 (피드백 폴더가 없으면 없음). 피드백은 울타리를 둔 확장이라 이음매 app.ts가 넘긴다.
 * memoDir: 홈 메모 폴더 (looseMemos.ts, 피드백 폴더 안. 없으면 메모 없음)
 */
export function registerDays(app: FastifyInstance, ctx: RouteContext, feedback?: () => FeedbackRow[], memoDir?: string): void {
  const { opts } = ctx
  // 규칙 목록은 소개 › 실험과 같은 곳에서 읽는다 (routes/rules.ts)
  const rulesRoot = (opts.aboutRepo ?? opts.appRepo)?.root ?? appFile('')

  /** rids: 쉼표로 나눈 프로젝트 id (홈에 보이는 것). 없으면 등록된 모든 프로젝트 */
  app.get<{ Querystring: { from?: string; to?: string; rids?: string } }>('/api/days', replies(C.DayDigests), async (req): Promise<C.DayDigests> => {
    const days = daysBetween(String(req.query.from ?? ''), String(req.query.to ?? ''))
    if (!days.length) return { days: [] }
    const set = new Set(days)
    const want = typeof req.query.rids === 'string' ? new Set(req.query.rids.split(',').filter(Boolean)) : null

    const work = new Map<string, DayItem[]>()
    const records = new Map<string, DayItem[]>()
    for (const r of ctx.registry.list()) {
      if (!r.available || (want && !want.has(r.id))) continue
      let wb: ReturnType<typeof ctx.wbOf>
      try { wb = ctx.wbOf(r.id) } catch { continue }
      for (const d of days) {
        let entries: ReturnType<typeof wb.readJournal>
        try { entries = wb.readJournal(d) } catch { continue }
        const items = workItems(entries, r.id, r.title)
        if (items.length) work.set(d, [...(work.get(d) ?? []), ...items])
      }
      for (const [d, items] of recordItems({ rid: r.id, project: r.title, root: wb.root }, set)) records.set(d, [...(records.get(d) ?? []), ...items])
    }

    const fb = feedback ? feedbackItems(feedback(), set) : new Map<string, DayItem[]>()
    const memos = memoDir ? memoItems(listMemos(memoDir), set) : new Map<string, DayItem[]>()
    let review = new Map<string, DayItem[]>()
    // 내려받은 앱에는 규칙 목록(docs/)이 없다. 읽지 못하면 다시 볼 것만 비운다
    if (fs.existsSync(path.join(rulesRoot, REGISTRY_FILE))) try { review = reviewItems(readRegistry(rulesRoot).rules, set) } catch { /* 빈 목록 */ }
    // 업데이트 이력은 앱 저장소가 있을 때만 (설정 › 업데이트 이력과 같다)
    const updates = opts.appRepo ? await mergedUpdates(opts.appRepo.root, opts.appRepo.running, days[0]!, days.at(-1)!) : []
    return { days: digestDays(days, { work, updates, feedback: fb, records, memos, review }) }
  })
}
