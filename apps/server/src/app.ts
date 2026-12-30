import { agentTurns, LIBRARY_RID, setCoreLang } from '@rw/core'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import websocket from '@fastify/websocket'
import Fastify, { type FastifyInstance } from 'fastify'
import { APP_RID } from '@rw/core/contract/agentChats'
import type { ErrorReply } from '@rw/core/contract/error'
import { setAppHosts, setAppPort } from './agentLoopback.js'
import { isUnreachable, unreachableMessage } from './netError.js'
import type { UpdateSteps } from './appupdate.js'
import type { AskRunner } from './ask.js'
import { asLang, currentLang, setDefaultLang, t, withLang } from './i18n.js'
import { Registry } from './registry.js'
import { writeStatusFor } from './agentStatus.js'
import { migrateJournalTodos } from './todos.js'
import { watchWorkbench, type WorkbenchEvent } from './watcher.js'
import { isPaperRecord, watchLibrary } from './libraryWatch.js'
import { Workbench, ConflictError, WorkbenchError } from './workbench.js'
import { LibraryReadIndex } from './libraryReadIndex.js'
import { migrateLibraryPaperNotes } from './papers.js'
import { conceptIndexOpener } from './conceptIndex.js'
import type { RouteContext } from './routes/context.js'
import { checkReplies, replies } from './contract.js'
import { registerApiIndex } from './routes/apiIndex.js'
import { registerResearches } from './routes/researches.js'
import { registerSettings } from './routes/settings.js'
import { registerSettingsNow } from './routes/settingsNow.js'
import { AppActivity, setAppActivity } from './appActivity.js'
import { AppHistory, noteError, setAppHistory } from './appHistory.js'
import { registerAppHistory } from './routes/appHistory.js'
import { registerAppFolders } from './routes/appFolders.js'
import { registerAppBox } from './routes/appBox.js'
import { AppPassword, PasswordRefused } from './appPassword.js'
import { registerAppPassword } from './routes/appPassword.js'
import { registerAppVersion } from './routes/appVersion.js'
import { registerCentralRepos } from './routes/centralRepos.js'
import { registerCentralTidy } from './routes/centralTidy.js'
import { registerSetup } from './routes/setup.js'
import { noteAgentCall } from './agentSeen.js'
import { registerFeedback } from './routes/feedback.js'
import { appendFeedback, feedbackKey, listAllFeedback } from './feedback.js'
import { outsideApp, pushLocked } from './adminApp.js'
import type { AppPush } from './appPush.js'
import { registerAbout } from './routes/about.js'
import { registerAgentEnvironments } from './routes/agentEnvironments.js'
import { registerEnvFolders } from './routes/envFolders.js'
import { bansOf, refusal, toolFolders } from './envFolders.js'
import { appFile } from './agentPaths.js'
import { registerAppDocs } from './routes/appDocs.js'
import { registerAppEntrust } from './routes/entrust.js'
import { setWorkPlaces } from './devStatus.js'
import { registerProtectedEdit } from './routes/protectedEdit.js'
import { registerRules } from './routes/rules.js'
import { registerNames } from './routes/names.js'
import { registerPlugins } from './routes/plugins.js'
import { registerTutorial } from './routes/tutorial.js'
import { registerPluginRoutes, setPluginStates, SERVER_PLUGINS, type ServerPlugin } from './plugins/index.js'
import { registerRecordsPublish } from './routes/recordsPublish.js'
import { registerSync } from './routes/sync.js'
import { registerLibrary } from './routes/library.js'
import { registerKnowledge } from './routes/knowledge.js'
import { registerSubjects } from './routes/subjects.js'
import { registerStudy } from './routes/study.js'
import { registerConcepts } from './routes/concepts.js'
import { registerStatements } from './routes/statements.js'
import { registerProject } from './routes/project.js'
import { registerManuscript } from './routes/manuscript.js'
import { registerMaterials } from './routes/materials.js'
import { registerFiles } from './routes/files.js'
import { registerHistory } from './routes/history.js'
import { registerOperatingDocs } from './routes/operatingDocs.js'
import { registerProjectDocs } from './routes/projectDocs.js'
import { registerNoteRestore } from './routes/noteRestore.js'
import { registerJournal } from './routes/journal.js'
import { registerComments } from './routes/comments.js'
import { registerRecordArchive } from './routes/recordArchive.js'
import { registerDevices } from './routes/devices.js'
import { registerGoogle } from './routes/google.js'
import { registerDeadlines } from './routes/deadlines.js'
import { registerDays } from './routes/days.js'
import { registerMemos } from './routes/memos.js'
import { MEMO_DIR } from './looseMemos.js'
import { registerTopics } from './routes/topics.js'
import { registerBackup } from './routes/backup.js'
import { registerStorage } from './routes/storage.js'
import { registerLatexSetup } from './routes/latexSetup.js'
import { registerTex } from './routes/tex.js'
import { setUserLatexFilesDir } from './latexFiles.js'
import { useTexBox } from './texBox.js'
import { registerNetwork } from './routes/network.js'
import { registerNoteTrash } from './routes/noteTrash.js'
import { registerWriteCopies } from './routes/writeCopies.js'
import { registerDocs } from './routes/docs.js'
import { registerAgentMoves } from './routes/agentMoves.js'
import { registerSearch } from './routes/search.js'
import { registerLearn } from './routes/learn.js'
import { registerNotes } from './routes/notes.js'
import { registerPapers } from './routes/papers.js'
import { registerFigures } from './routes/figures.js'
import { registerOutputs } from './routes/outputs.js'
import { registerTasks } from './routes/tasks.js'
import { registerChanges } from './routes/changes.js'
import { registerAgentEdits } from './routes/agentEdits.js'
import { registerClaimNotes } from './routes/claimNotes.js'
import { registerAgentFileCommits } from './routes/agentFileCommits.js'
import { registerAgentMockups } from './routes/agentMockups.js'
import { registerAgentChats } from './routes/agentChats.js'
import { registerAgentHooks } from './routes/agentHooks.js'
import { registerTerminal } from './routes/terminal.js'
import type { AgentRunner } from './agentChats.js'
import { appWorktrees, otherApps, type AppWork } from './appWorktree.js'
import { otherAppsIn } from './otherAppsConfig.js'
import { registerCommonRules } from './routes/commonRules.js'
import { registerMyGuides } from './routes/myGuides.js'
import { allowedRequest, extraHosts, fileResponseHeaders, oddPath } from './hostGuard.js'
import { phoneRequestOk, readPhoneUntilReady, samplePhone, tailscalePhone, type Phone } from './phone.js'
import { registerPhone } from './routes/phone.js'
import { registerMultiDevice } from './routes/multiDevice.js'
import { Google } from './google.js'
import { CalendarFeeds } from './calendarFeeds.js'
import type { RepoIO } from './githubRepos.js'
import { AppPageKey, AppTicket } from '@rw/core/contract/phone'
import { PAGE_PATH, registerKeyGate, TICKET_PATH, type KeyMode } from './appKey.js'
import { machineName } from './backup.js'
import { deviceKeyOk, readServerConfig } from './deviceServer.js'
import { keepAwake } from './keepAwake.js'
import { repeat } from './scheduler.js'
import { EventSockets, fromOtherServer } from './eventSockets.js'
import { registerContractGuard } from './sharedContract.js'
import { registerChatPlace, type ChatPlaceDeps } from './routes/chatPlace.js'
import { GithubAccount, githubScope, sampleGithubFetch } from './githubAccount.js'
import { memorySecretStore, secretStore } from './secretStore.js'
import { registerAccount } from './routes/account.js'
import { setUiSource } from './agentUiFiles.js'
import { libraryRecordsRoot, moveLibraryRecordsDir } from './libraryRecordsDir.js'

export interface AppOptions {
  /** 앱 설정 폴더 (기본 ~/.config/research-workspace) */
  configDir: string
  /** 내장 플러그인 목록 (기본 plugins/index.ts의 SERVER_PLUGINS. 테스트가 바꿔 끼운다) */
  plugins?: readonly ServerPlugin[]
  /** 에이전트 설정을 찾는 집 폴더 (상태 알리기 훅, 기본 os.homedir(). 테스트는 임시 폴더) */
  agentHome?: string
  /** 파일 감시를 켤지 (테스트에서는 끔) */
  watch?: boolean
  /** 개발용 예제 모드(.sandbox/)인지. 화면이 실사용과 구분해 보여 준다 */
  sandbox?: boolean
  /** 앱 피드백을 쌓을 폴더 (실사용은 개인 저장소 사본의 feedback/). 없으면 피드백 기능을 끈다 */
  feedbackDir?: string
  /** 내려받은 앱이면 묶은 커밋 · 만든 때 (build.json). 설정 › 앱 기본정보가 버전으로 보인다 */
  bundled?: { commit: string; builtAt: string; version?: string }
  /** 설치 파일로 깐 앱이 GitHub 릴리스를 볼 때 쓰는 fetch (테스트에서 바꿈) */
  releaseFetch?: typeof fetch
  /** 지금 돌고 있는 앱의 커밋 (짧은 형태). 피드백에 함께 적는다 */
  appVersion?: string
  /** 피드백 폴더를 앱에서 커밋·푸시할 수 있게 할지 (실사용만. 예제 모드의 .sandbox/는 git 제외) */
  feedbackPublish?: boolean
  /** 피드백을 남기거나 고친 뒤 이만큼(ms) 조용하면 저절로 GitHub에 올린다 (feedbackPublish일 때만). 없으면 버튼으로만 올린다 */
  feedbackAutoPublishMs?: number
  /** 관리자 앱이 아닌 앱 (개인 저장소 없이 쓰는 앱: 내려받은 앱 등). 앱 고치기 · 실험을 끈다 (12/12, outsideApp) */
  outside?: boolean
  /** 앱 저장소(origin)와 이 컴퓨터의 GitHub 계정이 거기에 올릴 수 있는지 (appPush.ts). push가 false면 앱 고치기를 끄고 설정에 까닭을 보인다 */
  appPush?: AppPush | null
  /** 지난 답으로 켠 앱이 연 뒤에 다시 묻는 것 (appPush.ts appPushAtStart). appPush를 그 자리에서 고치고, 바뀌었으면 true */
  appPushAgain?: () => Promise<boolean>
  /** 피드백 폴더가 든 개인 저장소 사본에 GitHub의 새 내용(처리 기록 등)을 받는다 (실사용만, personalRepo.ts) */
  feedbackSync?: () => Promise<{ ok: boolean; error?: string }>
  /** 켤 때 받기를 미뤘으면 true: 연 뒤에 바로 받는다 (명세 141) */
  feedbackSyncOnOpen?: boolean
  /** 개인 저장소 사본 폴더 (실사용, 개인 저장소를 정했을 때만). 설정 › 공통 규칙을 저장하면 받고 그 파일만 올린다 */
  personalDir?: string
  /** 앱 자신의 업데이트(설정 화면). 실사용만: 저장소 위치, 지금 돌고 있는 커밋, 설치·빌드·재시작 방법 */
  appRepo?: { root: string; running: string; steps: UpdateSteps }
  /** 내려받은 앱의 서버도 앱이 다시 켜질 때 에이전트를 살려 둔다 (명세 162). 맥의 서비스는 적지 않아도 그렇다. quits = 이 서버가 끝나는 것은 앱을 끝내는 것이다 */
  agentKeeper?: { quits: boolean }
  /** 소개의 업데이트 날짜 · 제목을 읽는 앱 저장소 (없으면 appRepo). 예제 모드도 지금 코드의 git 기록을 읽기만 한다 */
  aboutRepo?: { root: string; running: string }
  /**
   * 앱 자동 업데이트 (실사용 서비스만): 이만큼마다 받고 빌드해 두고, 열린 화면이 없고 쓰기 요청이 idleMs 동안 없으면 다시 시작한다.
   * busyGapMs: 에이전트 대화가 일하는 중이면 이 프로세스가 켜진 뒤 이만큼 지나기 전에는 저절로 다시 켜지 않는다 (restartHold.ts BUSY_RESTART_GAP_MS)
   */
  appAutoUpdate?: { everyMs: number; idleMs: number; busyGapMs?: number }
  /** 다시 시작을 건 뒤 이만큼 지나도 프로세스가 살아 있으면 실패로 보고 줄 세운 차례를 푼다 (기본 60초. 시험에서 줄인다) */
  restartGraceMs?: number
  /** 연구 저장소의 기록(workbench/comments/)을 쓴 뒤 이만큼(ms) 조용하면 저절로 GitHub에 올린다 (실사용만, routes/feedback.ts). 없으면 버튼으로만 올린다 */
  recordsAutoPublishMs?: number
  /** 연구 저장소 저절로 받기 (실사용만): 이만큼마다 GitHub를 확인해, 맥에만 있는 커밋이 없고 겹치는 파일이 없을 때만 빨리 감기로 받는다 (routes/sync.ts) */
  researchAutoPullMs?: number
  /** 네트워킹 사람 페이지의 새 논문을 이만큼마다 살핀다(사람마다 하루 한 번 찾음). 실사용만, 없으면 바깥에 묻지 않는다 (10/19) */
  peoplePapersMs?: number
  /** arXiv에서 논문을 받을 때 쓰는 fetch (테스트에서 바꿈) */
  fetch?: typeof fetch
  /** 에이전트 대화의 실행기 (테스트에서 바꿈). 없으면 맥의 Claude Code(Agent SDK) */
  agentRunner?: AgentRunner
  /** 앱 고치기 대화의 작업 폴더와 PR (없으면 appRepo로 만든다. 예제 모드 · 테스트는 sampleAppWork) */
  agentApp?: AppWork
  /** 앱 고치기 대화가 고칠 다른 앱 (없으면 앱 저장소 옆 폴더에서 찾는다. 테스트는 sampleAppWork) */
  agentApps?: Record<string, AppWork>
  /** PDF 질문에 답할 Claude (기본: 맥의 `claude -p`, 테스트에서 바꿈) */
  ask?: AskRunner
  /** false면 에이전트 저장을 에이전트 이름으로 커밋해 올리지 않는다 (agentCommit.ts, 테스트) */
  agentCommits?: boolean
  /** 제안을 만든 대화가 의견을 맡을 시간 (밀리초, 테스트). 없으면 CLAIM_MIN분 (agentSuggest.ts, routes/agentEdits.ts) */
  opinionClaimMs?: number
  /** 작업의 「의견 보내기」를 모으는 시간 (밀리초, 테스트). 없으면 10초 (taskOpinions.ts) */
  taskOpinionMs?: number
  /** 분류 전 기록을 나눌 작은 모델 (테스트에서는 가짜 실행기로 바꿈) */
  classify?: AskRunner
  /** 등록 창의 GitHub 저장소 목록이 쓰는 gh·로그인·GitHub API (테스트에서 바꿈) */
  repoIO?: RepoIO
  /** 구글 계정 연결 (기본: 설정 폴더의 google.yaml로 진짜 구글. 예제 모드·테스트는 가짜 구글) */
  google?: Google
  /** 한 일 달력에 겹쳐 보는 iCal 달력 주소 (기본: 설정 폴더 + OS 보안 저장소. 예제 모드·테스트는 메모리) */
  calendars?: CalendarFeeds
  /** 맥에만 있는 workbench/의 백업 (실사용만): 앱이 쓰는 백업 저장소 사본 폴더, GitHub 주소, 저절로 올리는 간격(ms) */
  /** remote가 비어 있으면 설정의 개인 저장소를 맞출 때마다 읽는다 (설치판: 로그인한 뒤에 정한다) */
  backup?: { dir: string; remote: string | null; intervalMs?: number; settings?: string }
  /** 앱 비밀번호 (기본: 설정 폴더. 테스트에서 해시를 빠르게) */
  appPassword?: AppPassword
  /** 폰에서 보기 (기본: 이 맥의 Tailscale. 예제 모드는 가짜, 테스트에서 바꿈) */
  phone?: Phone
  /** 대화를 서버로 넘길 때 쓰는 연결 (시험에서 바꾼다, routes/chatPlace.ts) */
  chatPlace?: ChatPlaceDeps
  /** 서버가 보낸 「지금 업데이트」를 받았을 때 하는 일 (시험에서 바꾼다. 기본은 routes/devices.ts: 새 버전을 받아 바로 다시 시작) */
  deviceUpdateNow?: () => Promise<void>
  /** 이 서버가 받는 포트 (시작할 때 폰에서 보기 상태를 읽는 데 쓴다) */
  port?: number
  /** 설치 파일로 깐 앱의 서버 열쇠 (appKey.ts). 있으면 열쇠를 가진 요청만 받는다 */
  key?: string
  /** 열쇠를 요구하는가, 오래 두는가 (기본: 설치판처럼 요구하고, 켤 때마다 바뀐다) */
  keyMode?: KeyMode
  /** 앱 개발 대화의 격리 켜기 (routes/appBox.ts): 운영체제 · 이 서버가 등록된 서비스인가 · 격리를 띄울 수 있나 · 앱을 다시 시작하는 일 (시험에서 바꾼다) */
  appBox?: { platform?: NodeJS.Platform; service?: () => boolean; ready?: () => { ready: boolean; why?: string }; start?: (root: string, configDir: string, chrome: boolean, failed: () => void) => void }
  /** 앱 안의 GitHub 로그인 (기본: 이 OS의 보안 저장소와 진짜 GitHub. 예제 모드는 가짜 GitHub, 테스트에서 바꿈) */
  account?: GithubAccount
}

/**
 * GET이 아니지만 라이브러리·프로젝트 자료를 바꾸지 않는 요청. 이것 뒤에 캐시를 모두 비우면 다음 라이브러리 읽기가 파일을 모두 다시 확인한다.
 * 모르는 요청은 비우는 쪽이 안전하므로, 확실히 자료를 쓰지 않는 것만 적는다.
 */
export const READ_ONLY_REQUESTS = new Set([
  'POST /api/researches/inspect',
  'POST /api/figures/open',
  'POST /api/app-docs/open',
  'POST /api/researches/:rid/materials/:name/open',
  'POST /api/researches/:rid/notes/reveal',
  'POST /api/researches/:rid/agent-status',
  'POST /api/researches/:rid/records/publish',
  'POST /api/feedback',
  'PATCH /api/feedback',
  'PUT /api/feedback/review',
  'POST /api/feedback/comment',
  'PATCH /api/feedback/review',
  'POST /api/feedback/publish',
  // 홈 메모 (12/1)는 피드백 폴더에만 쓴다
  'POST /api/memos',
  'PATCH /api/memos/:id',
  'DELETE /api/memos/:id',
  'POST /api/memos/:id/feedback',
  'POST /api/app/update',
  // 화면의 오류는 설정 폴더의 앱 이력에만 쓴다
  'POST /api/app-history/screen',
  'POST /api/app/restart',
  'POST /api/devices/:name/update',
  'POST /api/devices/remote-update',
  // 컴파일은 결과를 .build/·설정 폴더에만 쓴다(원본·캐시 stamp에 안 걸림). GitHub 주소 읽기는 아무것도 쓰지 않는다
  'POST /api/researches/:rid/manuscript/compile',
  'POST /api/library/notes/:kind/:id/compile',
  'POST /api/researches/github',
])

export function buildApp(opts: AppOptions): FastifyInstance & { registry: Registry } {
  const registry = new Registry(opts.configDir)
  const version = opts.appRepo?.running ?? opts.bundled?.commit
  setAppHistory(new AppHistory(opts.configDir, version))
  setAppActivity(new AppActivity(opts.configDir, version))
  // 설정 › 기능: 이 컴퓨터의 플러그인 설치 상태를 현황 · 검사 · 개요가 읽게 한다
  setPluginStates(registry.plugins, opts.plugins ?? SERVER_PLUGINS)
  setUserLatexFilesDir(opts.configDir)
  const own = { configDir: opts.configDir, appRoots: [appFile('')] }
  useTexBox({ configDir: opts.configDir, tools: () => toolFolders(own), refused: (dir) => refusal(dir, bansOf(own)) !== undefined })
  // maxParamLength: 개념노트 id가 라이브러리 안 경로라(명세 86) 한글 경로는 주소에서 글자마다 9자가 된다. 기본 100이면 404가 난다
  const app = Fastify({ logger: false, bodyLimit: 5 * 1024 * 1024, maxParamLength: 4000 }) as unknown as FastifyInstance & { registry: Registry }
  app.decorate('registry', registry)

  // Messages follow the screen language (x-rw-lang), else the language saved in Settings (i18n.ts)
  setDefaultLang(() => registry.ui?.language)
  setCoreLang(currentLang)
  app.addHook('onRequest', (req, _reply, done) => withLang(asLang(req.headers['x-rw-lang']), done))
  // 주소를 글자로 보는 모든 문보다 먼저: 라우터가 다르게 읽을 주소는 받지 않는다 (hostGuard.ts)
  app.addHook('onRequest', async (req, reply) => { if (oddPath(req.url)) return reply.status(400).send({ error: t('주소의 글자를 읽을 수 없습니다', 'Unreadable address') }) })
  // 설치 파일로 깐 앱: 창이 넘긴 열쇠가 없는 요청은 받지 않는다 (appKey.ts). 창은 /__open으로 한 번 들어와 쿠키를 받는다
  setAppPort(opts.port)
  if (opts.key) registerKeyGate(app, opts.key, opts.port ?? 0, (h) => deviceKeyOk(h, [opts.backup?.dir, opts.personalDir], machineName()), opts.keyMode)
  else {
    app.post(PAGE_PATH, replies(AppPageKey), async () => ({}))
    app.post(TICKET_PATH, replies(AppTicket), async () => ({}))
  }
  // 다른 컴퓨터가 보낸 고치는 요청: 계약 번호가 다르면 읽기만 (sharedContract.ts, 11/29 결정 14)
  registerContractGuard(app)

  // 에이전트 연결 확인 (계정 › 시작 준비): MCP 입구가 붙이는 머리
  app.addHook('onRequest', (req, _reply, done) => { const a = req.headers['x-rw-agent']; if (typeof a === 'string' && a) noteAgentCall(opts.configDir, a); done() })

  // 맥 밖의 웹 페이지가 보낸 요청은 받지 않는다 (hostGuard.ts)
  const hosts = extraHosts()
  // 폰에서 보기 (phone.ts): Tailscale이 전해 준 이 맥의 ts.net 이름은 이 맥의 계정에서 온 것만 받는다
  const phone = opts.phone ?? (opts.sandbox ? samplePhone() : tailscalePhone())
  let phoneSeen: { host: string | null; login: string | null } = { host: null, login: null }
  app.addHook('onRequest', async (req, reply) => {
    const login = req.headers['tailscale-user-login']
    const viaPhone = phoneRequestOk(req.headers.host, typeof login === 'string' ? login : undefined, phoneSeen)
    const seen = { host: req.headers.host, origin: req.headers.origin, site: req.headers['sec-fetch-site'] as string | undefined, mode: req.headers['sec-fetch-mode'] as string | undefined }
    if (viaPhone === true && allowedRequest(seen, phoneSeen.host ? [phoneSeen.host] : [])) return
    if (viaPhone === false || !allowedRequest(seen, hosts)) {
      return reply.status(403).send({ error: t('이 컴퓨터의 작업대 화면에서 온 요청만 받습니다', 'Only requests from the workbench screen on this computer are accepted') })
    }
  })

  // 연구 저장소에서 온 파일(SVG·HTML)을 앱 주소에서 열어도 스크립트가 돌지 않게 한다 (hostGuard.ts의 fileResponseHeaders)
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.url.startsWith('/api/')) for (const [k, v] of Object.entries(fileResponseHeaders(reply.getHeader('content-type'), reply.getHeader('content-security-policy')))) reply.header(k, v)
    return payload
  })

  // 테스트에서는 응답을 계약(@rw/core/contract)으로 검사한다 (contract.ts)
  checkReplies(app)

  // ---------- 실시간 알림 ----------
  const sockets = new EventSockets()
  let libraryReads: LibraryReadIndex | undefined
  const broadcast = (e: WorkbenchEvent) => {
    // 라이브러리 알림은 바뀐 갈래의 캐시만 비운다 (아래 watchLibraryNow). 프로젝트 알림은 그 프로젝트와 프로젝트를 읽는 목록만 (10/15)
    // 에이전트 대화 알림은 파일이 바뀐 것이 아니라 캐시를 그대로 둔다
    if (e.type === 'agent-chat' || e.type === 'agent-draft' || e.type === 'agent-hooks' || e.type === 'feedback' || e.type === 'account' || e.type === 'agent-accounts' || e.type === 'app') { /* 캐시 그대로 */ } else if (e.type !== 'library') { if (e.research) libraryReads?.invalidateProject(e.research); else libraryReads?.invalidate() }
    sockets.send(JSON.stringify(e))
  }
  const watchers = new Map<string, FSWatcher>()
  const ensureWatch = (rid: string) => {
    if (!opts.watch) return
    // 예전 일지의 끝내지 않은 할 일을 기록으로 옮긴다 (2026-10-16 할 일 원본 하나). 받기 뒤에도 다시 본다.
    // 멈춤 · 완료 프로젝트(종결한 저장소 포함)는 고치지 않는다: 다시 진행으로 바꾸면 그때 옮긴다
    try { if (registry.list().find((r) => r.id === rid)?.state === 'active') migrateJournalTodos(registry.get(rid)) } catch (e) { app.log.warn({ err: e, research: rid }, '일지 할 일 옮기기 실패') }
    if (watchers.has(rid)) return
    try {
      watchers.set(rid, watchWorkbench(rid, registry.get(rid).root, (e) => {
        broadcast(e)
        scheduleStatus(rid)
        if (e.type === 'research') watchSources(rid) // sources: 경로가 바뀌었을 수 있다
      }))
      watchSources(rid)
      scheduleStatus(rid)
    } catch { /* 없는 연구는 감시하지 않음 */ }
  }
  /** research.yaml의 sources(작업 목록·bib·검토 문서 폴더)가 바뀌어도 STATUS.md를 다시 쓴다 */
  const sourceWatchers = new Map<string, ReturnType<typeof chokidar.watch>>()
  function watchSources(rid: string) {
    void sourceWatchers.get(rid)?.close()
    sourceWatchers.delete(rid)
    try {
      const wb = registry.get(rid)
      const src = wb.readResearch().sources
      const repo = wb.repo
      const paths = [src.tasks, ...src.bib, ...src.reviews].filter((x): x is string => !!x).map((x) => path.join(repo, x))
      // 저장소 원고(research.yaml에 적은 것)와 정본 문서는 workbench/ 밖에 있어 따로 본다 (10/15): 밖에서 고치면 원고 화면이 다시 읽는다
      const docs = [...src.manuscripts.filter((m) => m.declared).map((m) => m.path), ...src.canon.map((c) => c.path)]
        .filter((x) => !x.startsWith('workbench/') && !x.startsWith('..')).map((x) => path.join(repo, x))
      if (!paths.length && !docs.length) return
      const w = chokidar.watch([...paths, ...docs], { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 } })
      // 작업 탭·개괄이 다시 읽도록 화면에도 알린다 (broadcast가 캐시도 비운다)
      w.on('all', (_ev, file) => {
        const doc = docs.find((d) => file === d || file.startsWith(d + path.sep))
        if (doc) broadcast({ type: 'note', research: rid, file: path.relative(repo, file).split(path.sep).join('/'), hash: null })
        else broadcast({ type: 'sources', research: rid })
        scheduleStatus(rid)
      })
      w.on('error', (err) => console.warn(`[watch] sources ${rid}: ${String(err)}`))
      sourceWatchers.set(rid, w)
    } catch { /* 없는 연구 */ }
  }
  app.addHook('onClose', async () => { await Promise.all([...sourceWatchers.values()].map((w) => w.close())) })
  // research.yaml에 agent-status: false를 적지 않은 프로젝트는 바뀔 때마다 workbench/STATUS.md를 다시 쓴다 (잠시 모아서)
  const statusTimers = new Map<string, ReturnType<typeof setTimeout>>()
  function scheduleStatus(rid: string) {
    clearTimeout(statusTimers.get(rid))
    statusTimers.set(rid, setTimeout(() => {
      statusTimers.delete(rid)
      writeStatusFor(registry, rid).catch(() => { /* 다음 변경 때 다시 */ })
    }, 1500))
  }
  app.addHook('onClose', async () => { for (const t of statusTimers.values()) clearTimeout(t) })
  if (opts.watch) registry.ids().forEach(ensureWatch)
  app.addHook('onClose', async () => { await Promise.all([...watchers.values()].map((w) => w.close())) })

  void app.register(websocket)
  void app.register(async (scope) => {
    scope.get('/api/events', { websocket: true }, (socket, req) => {
      // 다른 컴퓨터의 앱 서버가 붙인 연결은 알림은 받되 「열린 창」으로 세지 않는다 (eventSockets.ts)
      sockets.add(socket, fromOtherServer(req.headers))
      socket.on('close', () => sockets.delete(socket))
    })
  })

  app.setErrorHandler((err, _req, reply) => {
    // 409에는 지금 파일의 hash를 붙인다(ConflictError): 라우트마다 감싸지 않아도 화면이 다시 읽고 고를 수 있다
    if (err instanceof ConflictError) return reply.status(409).send({ error: err.message, currentHash: err.currentHash } satisfies ErrorReply)
    if (err instanceof PasswordRefused) return reply.status(err.status).send({ error: err.message, password: err.password } satisfies ErrorReply)
    if (err instanceof WorkbenchError) return reply.status(err.status).send({ error: err.message } satisfies ErrorReply)
    // 바깥 서버(arXiv 등)에 닿지 못한 것은 서버 버그가 아니다: "fetch failed" 대신 읽을 수 있는 말로
    if (isUnreachable(err)) return reply.status(502).send({ error: unreachableMessage(err) } satisfies ErrorReply)
    const e = err as { statusCode?: number; message?: string; stack?: string }
    const status = e.statusCode ?? 500
    // 500은 서버 로그에 남긴다 (logger: false라 여기 말고는 흔적이 없어, 화면에 "500"만 보이고 원인을 못 찾는다)
    if (status >= 500) {
      console.error(`[${_req.method} ${_req.url}] ${e.stack ?? e.message ?? String(err)}`)
      // 앱 이력에는 주소 대신 라우트 꼴(/api/x/:id)을 적는다: 같은 오류가 하나로 묶이고 프로젝트 이름이 들지 않는다
      noteError({ kind: 'server', title: `${status} ${_req.method} ${_req.routeOptions.url ?? '?'}: ${e.message ?? String(err)}`, text: e.stack ?? e.message ?? String(err) })
    }
    return reply.status(status).send({ error: e.message ?? t('알 수 없는 오류', 'Unknown error') } satisfies ErrorReply)
  })

  const wbOf = (rid: string): Workbench => registry.get(rid)
  const taskWbOf = (rid: string): Workbench => {
    if (rid !== LIBRARY_RID) return wbOf(rid)
    libraryRepo()
    return registry.library()!
  }
  // 자료 올리기: 파일 내용을 그대로 받는다
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  /** 등록한 연구의 저장소 경로 (workbench/의 한 단계 위) */
  const repoPath = (rid: string) => {
    if (rid === LIBRARY_RID) return libraryRepo()
    const r = registry.list().find((x) => x.id === rid)
    if (!r) throw new WorkbenchError(404, t(`등록되지 않은 프로젝트: ${rid}`, `Project not registered: ${rid}`))
    return r.path
  }
  /** 지식 라이브러리 폴더 (기록 장치에서 LIBRARY_RID의 저장소, 10/18) */
  const libraryRepo = () => {
    const lib = registry.libraryPath
    if (!lib) throw new WorkbenchError(404, t('지식 라이브러리 폴더를 정하지 않았습니다', 'No knowledge library folder is set'))
    return lib
  }
  /** 기록 파일(comments/)이 든 폴더: 연구는 그 연구의 workbench, 라이브러리는 <라이브러리>/.workbench (10/18, 12/12 명세 86 점 폴더) */
  /** 라이브러리 기록을 읽거나 쓰기 전에 옛 자리 workbench/에 남은 기록이 있으면 .workbench/로 옮긴다 (libraryRecordsDir.ts. 옛 폴더가 없으면 바로 돌아온다) */
  /** 라이브러리 기록을 읽거나 쓰기 전에 옛 논문 정리(comments/<키>/)가 있으면 기록으로 옮긴다 (11/29, paperNotesMigrate.ts. 옛 폴더가 그대로면 바로 돌아온다) */
  const recordsRoot = (rid: string) => {
    if (rid !== LIBRARY_RID) return wbOf(rid).root
    const lib = libraryRepo()
    moveLibraryRecordsDir(lib)
    migrateLibraryPaperNotes(lib)
    return libraryRecordsRoot(lib)
  }
  // 앱을 켤 때 한 번 (논문 목록 · 라이브러리 기록을 열기 전에도 에이전트 도구가 옮긴 것을 보게)
  moveLibraryRecordsDir(registry.libraryPath)
  migrateLibraryPaperNotes(registry.libraryPath)
  // 화면마다 자기 파일(routes/)에 API를 둔다. 새 화면은 파일을 만들고 여기에 한 줄 더한다
  // 개념노트 색인 (설정 폴더 안 SQLite): 라이브러리 경로마다 하나
  const conceptIndexes = conceptIndexOpener(registry.configDir)
  app.addHook('onClose', async () => conceptIndexes.close())
  const conceptIndex = () => {
    const index = conceptIndexes.get(registry.libraryPath)
    // 라이브러리 안에 둔 프로젝트 폴더는 노트로 읽지 않는다 (명세 86: 작업 폴더를 볼트로 열 때)
    if (index) index.skipDirs = () => registry.researchPaths()
    return index
  }
  libraryReads = new LibraryReadIndex(registry, conceptIndex)
  registry.onSave(() => libraryReads?.invalidate())
  // 공용 라이브러리를 앱 밖(에이전트·Finder)에서 바꿔도 열린 화면이 다시 읽게 한다. 설정에서 경로를 바꾸면 감시도 옮긴다
  let libraryWatcher: { lib: string; close(): Promise<void> } | undefined
  const watchLibraryNow = () => {
    const lib = registry.libraryPath
    if (!opts.watch || libraryWatcher?.lib === lib) return
    void libraryWatcher?.close()
    libraryWatcher = undefined
    if (!lib) return
    const w = watchLibrary(lib, (part, file) => {
      if (part === 'figures') libraryReads?.invalidateFigures()
      else if (part === 'papers' || (part === 'records' && isPaperRecord(file))) libraryReads?.invalidatePapers()
      else if (part === 'concepts') libraryReads?.invalidate()
      if (part === 'tasks') broadcast({ type: 'tasks', research: LIBRARY_RID, id: path.basename(file).replace(/\.(md|runs\.jsonl)$/, '') })
      else broadcast({ type: 'library', research: null, part, file })
    })
    libraryWatcher = { lib, close: () => w.close() }
  }
  watchLibraryNow()
  registry.onSave(watchLibraryNow)
  app.addHook('onClose', async () => { await libraryWatcher?.close() })
  // HTTP로 저장한 것은 watcher가 없는 예제 모드에서도 바로 보인다. 자료를 쓰지 않는 요청(검사·열기·피드백·백업)은 캐시를 비우지 않는다
  app.addHook('onResponse', async (req, reply) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || READ_ONLY_REQUESTS.has(`${req.method} ${req.routeOptions.url ?? ''}`)) return
    // 거절된 요청(400·404·409 …)은 쓰기 전에 멈춘 것이다. 5xx는 중간에 썼을 수 있어 비운다
    if (reply.statusCode >= 400 && reply.statusCode < 500) return
    libraryReads?.invalidate()
  })
  // 같은 SQLite 연결의 쓰기 트랜잭션이 나눠 돌아갈 때는 색인을 쓰는 요청만 기다린다.
  app.addHook('preHandler', async (req) => {
    if (['/api/concepts/list', '/api/concepts/subjects', '/api/concepts/resolve', '/api/concepts/search', '/api/concepts/rows', '/api/concepts/brief',
      '/api/concepts/:id/links', '/api/researches/:rid/notes/links', '/api/concepts/missing', '/api/concepts/relink', '/api/concepts/relink/undo',
      '/api/agent-edits/write', '/api/agent-edits/new-concept', '/api/researches/:rid/citations/unsummarized'].includes(req.routeOptions.url ?? '')) await conceptIndex()?.ready()
  })
  const clients = () => sockets.windows()
  // 앱 안의 GitHub 로그인 (githubAccount.ts): 저장한 계정이 있으면 켤 때 git에 건다
  const account = opts.account ?? new GithubAccount(opts.configDir, opts.sandbox ? memorySecretStore() : secretStore(opts.configDir), opts.sandbox ? sampleGithubFetch() : fetch, () => broadcast({ type: 'account', research: null }), undefined, () => githubScope(opts))
  if (!opts.account && !opts.sandbox) void account.load().catch((e: unknown) => console.warn(`GitHub 로그인을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`))
  const password = opts.appPassword ?? new AppPassword(opts.configDir)
  const ctx: RouteContext = { registry, opts, broadcast, clients, wbOf, taskWbOf, ensureWatch, watchers, repoPath, recordsRoot, conceptIndex, libraryReads, account, password }
  registerApiIndex(app, ctx) // 맨 앞: 뒤에 등록되는 경로를 모아 GET /api로 보여 준다
  registerAppPassword(app, ctx) // 다른 문(preHandler)보다 먼저: 앱 비밀번호를 확인하고 요청 몸에서 뺀다
  // 대화를 서버에서 (3단계): 대화 라우트보다 먼저 걸어, 서버로 정한 컴퓨터가 있으면 대화 요청을 그리로 넘긴다
  registerChatPlace(app, ctx, opts.chatPlace)
  registerAgentFileCommits(app, ctx) // 에이전트가 MCP로 만든 파일을 커밋해 올린다 (훅만, 경로 없음)
  registerResearches(app, ctx)
  registerDeadlines(app, ctx)
  // 홈 한 일 달력의 날짜별 모아 보기 (12/1): 피드백은 이음매인 여기서 읽어 넘긴다
  const feedbackDir = opts.feedbackDir
  registerDays(app, ctx, feedbackDir ? () => listAllFeedback(feedbackDir) : undefined, feedbackDir ? path.join(feedbackDir, MEMO_DIR) : undefined)
  // 그 아래의 어디에도 속하지 않는 메모 (12/1): 피드백 폴더 안에 두고, 「피드백 제안으로 옮기기」는 사용자가 남긴 피드백과 같은 길(POST /api/feedback)로 적는다
  registerMemos(app, ctx, feedbackDir ? {
    dir: feedbackDir,
    written: () => ctx.feedbackWritten?.(),
    toFeedback: (text) => {
      const entry = appendFeedback(feedbackDir, { kind: '제안', target: '홈 › 한 일 달력 › 달력 메모', text, version: ctx.feedbackVersion?.() })
      ctx.feedbackWritten?.()
      ctx.feedbackSaved?.()
      return `${feedbackKey(entry)}${entry.n > 1 ? ` #${entry.n}` : ''}`
    },
  } : undefined)
  registerSettings(app, ctx)
  registerSettingsNow(app, ctx)
  registerAppHistory(app, ctx)
  registerAppFolders(app, ctx)
  registerAppVersion(app, ctx)
  registerAppBox(app, ctx)
  registerEnvFolders(app, ctx)
  registerCentralRepos(app, ctx)
  registerCentralTidy(app, ctx)
  registerSetup(app, ctx)
  registerCommonRules(app, ctx)
  registerMyGuides(app, ctx)
  registerFeedback(app, ctx)
  registerAbout(app, ctx)
  registerAgentEnvironments(app, ctx)
  setWorkPlaces(() => ({ work: registry.workFolder, chats: path.join(opts.configDir, 'agent-worktrees') }))
  registerRules(app, ctx)
  registerNames(app)
  registerPlugins(app, ctx)
  registerTutorial(app, ctx)
  registerRecordsPublish(app, ctx)
  registerSync(app, ctx)
  registerLibrary(app, ctx)
  registerKnowledge(app, ctx)
  registerConcepts(app, ctx)
  registerSubjects(app, ctx)
  registerStudy(app, ctx)
  registerPluginRoutes(app, ctx, opts.plugins ?? SERVER_PLUGINS)
  registerStatements(app, ctx)
  registerProject(app, ctx)
  registerManuscript(app, ctx)
  registerMaterials(app, ctx)
  registerFiles(app, ctx)
  registerHistory(app, ctx)
  registerNoteRestore(app, ctx)
  registerOperatingDocs(app, ctx)
  registerProjectDocs(app, ctx)
  registerJournal(app, ctx)
  registerComments(app, ctx)
  registerRecordArchive(app, ctx)
  registerStorage(app, ctx)
  registerTopics(app, ctx)
  // 계정으로 맞추기(설치판)는 백업(계정 저장소와 맞추기)을 부른다
  const runBackup = registerBackup(app, ctx)
  registerAccount(app, ctx, runBackup)
  const seePhone = (st: { on: boolean; host: string | null; login: string | null }) => { setAppHosts(st.host ? [st.host] : []); phoneSeen = st.on ? { host: st.host, login: st.login } : { host: null, login: null } }
  registerPhone(app, phone, seePhone)
  const realMac = !!opts.port && !opts.sandbox && process.platform === 'darwin'
  registerMultiDevice(app, ctx, () => phoneSeen.host !== null, realMac || !!opts.sandbox)
  // serve 설정은 tailscaled가 기억하므로, 시작할 때 읽어 폰에서 오는 요청을 받을 준비를 한다 (Tailscale이 늦게 켜지면 준비될 때까지 다시 읽는다)
  const port = opts.port
  if (port) { const stop = readPhoneUntilReady(() => phone.status(port), seePhone, () => phoneSeen); app.addHook('onClose', async () => stop()) }
  // 이 맥을 서버로 정했거나 폰에서 보기를 켰으면 저절로 잠자지 않게 한다 (keepAwake.ts, 12/29). 설정에서 끌 수 있다. 실사용 맥만: 시험과 예제 모드는 포트나 실제 설정이 없다
  if (realMac) {
    const awake = keepAwake(() => ctx.registry.keepAwake && (phoneSeen.host !== null || readServerConfig([opts.backup?.dir, opts.personalDir])?.machine === machineName()))
    repeat(app, { first: 10_000, every: 60_000, run: async () => awake.check() })
    app.addHook('onClose', async () => awake.stop())
  }
  registerLatexSetup(app, ctx)
  registerTex(app, ctx)
  registerNetwork(app, ctx)
  registerNoteTrash(app, ctx)
  registerWriteCopies(app, ctx)
  registerDocs(app, ctx)
  registerAgentMoves(app, ctx)
  registerSearch(app, ctx)
  registerLearn(app, ctx)
  registerNotes(app, ctx)
  registerPapers(app, ctx)
  registerFigures(app, ctx)
  registerOutputs(app, ctx)
  registerTasks(app, ctx)
  registerChanges(app, ctx)
  registerAgentEdits(app, ctx)
  registerClaimNotes(app, ctx)
  registerAgentMockups(app, path.join(opts.configDir, 'agent-worktrees'))
  // 앱 고치기 · 피드백 맡기기는 관리자 앱(피드백을 직접 받는 앱)에서만: 바깥 앱(중계로 보내거나 개인 저장소가 없는 앱)은 앱 저장소가 있어도 끈다 (11/13, 12/12)
  // 다른 앱 (11/20): 이 컴퓨터의 설정(other-apps.yaml, 12/8)에 적은 앱도 앱 고치기 대화로 고친다 (appWorktree.ts otherApps). 켤 때 한 번 본다
  const otherWork = opts.agentApps ?? (opts.appRepo && !outsideApp(opts) && !opts.agentApp
    ? Object.fromEntries(otherApps(otherAppsIn(opts.configDir), opts.appRepo.root, { workFolder: registry.workFolder }).map((a) => [a.id, appWorktrees(a.root, path.join(opts.configDir, 'agent-worktrees'), undefined, a)]))
    : undefined)
  // 화면 요소 첨부에 소스 파일:줄을 붙일 앱 저장소 (agentUiFiles.ts, 11/30)
  setUiSource(opts.appRepo?.root)
  const madeWork = opts.agentApp ?? (opts.appRepo && !outsideApp(opts) ? appWorktrees(opts.appRepo.root, path.join(opts.configDir, 'agent-worktrees'), opts.personalDir) : undefined)
  // 켠 뒤에 올릴 권한이 없어진 것을 알았으면 새 작업 폴더를 열지 않는다: 앱 문서의 저장 · 승인도 여기서 까닭을 듣는다 (명세 141)
  const mainWork: AppWork | undefined = madeWork && { ...madeWork, prepare: async (id) => {
    if (pushLocked(opts)) throw new WorkbenchError(403, t('이 컴퓨터의 GitHub 계정에 앱 저장소에 올릴 권한이 없어 앱을 고칠 수 없습니다', 'This computer’s GitHub account cannot push to the app repository, so the app cannot be changed here'))
    return madeWork.prepare(id)
  } }
  // 앱 문서의 고치기 · 승인. 승인을 취소한 명세의 PR을 막는 합치기를 돌려준다: 아래의 대화들은 그것을 쓴다
  const appWork = registerAppDocs(app, ctx, feedbackDir ? () => listAllFeedback(feedbackDir).filter((e) => agentTurns(e).length).length : undefined, mainWork)
  registerAppEntrust(app, ctx, mainWork)
  registerProtectedEdit(app, opts.configDir, appWork)
  registerAgentChats(app, ctx, opts.agentRunner, appWork, otherWork)
  registerAgentHooks(app, ctx)
  registerTerminal(app, ctx)
  registerGoogle(app, ctx, opts.google ?? new Google(opts.configDir), opts.calendars ?? new CalendarFeeds(opts.configDir, opts.sandbox ? memorySecretStore() : secretStore(opts.configDir)))
  registerDevices(app, ctx, { phone, seePhone, runBackup, ...(opts.deviceUpdateNow && { updateNow: opts.deviceUpdateNow }) })

  // 올릴 권한을 뒤에서 다시 묻는다. 바뀌었으면 관리자 칸과 앱 고치기 자리를 화면이 다시 읽게 한다 (명세 141)
  const again = opts.appPushAgain
  if (again) app.addHook('onListen', () => {
    void again().then((changed) => {
      if (!changed) return
      broadcast({ type: 'research', research: APP_RID })
      broadcast({ type: 'agent-chat', research: APP_RID, id: '' })
      broadcast({ type: 'plugins', research: null })
    }, (e: unknown) => app.log.warn({ err: e }, '올릴 권한을 다시 묻지 못함'))
  })

  return app
}
