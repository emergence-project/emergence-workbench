// 에이전트 제안의 API (12/2, 계약 @rw/core/contract/proposals). 플러그인이 꺼져 있으면 등록부가 404로 막는다
//  GET  /api/proposals/reports            보고 목록 · 검수 일정 (화면)
//  POST /api/proposals/reports            보고 하나 (MCP feedback_report)
//  GET  /api/proposals/queue?chat=…       검수할 것 (MCP feedback_reports, 검수 대화만)
//  POST /api/proposals/screen             판정 (MCP feedback_screen, 검수 대화만)
//  POST /api/proposals/reports/:id/answer 받기 · 거절 · 되살리기 · 의견 (화면)
//  POST /api/proposals/accept-ask         받기 카드 열기 (MCP feedback_accept, 검수 대화만)
//  POST /api/agent-chats/:id/accept-card  받기 카드의 답 (화면)
//  POST /api/proposals/screen-now         지금 검수 (화면)
// 검수 대화는 하루 한 번 22:00 또는 검수 전 보고 8건이면 앱이 연다 (screen.ts screenDue, 10분마다 본다). 여러 컴퓨터 가운데 하나만 연다 (round.ts)
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { FastifyInstance } from 'fastify'
import { feedbackBucket, pluginInstalled } from '@rw/core'
import { levelOf, PROPOSALS_MANIFEST, SCREEN_AT, unscreened } from '@rw/core/plugins/proposals'
import * as C from '@rw/core/contract/proposals'
import { AcceptAnswerBody, AcceptAskBody, AcceptAsked, type AcceptRow } from '@rw/core/contract/acceptCard'
import { APP_RID, CENTRAL_RID, ChatOne } from '@rw/core/contract/agentChats'
import { appHistory } from '../../appHistory.js'
import { parseBody, replies } from '../../contract.js'
import { listAllFeedback } from '../../feedback.js'
import { t } from '../../i18n.js'
import { machineName } from '../../backup.js'
import { oneComputer } from '../../oneComputer.js'
import { repeat } from '../../scheduler.js'
import { remoteServer } from '../../serverRelay.js'
import { WorkbenchError } from '../../workbench.js'
import type { RouteContext } from '../../routes/context.js'
import { SCREEN_CLAIM, screenRound, withOthers } from './round.js'
import { acceptedUpstream, addReport, answerReport, listReports, listScreenings, screenReports } from './store.js'
import { queueText, screenDue, screenPrompt, userWrote, type ScreenRun } from './screen.js'

const pad = (n: number) => String(n).padStart(2, '0')
const exec = promisify(execFile)
/** 열린 PR 목록을 다시 묻는 간격 (검수 한 번에 여러 번 읽어도 gh를 한 번만) */
const PRS_MS = 5 * 60_000
/** 받기 전에 GitHub의 새 답을 기다리는 한도, 그리고 방금 받았으면 다시 받지 않는 시간 (여러 건을 이어 받을 때) */
const PULL_WAIT_MS = 10_000
const PULL_FRESH_MS = 60_000
/** 도는 대화의 상태 (agentChatsBase.ts LIVE와 같다: 그 파일을 가져오면 mcp.ts와 서로 부르게 된다) */
const LIVE = new Set(['running', 'waiting', 'queued'])

export function registerProposals(app: FastifyInstance, ctx: RouteContext): void {
  const dir = (): string => {
    const d = ctx.opts.feedbackDir
    if (!d) throw new WorkbenchError(404, t('보고를 둘 피드백 폴더가 없습니다', 'There is no feedback folder to keep reports in'))
    return d
  }
  // 검수 대화들 (대화 목록의 screen 줄)
  // 앱 저장소의 열린 PR (제안 기준 ③ 겹침, 12/2): gh를 정해 둔 인자로만, 셸 없이. 읽지 못하면 null
  let prsCache: { at: number; prs: { number: number; title: string }[] | null } | undefined
  const openPrs = async (): Promise<{ number: number; title: string }[] | null> => {
    const root = ctx.opts.appRepo?.root
    if (!root) return null
    if (prsCache && Date.now() - prsCache.at < PRS_MS) return prsCache.prs
    let prs: { number: number; title: string }[] | null = null
    try {
      const r = await exec('gh', ['pr', 'list', '--state', 'open', '--limit', '50', '--json', 'number,title'], { cwd: root, timeout: 20_000, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
      const v: unknown = JSON.parse(r.stdout)
      prs = Array.isArray(v) ? v.filter((x): x is { number: number; title: string } => !!x && typeof x.number === 'number' && typeof x.title === 'string').map((x) => ({ number: x.number, title: x.title.slice(0, 160) })) : null
    } catch { prs = null }
    prsCache = { at: Date.now(), prs }
    return prs
  }
  const runs = (): ScreenRun[] => (ctx.agentChats?.list(APP_RID) ?? []).filter((c) => c.screen).map((c) => ({ id: c.id, state: c.state, created: c.created, live: LIVE.has(c.state), byUser: !!ctx.agentChats?.screenedByUser(c.id) }))
  // 판정은 지금 도는 검수 대화만 (끝난 검수 대화의 id로는 쓰지 못한다, 12/2 검토)
  const isScreener = (chat: string) => runs().some((r) => r.id === chat && r.live)
  const saved = () => { ctx.feedbackWritten?.(); ctx.broadcast({ type: 'feedback', research: null }) }

  const view = (): C.Reports => {
    const d = ctx.opts.feedbackDir
    const reports = d ? listReports(d) : []
    // 두 번 받은 보고: 뒤의 피드백은 처음 항목에 붙어 목록에 없을 수 있다 (feedbackSameReport.ts). 「피드백 열기」가 목록에 있는 항목을 열게 한다
    const twice = reports.filter((r) => (r.answers ?? []).filter((a) => a.key).length > 1)
    if (d && twice.length) {
      const keys = new Set(listAllFeedback(d).map((e) => e.key))
      for (const r of twice) if (r.key && !keys.has(r.key)) r.key = r.answers?.find((a) => a.key && keys.has(a.key))?.key ?? r.key
    }
    const running = runs().find((r) => r.live)?.id
    return { on: !!d, reports, waiting: unscreened(reports).length, next: SCREEN_AT, ...(running && { running }) }
  }

  // 저절로 여는 검수는 한 컴퓨터만. 개인 저장소가 없으면 이 컴퓨터만 쓰는 것으로 본다 (routes/appDocs.ts와 같다)
  const { feedbackDir, feedbackSync } = ctx.opts
  const claims = feedbackDir && ctx.opts.feedbackPublish && feedbackSync ? oneComputer({ dir: feedbackDir, machine: machineName(), pull: feedbackSync }) : undefined

  /** 검수를 열 조건 (다른 컴퓨터가 한 검수도 횟수와 쉬는 시간에 센다) */
  const dueNow = (d: string, reports: C.Report[], manual: boolean, now = new Date()) =>
    screenDue({ reports, runs: withOthers(runs(), listScreenings(d)), now, perDay: ctx.registry.agents.screens, manual, elsewhere: !!remoteServer(ctx.opts) })

  /** 검수 대화를 연다 (조건이 맞으면). 연 대화 id, 아니면 까닭 */
  const open = (manual: boolean, now = new Date()): C.ScreenStarted => {
    const d = ctx.opts.feedbackDir
    const chats = ctx.agentChats
    if (!d || !chats || !ctx.opts.appRepo) return { reason: t('이 컴퓨터에는 피드백 폴더나 앱 저장소가 없어 검수 대화를 열 수 없습니다', 'No feedback folder or app repository on this computer, so no screening conversation') }
    const reports = listReports(d)
    const due = dueNow(d, reports, manual, now)
    if (!due.open) {
      const why: Record<string, string> = {
        running: t('검수 대화가 이미 도는 중입니다', 'A screening conversation is already running'),
        empty: t('검수할 보고가 없습니다', 'No reports to screen'),
      }
      return { reason: why[due.why] ?? due.why }
    }
    const n = reports.filter((r) => r.state === '대기').length
    const c = chats.create({ rid: APP_RID, text: screenPrompt(n), title: t(`피드백 검수 ${pad(now.getMonth() + 1)}/${pad(now.getDate())}`, `Feedback screening ${pad(now.getMonth() + 1)}/${pad(now.getDate())}`) }, { screen: true, ...(manual && { screenBy: 'user' }) })
    return { chat: c.id }
  }

  app.get('/api/proposals/reports', replies(C.Reports), async (): Promise<C.Reports> => view())

  /**
   * 보고한 대화의 모델 (12/2 피드백 「피드백 제출」: 어느 모델이 쓴 보고인지 에이전트가 적지 않아도 남게). 앱 안 대화는 그 대화 설정의 모델,
   * 중앙은 지금 도는 중앙 대화의 모델. 앱 밖 입구는 모른다(없음)
   */
  const modelOf = (chat: string): string | undefined => {
    const chats = ctx.agentChats
    if (!chats) return undefined
    if (chat === C.CENTRAL_REPORTER) {
      const all = chats.list(CENTRAL_RID)
      return (all.find((c) => LIVE.has(c.state)) ?? [...all].sort((a, b) => b.updated.localeCompare(a.updated))[0])?.model
    }
    try { return chats.get(chat).model } catch { return undefined }
  }

  app.post('/api/proposals/reports', replies(C.ReportSaved), async (req): Promise<C.ReportSaved> => {
    const b = parseBody(C.ReportBody, req.body)
    const r = addReport(dir(), b, new Date(), ctx.appWorkDir?.(b.chat), modelOf(b.chat))
    if (!r.same) { saved(); appHistory()?.report(`${b.what}\n${b.evidence}`, r.id) } // 보고에 적은 앱 이력의 오류 번호를 이 보고와 잇는다
    return { ...r, left: C.NO_LIMIT }
  })

  app.get<{ Querystring: { chat?: string } }>('/api/proposals/queue', replies(C.ScreenQueue), async (req): Promise<C.ScreenQueue> => {
    const chat = String(req.query.chat ?? '')
    if (!isScreener(chat)) throw new WorkbenchError(403, t('검수 대화만 읽습니다', 'Only the screening conversation reads this'))
    const d = dir()
    const now = Date.now()
    const feedback = listAllFeedback(d).map((e) => ({ key: e.key, text: e.text.replace(/\s+/g, ' ').slice(0, 140), done: feedbackBucket(e, now) === '완료' }))
    return { text: queueText({ reports: listReports(d), feedback, prs: await openPrs(), chat }) }
  })

  app.post('/api/proposals/screen', replies(C.ScreenSaved), async (req): Promise<C.ScreenSaved> => {
    const b = parseBody(C.ScreenBody, req.body)
    if (!isScreener(b.chat)) throw new WorkbenchError(403, t('판정은 앱이 연 검수 대화만 합니다', 'Only the screening conversation the app opened can judge'))
    const d = dir()
    // 다시 판정은 사용자가 이 검수 대화에 판정 뒤로 글을 쓴 뒤에만 (12/2 피드백 「검수 대화」). 중앙이 전한 말(relayed)은 사용자의 글이 아니다.판정 시각은 이 컴퓨터의 시각(오프셋 없음)이라 Date.parse가 그대로 읽는다
    const told = (at: string): boolean => {
      try { return userWrote(ctx.agentChats?.get(b.chat).items ?? [], Date.parse(at)) } catch { return false }
    }
    // 반영이 끝난 피드백에는 합치지 않는다 (같은 12/2 피드백: 닫힌 항목에 합쳐 사용자에게 다시 오지 않았다)
    const now = Date.now()
    const closed = new Set(listAllFeedback(d).filter((e) => feedbackBucket(e, now) === '완료').map((e) => e.key))
    const r = screenReports(d, b.chat, b.items, new Date(), { told, closed: (key) => closed.has(key), byUser: !!ctx.agentChats?.screenedByUser(b.chat) })
    saved()
    return r
  })

  /**
   * 받기 전에 다른 컴퓨터가 이미 받았는지 본다 (12/27 피드백: 뒤처진 사본에서 끝난 보고 13건을 다시 받아 새 피드백이 생겼다).
   * GitHub의 새 답을 받아 보니 이미 받은 보고면 그 보고를 돌려준다. 사본에 합치지 못했는데 GitHub에는 「받음」이 있으면 까닭을 알리고 멈춘다.
   * GitHub에 닿지 못하면 이 컴퓨터의 파일만 보고 받는다 (연결이 없어도 받을 수 있게)
   */
  let pulledAt = 0
  type Pulled = { ok: boolean; error?: string }
  /** GitHub의 새 답을 받아 온다. 방금 받았거나 받아 올 곳이 없으면 undefined */
  const pullAnswers = async (): Promise<Pulled | undefined> => {
    const pull = ctx.opts.feedbackSync
    if (!pull || Date.now() - pulledAt < PULL_FRESH_MS) return undefined
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<Pulled>((resolve) => { timer = setTimeout(() => resolve({ ok: false }), PULL_WAIT_MS) })
    const r = await Promise.race([pull().catch((e: Error) => ({ ok: false, error: e.message })), late]).finally(() => clearTimeout(timer))
    if (r.ok) pulledAt = Date.now()
    return r
  }
  const acceptedElsewhere = async (d: string, id: string, r: Pulled | undefined): Promise<C.Report | undefined> => {
    if (!r) return undefined
    if (r.ok) {
      const now = listReports(d).find((x) => x.id === id)
      if (now?.state !== '받음') return undefined
      ctx.broadcast({ type: 'feedback', research: null })
      return now
    }
    const up = await acceptedUpstream(d, id)
    if (!up || listReports(d).find((x) => x.id === id)?.state === '받음') return undefined
    const why = r.error ? ` (${r.error})` : ''
    throw new WorkbenchError(409, t(`다른 컴퓨터에서 이미 받은 보고입니다${up.key ? `: ${up.key}` : ''}. 이 컴퓨터가 개인 저장소의 새 기록을 합치지 못해 아직 열린 것으로 보입니다${why}`, `Another computer already accepted this report${up.key ? `: ${up.key}` : ''}. It still looks open because this computer could not merge the new records of the personal repository${why}`))
  }

  app.post<{ Params: { id: string } }>('/api/proposals/reports/:id/answer', replies(C.ReportAnswered), async (req): Promise<C.ReportAnswered> => {
    // 에이전트는 사용자의 답을 적지 못한다 (MCP 입구는 x-rw-agent를 붙인다)
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('받기 · 거절 · 되살리기는 사용자가 화면에서 합니다', 'Accepting, rejecting and restoring are done by the user on the screen'))
    const b = parseBody(C.ReportAnswerBody, req.body)
    if (b.answer === '받음') {
      const done = await acceptedElsewhere(dir(), req.params.id, await pullAnswers())
      if (done) return { report: done }
    }
    const report = answerReport(dir(), req.params.id, b, new Date(), ctx.feedbackVersion?.())
    saved()
    if (b.answer === '받음') ctx.feedbackSaved?.()
    return { report }
  })

  /** 받을 수 있는 보고: 올림 · 대기(보류도). 거른 것은 사용자가 복원하거나 다시 판정한 뒤에 */
  const canAccept = (r: C.Report) => r.state === '올림' || r.state === '대기'

  /** 받기 카드를 연다 (feedback_accept, 12/27, agentAcceptCard.ts). 보고는 그대로다. 줄의 글은 보고에서 읽는다 */
  app.post('/api/proposals/accept-ask', replies(AcceptAsked), async (req): Promise<AcceptAsked> => {
    const b = parseBody(AcceptAskBody, req.body)
    if (!ctx.agentChats || !isScreener(b.chat)) throw new WorkbenchError(403, t('받기 카드는 앱이 연 검수 대화만 엽니다', 'Only the screening conversation the app opened can open an accept card'))
    const all = listReports(dir()), problems: string[] = [], rows: AcceptRow[] = []
    for (const id of new Set(b.ids)) {
      const r = all.find((x) => x.id === id)
      if (!r) problems.push(t(`${id}: 그런 보고가 없습니다`, `${id}: no such report`))
      else if (!canAccept(r)) problems.push(t(`${id}: ${r.state} 상태라 받을 수 없습니다`, `${id}: it is ${r.state}, so it cannot be accepted${r.state === '거름' && !r.rejected ? '. If the user wants it, judge it again with feedback_screen first, or the user restores it on the Feedback screen' : ''}`))
      else { const { type, importance } = levelOf(r); rows.push({ id, what: r.what, type, kind: r.kind, importance }) }
    }
    if (problems.length) throw new WorkbenchError(400, problems.join('\n'))
    return ctx.agentChats.acceptAsk(b.chat, rows)
  })

  /** 사용자가 받기 카드에 답한다 (대화 화면만). 고른 보고를 「승인 · 피드백으로」와 같은 길로 하나씩 받고, 못 받은 것은 까닭을 남긴다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/accept-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('받기 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers an accept card, on the card in that conversation'))
    if (!ctx.agentChats) throw new WorkbenchError(404, t('대화를 쓸 수 없습니다', 'Conversations are not available'))
    const chat = await ctx.agentChats.acceptAnswer(req.params.id, parseBody(AcceptAnswerBody, req.body), async (ids) => {
      const d = dir(), pulled = await pullAnswers()
      const done: { id: string; key: string }[] = [], failed: { id: string; why: string }[] = []
      for (const id of ids) {
        try {
          const r = await acceptedElsewhere(d, id, pulled) ?? answerReport(d, id, { answer: '받음' }, new Date(), ctx.feedbackVersion?.())
          done.push({ id, key: r.key ?? '' })
        } catch (e) { failed.push({ id, why: e instanceof Error ? e.message : String(e) }) }
      }
      if (done.length) { saved(); ctx.feedbackSaved?.() }
      return { done, failed }
    })
    return { chat }
  })

  app.post('/api/proposals/screen-now', replies(C.ScreenStarted), async (req): Promise<C.ScreenStarted> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('검수는 사용자나 앱이 엽니다', 'Screening is opened by the user or the app'))
    const r = open(true)
    // 누른 것은 맡음과 상관없이 바로 연다. 도는 동안 다른 컴퓨터가 저절로 열지 않게 맡음만 적는다
    if (r.chat) claims?.keep(SCREEN_CLAIM).catch((e: Error) => console.warn(`에이전트 제안 검수: ${e.message}`))
    return r
  })

  // 정기 검수: 10분마다 조건을 본다 (꺼져 있으면 열지 않는다)
  repeat(app, {
    name: '에이전트 제안 검수',
    first: 3 * 60_000,
    every: 10 * 60_000,
    run: async () => {
      const d = ctx.opts.feedbackDir
      // 앱 저장소가 없는 컴퓨터는 검수를 열 수 없으니 맡지도 않는다
      if (!d || !ctx.agentChats || !ctx.opts.appRepo || !pluginInstalled(PROPOSALS_MANIFEST, ctx.registry.plugins)) return
      await screenRound({ runs, due: () => dueNow(d, listReports(d), false).open, open: () => open(false), claims })
    },
    onError: (e) => console.warn(`에이전트 제안 검수: ${e instanceof Error ? e.message : String(e)}`),
  })
}
