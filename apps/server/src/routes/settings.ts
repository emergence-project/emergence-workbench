// 화면 설정과 앱 업데이트 (설정 화면)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/settings'
import * as A from '@rw/core/contract/app'
import { parseBody, replies } from '../contract.js'
import { appInfo, appStatus, updateApp, UpdateError, type AppStatus } from '../appupdate.js'
import { trackStuck } from '../appUpdateStuck.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'
import { madeNote } from '../madeNote.js'
import { appActivity } from '../appActivity.js'
import { aiKeyView, readAiKeys, removeAiKey, saveAiKey, useAi } from '../aiKey.js'
import { installCodexAcp } from '../codexAcp.js'
import { codexStatus, installCodex, loginCodex, switchCodex } from '../codexCli.js'
import { CLAUDE_UPDATE_MS, updateClaudeCode } from '../claudeUpdate.js'
import { releaseChecker } from '../releaseCheck.js'
import { t } from '../i18n.js'
import { SYNC_RECHECK_MS, syncDefaultMode, syncDelayMs } from '../syncTiming.js'
import { errorLog, repeat } from '../scheduler.js'
import { normalizeAgentSettings, sharedBody, sharedDiff, SYNC_KINDS, type RestartEvery, type SyncChoice, type SyncKind } from '@rw/core'
import { DEVICE_KEY_HEADER } from '../deviceServer.js'
import { CHAT_TOOL_HEADER, RestartHold } from '../restartHold.js'
import { restartLog, type RestartSource } from '../restartLog.js'
import type { RestartDelay } from '../appVersion.js'
import { isolationFrom, isolationHere } from '../agentIsolation.js'
import { keeperOn, pickKeeper } from '../agentKeeper.js'
import { ServerRefused, askServer, failedHow, pickFeedback, readServerSettings, remoteServer, serverName, splitFeedback, unreachable } from '../serverRelay.js'

export function registerSettings(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, opts } = ctx
  app.get('/api/settings', replies(C.SettingsView), async (): Promise<C.SettingsView> => ({ ui: registry.ui }))
  app.put('/api/settings', replies(C.SettingsView), async (req): Promise<C.SettingsView> => ({ ui: registry.setUi(parseBody(C.SettingsBody, req.body).ui) }))
  /** 앱 밖 에이전트 입구의 도구 설명에 넣는 문장 (명세 163): 앱의 값과, 앱과 다르게 고른 프로젝트들 */
  app.get('/api/settings/made-note', replies(C.MadeNoteView), async (): Promise<C.MadeNoteView> => ({
    note: madeNote(registry.ui, [{ id: '' }, ...registry.list().map((r) => { try { return { id: r.id, formats: ctx.wbOf(r.id).readResearch().outputFormats } } catch { return { id: r.id } } }).filter((p) => p.formats)]),
  }))
  // 설정 › 에이전트: 지시를 맥의 Claude가 언제 하는지 (routes/comments.ts가 읽는다)
  // 설정 › 동기화 (10/19 결정 "동기화 주기"): 기록 · 피드백 올리기, 연구 저장소 · 라이브러리 받기, 앱 업데이트 확인
  const syncBase: Record<SyncKind, number | undefined> = {
    publish: opts.recordsAutoPublishMs ?? opts.feedbackAutoPublishMs,
    pull: opts.researchAutoPullMs,
    update: opts.appAutoUpdate?.everyMs,
  }
  /** 일하는 중에 다시 켜는 간격 (명세 162). 저장하지 않았으면 처음 값 45분 */
  const restartEvery = (): RestartEvery => ctx.registry.sync.restart ?? 2700
  const syncView = (): C.SyncSettingsView => {
    const saved = ctx.registry.sync
    const pick = (k: SyncKind): SyncChoice => saved[k] ?? { mode: syncDefaultMode(ctx.registry, k), every: Math.max(1, Math.round((syncBase[k] ?? ({ publish: 30_000, pull: 600_000, update: 600_000 })[k]) / 1000)) }
    return {
      publish: pick('publish'), pull: pick('pull'), update: pick('update'), restart: restartEvery(),
      available: {
        publish: !opts.sandbox && ((opts.recordsAutoPublishMs !== undefined) || (!!opts.feedbackPublish && opts.feedbackAutoPublishMs !== undefined)),
        pull: opts.researchAutoPullMs !== undefined,
        update: !!(opts.appAutoUpdate && opts.appRepo?.steps.canRestart()),
      },
      keeper: ((no) => (no ? { on: false, no } : { on: keeperOn(registry.configDir) }))(ctx.keeperNo ? ctx.keeperNo() : 'dev'),
    }
  }
  app.get('/api/settings/sync', replies(C.SyncSettingsView), async (): Promise<C.SyncSettingsView> => syncView())
  app.put('/api/settings/sync', replies(C.SyncSettingsView), async (req): Promise<C.SyncSettingsView> => {
    const body = parseBody(C.SyncSettingsBody, req.body)
    // 바꾸는 칸은 지금 보이는 값 위에 합친다 (모드만 바꿔도 간격이 남게)
    const now = syncView()
    const patch = Object.fromEntries(SYNC_KINDS.filter((k) => body[k]).map((k) => [k, { ...now[k], ...body[k] }]))
    ctx.registry.setSync({ ...patch, ...(body.restart !== undefined && { restart: body.restart }) })
    // 업데이트 중 작업 유지(명세 162)는 pnpm app:keeper와 같은 파일에: 설정과 터미널이 늘 같은 값을 보인다
    if (typeof body.keeper === 'boolean' && !now.keeper.no) pickKeeper(registry.configDir, body.keeper)
    return syncView()
  })

  // 앱이 직접 묻는 AI의 키 (11/8): 이 컴퓨터의 설정 폴더에만 두고 화면에는 끝 네 자만
  app.get('/api/settings/ai-key', replies(C.AiKeyView), async (): Promise<C.AiKeyView> => aiKeyView(registry.configDir))
  // 키 넣기 · 지우기는 설정 › 에이전트 › 계정, 고르기는 설정 › 에이전트 (11/20)
  app.put('/api/settings/ai-key', replies(C.AiKeyView), async (req): Promise<C.AiKeyView> => {
    const body = parseBody(C.AiKeyBody, req.body)
    saveAiKey(registry.configDir, body.provider, body.key)
    appActivity()?.setting({ key: 'aiKey' })
    return aiKeyView(registry.configDir)
  })
  app.delete<{ Params: { provider: string } }>('/api/settings/ai-key/:provider', replies(C.AiKeyView), async (req): Promise<C.AiKeyView> => {
    const p = req.params.provider
    if (p !== 'claude' && p !== 'gemini') throw new WorkbenchError(400, t('지울 수 있는 키는 claude · gemini입니다', 'Only claude and gemini keys can be removed'))
    removeAiKey(registry.configDir, p)
    appActivity()?.setting({ key: 'aiKey' })
    return aiKeyView(registry.configDir)
  })
  app.put('/api/settings/ai-key/use', replies(C.AiKeyView), async (req): Promise<C.AiKeyView> => {
    const { provider } = parseBody(C.AiUseBody, req.body)
    if (provider === 'chatgpt') {
      const s = codexStatus(registry.configDir)
      if (!s.installed || !s.login) throw new WorkbenchError(409, t('설정 › 에이전트 › 계정에서 Codex에 ChatGPT로 로그인한 뒤에 고를 수 있습니다', 'Sign in to Codex with ChatGPT in Settings › Agents › Accounts first'))
    }
    if ((provider === 'claude' || provider === 'gemini') && !readAiKeys(registry.configDir).keys[provider]) throw new WorkbenchError(400, t('설정 › 에이전트 › 계정에서 이 AI의 키를 먼저 넣으세요', 'Add this AI\'s key in Settings › Agents › Accounts first'))
    useAi(registry.configDir, provider)
    appActivity()?.setting({ key: 'aiUse' })
    return aiKeyView(registry.configDir)
  })
  // ChatGPT로 답하기 (11/8): 앱이 Codex를 받아 두고 ChatGPT 계정으로 로그인한다. 둘 다 오래 걸려 시작만 하고 GET으로 본다
  app.get('/api/settings/codex', replies(C.CodexStatus), async (): Promise<C.CodexStatus> => codexStatus(registry.configDir))
  app.post('/api/settings/codex/install', replies(C.CodexStatus), async (): Promise<C.CodexStatus> => {
    // 받은 뒤 대화용 Codex 연결부도 받는다 (codexAcp.ts): 묻기와 대화가 같은 codex를 쓴다. 연결부가 안 받아져도 묻기는 된다
    const started = installCodex(registry.configDir).then(() => installCodexAcp(registry.configDir).catch(() => undefined))
    started.catch(() => { /* 오류는 상태의 error로 보인다 */ })
    return codexStatus(registry.configDir)
  })
  app.post('/api/settings/codex/login', replies(C.CodexStatus), async (): Promise<C.CodexStatus> => {
    const started = loginCodex(registry.configDir)
    started.catch(() => { /* 오류는 상태의 error로 보인다 */ })
    return codexStatus(registry.configDir)
  })
  app.post('/api/settings/codex/switch', replies(C.CodexStatus), async (): Promise<C.CodexStatus> => {
    const started = switchCodex(registry.configDir)
    started.catch(() => { /* 오류는 상태의 error로 보인다 */ })
    return codexStatus(registry.configDir)
  })
  // 피드백 자동 처리 (맡기기 · 합치기 · 한도)는 서버로 정한 컴퓨터가 있으면 그 서버의 값 하나 (11/20 「피드백 자동 처리 설정은 동기화」):
  // 서버가 아닌 맥은 서버에 읽고 쓰고, 닿지 않으면 그렇다고 보인다 (이 맥의 값으로 대신 맡지 않는다)
  const relayFetch = opts.chatPlace?.fetch
  const langOf = (h: unknown) => (typeof h === 'string' ? h : undefined)
  /**
   * 이 컴퓨터의 시작 권한이 바뀐 뒤: 이 컴퓨터에서 도는 열린 대화를 맞춘다 (좁아진 축만, agentTrustNarrow.ts). prev = 바꾸기 전 설정.
   * 돌려주는 수 = 이번 변경으로 좁아지는 열린 대화 수
   */
  const narrowOpen = (prev: typeof registry.agents): number => ctx.agentChats?.syncTrust(prev) ?? 0
  /** 이 컴퓨터가 크기로 정한 동시 실행 수 (대화가 없는 앱이면 없음) */
  const capHere = (): { chatCap?: number } => ((n) => n ? { chatCap: n } : {})(ctx.chatCap)
  const capFrom = (raw: unknown): { chatCap: number } | undefined => {
    const v = raw && typeof raw === 'object' && 'chatCap' in raw ? raw.chatCap : undefined
    return typeof v === 'number' && Number.isInteger(v) && v > 0 ? { chatCap: v } : undefined
  }
  const fromServer = async (lang?: string, counted?: { n: number }): Promise<C.AgentSettings> => {
    const local = registry.agents
    const cfg = remoteServer(opts)
    if (!cfg) return { ...local, ...capHere(), isolation: isolationHere() }
    const server = serverName(cfg)
    try {
      const { raw, got } = await readServerSettings(cfg, local, { lang }, relayFetch)
      // 대화 종류별 값은 서버의 것만 (옛 서버라 칸이 없으면 그 서버의 에이전트 값에서 옮긴 값: 이 맥 값을 서버 값처럼 보이지 않게). 격리도 대화가 도는 서버의 것
      // per · review도 이 맥 값을 바탕으로 깔지 않고 서버의 것만 (서버가 비운 자동 허용에 이 맥 값이 끼지 않게)
      const fresh = normalizeAgentSettings(raw)
      const theirs = { per: fresh.per, review: fresh.review, ...(fresh.reviewBy && { reviewBy: fresh.reviewBy }), kinds: fresh.kinds, ...(fresh.free && { free: fresh.free }), ...(fresh.start && { start: fresh.start }), ...(fresh.limits && { limits: fresh.limits }), ...(fresh.proposals && { proposals: fresh.proposals }) }
      const isolation = isolationFrom(raw) ?? isolationHere()
      // 앱이 정한 동시 실행 수도 대화가 도는 쪽의 것: 맞춘 맥은 서버의 값 (옛 서버라 없으면 이 맥 값)
      const cap = local.sync === 'on' ? capFrom(raw) ?? capHere() : capHere()
      // 서버와 맞춘 맥(12/1)은 시작 권한 · 자동 허용 · 하는 일 · 자동 검토 · 대화 종류별 값도 서버의 값을 보인다. 맞추지 않았으면 이 맥 값과 함께 서버 값(theirs)을 보낸다.
      // 맞춘 맥은 받은 서버 값을 이 맥 설정에도 그대로 적어 둔다 (12/1 재검토): 「이 맥」에서 도는 대화도 같은 값으로 시작하고, 서버에 닿지 않으면 마지막으로 맞춘 값이 남는다
      if (local.sync === 'on' && sharedDiff(local, theirs).length) {
        registry.setAgents(sharedBody(theirs))
        // 「이 맥」에서 도는 열린 대화도 맞춘 값으로 좁힌다 (넓어진 축은 그대로)
        const n = narrowOpen(local)
        if (counted) counted.n += n
      }
      return { ...registry.agents, ...pickFeedback(got), ...(local.sync === 'on' && theirs), ...cap, isolation, place: { server, theirs, here: isolationHere() } }
    } catch (e) {
      return { ...local, ...capHere(), isolation: isolationHere(), place: { server, error: unreachable(server, e), failed: failedHow(e), here: isolationHere() } }
    }
  }
  app.get('/api/settings/agents', replies(C.AgentSettings), async (req): Promise<C.AgentSettings> =>
    req.headers[DEVICE_KEY_HEADER] !== undefined ? { ...registry.agents, ...capHere(), isolation: isolationHere() } : fromServer(langOf(req.headers['x-rw-lang'])))
  app.put('/api/settings/agents', replies(C.AgentSettings), async (req): Promise<C.AgentSettings> => {
    const body = parseBody(C.AgentSettingsBody, req.body)
    // 에이전트가 자기 시작 권한을 넓히지 못하게 (12/1 검토): MCP 입구가 붙이는 x-rw-agent가 있으면 권한 칸(per · kinds)과 검토자(reviewBy)는 바꾸지 않는다
    if (req.headers['x-rw-agent'] !== undefined && (body.per !== undefined || body.kinds !== undefined || body.free !== undefined || body.start !== undefined || body.reviewBy !== undefined)) throw new WorkbenchError(403, t('시작 권한 · 에이전트 권한은 사용자가 설정 화면에서 바꿉니다. 에이전트 도구로는 바꾸지 못합니다', 'Starting and agent permissions are changed by the user in Settings. An agent tool cannot change them'))
    // 개발 기간 보고 규칙(12/12)도 사용자가 설정 › 관리자 · 개발자에서만 켜고 끈다: 에이전트가 자기가 받는 지침을 끄지 못하게
    // 터미널 읽기(12/14)도: 에이전트가 사용자가 끈 터미널 읽기를 스스로 켜지 못하게
    if (req.headers['x-rw-agent'] !== undefined && (body.terminalRead !== undefined || body.terminalOff !== undefined)) throw new WorkbenchError(403, t('터미널 출력 읽기는 사용자가 설정 › 에이전트 › 환경에서 켜고 끕니다. 에이전트 도구로는 바꾸지 못합니다', 'Reading the terminal is turned on or off by the user in Settings › Agents › Environments. An agent tool cannot change it'))
    if (req.headers['x-rw-agent'] !== undefined && body.devReport !== undefined) throw new WorkbenchError(403, t('개발 기간 보고 규칙은 사용자가 설정 › 관리자 · 개발자에서 켜고 끕니다. 에이전트 도구로는 바꾸지 못합니다', 'The development-period report rule is turned on or off by the user in Settings › Admin and developer. An agent tool cannot change it'))
    if (req.headers['x-rw-agent'] !== undefined && body.proposals !== undefined) throw new WorkbenchError(403, t('에이전트의 제안은 사용자가 프로젝트마다 켜고 끕니다. 에이전트 도구로는 바꾸지 못합니다', 'Agent proposals are turned on or off for each project by the user. An agent tool cannot change this'))
    if (req.headers['x-rw-agent'] !== undefined && body.mergeSeen !== undefined) throw new WorkbenchError(403, t('바뀐 설정의 안내는 사용자가 화면에서 닫습니다. 에이전트 도구로는 닫지 못합니다', 'The notice about changed settings is closed by the user on the screen. An agent tool cannot close it'))
    const cfg = req.headers[DEVICE_KEY_HEADER] !== undefined ? null : remoteServer(opts)
    if (cfg) {
      const lang = langOf(req.headers['x-rw-lang'])
      // 서버와 맞춤(sync)은 이 맥의 값: 같은 요청에서 켜면(「이 맥 값을 서버에」) 함께 온 per · review를 서버로 보낸다
      const { shared, rest } = splitFeedback(body, (body.sync ?? registry.agents.sync) === 'on')
      // 좁아지는 열린 대화 수: 서버에서 도는 대화는 서버가 센 수, 이 맥에서 도는 대화는 이 맥이 센 수
      const counted = { n: 0 }
      if (Object.keys(shared).length) {
        let raw: unknown
        try { raw = await askServer(cfg, '/api/settings/agents', { method: 'PUT', body: shared, lang }, relayFetch) } catch (e) { throw new WorkbenchError(e instanceof ServerRefused ? 409 : 503, unreachable(serverName(cfg), e)) } // 409 = 계약 번호가 달라 읽기만 (서버의 안내 그대로)
        const theirs = raw && typeof raw === 'object' && 'narrowed' in raw ? raw.narrowed : undefined
        if (typeof theirs === 'number' && Number.isInteger(theirs) && theirs > 0) counted.n += theirs
      }
      if (Object.keys(rest).length) { const prev = registry.agents; registry.setAgents(rest); counted.n += narrowOpen(prev) }
      const got = await fromServer(lang, counted)
      return counted.n ? { ...got, narrowed: counted.n } : got
    }
    const was = registry.agents.feedback
    const prev = registry.agents
    const saved = registry.setAgents(body)
    // 「자동 처리」를 켜면 다음 1분을 기다리지 않고 쌓인 대기를 바로 맡긴다 (11/20 22:37 제안)
    if (saved.feedback === 'instant' && was !== 'instant') ctx.feedbackSaved?.()
    // 시작 권한이 좁아졌으면 열린 대화도 따라 좁힌다 (쉬는 대화는 바로, 도는 대화는 다음 차례부터)
    const narrowed = narrowOpen(prev)
    return { ...registry.agents, ...capHere(), isolation: isolationHere(), ...(narrowed && { narrowed }) }
  })


  // 설치 파일로 깐 앱: GitHub 릴리스에 새 판이 있으면 알린다 (releaseCheck.ts, 몇 시간에 한 번)
  const newRelease = opts.bundled && !opts.sandbox ? releaseChecker(opts.bundled, opts.releaseFetch) : null
  app.get<{ Querystring: { fetch?: string } }>('/api/app/status', replies(A.AppStatusReply), async (req): Promise<A.AppStatusReply> => {
    if (!opts.appRepo) return { enabled: false, ...(opts.bundled && { bundled: opts.bundled, release: newRelease ? await newRelease(req.query.fetch === '1') : null }) }
    const status = await appStatus(opts.appRepo.root, opts.appRepo.running, { fetch: req.query.fetch === '1' })
    return { enabled: true, status: { ...status, ...stuckOf(status), started, ...(waiting && { waitingAgents: agentsWorking(), ...((until) => until && { waitingUntil: until })(hold.deadline()) }) } }
  })
  /**
   * 받을 것이 있는데 막힌 채인 때 (12/1 막힘 알림, appUpdateStuck.ts). 자동 업데이트가 도는 앱에서만 센다:
   * 서비스로 돌지 않는 앱(pnpm start · 개발 모드) · 업데이트를 수동으로 둔 앱 · 설치 파일로 깐 앱(appRepo 없음)은 스스로 받지 않으니 알릴 것이 없다
   */
  function stuckOf(s: AppStatus): { blockedSince?: string; blockedLong?: boolean } {
    const repo = opts.appRepo
    if (!repo || !repo.steps.canRestart() || syncDelayMs(registry, 'update', opts.appAutoUpdate?.everyMs) === null) return {}
    const stuck = trackStuck(registry.configDir, repo.root, s)
    return stuck ? { blockedSince: stuck.since, blockedLong: stuck.long } : {}
  }
  app.get<{ Querystring: { pr?: string } }>('/api/app/info', replies(A.AppInfoReply), async (req): Promise<A.AppInfoReply> => {
    if (!opts.appRepo) return { enabled: false, ...(opts.bundled && { bundled: opts.bundled }) }
    const pr = Number(req.query.pr)
    return { enabled: true, info: await appInfo(opts.appRepo.root, opts.appRepo.running, 20, Number.isInteger(pr) && pr > 0 ? pr : undefined) }
  })
  let updating: Promise<unknown> | null = null
  /** 이 프로세스가 켜질 때의 커밋. 화면만 바꿔 끼우면 opts.appRepo.running만 새 커밋으로 바뀐다 */
  const started = opts.appRepo?.running
  /** 화면만 바뀐 새 버전을 바꿔 끼웠으면: 서버 코드는 그대로라 돌고 있는 커밋만 옮기고, 열린 창에 알린다 */
  function swapped(r: { swapped?: boolean; status: { running: string } }): void {
    if (!r.swapped || !opts.appRepo) return
    rlog.event(`화면만 바뀐 새 버전이라 다시 켜지 않고 바꿔 끼움 (${short(opts.appRepo.running)} → ${short(r.status.running)})`)
    opts.appRepo.running = r.status.running
    ctx.broadcast({ type: 'app', research: null })
  }
  app.post('/api/app/update', replies(A.AppUpdateResult), async (): Promise<A.AppUpdateResult> => {
    const repo = opts.appRepo
    if (!repo) throw new WorkbenchError(404, t('이 모드에서는 앱을 업데이트하지 않습니다', 'The app does not update in this mode'))
    if (updating) throw new WorkbenchError(409, t('이미 업데이트 중입니다', 'Already updating'))
    // 에이전트 대화가 일하는 중이면 받고 빌드까지만 하고, 다시 시작은 그 차례들이 끝난 뒤 (11/16 "중앙 에이전트" 2단계)
    const busy = agentsWorking()
    const run = updateApp(repo.root, repo.running, repo.steps, { restart: !busy })
    updating = run
    try {
      const r = await run
      swapped(r)
      if (r.restarting) rlog.event(`다시 시작 — 사용자가 업데이트를 누름 (${short(r.status.running)} → ${short(r.status.head)})`)
      // 다시 시작할 것이 준비됐을 때만 기다린다 (빌드가 준비되지 않았는데 기다리면 끝나지 않는다)
      if (!busy || !r.status.prepared || !repo.steps.canRestart()) return r
      restartAfterAgents(true)
      return { ...r, message: t(`새 버전을 받아 두었습니다. 일하는 에이전트 대화(뒤에서 도는 계산 포함) ${busy}개가 끝나면 다시 시작합니다`, `The new version is ready. It restarts when ${busy === 1 ? 'the running agent conversation finishes' : `the ${busy} running agent conversations finish`} (including background runs)`) }
    } catch (e) {
      // 서비스 로그(pnpm service:logs)에 남겨 맥에서 이유를 찾을 수 있게 한다
      console.error(`app update failed: ${(e as Error).message}`)
      if (e instanceof UpdateError) throw new WorkbenchError(409, e.message)
      throw e
    } finally { updating = null }
  })

  /*
   * 자동 업데이트 (10/9 사용자 결정 "쉴 때 · 버튼"): 몇 분마다 새 커밋을 받아 빌드까지 해 두고,
   * 다시 시작은 쉴 때만 한다. 쉬는지는 화면이 판단해 /api/app/restart를 부르고(입력 없이 5분, 저장할 것 없음),
   * 열린 화면이 없으면 서버가 스스로 판단한다(쓰기 요청 없이 5분). 둘 다 처리 중인 요청(컴파일·논문 받기·질문)이 있으면 미룬다.
   */
  let inflight = 0
  let lastWrite = Date.now()
  // 기기 알림(/api/devices/beat, 다른 컴퓨터가 1분마다)은 사용자의 일이 아니다: 세면 다른 기기가 켜져 있는 동안 서버가 「쉬는 중」이 되지 못해
  // 저절로 다시 시작하지 않았다 (11/29 검토). 그것만 뺀다: 기기 관리의 다른 요청(서버로 정하기 · 로그아웃)은 설정과 열쇠를 쓴다
  const counted = (url: string) => url.startsWith('/api/') && !url.startsWith('/api/app/') && !url.startsWith('/api/events') && url.split('?')[0] !== '/api/devices/beat'
  app.addHook('onRequest', async (req) => {
    if (!counted(req.url)) return
    // 대화의 앱 도구가 부른 것은 그 대화로 센다 (agentChatsView.ts restartHolds): 여기서도 세면 긴 도구 하나가 다시 켜기를 한도 없이 막는다
    if (req.headers[CHAT_TOOL_HEADER] === undefined && !req.url.startsWith('/api/agent-mcp/')) { inflight++; (req as { rwCounted?: boolean }).rwCounted = true }
    if (req.method !== 'GET') lastWrite = Date.now()
  })
  app.addHook('onResponse', async (req) => {
    if ((req as { rwCounted?: boolean }).rwCounted) inflight = Math.max(0, inflight - 1)
  })
  app.addHook('onRequestAbort', async (req) => {
    if ((req as { rwCounted?: boolean }).rwCounted) { (req as { rwCounted?: boolean }).rwCounted = false; inflight = Math.max(0, inflight - 1) }
  })

  /** 마지막으로 다시 시작하려 했을 때 처리 중인 요청 때문에 미뤘나 */
  let workHeld = false
  /** 미리 빌드한 새 버전으로 다시 시작한다. 할 수 없으면 이유 */
  async function restartIfReady(source: RestartSource | 'user', force = false): Promise<{ restarting: boolean; reason?: string }> {
    const repo = opts.appRepo
    if (!repo) return { restarting: false, reason: t('이 모드에서는 앱을 업데이트하지 않습니다', 'The app does not update in this mode') }
    // 미룬 까닭은 서비스 로그에 남긴다 (restartLog.ts). 새 버전이 없는 것(notReady)은 미룸이 아니라 적지 않는다
    const defer = (reason: string) => { if (source !== 'user') rlog.deferred(source, reason); return { restarting: false, reason } }
    if (updating) return defer(t('업데이트 중입니다', 'Updating'))
    workHeld = inflight > 0 && !force
    if (workHeld) return defer(t('처리 중인 일이 있습니다', 'Work is in progress'))
    const busy = force ? 0 : agentsWorking()
    if (busy) return defer(t(`일하는 에이전트 대화(뒤에서 도는 계산 포함) ${busy}개가 끝나면 다시 시작합니다`, `Restarts when ${busy === 1 ? 'the running agent conversation finishes' : `the ${busy} running agent conversations finish`} (including background runs)`))
    const terminals = source === 'user' ? 0 : ctx.terminalsBusy?.() ?? 0
    if (terminals) return defer(terminalWhy(terminals))
    const status = await appStatus(repo.root, repo.running)
    if (!status.prepared) return { restarting: false, reason: notReady(status) }
    const restarting = repo.steps.restart()
    if (restarting) restartingNow(`${{ auto: '자동 업데이트가 쉬는 때', screen: '화면이 청함', user: '사용자가 누름' }[source]} (${short(status.running)} → ${short(status.head)})`)
    else rlog.event('다시 시작하지 못함 (서비스로 돌지 않음)')
    return { restarting }
  }
  const short = (sha: string) => sha.slice(0, 8)
  const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5)
  /** 미리 빌드한 새 버전이 없을 때의 이유. 받았는데 화면 빌드가 아직이면 「새 버전 없음」이 아니다 (11/20 피드백 23:23: 대기 중 표시와 모순처럼 읽혔다) */
  function notReady(s: AppStatus): string {
    if (s.behind > 0) return t('새 버전을 아직 받지 않았습니다', 'The new version has not been pulled yet')
    if (s.head !== s.running || s.unfinished) return t('새 버전을 받았지만 화면 빌드가 아직 준비되지 않았습니다', 'The new version is pulled but its build is not ready yet')
    return t('다시 시작할 새 버전이 없습니다', 'No new version to restart into')
  }
  /**
   * 다시 시작이 기다리는 에이전트 대화 수 (11/28 "다시 켠 뒤 허락 카드", 11/29 결정 12 "20분까지 기다린 뒤 다시 시작"):
   * - 차례가 도는 대화는 기다리되 기다리기 시작한 때부터 20분까지만 (restartHold.ts. 그 뒤엔 다시 켜고 같은 세션으로 이어 간다, agentChats.ts resumeRestarted).
   *   그때 시험 · PR 올리기 같은 명령이 도는 중이면 그 명령이 끝날 때까지 10분까지 더 기다린다
   * - 뒤에서 명령(수치 계산 등)이 도는 대화는 한도 없이 기다린다 (다시 켜면 그 계산이 에이전트와 함께 끝나 결과를 잃는다)
   * - 허락 · 계획 카드를 기다리는 대화는 세지 않는다 (다시 켜도 카드가 남는다. 11/20 "미루자"를 바꿈)
   * 기다리는 동안 앱이 저절로 여는 새 차례는 시작하지 않고 줄을 선다 (routes/agentChats.ts의 holding): 도는 차례가 줄어야 기다림이 끝난다.
   * 중앙과 사용자가 입력란에서 보낸 말은 줄 서지 않는다 (12/1, agentChatsBase.ts holdsBack): 그 차례도 세지만 상한이 있어 다시 시작이 끝없이 밀리지 않는다
   */
  const hold = (ctx.restartHold ??= new RestartHold())
  const rlog = restartLog()
  /**
   * 일하는 대화가 있을 때 저절로 다시 켜기를 미루는 끝 시각 (12/2 사용자 결정 A1, restartHold.ts BUSY_RESTART_GAP_MS).
   * 간격은 사용자가 고른 값이고 볼 때마다 다시 읽어, 바꾸면 바로 듣는다 (명세 162).
   * 마지막으로 켜진 때(이 프로세스가 시작한 때)에서 간격이 지나지 않았으면 그 시각, 「쉴 때만」이면 Infinity, 지났거나 간격이 없으면 null.
   * 저절로 하는 다시 시작(서버의 자동 업데이트 · 화면의 쉴 때 다시 시작)만 이것을 본다. 사용자가 누른 업데이트 · 「지금 다시 시작」은 보지 않는다
   */
  const bootedAt = Date.now()
  function busyGapUntil(now = Date.now()): number | null {
    const base = opts.appAutoUpdate?.busyGapMs, picked = ctx.registry.sync.restart
    if (picked === 'idle') return Infinity
    const gap = base === undefined || picked === undefined ? base : picked * 1000
    return gap && now - bootedAt < gap ? bootedAt + gap : null
  }
  /**
   * 에이전트가 받는 버전 줄에 적을, 지금 다시 켜기를 미루는 까닭 (2027-01-02 피드백: 몇 시간 미뤄져도 「곧」이라고만 했다).
   * 서비스 로그의 마지막 까닭을 읽지 않고 같은 조건을 그때그때 본다: 로그의 까닭은 다음에 다시 시작하려 할 때까지 옛것일 수 있다.
   * 대화를 기다리는 중이면 줄이 그것을 따로 적으므로 비운다
   */
  ctx.restartDelays = () => {
    const repo = opts.appRepo
    if (!repo || hold.active) return []
    if (!repo.steps.canRestart()) return [{ kind: 'cannot' }]
    const delays: RestartDelay[] = []
    const until = pressed ? null : busyGapUntil()
    if (until !== null) delays.push(until === Infinity ? { kind: 'idle' } : { kind: 'gap', until })
    if (!pressed && ctx.terminalsBusy?.()) delays.push({ kind: 'terminal' })
    if (workHeld && inflight > 0) delays.push({ kind: 'work' })
    if (delays.length) return delays
    // 막는 조건이 없어도 창이 열려 있으면 창이 때를 정하고, 창도 없고 자동 업데이트도 꺼졌으면 다시 켤 것이 없다
    if (ctx.clients() > 0) return [{ kind: 'window' }]
    return syncDelayMs(ctx.registry, 'update', opts.appAutoUpdate?.everyMs) === null ? [{ kind: 'manual' }] : []
  }
  function agentsWorking(): number {
    const h = ctx.agentChats?.restartHolds() ?? { running: 0, background: 0, command: 0, tools: 0 }
    return hold.active ? hold.holds(h) : h.running + h.background + h.tools
  }
  /** 앱 터미널의 명령은 다시 켜면 함께 끝난다: 저절로 하는 다시 시작만 기다리고, 사용자가 누른 것은 기다리지 않는다 */
  const terminalWhy = (n: number) => t(`앱 터미널에서 도는 명령 ${n}개가 끝나면 다시 시작합니다`, `Restarts when ${n === 1 ? 'the command running in the app terminal finishes' : `the ${n} commands running in the app terminal finish`}`)
  const laterWhy = (until: number) => until === Infinity ? t('앱을 쓰지 않고 일하는 에이전트도 없을 때 다시 시작합니다', 'Restarts when the app is not in use and no agent is working')
    : t(`앱을 쓰는 중이거나 일하는 에이전트 대화가 있어 ${hhmm(until)} 뒤에 다시 시작합니다`, `The app is in use or agent conversations are working; restarts after ${hhmm(until)}`)
  /**
   * 에이전트가 쉬기를 기다렸다가 다시 시작한다 (11/19 사용자 결정 "앱에서 에이전트가 동작하면서 앱이 업데이트": 끊지 않고 쉬는 틈에).
   * 기다리는 동안 창은 「업데이트 대기 중 (일하는 대화 n개 … 늦어도 hh:mm)」을 보이고 「지금 다시 시작」으로 앞당길 수 있다.
   * 차례가 끝나자마자 이어지는 일(중앙 대화를 깨우기 등)이 있어 두 번 잇달아(약 20초) 쉬어야 다시 시작한다. 중앙 대화도 같은 규칙이다.
   * 상한(20분)이 지나면 도는 차례와 처리 중인 요청을 더 기다리지 않는다: 「지금 다시 시작」과 같은 길이다.
   *
   * 지킬 것 (11/29 검토: 기다림이 끝나지 않아 모든 새 차례가 영영 줄을 섰다): 기다림은 다시 시작할 새 버전이 준비돼 있을 때만 시작하고,
   * 10초마다 준비됐는지 다시 본다. 준비가 풀리면(새 커밋이 더 옴 · 받기가 막힘 · 빌드 실패 · 새 버전이 없어짐 · 확인하지 못함) 기다림을 끝내고 줄을 푼다.
   * 다시 준비되면 그때 새로 시작한다. 줄 세우기는 그와 따로 상한까지만 한다 (restartHold.ts queues): 어떤 경우에도 새 차례가 20분 넘게 묶이지 않는다
   */
  let waiting: NodeJS.Timeout | null = null
  /** 사용자가 「업데이트」를 눌러 시작한 기다림: 고른 간격을 보지 않는다. 준비가 잠깐 풀려 멈춘 동안에도 남아, 다시 준비되면 저절로 이어진다 */
  let pressed = false
  function restartAfterAgents(byUser = false, everyMs = 10_000): void {
    if (byUser && opts.appRepo?.steps.canRestart()) pressed = true
    // 스스로 다시 시작할 수 없는 앱(서비스로 돌지 않음: pnpm start · 개발 모드)은 기다리지 않는다: 기다려도 다시 시작하지 못하고 새 차례만 줄을 선다 (11/30, #800 검토)
    if (waiting || !opts.appRepo?.steps.canRestart()) return
    const repo = opts.appRepo
    hold.begin()
    const until = hold.deadline()
    rlog.event(`일하는 에이전트 대화 ${agentsWorking()}개가 끝나기를 기다림${until ? ` (늦어도 ${hhmm(Date.parse(until))})` : ''}`)
    let quiet = 0
    waiting = setInterval(async () => {
      const s = await appStatus(repo.root, repo.running).catch(() => null)
      if (!waiting) return
      // 새 커밋이 더 와서 풀렸으면 다시 준비됐을 때 같은 20분을 이어 센다 (restartHold.ts pause)
      if (!s?.prepared) { rlog.event('새 버전 준비가 풀려 기다림을 멈춤'); stopWaiting(true); ctx.broadcast({ type: 'app', research: null }); return }
      // 기다리는 동안 사용자가 간격을 늘리거나 「쉴 때만」으로 바꿨다: 기다림을 끝낸다
      if (!pressed && busyGapUntil() !== null) { rlog.event('고른 간격이 바뀌어 기다림을 멈춤'); stopWaiting(); ctx.broadcast({ type: 'app', research: null }); return }
      const late = hold.due()
      const busy = agentsWorking()
      quiet = busy || updating || (!late && inflight > 0) ? 0 : quiet + 1
      // 상한이 지나 뒤에서 도는 계산만 기다리는 동안에는 새 차례를 줄 세우지 않는다: 그동안 줄 섰던 차례를 시작한다
      if (late && busy > 0 && !hold.queues()) ctx.agentChats?.drain()
      if (late ? busy > 0 || !!updating : quiet < 2) return
      const terminals = pressed ? 0 : ctx.terminalsBusy?.() ?? 0
      if (terminals) { rlog.deferred('auto', terminalWhy(terminals)); stopWaiting(); ctx.broadcast({ type: 'app', research: null }); return }
      if (repo.steps.restart()) restartingNow(`${late ? '기다림 상한이 지남' : '일하던 대화가 끝남'} (${short(s.running)} → ${short(s.head)})`)
      else { rlog.event('다시 시작하지 못함 (서비스로 돌지 않음)'); stopWaiting(); ctx.broadcast({ type: 'app', research: null }) } // 다시 시작하지 못함(서비스로 돌지 않음): 줄 세운 차례가 묶이지 않게 푼다
    }, everyMs)
    waiting.unref()
    ctx.broadcast({ type: 'app', research: null })
  }
  /** 기다림을 끝내고(다시 시작하지 않는다) 그동안 줄 세운 차례를 시작한다. paused면 처음 시각을 기억해 둔다 (준비가 잠깐 풀린 때) */
  function stopWaiting(paused = false): void {
    if (waiting) clearInterval(waiting)
    waiting = null
    const held = hold.active
    if (paused) hold.pause(); else { hold.end(); pressed = false }
    if (held) ctx.agentChats?.drain()
  }
  /**
   * 다시 시작을 걸었다 (서비스는 1초쯤 뒤에 이 프로세스를 끝낸다). 그 사이에 줄 선 차례가 이 프로세스에서 시작하면 끊긴 채 남으므로
   * (새로 연 대화는 세션이 없어 저절로 이어 가지도 못한다) 프로세스가 끝날 때까지 줄을 쥔다. 한참 뒤에도 살아 있으면 다시 시작이 실패한 것이라 그때 푼다
   */
  let restartCheck: NodeJS.Timeout | null = null
  function restartingNow(why: string): void {
    rlog.event(`다시 시작 — ${why}`)
    rlog.clear()
    if (waiting) clearInterval(waiting)
    waiting = null
    hold.closing()
    if (restartCheck) clearTimeout(restartCheck)
    restartCheck = setTimeout(() => { restartCheck = null; rlog.event('다시 시작을 걸었지만 이 프로세스가 끝나지 않음'); stopWaiting(); ctx.broadcast({ type: 'app', research: null }) }, opts.restartGraceMs ?? 60_000)
    restartCheck.unref()
  }
  app.addHook('onClose', async () => { if (waiting) clearInterval(waiting); waiting = null; if (restartCheck) clearTimeout(restartCheck) })
  app.post('/api/app/restart', replies(A.AppRestarted), async (req): Promise<A.AppRestarted> => {
    const { force, idle } = parseBody(A.AppRestartBody, req.body)
    // 「지금 다시 시작」: 대화를 기다리지 않는다. 돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 간다 (agentChats.ts resumeRestarted)
    // 스스로 다시 시작할 수 없는 앱은 기다리지 않고 바로 해 본다 (restart가 false를 돌려 「다시 시작하지 못했습니다」)
    const canRestart = !!opts.appRepo?.steps.canRestart()
    if (!force && canRestart && (idle === false || ctx.agentChats?.workingNow() || agentsWorking())) {
      // 준비된 새 버전이 없으면 기다림을 시작하지 않는다 (시작하면 끝낼 것이 없다)
      const st = opts.appRepo ? await appStatus(opts.appRepo.root, opts.appRepo.running).catch(() => null) : null
      if (!st?.prepared) throw new WorkbenchError(409, st ? notReady(st) : t('다시 시작할 새 버전이 없습니다', 'No new version to restart into'))
      // 화면이 저절로 부름: 쓰는 중이거나 일하는 대화가 있고 켜진 지 얼마 안 됐으면 기다림을 아직 시작하지 않는다 (A1). 이미 기다리는 중이면 그대로 둔다
      const until = hold.active || pressed ? null : busyGapUntil()
      if (until !== null) {
        const why = laterWhy(until)
        rlog.deferred('screen', why)
        throw new WorkbenchError(409, why)
      }
      const terminals = pressed ? 0 : ctx.terminalsBusy?.() ?? 0
      if (terminals) { rlog.deferred('screen', terminalWhy(terminals)); throw new WorkbenchError(409, terminalWhy(terminals)) }
      if (agentsWorking()) { restartAfterAgents(); throw new WorkbenchError(409, t(`일하는 에이전트 대화(뒤에서 도는 계산 포함) ${agentsWorking()}개가 끝나면 저절로 다시 시작합니다`, `Restarts by itself when ${agentsWorking() === 1 ? 'the running agent conversation finishes' : `the ${agentsWorking()} running agent conversations finish`} (including background runs)`)) }
    }
    const r = await restartIfReady(force ? 'user' : 'screen', force || !canRestart)
    if (!r.restarting) throw new WorkbenchError(409, r.reason ?? t('다시 시작하지 못했습니다', 'Could not restart'))
    return { restarting: true }
  })

  const every = opts.appAutoUpdate?.everyMs
  const repo = opts.appRepo
  if (every && repo && repo.steps.canRestart()) {
    const idleMs = opts.appAutoUpdate!.idleMs
    // 같은 실패(예: 오프라인의 "GitHub를 확인하지 못했습니다")는 처음 한 번만 적는다
    const log = errorLog('app auto update')
    const tick = async () => {
      if (updating) return
      const run = updateApp(repo.root, repo.running, repo.steps, { restart: false })
      updating = run
      try {
        swapped(await run)
        log.ok()
      } catch (e) {
        log.fail(e)
      } finally { updating = null }
      // 열린 창이 없어도 막힌 때를 센다 (창이 상태를 물을 때도 같은 계산)
      const s = await appStatus(repo.root, repo.running).catch(() => undefined)
      if (s) stuckOf(s)
      // 다시 켤 새 버전이 없으면 미룰 것도 없다
      if (!s?.prepared) { rlog.clear(); return }
      // 열린 창이 있으면 쉬는지는 화면이 판단한다 (화면이 부른 /api/app/restart가 미룬 까닭을 따로 적는다)
      if (ctx.clients() > 0) { rlog.deferred('auto', '열린 창이 있어 화면이 쉬는 때를 기다림'); return }
      // 쉬지 않으면(쓴 지 얼마 안 됨 · 일하는 대화) 켜진 뒤 고른 간격이 지나야 한다 (A1: 합치기마다 다시 켜지 않고 묶는다, 명세 162)
      const until = !pressed && (Date.now() - lastWrite < idleMs || ctx.agentChats?.workingNow() || agentsWorking()) ? busyGapUntil() : null
      if (until !== null) { rlog.deferred('auto', until === Infinity ? '쉴 때만 다시 켜기로 골라 쉬기를 기다림' : `쓰는 중이거나 일하는 에이전트 대화가 있어 ${hhmm(until)}까지 미룸`); return }
      const terminals = pressed ? 0 : ctx.terminalsBusy?.() ?? 0
      if (terminals) { rlog.deferred('auto', terminalWhy(terminals)); return }
      // 열린 창이 없어도 다시 켜면 끊기는 대화는 끝나기를 기다린다
      if (agentsWorking()) restartAfterAgents(); else await restartIfReady('auto')
    }
    // 간격은 설정 › 동기화의 업데이트 칸 (바꾸면 1분 안에 적용, 10/19). 수동이면 확인하지 않는다.
    // 새 버전이 없으면 updateApp은 확인만 하고 받기 · 빌드 · 다시 켜기를 하지 않는다
    repeat(app, { first: syncDelayMs(ctx.registry, 'update', every) ?? SYNC_RECHECK_MS, every: () => syncDelayMs(ctx.registry, 'update', every), run: tick,
      onError: (e) => console.error(`app auto update: ${(e as Error).message}`) })
    // 대화를 돌리는 Claude Code도 최신으로 (새 모델이 목록에 보이게). 앱 업데이트를 수동으로 두었으면 이것도 저절로 하지 않는다
    const claudeLog = errorLog('claude code update')
    repeat(app, { first: 60_000, every: () => syncDelayMs(ctx.registry, 'update', every) === null ? null : CLAUDE_UPDATE_MS, onError: (e) => claudeLog.fail(e),
      run: async () => { await updateClaudeCode(); claudeLog.ok() } })
  }
}
