// 도는 앱의 버전 (2026-11-29 0½단계 ②): 에이전트가 「도는 앱 = 커밋(#PR), main보다 N개 뒤, 네 작업 사본 = 커밋」을 묻는 곳.
// MCP app_version과 앱 고치기 · 중앙 대화의 차례 머리 한 줄(agentVersionHead.ts), app_merge의 답이 같은 계산을 쓴다 (appVersion.ts)
import type { FastifyInstance } from 'fastify'
import * as A from '@rw/core/contract/app'
import type { DeviceWaiting } from '@rw/core/contract/devices'
import { KEY_HEADER } from '../appKey.js'
import { appStatus } from '../appupdate.js'
import { versionFacts, versionLine } from '../appVersion.js'
import { replies } from '../contract.js'
import { RestartHold } from '../restartHold.js'
import type { RouteContext } from './context.js'

type Ctx = Pick<RouteContext, 'opts' | 'restartHold'>

/** 이 서버 안의 다른 라우트를 부른다 (설치판의 창 열쇠가 있으면 붙여서) */
export const innerCall = (app: FastifyInstance, ctx: Pick<RouteContext, 'opts'>, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { ...(ctx.opts.key && { [KEY_HEADER]: ctx.opts.key }) }, ...(payload && { payload }) })

/**
 * 이 컴퓨터가 새 버전을 받아 두고 에이전트 대화를 기다리는 중이면 그 대화 수와 언제부터.
 * 기다림은 routes/settings.ts가 쥐고 있어 그 답(GET /api/app/status의 waitingAgents)을 보고 적는다: 「언제부터」는 처음 본 때다
 */
export async function waitingNow(app: FastifyInstance, ctx: Ctx): Promise<DeviceWaiting | undefined> {
  if (!ctx.opts.appRepo) return undefined
  const hold = (ctx.restartHold ??= new RestartHold())
  try {
    const r = A.AppStatusReply.safeParse((await innerCall(app, ctx, 'GET', '/api/app/status')).json())
    hold.observe(r.success && r.data.enabled ? r.data.status.waitingAgents : undefined)
  } catch { hold.end() }
  return hold.view()
}

/** 도는 앱의 버전. work = 물은 대화의 작업 폴더. 앱 저장소가 없으면(설치판 · 예제) null */
export async function appVersionOf(app: FastifyInstance, ctx: Ctx, work?: string): Promise<A.AppVersion | null> {
  const repo = ctx.opts.appRepo
  if (!repo) return null
  const [facts, status, waiting] = await Promise.all([
    versionFacts(repo.root, repo.running, work),
    appStatus(repo.root, repo.running).catch(() => null),
    waitingNow(app, ctx),
  ])
  const v = { ...facts, ...(status?.prepared && { prepared: true }), ...(waiting && { waiting }) }
  return { ...v, line: versionLine(v) }
}

export function registerAppVersion(app: FastifyInstance, ctx: RouteContext): void {
  /** chat = 묻는 앱 고치기 대화의 id (그 작업 사본의 커밋을 함께 답한다), central=1 = 중앙 대화 (앱 저장소 자신이 작업 폴더다) */
  app.get<{ Querystring: { chat?: string; central?: string } }>('/api/app/version', replies(A.AppVersionReply), async (req): Promise<A.AppVersionReply> => {
    const repo = ctx.opts.appRepo
    if (!repo) return { enabled: false, ...(ctx.opts.bundled && { bundled: ctx.opts.bundled }) }
    const work = req.query.chat ? ctx.appWorkDir?.(req.query.chat) : req.query.central === '1' ? repo.root : undefined
    const version = await appVersionOf(app, ctx, work)
    return version ? { enabled: true, version } : { enabled: false }
  })
}
