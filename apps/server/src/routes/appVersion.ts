// 도는 앱의 버전 (2026-11-29 0½단계 ②): 에이전트가 「도는 앱 = 커밋(#PR), main보다 N개 뒤, 네 작업 사본 = 커밋」을 묻는 곳.
// MCP app_version과 앱 고치기 · 중앙 대화의 차례 머리 한 줄(agentVersionHead.ts), app_merge의 답이 같은 계산을 쓴다 (appVersion.ts)
import type { FastifyInstance } from 'fastify'
import * as A from '@rw/core/contract/app'
import { AppDocs } from '@rw/core/contract/appDocs'
import type { DeviceWaiting } from '@rw/core/contract/devices'
import { KEY_HEADER } from '../appKey.js'
import { appStatus } from '../appupdate.js'
import { delaysText, versionFacts, versionLine } from '../appVersion.js'
import { replies } from '../contract.js'
import type { RouteContext } from './context.js'

type Ctx = Pick<RouteContext, 'opts' | 'restartHold' | 'restartDelays'>

/** 이 서버 안의 다른 라우트를 부른다 (설치판의 창 열쇠가 있으면 붙여서) */
export const innerCall = (app: FastifyInstance, ctx: Pick<RouteContext, 'opts'>, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { ...(ctx.opts.key && { [KEY_HEADER]: ctx.opts.key }) }, ...(payload && { payload }) })
/** 화면에 보이는 앱 문서: 사용자가 방금 승인을 취소했거나 고쳐 저장한, 아직 합치지 않은 것까지 얹혀 있다. 읽지 못하면 던진다 */
export async function shownDocs(app: FastifyInstance, ctx: Pick<RouteContext, 'opts'>): Promise<AppDocs> {
  const r = await innerCall(app, ctx, 'GET', '/api/app-docs')
  if (r.statusCode !== 200) throw new Error('app docs could not be read')
  return AppDocs.parse(r.json())
}

/** 이 컴퓨터가 새 버전을 받아 두고 에이전트 대화를 기다리는 중이면 그 대화 수와 언제부터 (routes/settings.ts가 적은 것을 읽기만 한다) */
export const waitingNow = (ctx: Ctx): DeviceWaiting | undefined => ctx.restartHold?.view()

/** 도는 앱의 버전. work = 물은 대화의 작업 폴더. 앱 저장소가 없으면(설치판 · 예제) null */
export async function appVersionOf(app: FastifyInstance, ctx: Ctx, work?: string): Promise<A.AppVersion | null> {
  const repo = ctx.opts.appRepo
  if (!repo) return null
  const [facts, status] = await Promise.all([
    versionFacts(repo.root, repo.running, work),
    appStatus(repo.root, repo.running).catch(() => null),
  ])
  const waiting = waitingNow(ctx)
  const v = { ...facts, ...(status?.prepared && { prepared: true }), ...(waiting && { waiting }) }
  return { ...v, line: versionLine(v, ctx.restartDelays?.()) }
}

/**
 * app_merge의 답에 붙는 버전 줄. 막 합친 커밋은 아직 받지 않아 「준비됨」이 아니므로 줄에 미루는 까닭이 없다:
 * 받은 뒤에 미룰 까닭을 지금 것으로 덧붙인다
 */
export async function mergedVersionLine(app: FastifyInstance, ctx: Ctx): Promise<string | undefined> {
  const v = await appVersionOf(app, ctx).catch(() => null)
  if (!v) return undefined
  const why = v.prepared || v.waiting ? undefined : delaysText(ctx.restartDelays?.() ?? [])
  return why ? `${v.line} Right now a restart would be put off: ${why}.` : v.line
}

/** 이 서버가 켜진 때 (모듈을 읽은 때 = 서버 프로세스가 시작한 때) */
const STARTED = new Date().toISOString()

export function registerAppVersion(app: FastifyInstance, ctx: RouteContext): void {
  /** 서버가 켜진 때와 프로세스 번호 (MCP app_version, 12/1): 중앙이 lsof · ps를 돌리지 않게 */
  app.get('/api/app/server', replies(A.AppServer), async (): Promise<A.AppServer> => ({ started: STARTED, pid: process.pid }))

  /** chat = 묻는 앱 고치기 대화의 id (그 작업 사본의 커밋을 함께 답한다), central=1 = 중앙 대화 (앱 저장소 자신이 작업 폴더다) */
  app.get<{ Querystring: { chat?: string; central?: string } }>('/api/app/version', replies(A.AppVersionReply), async (req): Promise<A.AppVersionReply> => {
    const repo = ctx.opts.appRepo
    if (!repo) return { enabled: false, ...(ctx.opts.bundled && { bundled: ctx.opts.bundled }) }
    const work = req.query.chat ? ctx.appWorkDir?.(req.query.chat) : req.query.central === '1' ? repo.root : undefined
    const version = await appVersionOf(app, ctx, work)
    return version ? { enabled: true, version } : { enabled: false }
  })
}
