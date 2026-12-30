/**
 * 앱 자체에 관한 API의 계약: API 안내(GET /api, routes/apiIndex.ts)와 앱 업데이트(routes/settings.ts · appupdate.ts, 화면 AppUpdate.tsx · AppInfo.tsx).
 */
import { z } from 'zod'

// ---------- GET /api (routes/apiIndex.ts) ----------
export const ApiRoute = z.object({ method: z.string(), url: z.string() }).strict()
export const ApiStart = ApiRoute.extend({ does: z.string() }).strict()
/** 처음 보는 에이전트를 위한 안내. 경로 전부(routes)는 ?all=1일 때만, 아니면 more에 받는 법 */
export const ApiIndex = z.object({
  about: z.string(),
  writes: z.string(),
  start: z.array(ApiStart),
  routes: z.array(ApiRoute).optional(),
  more: z.string().optional(),
}).strict()

// ---------- 앱 업데이트 (routes/settings.ts) ----------
/** 이번 업데이트로 처리 기록이 새로 생기거나 바뀐 피드백 */
export const ResolvedFeedback = z.object({ key: z.string(), state: z.string(), text: z.string(), note: z.string().optional() }).strict()

export const AppStatus = z.object({
  /** 지금 돌고 있는 코드의 커밋 */
  running: z.string(),
  /** 저장소의 현재 커밋 (받았지만 아직 다시 시작하지 않았으면 running과 다르다) */
  head: z.string(),
  branch: z.string().nullable(),
  upstream: z.string().nullable(),
  /** GitHub에만 있는 커밋 수 */
  behind: z.number(),
  /** 업데이트를 막는 이유. 없으면 null */
  blocked: z.string().nullable(),
  /** 막는 것이 파일이면: 이 컴퓨터에서 고친 파일(edited) 또는 이 컴퓨터에만 있는 커밋이 바꾼 파일(commits). files는 처음 10개, total은 모두 */
  blockedBy: z.object({ kind: z.enum(['edited', 'commits']), files: z.array(z.string()), total: z.number() }).strict().optional(),
  /** 자동 업데이트가 받을 것이 있는데 막힌 것을 처음 본 때 (서버 appUpdateStuck.ts). 풀리거나 받을 것이 없으면 없다 */
  blockedSince: z.string().optional(),
  /** 그때부터 알릴 만큼(3시간) 지났는가: 참이면 알림 종의 답할 것이 된다 */
  blockedLong: z.boolean().optional(),
  fetchError: z.string().optional(),
  /** 최근 GitHub 커밋 제목 (behind만큼, 최대 10개) */
  incoming: z.array(z.string()),
  resolved: z.array(ResolvedFeedback),
  /** 받은 커밋(head)을 미리 빌드해 두어 다시 시작만 하면 되는지 */
  prepared: z.boolean(),
  /** 도는 커밋이 최신이지만 그 커밋의 설치나 빌드가 끝났다는 기록이 없다: 업데이트가 둘을 다시 한다 (서버 appupdate.ts readyOf) */
  unfinished: z.boolean().optional(),
  /** 이 서버 프로세스가 켜질 때의 커밋. 화면만 바꿔 끼운 업데이트는 running만 바꾸고 이것은 그대로 둔다 */
  started: z.string().optional(),
  /** 다시 시작이 일하는 에이전트 대화를 기다리는 중이면 그 대화 수 (모두 쉬면 저절로 다시 시작) */
  waitingAgents: z.number().optional(),
  /** 그 기다림의 상한이 되는 때 (11/29: 기다리기 시작하고 20분). 지나면 도는 차례를 더 기다리지 않고 다시 시작한다 */
  waitingUntil: z.string().optional(),
}).strict()

/** GET /app/status. 앱 저장소가 없는 모드(예제·개발)면 enabled: false */
/** 내려받은 앱(scripts/bundle-app.mjs의 build.json): 묶은 커밋과 만든 때. 스스로 업데이트하지 않는다 */
export const BundledBuild = z.object({ commit: z.string(), builtAt: z.string(), version: z.string().optional() }).strict()
/** 설치 파일로 깐 앱이 받을 새 판 (GitHub 릴리스, 서버 releaseCheck.ts). download는 이 OS의 설치 파일 */
export const NewRelease = z.object({ version: z.string(), url: z.string(), download: z.string().nullable() }).strict()
export const AppStatusReply = z.union([
  z.object({ enabled: z.literal(false), bundled: BundledBuild.optional(), release: NewRelease.nullable().optional() }).strict(),
  z.object({ enabled: z.literal(true), status: AppStatus }).strict(),
])

export const AppHistoryItem = z.object({
  commit: z.string(),
  time: z.string(),
  title: z.string(),
  pr: z.number().optional(),
  /** 그 업데이트의 커밋 메시지 "소개: 그대로 — 이유"의 이유 */
  aboutSame: z.string().optional(),
}).strict()

export const AppInfo = z.object({
  /** 지금 도는 버전: 업데이트 번호(그 PR 번호, 12/1 「버전은 낱개 업데이트로」), 커밋과 그 날짜. PR 없이 올린 커밋이면 pr 없음 */
  version: z.object({ pr: z.number().optional(), commit: z.string(), date: z.string() }).strict(),
  /** 앱 코드가 있는 폴더 */
  root: z.string(),
  branch: z.string().nullable(),
  /** 받는 곳 (GitHub 주소) */
  remote: z.string().nullable(),
  /** 업데이트 이력: 지금 버전까지 합쳐진 최근 변경, 최근 것부터 */
  history: z.array(AppHistoryItem),
}).strict()

/** GET /app/info (?pr=번호면 그 PR까지 이력을 늘린다) */
export const AppInfoReply = z.union([
  z.object({ enabled: z.literal(false), bundled: BundledBuild.optional() }).strict(),
  z.object({ enabled: z.literal(true), info: AppInfo }).strict(),
])

// ---------- 앱 폴더와 작업 폴더 (routes/appFolders.ts · workFolder.ts, 12/1 이슈 #880) ----------
/** 적어 둔 작업 폴더를 쓸 수 없는 까닭: 없어짐 · git 저장소가 아님 · 앱 폴더이거나 그 안 */
export const WorkFolderWhy = z.enum(['missing', 'not-repo', 'in-app'])
/**
 * GET /app/folders: 앱 폴더(서버가 도는 clone)와 이 컴퓨터의 작업 폴더(개발용 checkout, config.yaml workFolder).
 * 앱 저장소 없이 도는 설치판은 app · work · start가 모두 null이고 고칠 수 없다. 예제 모드는 지어낸 앱 폴더를 보인다
 */
export const AppFolders = z.object({
  app: z.string().nullable(),
  /** 적어 둔 작업 폴더. ok가 아니면 까닭(reason)과 함께 앱 폴더로 물러선다 */
  work: z.object({ path: z.string(), ok: z.boolean(), why: WorkFolderWhy.optional(), reason: z.string().optional() }).strict().nullable(),
  /** 중앙 대화 · 앱 터미널이 시작하는 폴더 */
  start: z.string().nullable(),
  /** 작업 폴더를 여기서 고칠 수 있나 */
  editable: z.boolean(),
}).strict()
/** PUT /app/folders/work: 작업 폴더의 절대 경로(~로 시작해도 됨). 빈 글이면 지운다 */
export const WorkFolderBody = z.object({ path: z.string().max(1024) }).strict()

/** POST /app/update: 받고 빌드한 결과. 다시 시작까지 했으면 restarting */
/** swapped: 화면만 바뀐 새 버전이라 서버를 다시 켜지 않고 화면을 바꿔 끼웠다 (열린 창은 새로 고치면 된다) */
export const AppUpdateResult = z.object({ status: AppStatus, restarting: z.boolean(), message: z.string(), swapped: z.boolean().optional() }).strict()
/** POST /app/restart의 몸: force면 일하는 에이전트 대화를 기다리지 않는다 (돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 간다) */
/** idle: false = 화면을 쓰는 중에 묻는다: 설정 › 동기화의 간격이 지났을 때만 다시 켠다 (명세 162). 없으면 쉬는 때다 */
export const AppRestartBody = z.object({ force: z.boolean().optional(), idle: z.boolean().optional() }).strict()
/** POST /app/restart: 미리 빌드한 새 버전으로 다시 시작한다. 할 수 없으면 409 */
export const AppRestarted = z.object({ restarting: z.literal(true) }).strict()

// ---------- 도는 앱의 버전 (routes/appVersion.ts, 11/29 0½단계) ----------
/** 커밋 하나: 짧은 해시와, 커밋 제목 끝의 업데이트 번호(#PR) */
export const AppCommit = z.object({ commit: z.string(), pr: z.number().int().optional() }).strict()
/**
 * 에이전트에게 알리는 버전 (GET /app/version, MCP app_version, 앱 고치기 · 중앙 대화의 차례 머리 한 줄).
 * 앱 고치기 대화는 작업 사본(main 기준 새 코드)을 읽는데 도는 앱은 옛 버전일 수 있어 둘을 헷갈리지 않게 한다
 */
export const AppVersion = z.object({
  /** 지금 도는 앱의 커밋 (화면 · 서버 API가 이 버전이다) */
  running: AppCommit,
  /** 이 컴퓨터가 마지막으로 받은 main (앱 폴더가 다른 브랜치에 있으면 그 브랜치가 받는 곳) */
  main: AppCommit.optional(),
  /** 그 받는 곳의 이름 (origin/main) */
  upstream: z.string().optional(),
  /** 도는 앱이 그 main보다 몇 개 뒤인가 */
  behind: z.number().int().optional(),
  /** 새 버전을 받아 빌드까지 해 두었고 다시 시작만 남았나 */
  prepared: z.boolean().optional(),
  /** 다시 시작이 에이전트 대화를 기다리는 중이면 그 대화 수와 언제부터 */
  waiting: z.object({ chats: z.number().int(), since: z.string() }).strict().optional(),
  /** 물은 대화의 작업 사본: 커밋 · 브랜치와 main보다 몇 개 뒤 · 앞 */
  work: z.object({ commit: z.string(), branch: z.string().optional(), behind: z.number().int().optional(), ahead: z.number().int().optional() }).strict().optional(),
  /** 차례 머리에 붙는 한 줄 (영어: 에이전트가 읽는다) */
  line: z.string(),
}).strict()
/**
 * GET /app/server: 이 서버가 켜진 때와 프로세스 번호 (MCP app_version의 둘째 줄, 12/1). 중앙이 lsof · ps로 서버를 찾던 것을 대신한다.
 * 버전 답(AppVersionReply)에 넣지 않고 따로 둔다: 옛 입구가 모르는 칸으로 버전 답을 통째로 못 읽지 않게
 */
export const AppServer = z.object({ started: z.string(), pid: z.number().int() }).strict()
export type AppServer = z.infer<typeof AppServer>
/** 앱 저장소 없이 깐 설치판 · 예제 모드는 enabled: false (도는 앱이 곧 묶인 판이다) */
export const AppVersionReply = z.union([
  z.object({ enabled: z.literal(false), bundled: BundledBuild.optional() }).strict(),
  z.object({ enabled: z.literal(true), version: AppVersion }).strict(),
])

export type AppCommit = z.infer<typeof AppCommit>
export type AppVersion = z.infer<typeof AppVersion>
export type AppVersionReply = z.infer<typeof AppVersionReply>
export type ApiIndex = z.infer<typeof ApiIndex>
export type ResolvedFeedback = z.infer<typeof ResolvedFeedback>
export type AppStatus = z.infer<typeof AppStatus>
export type AppStatusReply = z.infer<typeof AppStatusReply>
export type BundledBuild = z.infer<typeof BundledBuild>
export type NewRelease = z.infer<typeof NewRelease>
export type AppHistoryItem = z.infer<typeof AppHistoryItem>
export type AppInfo = z.infer<typeof AppInfo>
export type AppInfoReply = z.infer<typeof AppInfoReply>
export type WorkFolderWhy = z.infer<typeof WorkFolderWhy>
export type AppFolders = z.infer<typeof AppFolders>
export type WorkFolderBody = z.infer<typeof WorkFolderBody>
export type AppUpdateResult = z.infer<typeof AppUpdateResult>
export type AppRestartBody = z.infer<typeof AppRestartBody>
export type AppRestarted = z.infer<typeof AppRestarted>
