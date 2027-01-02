/** 에이전트 대화의 저장 모양 · 상수 · 바깥에서 받는 것 (agentChatsBase.ts에서 나눔, 다른 파일은 그대로 agentChatsBase.ts에서 읽는다) */
import { type AskMeta } from './agentAskRestore.js'
import crypto from 'node:crypto'
import type { AskAnswer, CentralOpenBody, Chat, ChatMode, ChatRow, ImageIn } from '@rw/core/contract/agentChats'
import type { ChatChecks } from '@rw/core/contract/agentCi'
import type { Fresh, Room } from './appMemory.js'
import type { AppWork, Snap } from './appWorktree.js'
import type { AgentSettings, FormField } from '@rw/core'
import type { AccountBook } from './claudeAccounts.js'
import type { AgentRunner, OneShot, Turn } from './agentRun.js'
import type { OtherRunners } from './agentOthers.js'
import type { Inbox } from './agentInbox.js'
import type { StoredJob } from './agentJobs.js'
import type { GuideKind } from './agentGuide.js'
import type { PrOnGithub } from './commitsInApp.js'
import type { Wake } from './agentCentralWake.js'
import type { ChatFolders, Wall } from './envFolders.js'
import type { AddedFolder } from './envFolderParts.js'
import type { Keep } from './agentKeep.js'

export type Stored = Omit<Chat, 'always' | 'added' | 'removed' | 'wait' | 'archived' | 'jobs' | 'asked' | 'handedTo' | 'originAsks'> & import('./agentHandOver.js').HandFields & import('./highRisk.js').RiskMarks & import('./mergeStuck.js').MergeSeen & import('./prClose.js').CloseMarks & import('./prComment.js').CommentMarks & import('./reviewerModel.js').MadeBy & import('./agentTrustNarrow.js').TrustFields & import('./agentChatTitle.js').TitleFields & import('./outsideSay.js').OutsideMarks & {
  /** 잘린 앞줄을 저장하기 시작했을 때의 trimmed (agentChatOlder.ts): 그 앞의 줄은 저장하지 않아 되살리지 못한다 */ olderFrom?: number
  /** 백그라운드 일 (하위 에이전트 · 뒤에서 도는 명령, agentJobs.ts). 화면에는 jobsWire로 */
  jobs?: StoredJob[]
  /** 작업 설명 (명세 127 PR 2, contract/agentWork.ts WorkNote · agentWork.ts): 대화 글 목록 밖이라 글이 잘려도 남는다. 읽을 때 모양을 확인한다 (noteOf) */ work?: unknown
  /** 다음에 보내는 말 뒤에 한 번 붙일 작업 설명 알림 (agentWorkChats.ts tellWork → promptFor) */ workTell?: string
  /** 앱이 명세를 맡긴 대화 (agentTake.ts). 피드백 대화와 함께 「맡긴 일」이다 */ taken?: true
  /** 「맡긴 명세」가 이 조각을 맡기며 만든 대화 (agentEntrust.ts). run = 그 실행을 시작한 때, over = 사용자가 「모두 멈추기」를 누른 실행이다 (prClashChats.ts letBe) */ entrust?: { spec: string; unit: string; run: string; over?: true }
  /** 정한 만큼 써서 정리를 부탁한 때 (agentNextChats.ts): 그 차례가 끝나면 다음 계정이 잇는다 */ wrap?: string
  /** 진척 없이 이어 가기만 되풀이한 수와 그때의 작업 폴더 (agentNextChats.ts stuckNow). 다른 에이전트로 넘기면 일과 함께 간다 */ stuck?: { n: number; at?: string }
  /** 저절로 다른 계정으로 옮기기 전의 계정 (agentNextChats.ts): 목록에 없어도 돌아갈 수 있다. 사용자가 그 뒤 계정을 바꿨으면 쓰지 않는다 */ movedFrom?: import('./claudeAccounts.js').MovedFrom
  /** 지금 차례에 사용자가 직접 친 말이 있다 (agentNextChats.ts): 정리하고 옮기라고 끼어들지 않는다 */ typedTurn?: true
  /** 중앙의 하위 대화: 마지막 차례를 누가 시작했나 (agentKidTurn.ts). 없으면 모르는 것이라 그 끝은 중앙을 깨운다 */ turnFrom?: import('./agentKidTurn.js').TurnFrom | undefined
  /** 사용자가 「지금 검수」로 연 검수 대화 (12/27, plugins/proposals). 화면과 다른 컴퓨터에는 보내지 않는다 */ screenBy?: 'user'
  /** 앱이 다시 켜져도 도는 에이전트 (명세 162, agentKeep.ts). 에이전트가 열려 있는 동안만 있다 */ keep?: Keep
  /** 다시 붙기를 기다리는 동안은 쉬던 대화도 도는 것으로 둔다(「멈춤」을 누를 수 있게): 붙거나 그만두면 돌아갈 상태 (agentChatsJoin.ts) */ joinFrom?: Chat['state']
  /** 공부 주제를 정하거나 조율하는 중인 대화 (명세 181 PR 2, agentStudyCard.ts). 안에 답하거나 그만두면 지운다 */ study?: import('./agentStudyCard.js').StudyMark
  sessionId?: string; /** 앱이 시킨 일 (명세 110) */ asked?: import('./agentAsked.js').Asked
  /** 옮기라고 고른 옛 형식 작업 (명세 113): 이 대화만, 이 작업만 task_convert로 옮긴다 */ converts?: string[]
  /** 늘 허락한 것: 판정 열쇠와 보일 이름. untold는 다시 켠 뒤 답한 보호 경로 허락을 아직 에이전트에게 알리지 않음 (그 열쇠로 처음 통과하는 호출에 알리고 지운다) */
  alwaysKeys?: { key: string; label: string; untold?: true }[]
  /** 폴더 · 사이트 카드에서 「이 대화만」 허락한 것 (agentEnvAsk.ts). 허락 카드의 열쇠(alwaysKeys)와 섞지 않는다 */
  own?: { folders: AddedFolder[]; sites: string[] }
  /** 사용자가 카드에서 거절한 폴더 · 사이트 (agentEnvAsk.ts): 이 대화에서 다시 청하지 못한다 */
  refused?: { want: import('@rw/core/contract/envAsk').EnvWant; place: string }[]
  /** 일하는 중에 받은 지시 (다음 차례에 함께 읽는다) */
  pending?: { prompt: string; images?: ImageIn[]; typed?: true; apart?: true }[]
  /** 이번 차례의 계획을 승인했는지 */
  planOk?: boolean
  /** 격리된 Codex 대화에 마지막으로 준 격리 안내 (codexBox.ts). 다시 이을 때 달라졌으면 알린다. 격리 없이 열면 지운다 */
  box?: string
  archived?: boolean
  /** 일이 끝나면 보관 (agentArchiveLater.ts) */ archiveLater?: boolean
  /** 보관하며 압축해 둔 원문 줄 수 (agentTidy.ts): 열면 다시 푼다 */ packed?: number
  /** 압축해 둔 원문에 도는 확정 카드가 있는가 (packed일 때만 뜻이 있다, 명세 131). 칸이 없으면 모르는 옛 줄: 켤 때 압축 파일을 한 번 읽어 적는다 (agentConfirmCard.ts) */ packedConfirm?: boolean
  /** 마지막으로 지시에 붙인 사용자 화면 한 줄 (promptFor: 바뀔 때만 다시 붙인다) */ view?: string
  /** 앱 고치기 대화의 작업 폴더 */ worktree?: string
  /**
   * 피드백 대화: 다시 맡으며 지운 앞 PR (합친 것, 12/25 피드백 「처리 기록」). 새 PR이 없으면 처리 기록의 after · commit · app(✓)이 이 PR을 쓴다
   * (전에는 합친 PR을 지워, 처리 기록을 적기 전에 합쳐지면 고친 뒤 그림 · PR 번호 · 앱 확인을 적을 수 없었다)
   */
  lastMerged?: { pr: { number: number; url: string }; sha: string }
  /** 피드백 대화: lastMerged보다 앞의 PR (오래된 것부터, feedbackResultPr.ts). 새 PR을 올려 물러난 PR은 합침을 알아채기 전이라도 lastMerged와 여기에 남는다 (sha 빈 글) */ olderMerged?: { pr: { number: number; url: string }; sha: string }[]
  /** 피드백 대화: CI가 빨개 실패 기록을 다시 보낸 횟수와 마지막으로 본 실패 (같은 실패를 두 번 보내지 않게) */
  ciRetries?: number
  ciSeen?: string
  /** PR이 main과 부딪히게 됐다고 알린 것: 어느 PR의 어느 때 올린 것인지와 그 PR에 알린 횟수 (prClashChats.ts). twin = 같은 명세 단위를 나중에 맡은 PR이 있어 풀지 말고 물으라고 알렸다 */ clashTold?: { pr: number; since?: string; n: number; twin?: true }
  /** 이 대화의 PR에 「합치기 요청」 글을 보낸 표시 "PR:커밋" (명세 145, feedbackWaits.ts askMark): 같은 커밋에 두 번 보내지 않게 */ mergeAsked?: string
  /** 피드백 대화: 다른 PR을 기다린다(waits_pr)고 처리 기록에 적은 차례 (core turnStart). 그 차례의 글은 끝말로 「사용자 대기」가 되지 않는다. 새 말이 오면 저절로 풀린다 (12/27) */ prWait?: string
  /** 앱 고치기 대화: 마지막으로 본 작업 폴더의 바뀐 줄 수 (파일 → "더한/뺀"). 명령으로 고친 파일을 찾으려고 */
  diffSeen?: Record<string, string>
  /** 앱 고치기 대화: 지금 브랜치에서 아직 합치지 않은 고친 파일 (branchFiles.ts). 겹침 · 파일 잠금이 본다. 없으면 changed로 본다 */
  branchFiles?: string[]
  /** 클라우드에 맡긴 대화의 브랜치 · 클라우드 대화 (agentCloud.ts) */ cloudRun?: import('./agentCloud.js').CloudRun
  /** 디스크에 쓰지 못했다 (처음 실패한 때와 까닭, agentChatsBase.ts write). 메모리에만 두고 파일에는 적지 않는다 */ unsaved?: { at: string; why: string }
  /** 되돌릴 자리: 차례를 시작한 내 지시(point)마다 그 앞 대화의 끝과 작업 폴더 */
  points?: Record<string, Point>
  /** 주 에이전트의 마지막 메시지 (다음 지시의 되돌릴 자리) */
  lastMark?: string
  /** 앱 고치기 대화: 지난 차례가 끝났을 때 작업 폴더 */
  snap?: Snap
  /** 되돌린 뒤 다음 실행: sessionId의 이 메시지까지만 잇는다 */
  resumeAt?: string
  /** 기다리는 허락 · 계획 카드마다 다시 켠 뒤 이어 가는 데 필요한 것 (agentAskRestore.ts, 화면에는 보내지 않음) */
  askMeta?: Record<string, AskMeta>
  /** 다시 켠 뒤 남은 카드에 허락한 호출: 글자까지 같은 호출 하나만 묻지 않고 통과한다 (차례가 끝나면 지움) */
  preAllowed?: { match: string; key?: string; typed?: true }
  /** 앱이 다시 켜져 저절로 이어 간 횟수 (차례가 잘 끝나면 지운다. 같은 대화가 재시작마다 되풀이되지 않게) */
  restarts?: number; /** 마지막 차례를 사용자가 멈춤 (agentChatsRun.ts stoppedByUser) */ stoppedBy?: 'user' | undefined; /** 앱이 닫히며 끊긴 차례의 상태: 다시 켜지면 돌던 대화로 보고 이어 간다 (agentChatsBase.ts end) */ atClose?: 'running' | 'waiting'
  /** 줄 서서 기다리는 차례 (앱이 다시 켜져도 사용자의 지시가 사라지지 않게 파일에 둔다, 11/19) · 중앙이 급히 연 앱 고치기 (줄 · 메모리와 상관없이 연다) */
  turn?: { prompt: string; images?: ImageIn[] }; urgent?: boolean
  /** 세션이 아직 없는 대화가 시작한 첫 차례의 지시 (12/28): 세션이 열리기 전에 앱이 꺼지면 이것으로 다시 줄을 선다. 세션이 열리거나 차례가 끝나면 지운다 */
  opening?: { prompt: string; images?: ImageIn[] }
  /** 기록 대화: 마지막으로 넘긴 기록 글의 수 (같은 글을 두 번 넘기지 않게), 지금 차례가 기록에서 왔는지 (끝나면 답을 기록에 적는다) */
  recordSent?: number
  recordTurn?: boolean; /** 기록 대화: 마지막 답이 고치는 일이라고 표시함 (recordFix.ts) */ needsEdit?: boolean
  /** 이 대화가 쓴 기록 가운데 사용자가 글을 달아 답을 기다리는 것 (agentOriginAsks.ts). 그 글을 읽은 차례가 끝나면 뺀다. 화면에는 asksRow로 */
  originAsks?: import('./agentOriginAsks.js').OriginAsk[]
  /** 이 대화가 record_add로 쓴 기록 (12/28, recordOrigin.ts): 기록 파일의 chat이 맞는지 이것으로 확인한다. 화면에는 주지 않는다 */
  wrote?: import('./recordOrigin.js').Wrote[]
  /** 중앙 대화: 남은 메모리가 모자라 기다리는 앱 고치기 (appMemory.ts). 메모리가 풀리거나 하나가 끝나면 agentCentral.ts가 차례로 연다 */
  held?: (CentralOpenBody & { at?: string; request?: string })[]
  /** 중앙 대화: 새로 시작으로 물러난 옛 중앙이면 이어 받은 새 중앙의 id (11/30). 보관함에서 다시 꺼내도 「그 중앙」이 되지 않는다 */
  retired?: string
  /** 중앙 대화: 아직 보내지 않은 깨우기 (하위 대화 id → 까닭들, agentCentral.ts). 앱이 다시 켜져도 중재 요청 · 차례 끝 알림이 사라지지 않게 파일에 둔다 (12/5) */
  wakes?: Record<string, Wake[]>
  /** 중앙의 하위 대화: 하위 에이전트가 도는 채 보고 없이 차례가 끝나, 보고 부탁과 중앙 깨우기를 미뤄 둠 (agentKidReport.ts ReportLater) */
  reportLater?: true
  /** 도는 깊은 검토 (12/28, agentCentralReview.ts): 앱이 다시 켜지면 보류를 잇고 검토를 처음부터 다시 돌린다. 끝나면 지운다. 검토의 결과는 적지 않는다 */
  review?: import('./agentCentralReview.js').Review
  ci?: ChatChecks['state'] // PR 검사 (올리면 pending. 중앙의 하위 대화는 tickCentral, 그 밖은 tickCi가 1분마다 고친다. agentCi.ts)
  /** 마지막으로 올린 시각 · 떨어진 검사 (화면에는 checksOf로) */
  ciSince?: string; ciFailed?: ChatChecks['failed']; /** 검사가 통과한 것을 본 때 (stalledWork.ts) */ ciPassed?: string
  /** 중앙 대화: 멈췄다고 이미 알린 것들 (stalledWork.ts Stall.sig). 앱을 다시 켜도 되풀이하지 않게 */ stallSeen?: string[]
  /** 앱 고치기 대화: 마지막으로 판정까지 끝난 깊은 검토가 본 PR과 끝 커밋 (part = 전부 보지 못한 파일이 있음). 고위험 PR 알림의 글에만 쓴다: 합치기의 근거가 아니다 */
  reviewed?: { pr: number; head: string; part?: true }
  /** 앱 고치기 · 피드백 대화: 끝나서 저절로 보관했는지 (한 번만. 사용자가 꺼내면 다시 넣지 않는다) */
  closed?: boolean
  /** 피드백 대화: 같은 항목을 이 대화에 다시 맡긴 시각 (코멘트마다 새 대화를 열지 않고 이어 쓴다. 이 시각 뒤의 글만 다시 맡긴다) */
  handed?: string
}

/** 피드백 대화가 그 항목을 마지막으로 맡은 시각 (이어 맡았으면 그때, 아니면 연 때) */
export const handedAt = (c: Pick<Stored, 'created' | 'handed'>): number => new Date(c.handed ?? c.created).getTime()

/** 내 지시 하나 앞으로 되돌릴 때 쓰는 것. session이 없으면 처음부터 */
export interface Point { session?: string; resumeAt?: string; snap?: Snap }

/** 열어 둔 에이전트 하나 (대화마다 하나) */
export interface Session {
  inbox: Inbox<Turn>
  /** 연 때의 설정 (모드 · 모델 · 생각 깊이 · 고치기 단계). 바뀌면 다음 지시 전에 닫고 다시 연다 */
  key: string
  idle?: NodeJS.Timeout
  /** 마지막으로 무엇이 오간 때 (뒤에서 도는 명령이 있어도 너무 오래 열어 두지 않게) */
  last: number
  /** 하던 차례만 끊기 · 가져갔지만 읽지 않은 지시 (실행기가 주면) */
  interrupt?: () => Promise<boolean>; unread?: () => Turn[]
  /** 도는 차례에서 읽히지 않는 말인가 (실행기가 주면, agentRun.ts control) */
  later?: (x: Turn) => boolean
  /** 백그라운드 일 하나만 멈추기 (실행기가 주면, 작업 현황의 ×) */
  stopTask?: (id: string) => Promise<void>
  /** 환경의 벽(명세 138)을 세운 대화가 연 때의 폴더. 바뀌면 다음 지시 전에 닫고 다시 열고, 폴더를 뺐으면(stale) 하던 차례와 뒤에서 도는 명령이 끝난 뒤 닫는다 */
  folders?: ChatFolders & { lent: boolean }; stale?: true
  /** 열 때 잠겨 있던 지침 (agentChatsFolders.ts locksOf). 격리는 열 때의 목록으로 막으니, 바뀌면 다음 지시 전에 닫고 다시 연다 */
  locked?: string
  /** 격리된 Codex 대화를 열 때의 네트워크 (envNet.ts openNet의 글). 바뀌면 다음 지시 전에 닫고 다시 연다 */
  codexNet?: string
  /** 그 대화의 벽: 앱이 대신 커밋하는 git도 이만큼만 읽는다 (codexCommit.ts) */
  codexWall?: Wall
  /** 이 에이전트가 도는 동안 카드로 허락한 폴더 · 사이트: 닫힌 뒤 이어 갈 말이 없으면 열렸다고 알린다 (agentEnvAsk.ts afterClose) */
  granted?: { want: import('@rw/core/contract/envAsk').EnvWant; place: string }[]
  /** 멈춤을 눌러 차례를 끊는 중: 다음 result는 오류가 아니라 멈춤이다 */
  stopping?: boolean
  /**
   * 백그라운드 실행기 아래의 에이전트 (명세 162). leave = 앱이 꺼질 때 떨어지기, now = 대화 파일에 적을 지금 값, ack = 그 줄까지 적었다, rest = 뒤에서 도는 일 없이 쉰다.
   * left = 떨어졌다: 그 뒤의 사건과 마무리는 대화를 바꾸지 않는다. renew = 새 버전의 벽이 다르다: 새 허락 없이, 도는 명령이 끝나면 닫고 새로 연다
   */
  keeper?: { leave(): void; now(): Partial<Keep>; ack(n: number): void; rest(): void }; left?: true; renew?: () => void
  /** 다시 붙는 중 (agentChatsJoin.ts): 아직 붙지 않았다. 보낸 말은 붙은 뒤에 넘긴다. 부르면 붙기를 그만둔다 */
  joining?: () => void
  /** 기다려도 붙을 수 없다: 「멈춤」을 누를 수 있게 도는 것으로 보일 뿐이라, 동시 실행 자리와 다시 켜기의 「일하는 대화」로 세지 않는다 */
  stuck?: true
  /** 이번 차례에 넘긴 글과 주 에이전트의 마지막 글: 기록에 단 글의 답을 그 글을 읽은 차례에서만 고른다 (agentOriginAsks.ts) */
  given?: string[]; said?: string
}

/** 멈춤 뒤 이만큼 기다려도 차례가 끝나지 않으면 에이전트를 닫는다 */
export const INTERRUPT_MS = 15_000

/** 차례가 끝난 뒤 에이전트를 열어 두는 시간. 뒤에서 명령이 도는 동안에는 끝날 때까지 열어 둔다 (명세 162) */
export const IDLE_MS = 10 * 60_000
/** 쓰는 중인 글을 화면에 보내는 간격 */
export const DRAFT_MS = 300
/** 저장하지 못한 대화를 다시 쓰는 간격 */
export const SAVE_RETRY_MS = 5_000
/** app_checks가 기다리는 동안 CI를 다시 보는 간격 */
export const CHECK_EVERY_MS = 20_000
/** 폴더를 잃은 에이전트를 뒤의 명령이 끝난 뒤 닫기까지: 결과를 알리는 차례가 바로 이어지면 그 차례 뒤에 닫는다 */
export const STALE_MS = 5_000
export const keyOf = (c: Pick<Stored, 'mode' | 'model' | 'effort' | 'write' | 'account'>) => `${c.mode}|${c.model}|${c.effort}|${c.write}|${c.account ?? ''}`

/** 카드에 받은 답 (거절의 할 말, 계획 승인 뒤 맡기는 정도) */
export type Answer = { answer: AskAnswer; note?: string; mode?: ChatMode; answers?: Record<string, string> }

export const MAX_ITEMS = 400
export const MAX_TEXT = 8000
export const now = () => new Date().toISOString()
/**
 * 새 대화 id (11/30 피드백 「계정」): 날짜는 UTC가 아니라 이 컴퓨터 시간대의 날짜다 (피드백 키 · 처리 기록과 같게, docs/feedback/agent.md 0-4).
 * tz를 주면 그 시간대의 날짜 (UTC로 도는 곳이 cloud.yaml의 timezone으로 맞출 때). 지난 대화의 id는 그대로 둔다
 */
export function chatId(d = new Date(), tz?: string): string {
  let day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (tz) try { day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) } catch { /* 모르는 시간대 */ }
  return `${day}-${crypto.randomBytes(4).toString('hex')}`
}
export const LIVE = new Set(['running', 'waiting', 'queued'])
/** 앱이 다시 켜질 때 같은 대화를 저절로 이어 가는 횟수 (차례가 잘 끝나기 전까지) */
export const RESTART_RESUMES = 2

/** 「이 대화만」 허락한 폴더: mine = 이 대화의 것, all = 보관하지 않은 모든 대화의 것 (다른 대화가 옮기거나 바꿔 놓지 못하게) */
export interface OwnFolders { mine: AddedFolder[]; all: AddedFolder[] }

export interface AgentChatsDeps extends OtherRunners {
  dir: string
  /** 입력란에 올린 파일 (12/26, chatUploads.ts) */
  uploads?: import('./chatUploads.js').ChatUploads
  /** Claude 대화의 실행기 (Codex · Gemini · 사용자가 더한 것은 OtherRunners) */
  runner: AgentRunner
  /** 그 회사의 앱 밖 에이전트가 지금 중앙에 말할 수 있나 (명세 195, outsideAccess.ts). 없으면 못 한다 */
  maySay?: (company: import('@rw/core/contract/outside').OutsideCompany) => boolean
  /** 지금 동시에 돌 수 있는 수 (실제 앱은 여유가 있으면 안전 상한, 없으면 지금 도는 수: 저절로 맡는 일이 줄만 늘리지 않게) */
  limit: number
  /** 그 안에서 하나 더 시작해도 되는가, 아니면 그 까닭 (메모리 · CPU, appMemory.ts chatRoom. live = 일하는 수, fresh = 그 가운데 막 시작한 수). 없으면 limit까지 */
  room?: (live: number, fresh: Fresh) => Room
  /** 프로젝트의 저장소와 이름. appRoot = 도는 앱의 저장소 폴더 (중앙 대화에만, 앱 저장소가 있는 컴퓨터에서만: 판정이 그 폴더를 바꾸는 git 을 막는다) */
  project: (rid: string) => { repo: string; title: string; appRoot?: string; state?: import('@rw/core/contract/research').ProjectState }
  /** 그 프로젝트의 새 대화가 시작하는 값 (명세 171). 정하지 않았으면 undefined */
  chatStart?: (rid: string) => import('@rw/core/contract/research').ProjectChatStart | undefined
  /** 묻지 않고 읽는 폴더 (공용 라이브러리 · 등록한 다른 프로젝트) */
  readable: () => string[]
  /** 이 앱을 고치는 대화가 고칠 수 있는 연구 프로젝트의 자리 (사용자가 켠 것만, agentLent.ts) */
  lent?: () => import('./agentLent.js').LentPlace[]
  /** 에이전트가 처음부터 함께 보는 폴더 (공용 라이브러리) */
  extraDirs: () => string[]
  /** 대화의 환경이 정한 폴더 (명세 138, routes/agentChats.ts). 없으면(시험) 벽을 세우지 않는다 */
  folders?: (c: Pick<Chat, 'rid' | 'scope'>, own: OwnFolders) => ChatFolders
  /** 환경의 네트워크 · 폴더 청하기 (명세 138 PR 2). 없으면(시험) 전과 같다 */
  env?: import('./agentEnvAsk.js').EnvDeps
  /** 대화를 열기 전에 추가한 폴더를 훑어 둔다 (envFolders.ts scanAdded) */
  scanFolders?: () => Promise<void>
  /** 대화가 바뀌면 (화면 알림) */
  notify: (chat: ChatRow) => void
  /** 쓰는 중인 글을 화면에 (대화 파일은 쓰지 않는다) */
  draft?: (chat: Pick<ChatRow, 'id' | 'rid'>, text: string) => void
  /** 고위험 PR을 카드 없이 합쳐도 되는지 앱이 스스로 읽는 것 (specMerge.ts). 없으면 늘 묻는다 */
  mergeFacts?: import('./specMerge.js').MergeFacts
  /** 앱 고치기 대화의 작업 폴더와 PR (앱 저장소가 있는 맥에서만). 올릴 권한이 없어지면 그때부터 없다: 쓸 때마다 읽는다 */
  app?: AppWork
  /** 앱 고치기 대화가 고칠 수 있는 다른 앱 (id → 작업 폴더와 PR, 11/20. 12/8부터 설정 파일 other-apps.yaml에 적은 것, appWorktree.ts otherApps) */
  apps?: Record<string, AppWork>
  /** 권한과 상관없이 켤 때 만든 것: 이미 세션을 연 앱 고치기 대화는 하던 폴더에서 마친다 (agentChatsBase.ts workOf) */
  opened?: { app?: AppWork; apps?: Record<string, AppWork> }
  /**
   * 앱 피드백 폴더 (맡기기 · 처리 기록). written = 처리 기록을 적은 뒤 (저절로 올리기).
   * claims = 저절로 맡기기를 한 컴퓨터만 (feedbackClaims.ts): taken은 이 컴퓨터(machine을 주면 그 돕는 맥)가 아닌 곳이 맡고 있는지, claim은 이 컴퓨터(machine을 주면 그 돕는 맥)가 맡기 (since = claimSince), keep은 이 컴퓨터가 맡은 키를 늘리기. elsewhere = 저절로 맡는 것은 서버(다른 컴퓨터)라 이 컴퓨터는 맡지 않음 (serverRelay.ts). helpers = 피드백 돕기 (11/23 안 A, deviceServer.ts의 DeviceHub): 서버의 자리가 찼을 때 넘치는 항목을 맡길 돕는 맥. free = 자리가 남은 맥 이름, assign = 그 맥의 다음 알림 답에 실어 보낸다
   */
  feedback?: { dir: string; written?: () => void; claims?: { local?: true; taken(key: string, since: number, machine?: string): boolean; claim(key: string, since: number, machine?: string): Promise<boolean>; keep?(keys: string[]): Promise<number>; pull?(): Promise<{ ok: boolean }> }; elsewhere?: () => boolean; helpers?: { free(): string | undefined; assign(name: string, keys: string[]): void; unstarted?(): string[] } }
  /** 대화 종류가 받는 지침 (12/4 D1, agentGuide.ts): 대화를 열 때 프롬프트에 넣는다. repo = 프로젝트 대화의 저장소, agent = Codex는 저장소의 글을 스스로 읽는다 */
  guide?: (o: { kind: GuideKind; repo?: string; agent?: ChatRow['agent'] }) => string
  /** 앱을 쓰는 대화의 「중앙에 보고」 칸: 사용자가 바꾼 양식에서 읽는다 (명세 157) */
  report?: () => FormField[]
  /** 에이전트가 사용자에게 쓸 말 (설정 › 대화 언어, agentLang) */
  lang?: () => 'ko' | 'en'
  /** 지침 · 노트 · 작업이 아직 없는 프로젝트인가 (projectBare.ts, 명세 171). 없으면 아니라고 본다 */
  bare?: (rid: string) => boolean
  /** 설정 › 에이전트 (피드백을 언제 맡기고 언제 합치나 · 한 차례 한도) */
  settings?: () => AgentSettings; groupRoom?: () => boolean // groupRoom = 단체방 · 토론 (12/2 새 설치는 꺼짐, 없으면 켜짐)
  inApp?: (sha: string) => Promise<boolean | undefined> // 합친 커밋이 지금 도는 앱에 들어 있는가 (모르면 undefined)
  prInApp?: (pr: number) => Promise<boolean | undefined> // PR 번호(제목 「(#n)」 · 「Merge pull request #n」)가 도는 앱에 있는가 (앱 밖 처리의 app(✓) 앞에, 12/2)
  prOnMain?: (pr: number) => Promise<boolean | undefined> // PR 번호가 최신 main에 있는가 (되돌린 PR을 거르기, 12/26)
  prOnGithub?: (pr: number) => Promise<PrOnGithub> // 앱 저장소의 PR 하나 (다른 대화의 PR을 처리의 결과로 적기 앞에, 12/26). 읽지 못하면 던진다
  /**
   * 새 버전이 준비돼 다시 시작을 기다리는 중인가 (restartHold.ts, 11/29 결정 12. closing = 다시 시작을 건 뒤). 이 동안 새 차례는 시작하지 않고
   * 줄을 세운다(줄 서지 않는 차례는 holdsBack): 도는 차례가 늘지 않아야 기다림이 끝난다. 줄 선 차례는 파일에 남아 다시 켜진 뒤 시작한다
   */
  holding?: () => boolean | 'closing'
  /** 기록 대화의 차례가 잘 끝나면 마지막 답 글과 이번 차례에 고친 곳을 그 기록에 적는다 (routes/comments.ts) */
  recordAnswer?: (rid: string, record: { target: string; id: string }, text: string, edits: { file: string; added: number; removed: number }[]) => void
  /** 대화가 쓴 기록에 사용자가 단 글의 답이나 답을 적지 못한 까닭 (recordOrigin.ts writeOrigin). 에이전트 답이 seen보다 늘었으면 스스로 답한 것이라 적지 않는다. 적은 뒤의 에이전트 답 수를 돌려준다 */
  originAnswer?: (record: { rid: string; target: string; id: string }, by: string, seen: number, a: { text: string } | { why: import('./agentOriginAsks.js').Unsaid }) => number
  /** 다른 에이전트의 검토 (11/9): 읽기만 하는 Codex에게 묻는다 (codexCli.ts의 codexAsk). 없으면 검토를 쓸 수 없다 */
  review?: (o: OneShot) => Promise<string>
  /** 백그라운드 실행기를 두는 폴더와 스위치 (명세 162). 없으면(예제 · 시험 · 윈도우) 앱이 에이전트를 직접 띄운다. quits = 앱을 끝내는 것인가 (다시 켜는 것이 아니라) */ keeper?: { root: string; on: () => boolean; quits?: () => boolean }
  /** 이 에이전트로 새 대화를 열 키가 없으면 던진다 (agentKinds.ts keyForNew) */ keyed?: (b: { agent?: string | undefined; cloud?: unknown }) => void
  /** 이어서 할 계정 (명세 137, nextAccounts.ts). 없으면 한도가 풀릴 때 같은 계정으로만 잇는다 */ next?: import('./nextAccounts.js').NextAccounts
  /** Claude · Codex 계정 여럿 (claudeAccounts.ts): 대화 종류마다 · 대화마다 계정 폴더 */ accounts?: AccountBook
  /** 이 대화들을 돌리는 앱 서버 (하위 대화의 첫 안내에 싣는다, agentPrompts.ts placeBrief). 아직 듣기 전이면 undefined */
  server?: () => { url: string; sample: boolean; locked: boolean } | undefined
}

/** 화면에 주는 칸 */
export const askedRow = (a: import('./agentAsked.js').Asked): import('@rw/core/contract/agentChats').ChatAsked => {
  const reported = a.reported && { reported: a.reported }
  if (a.kind === 'proposals') return { kind: a.kind, ...reported }
  if (a.kind === 'review') return { kind: a.kind, task: a.task, claim: a.claim, ...(a.part === undefined ? {} : { part: a.part }), ...reported }
  return a.kind === 'meaning' ? { kind: a.kind, label: a.label, ...reported } : { kind: a.kind, task: a.task, run: a.run, ...reported }
}
