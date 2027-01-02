import type { LibraryReadIndex } from '../libraryReadIndex.js'
import type { FSWatcher } from 'chokidar'
import type { OutsideChats } from '../outsideCard.js'
import type { GuideDoor } from '../agentGuideCard.js'
import type { KeeperNo } from '../agentKeeper.js'
import type { AppOptions } from '../app.js'
import type { AppPassword } from '../appPassword.js'
import type { RestartDelay } from '../appVersion.js'
import type { ConceptIndex } from '../conceptIndex.js'
import type { DeviceHub } from '../deviceServer.js'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { AppDocRetried } from '@rw/core/contract/appDocs'
import type { SpecTalks } from '../specTalks.js'
import type { DeviceHelper, Devices } from '@rw/core/contract/devices'
import type { EntrustGoal } from '@rw/core/contract/entrust'
import type { TerminalAsk, TerminalShare } from '@rw/core/contract/terminal'
import type { GithubAccount } from '../githubAccount.js'
import type { RestartHold } from '../restartHold.js'
import type { Registry } from '../registry.js'
import type { WorkbenchEvent } from '../watcher.js'
import type { Workbench } from '../workbench.js'

/** routes/의 파일들이 함께 쓰는 것. app.ts의 buildApp이 만든다 */
export interface RouteContext {
  libraryReads: LibraryReadIndex
  registry: Registry
  opts: AppOptions
  /** 열린 화면들에 실시간 알림을 보낸다 */
  broadcast: (e: WorkbenchEvent) => void
  /** 지금 열려 있는 화면(실시간 알림 연결) 수 */
  clients: () => number
  wbOf: (rid: string) => Workbench
  /** 작업 · 블록 · 일지가 있는 곳: 프로젝트이거나, LIBRARY_RID면 지식 라이브러리 (명세 123 차례 6). 다른 기능은 프로젝트만 다루므로 wbOf를 쓴다 */
  taskWbOf: (rid: string) => Workbench
  /** 연구의 파일 감시를 켠다 (등록할 때) */
  ensureWatch: (rid: string) => void
  watchers: Map<string, FSWatcher>
  /** 등록한 연구의 저장소 경로 (LIBRARY_RID면 지식 라이브러리 폴더) */
  repoPath: (rid: string) => string
  /** 기록 파일이 든 workbench 폴더 (LIBRARY_RID면 <라이브러리>/.workbench, 없어도 된다: 처음 쓸 때 만든다) */
  recordsRoot: (rid: string) => string
  /** 개념노트 색인 (공유 라이브러리가 없으면 null). 개념노트 화면과 노트 링크가 함께 쓴다 */
  conceptIndex: () => ConceptIndex | null
  /** 앱이 피드백 처리 기록을 대신 적은 뒤 (routes/feedback.ts가 저절로 올리기를 건다) */
  feedbackWritten?: () => void
  /** 새 피드백에 적는 앱 버전 (routes/feedback.ts가 채운다. 피드백 카드로 올리는 길 routes/agentCentral.ts가 함께 쓴다) */
  feedbackVersion?: () => string | undefined
  /** 사용자가 피드백 · 코멘트 · 답을 저장한 뒤 (routes/agentChats.ts가 저절로 맡기기를 바로 돌린다: 1분을 기다리지 않게) */
  feedbackSaved?: () => void
  /** 앱 안의 GitHub 로그인 (githubAccount.ts). 저장소 목록 · 개인 저장소 만들기가 그 열쇠를 쓴다 */
  account: GithubAccount
  /** 앱 비밀번호 (명세 140): 로그인 · 키 · 돈이 드는 계정을 바꾸는 라우트의 문 (appPasswordGuard.ts)과 잊었을 때 지울 것 */
  password: AppPassword
  /** 에이전트 대화 (registerAgentChats가 채운다). 기록의 질문 · 지시가 그 기록의 대화로 간다 */
  agentChats?: OutsideChats
  /** 터미널에서 그 대화의 클라우드 대화가 열렸다 (registerAgentChats가 채운다, routes/terminal.ts가 부른다. 명세 154) */
  cloudOpened?: (chat: string, session: string) => void
  /** 앱이 컴퓨터 크기로 정한 동시 실행 수 (registerAgentChats가 채운다, 설정 화면의 「자동 (지금 N)」, 12/2) */
  chatCap?: number
  /** 에이전트 대화가 바뀔 때마다 (routes/agentEdits.ts가 채운다: 의견을 받은 대화의 차례가 끝났는지 본다, 12/1) */
  chatChanged?: (chat: { id: string }) => void
  /** 위와 같은 때, 목록의 줄과 함께 (app.ts가 채운다: 새로 기다리는 대화를 폰에 알린다, phoneAlerts.ts) */
  chatRow?: (row: ChatRow) => void
  /** 이 앱을 고치는 앱 고치기 대화의 작업 사본 폴더 (registerAgentChats가 채운다. 버전 알림 routes/appVersion.ts가 읽는다) */
  appWorkDir?: (chat: string) => string | undefined
  /** 앱 고치기 대화의 제안 카드가 앱 문서를 읽고 넣는 길 (registerAppDocs가 채운다. PR을 열지 않는 앱에는 없다, routes/agentGuideCard.ts) */
  appDocDoor?: GuideDoor
  /** 맡긴 명세가 목표의 조건을 다른 에이전트에게 보인다 (registerAppDocs가 채우고 routes/entrust.ts만 부른다: 화면이나 대화가 부르는 길은 없다) */
  goalCheck?: (path: string, run: string, live: () => boolean) => Promise<EntrustGoal | null>
  /** 막힌 앱 문서 PR을 번호로 다시 시도한다 (registerAppDocs가 채우고 대화의 docRetry만 부른다) */
  docRetry?: (number: number) => Promise<AppDocRetried>
  /** 명세의 물음의 원문 (registerAppDocs가 채운다): 대화의 specAsk가 적고, 올리기 전의 검사(specAskGuard.ts)가 읽는다 */
  specTalks?: Pick<SpecTalks, 'ask' | 'entry'>
  /** 서버 쪽 기기 알림 (deviceServer.ts). 기기 관리(routes/devices.ts)와 피드백 돕기의 맡기기(routes/agentChats.ts)가 함께 쓴다: hubOf로 */
  deviceHub?: DeviceHub
  /** 기기 관리가 보이는 서버와 기기 목록 (routes/devices.ts가 채운다. 읽기만 하는 routes/settingsNow.ts가 함께 쓴다) */
  devicesNow?: () => Promise<Devices>
  /** 앱 터미널에서 명령이 도는 셸의 수 (routes/terminal.ts가 채운다). 저절로 하는 다시 시작이 기다린다 */
  terminalsBusy?: () => number
  /** 이 앱에서 에이전트 백그라운드 실행기를 쓸 수 없는 까닭 (명세 162, routes/agentChats.ts가 채운다). 쓸 수 있으면 undefined를 돌려준다 */
  keeperNo?: () => KeeperNo | undefined
  /** 이어진 다른 컴퓨터의 앱 서버들에 알리고 그 수를 돌려준다 (app.ts가 채운다. 터미널 읽기, terminalFar.ts) */
  askDevices?: (message: object) => number
  /** 서버가 물은 프로젝트의 터미널 출력, 가린 것 (routes/terminal.ts가 채우고 routes/chatPlace.ts가 서버에 답한다) */
  terminalShare?: (ask: TerminalAsk) => TerminalShare
  /** 대화가 도는 서버에 기기 열쇠로 보낸다 (routes/chatPlace.ts가 채운다. 이 컴퓨터가 서버거나 서버가 없으면 null): 끝난 명령의 결과, routes/terminal.ts */
  toServer?: (path: string, body: unknown) => Promise<unknown> | null
  /** 다시 시작이 에이전트 대화를 기다리는 상태 (restartHold.ts, 11/29 0½단계). 기기 관리의 「기다리는 중」과 버전 알림이 읽는다 */
  restartHold?: RestartHold
  /** 새 버전이 준비됐을 때 다시 켜기를 지금 미루는 까닭들 (routes/settings.ts가 채운다. 버전 알림이 읽는다). 대화를 기다리는 중이면 비어 있다 (restartHold) */
  restartDelays?: () => RestartDelay[]
  /** 서버 컴퓨터의 계약 번호 (기기 알림의 답에서, routes/devices.ts). 이 컴퓨터와 다르면 서버의 상태를 읽기만 한다 */
  serverContract?: number
  /**
   * 피드백 돕기의 돕는 맥 쪽 (11/23 안 A, routes/agentChats.ts가 채운다). info = 서버에 알릴 자리 (끔이면 undefined),
   * start = 서버가 맡긴 항목을 이 맥에서 시작, drop = 서버가 맡음을 푼 항목의 대화를 멈춘다
   */
  feedbackHelp?: { info(): (DeviceHelper & { keys: string[] }) | undefined; start(keys: string[]): Promise<void>; drop(keys: string[]): void }
}
