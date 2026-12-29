// 맡긴 명세 (명세 137 PR 2, entrust.ts): 화면의 사용자만 고르고 시작하고 멈춘다. GitHub · 앱 문서 · 1분마다 도는 시계를 여기서 잇는다
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { specOverlaps } from '@rw/core'
import { AppDocs } from '@rw/core/contract/appDocs'
import * as C from '@rw/core/contract/entrust'
import { outsideApp } from '../adminApp.js'
import { appDocsReader, type AppDocsReader } from '../appDocs.js'
import type { AppWork } from '../appWorktree.js'
import { parseBody, replies } from '../contract.js'
import { statusChats, workOf } from '../devStatus.js'
import { Entrust, type EntrustIO } from '../entrust.js'
import { t } from '../i18n.js'
import { git } from '../git.js'
import { withRepoLock } from '../repoLock.js'
import { realGh, type RepoGh } from '../repoStatus.js'
import { repeat } from '../scheduler.js'
import { WorkbenchError } from '../workbench.js'
import { innerCall } from './appVersion.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

const Runs = z.array(z.object({ conclusion: z.string().nullable() }))
/** main의 마지막으로 끝난 검사. 취소된 것은 새 커밋이 밀어낸 것이라 그 앞의 것을 본다 */
export async function mainCi(gh: RepoGh, root: string): Promise<'ok' | 'fail' | 'unknown'> {
  const runs = Runs.parse(JSON.parse(await gh(root, ['run', 'list', '--branch', 'main', '--workflow', 'ci.yml', '--event', 'push', '--status', 'completed', '--limit', '10', '--json', 'conclusion'])))
  const last = runs.find((r) => r.conclusion !== 'cancelled' && r.conclusion !== 'skipped')?.conclusion
  return last === undefined ? 'unknown' : last === 'success' ? 'ok' : 'fail'
}

/**
 * 앱 저장소에 PR을 여는 관리자 앱에서만 켠다 (routes/appDocs.ts의 고치기와 같은 조건). 앱 문서의 목록은 화면이 받는 답을 그대로 쓴다:
 * 사용자가 방금 승인을 취소했거나 고쳐 저장한, 아직 합치지 않은 것까지 얹혀 있다. 열린 PR과 하는 일은 여기서 따로 읽는다
 */
export function registerAppEntrust(app: FastifyInstance, ctx: RouteContext, work: AppWork | undefined, gh: RepoGh = realGh): Entrust | undefined {
  const { opts } = ctx, root = opts.appRepo?.root
  if (!root || !work || opts.sandbox || outsideApp(opts)) return undefined
  return registerEntrust(app, ctx, {
    docs: appDocsReader({ root, admin: true, gh }), root, gh,
    list: async () => { const r = await innerCall(app, ctx, 'GET', '/api/app-docs'); if (r.statusCode !== 200) throw new Error(t('앱 문서를 읽지 못함', 'the app documents could not be read')); return AppDocs.parse(r.json()) },
    refresh: () => withRepoLock(root, () => git(root, ['fetch', 'origin', 'main'])),
  })
}

/** docs = 열린 PR과 하는 일을 읽는 길, list = 화면에 보이는 앱 문서, refresh = origin/main을 받는다 */
export function registerEntrust(app: FastifyInstance, ctx: RouteContext, o: { docs: AppDocsReader; list(): Promise<AppDocs>; root: string; gh: RepoGh; refresh(): Promise<unknown> }): Entrust {
  const read = async (strict: boolean): ReturnType<EntrustIO['docs']> => {
    const at = new Date().toISOString(), facts = o.docs.facts(), work = workOf(o.docs, facts, at, strict ? Infinity : undefined).catch(() => null), [f, list] = await Promise.all([facts, o.list()])
    if (!f) throw new Error(t('앱 문서를 읽지 못함', 'the app documents could not be read'))
    if (strict && (f.list.prs.error || !f.list.prs.at || list.prs.error || !list.prs.at)) throw new Error(f.list.prs.error ?? list.prs.error ?? t('열린 PR을 읽지 못함', 'the open pull requests could not be read'))
    const doing = await work
    if (strict && !doing) throw new Error(t('하는 일을 읽지 못함', 'the work in progress could not be read'))
    const seen = { prs: f.prs, work: doing, chats: statusChats(ctx.agentChats?.list() ?? []), at, specs: list.docs.flatMap((d) => (d.spec ? [{ spec: d.spec }] : [])) }
    return { docs: list.docs, checks: list.checks, writes: list.writes, overlaps: (spec) => specOverlaps(spec, seen) }
  }
  const runner = new Entrust({
    file: path.join(ctx.opts.configDir, 'entrusted-specs.json'), chats: () => ctx.agentChats?.entrust,
    fresh: async () => { await o.refresh(); return read(true) }, docs: () => read(false), mainCi: () => mainCi(o.gh, o.root),
    goal: async (p, run, live) => { if (!ctx.goalCheck) throw new Error(t('목표의 조건을 확인할 수 없는 앱입니다', 'This app cannot check the conditions of a goal')); return ctx.goalCheck(p, run, live) },
  })
  const user = (req: FastifyRequest) => { if (!fromScreen(req)) throw new WorkbenchError(403, t('명세를 맡기고 멈추는 것은 사용자가 화면에서만 합니다', 'Only you can entrust specs and stop them, on the screen')) }
  app.get('/api/entrust', replies(C.EntrustState), async (): Promise<C.EntrustState> => runner.state())
  app.get('/api/entrust/unread', replies(C.EntrustUnread), async (): Promise<C.EntrustUnread> => ({ at: runner.unread ?? null, wait: runner.waiting ?? null }))
  app.put('/api/entrust', replies(C.EntrustState), async (req): Promise<C.EntrustState> => { user(req); return runner.set(parseBody(C.EntrustListBody, req.body).list) })
  app.post('/api/entrust/act', replies(C.EntrustState), async (req): Promise<C.EntrustState> => {
    user(req)
    const { act, until } = parseBody(C.EntrustActBody, req.body)
    return act === 'start' ? runner.start(until) : act === 'stop' ? runner.stop() : runner.readReport()
  })
  repeat(app, { name: '맡긴 명세', first: 30_000, every: 60_000, run: () => runner.tick(), onError: (e) => console.warn(`맡긴 명세: ${e instanceof Error ? e.message : String(e)}`) })
  return runner
}
