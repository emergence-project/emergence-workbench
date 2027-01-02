/**
 * 에이전트 대화의 허락 규칙 (순수 함수): 도구 · 명령 하나를 허락 · 묻기 · 막기로 판정한다.
 * agentChats.ts에서 떼어 냄 (10/30, 구조 래칫). agentChats.ts가 다시 내보내므로 가져오는 곳은 그대로다.
 */
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { CENTRAL_RID, type ChatMode, type ChatScope, type ChatWrite } from '@rw/core/contract/agentChats'
import { appLookLine } from '@rw/core/contract/appView'
import { autoOf, commandKind, currentTool, heredocBodiesRemoved, holdsEdit, LIBRARY_RID, neverBypass, readsToTemp, writesFiles, runProgram, runPrograms, stateOnlyCommand, touchesSecret, unreadLabel, unreadWhy, varOnlyOutside, type ChatAutoValues, type ChatKind } from '@rw/core'
import { appTreeGit } from './agentAppTree.js'
import { judgeAdded, judgeLent, lentRead, writePaths, type LentCtx } from './agentLent.js'
import { protectedAsk, type ProtectedCtx } from './protectedList.js'
import { judgeResearchWrite } from './agentResearchWrite.js'
import { sharedDeny, withSharedNote } from './appSharedFile.js'
import { appCallAsk, appCallMark, appCallOf, centralBoxed, loopbackFirst } from './agentLoopback.js'
import { outsideRead, placer, readRoots, realPlace, wallDenied, wallGlob, within, writePlace } from './agentPlaces.js'
import { lockedWrite } from './agentLockedWrite.js'
import { isPlaceTool, judgeNoteMove } from './agentNoteMove.js'
import { onlyMentions } from './agentOnlyMentions.js'
import { GIT_DIR_CD, outsideCritical, type AskCritical } from './agentOutside.js'
import { commandCritical, isRepoHooks, lineCritical } from './critical.js'
import { siteClosed, type NetCtx } from './envNet.js'
import { boxedBash, LOCAL_HOST, nearHost, neverVerdict, ownComputer, ownComputerDenied, SANDBOX_NET_TOOL } from './agentSandbox.js'
import { settingsAsk } from './agentSettingsPlace.js'
import { withRealPlaces } from './agentTemp.js'
import { appTreeDenied, centralDenied, centralNoWrites } from './centralGuide.js'
import { exists, isInside } from './fsutil.js'
import { mergeAsk, riskCard, type CheckedRisk } from './highRisk.js'
import { t } from './i18n.js'
import { isResearchWrite, mcpToolKinds } from './mcpToolKinds.js'
import { judgeOutside } from './outsideStop.js'
import { PLAN_NOT_SHOWN, PLAN_TOOL } from './planNotice.js'
import { closeVerdict, PR_CLOSE, type CloseFacts } from './prClose.js'
import { commentVerdict, PR_COMMENT, type CommentFacts } from './prComment.js'

// ---------- 허락 규칙 (순수 함수) ----------

/** 탐색을 맡는 하위 에이전트 (작은 모델, 읽기만): 큰 파일 · 넓은 찾기의 결과만 본 대화에 돌려준다 */
export const EXPLORE_AGENT = 'explore'

/** 앱 MCP 서버 이름 (도구 이름 mcp__workbench__<도구>) */
export const MCP_NAME = 'workbench'
export const MCP = `mcp__${MCP_NAME}__`

export const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS', 'NotebookRead'])
/** 묻지 않고 두는 것: 스킬 읽기(스킬이 시키는 명령 · 고치기는 같은 규칙을 거친다) · 할 일 목록 · 서브에이전트(그 도구 호출도 같은 규칙을 거친다) · 도구 찾기 · 셸 결과 보기 */
export const FREE_TOOLS = new Set(['Skill', 'TodoWrite', 'Task', 'Agent', 'ToolSearch', 'BashOutput', 'KillBash', 'KillShell', 'EnterPlanMode'])
export { PLAN_TOOL } // 「계획」 권한에서 계획을 보이는 도구: 계획 승인 카드가 된다 (planNotice.ts로 옮김, 카드 없이 지나간 계획의 알림과 함께)
/** 파일을 바로 쓰는 도구: 앱 고치기 대화와 격리가 걸린 프로젝트 대화만 쓴다 (agentResearchWrite.ts). 노트는 note_edit로 */
export const FILE_WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'] as const
/** 앱 고치기 대화만 쓰는 앱 MCP 도구: 커밋해 PR 열기 · CI 결과 · 최신 main과 꾸러미 받기 (appInstall.ts) */
export const APP_SUBMIT = 'app_submit'
export const APP_CHECKS = 'app_checks', APP_SYNC = 'app_sync'
/** 앱 고치기 대화가 자기 PR을 CI 통과 뒤 squash로 합친다 (11/19). gh pr merge를 바로 쓰는 것은 APP_OWNED가 계속 막는다 */
export const APP_MERGE = 'app_merge'
/** 맡은 피드백의 처리 기록 (앱이 status.yaml에 적는다) */
export const FEEDBACK_ANSWER = 'feedback_answer'

export interface PolicyCtx extends ProtectedCtx, LentCtx, NetCtx {
  rid: string
  write: ChatWrite
  mode: ChatMode
  /** 계획 먼저 모드에서 이번 차례의 계획을 승인했는지 */
  planOk: boolean
  scope: ChatScope
  repo: string
  /** 도는 앱의 저장소 폴더(앱 폴더). 중앙 대화에만 준다: 작업 폴더를 나눈 컴퓨터에서는 repo 와 다르고, 앱 저장소 없이 도는 앱(설치판 · 예제)에는 없다 */
  appRoot?: string
  /** OS 격리가 이 대화의 명령에 실제로 걸렸는지 (실행기가 알린다, agentLoopback appCallOf). 없으면(시험) 대화 종류와 RW_AGENT_SANDBOX 로 본다 */
  sandboxed?: () => boolean
  /** 실행기가 격리를 못 띄우면 명령이 실패하게 넘겼는지 (failIfUnavailable, agentSandbox sandboxFor). sandboxed 와 함께 참일 때만 격리 안의 짧은 판정(boxedBash) */
  sandboxUp?: () => boolean
  /** 되살릴 지우기인가 (restorableDelete, 보호 경로는 거짓). 자동 모드에서만 본다(12/20). 없으면 묻는다 */ restorable?: (cmd: string) => boolean
  /** 묻지 않고 읽는 다른 폴더 (공용 라이브러리 · 등록한 다른 프로젝트) */
  readable: string[]
  /** 환경의 벽 (명세 138): open 밖은 파일 도구로 읽지 못하고, write는 사용자가 「읽기와 수정」으로 추가한 폴더, denyWrite는 그 안이라도 쓰지 못하는 곳이다. 폴더는 모두 대화를 연 때의 실제 자리다. 벽이 없으면(격리 밖) undefined이고 판정이 전과 같다 */
  wall?: () => { open: string[]; write: string[]; denyWrite: string[] } | undefined
  /** 이 대화에 실제로 건 격리가 쓰기를 막는 자리 (agentSandbox.ts sandboxFor의 filesystem.denyWrite, 실행기가 알린다). 프로젝트 대화의 쓰기 도구가 같은 자리를 막는다 (agentResearchWrite.ts). 받지 못했으면 없음 */
  shut?: () => readonly string[] | undefined
  /** 다른 대화가 잡은 파일이면 그 대화 이름 */
  claimedBy: (file: string, project?: string) => string | undefined
  /** 「자동 허용」 토글 (읽기 · 실행 · 웹 보기, 지금 값: 차례 중에 「늘」로 켜면 바로) */
  auto?: () => ChatAutoValues
  /** 이 대화의 PR이 고위험이면 그 까닭 (실행기가 app_merge 판정 앞에 PR에서 읽는다) */ mergeRisk?: () => CheckedRisk | undefined
  /** pr_close가 닫을 PR (실행기가 판정 앞에 GitHub에서 읽는다, prClose.ts). 없으면 막는다 */ prClose?: () => CloseFacts | undefined
  /** 중앙이 앱 밖 에이전트의 말로 일하는 중인가 (outsideStop.ts) */ outside?: () => boolean
  /** pr_comment가 올릴 댓글과 그 PR (prComment.ts). 없으면 막는다 */ prComment?: () => CommentFacts | undefined
  /** 읽기 도구에서 비밀로 보지 않을 이 대화 자신의 도구 출력 (12/2, agentOwnOutput.ts) */ own?: { path: (at: string, pattern: string) => boolean }
}

export type Verdict =
  /** note = 고친 뒤 에이전트에게 건넬 말 (영어, agentRunner.ts allowedHook) */
  | { kind: 'allow'; claim?: string; note?: string }
  /**
   * label = 「늘 허락」했을 때 보일 이름, claim = 허락하면 잡을 파일, plan = 계획 승인 카드,
   * does = 명령이 하는 일, once = 「늘」 없이 (삭제 · 외부), turnOn = 「늘」이 켜는 토글(편집은 맡기는 정도),
   * untilMerge = once이지만 이 대화의 PR을 합칠 때까지 그 열쇠를 허락할 수 있다 (보호 경로, protectedList.ts),
   * bypass = 중앙 대화가 막힌 명령을 사용자 허락으로 돌리는 우회 (허락하면 대화에 기록한다)
   */
  | { kind: 'ask'; summary: string; key: string; label: string; claim?: string; plan?: string; does?: ChatKind; once?: boolean; untilMerge?: true; turnOn?: 'read' | 'web' | 'edit'; bypass?: string; critical?: AskCritical; note?: string }
  /** reason = 사용자에게 보일 말, message = 에이전트에게 돌려줄 말 (영어) */
  | { kind: 'deny'; reason: string; message: string }

export const str = (v: unknown) => (typeof v === 'string' ? v : '')
export const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s)
export const posix = (p: string) => p.split(path.sep).join('/')

/** 범위가 차지하는 저장소 안 폴더 (저장소 기준, 끝에 / 없음). 프로젝트면 '' */
export function scopeDir(scope: ChatScope): string {
  if (scope.kind === 'topic' && scope.target) return `workbench/topics/${scope.target}`
  if (scope.kind === 'note' && scope.target) {
    // 노트 폴더(…/<노트>/note.md)면 그 폴더, 파일 하나짜리 노트면 그 파일만
    const d = path.posix.dirname(scope.target)
    return /^note\.[a-z]+$/.test(path.posix.basename(scope.target)) && d !== '.' ? d : scope.target
  }
  return ''
}

/** 새 대화의 범위: 함께 고칠 프로젝트(also)는 겹치지 않게, 이 대화의 프로젝트는 빼고, 하나씩 check(등록 안 했으면 던짐)로 본다 (11/19) */
export function withAlso(asked: ChatScope, rid: string, check: (rid: string) => unknown): ChatScope {
  const also = asked.kind === 'project' ? [...new Set(asked.also ?? [])].filter((r) => r !== rid) : []
  for (const r of also) check(r)
  const { also: _drop, ...scope } = asked
  return also.length ? { ...scope, also } : scope
}

/** 저장소 기준 경로가 범위 안인지 */
export function inScope(scope: ChatScope, rel: string): boolean {
  const d = scopeDir(scope)
  if (!d) return true
  if (scope.kind === 'note' && scope.target === rel) return true
  return rel === d || rel.startsWith(`${d}/`)
}

/** 도구 입력의 파일 경로 (읽기 도구) */
export const pathOf = (input: Record<string, unknown>) => str(input.file_path) || str(input.notebook_path) || str(input.path)

/** 에이전트가 쓴 도구 한 줄 요약과 범위 밖인지 (대화에 보일 것) */
/** 이 대화가 고칠 수 있는 프로젝트: 제 프로젝트와 함께 고른 것 (11/19 사용자 결정, 그 밖은 읽기만) */
export function changeable(ctx: Pick<PolicyCtx, 'rid' | 'scope'>): string[] {
  return [ctx.rid, ...(ctx.scope.kind === 'project' ? ctx.scope.also ?? [] : [])]
}
function canChange(ctx: Pick<PolicyCtx, 'rid' | 'scope'>, project: string): boolean {
  return changeable(ctx).includes(project)
}
/** 범위 밖 일 · 앱 버그를 중앙 대화에 넘기는 도구 (mcp.ts) */
export const HELP_TOOL = 'central_help'

export function describeStep(ctx: Pick<PolicyCtx, 'rid' | 'scope' | 'repo'>, called: string, input: Record<string, unknown>): { tool: string; summary: string; outside?: boolean } {
  const tool = currentTool(called)
  if (tool.startsWith(MCP)) {
    const name = tool.slice(MCP.length)
    const project = str(input.project)
    const file = str(input.file)
    const outside = (project && project !== ctx.rid && ctx.scope.kind !== 'all' && !canChange(ctx, project)) || (file && project === ctx.rid && !inScope(ctx.scope, file)) ? true : undefined
    // 피드백 기록은 어느 항목인지(key)를 함께 적는다: 묶음 대화를 항목별로 나눠 보이는 데 쓴다 (FeedbackChat)
    if (name === FEEDBACK_ANSWER) return { tool: name, summary: [str(input.key), str(input.state)].filter(Boolean).join(' · ') }
    if (name === PR_CLOSE || name === PR_COMMENT) return { tool: name, summary: typeof input.number === 'number' ? `#${input.number}` : '' }
    if (name === 'app_look') return { tool: name, summary: clip(appLookLine(input, t('예시 앱', 'Example app'))) }
    const what = [project && project !== ctx.rid ? project : '', file || str(input.id) || str(input.target) || str(input.query) || str(input.section) || str(input.title) || str(input.state)].filter(Boolean).join(' · ')
    return { tool: name, summary: clip(what), ...(outside && { outside }) }
  }
  if (READ_TOOLS.has(tool)) {
    const p = pathOf(input)
    const abs = p ? path.resolve(ctx.repo, p) : ''
    const rel = abs && isInside(ctx.repo, abs) ? posix(path.relative(ctx.repo, abs)) : ''
    const outside = abs ? (!rel && abs !== ctx.repo) || (!!rel && !inScope(ctx.scope, rel)) : false
    const summary = [rel || p, str(input.pattern)].filter(Boolean).join(' · ')
    return { tool, summary: clip(summary), ...(outside && { outside }) }
  }
  if ((FILE_WRITE_TOOLS as readonly string[]).includes(tool)) {
    const abs = path.resolve(ctx.repo, pathOf(input))
    return { tool, summary: clip(isInside(ctx.repo, abs) ? posix(path.relative(ctx.repo, abs)) : pathOf(input)) }
  }
  if (tool === 'Bash') return { tool, summary: clip(str(input.command)) }
  if (tool === 'WebFetch') return { tool, summary: clip(str(input.url)) }
  if (tool === 'WebSearch') return { tool, summary: clip(str(input.query)) }
  if (tool === 'Task' || tool === 'Agent') return { tool, summary: clip(str(input.description) || str(input.prompt), 120) }
  return { tool, summary: clip(JSON.stringify(input), 160) }
}

// 앱 고치기 대화에서 에이전트가 직접 하지 않는 명령: 올리기 · PR · 합치기는 앱이(app_submit · app_merge, 합치기 설정),
// 실사용 앱 서비스는 사용자가 다룬다. 나머지(시험 · 형식 검사 · 화면 그림 · 커밋 · main 받기)는 작업 폴더에서 돌린다.
// git과 하위 명령 사이의 전역 옵션(-C <폴더> · -c k=v · --no-pager)을 건너뛴다: `git -C . push`가 비켜 가지 않게
// 옵션 한 낱말은 한 가지로만 읽힌다(-C · -c 뒤 낱말은 값, 그 밖의 -x · --x 는 옵션): 여러 갈래로 읽히면 옵션 수만큼 곱절로 되짚어 서버가 멈춘다 (11/30 검토, critical.ts 의 합치기와 같은 꼴)
export const APP_OWNED = /\bgit(?:\s+(?:-[Cc]\s+\S+|-(?![Cc](?:\s|$))-?[A-Za-z0-9][\w-]*(?:=\S+)?))*\s+(push|worktree)\b|\bgh\s+(pr|release|repo|workflow|api)\b|\bservice:|\bapp:box\b|\blaunchctl\b/

/**
 * 중앙 대화 (11/16 "중앙 에이전트"): 읽기와 하위 대화 열기 · 보내기 · 닫기만. 고치기 · 명령 · 기록 쓰기는 막고,
 * 하위 대화(chat_open)에 맡기라고 돌려준다. 상태만 보는 명령(11/18, stateOnlyCommand)은 묻지 않고 돌리고,
 * 비밀이 든 곳을 보면 한 번 묻는다. git fetch 도 묻지 않는다. git · gh로 커밋 · 브랜치 · 푸시 · PR 만들기 · 합치기는 11/19 "중앙은 깃 편집 권한"으로
 * 묻지 않았으나 12/1 사용자 결정 「중앙은 읽고 나누고 전하기만」으로 뺐다(`git -C <다른 저장소> push` 가 묻지 않고 돌았다): 이제 다른 모르는 명령처럼 묻는다(우회).
 * 막지 않고 묻는 까닭: 드문 일이고, 하위 대화를 열 수 없을 때 사용자가 보고 허락하는 길 하나는 남긴다. 합쳐진 작업 사본 치우기 · main 받기는
 * 서버가 확인하고 하는 정리 도구(repo_tidy · repo_pull, centralTidy.ts)로, 고칠 일은 하위 대화로 한다. 강제 푸시 · reset --hard · main 지우기 같은 되돌리기 어려운 것과, 도는 앱의 폴더(앱 폴더)의 작업 트리 · 체크아웃한
 * 브랜치를 바꾸는 checkout · merge · pull · stash 등(12/1: 중앙이 어느 폴더에 있든, agentAppTree.ts)은 허락으로도 풀지 않는다. 중앙이 띄운 보조 에이전트도 같은 판정을 거친다.
 * 그 밖(웹 등)은 보통 규칙대로. undefined = 보통 규칙으로.
 * 우회 (11/20 "언제나 막기보다 사용자 허락으로 푸는 길"): 목록에 없는 명령은 막지 않고 명령 · 까닭 · 폴더를 보이며 묻는다.
 * 허락은 한 번, 또는 이 대화에서 바로 그 명령만 늘. 자동 허락 · 시간 초과 기본값은 없고, neverBypass와 임시 폴더 밖 파일 쓰기(writesFiles, 11/24)는 허락해도 막는다
 */
function judgeCentral(ctx: PolicyCtx, tool: string, input: Record<string, unknown>): Verdict | undefined {
  const name = tool.startsWith(MCP) ? tool.slice(MCP.length) : ''
  if (tool === 'Bash') {
    const cmd = str(input.command)
    const seen = stateOnlyCommand(cmd, { fetch: true })
    if (seen === 'ok') return { kind: 'allow' }
    if (seen === 'sensitive') return { kind: 'ask', summary: clip(cmd), key: `Bash:${cmd}`, label: t(`비밀이 든 곳 읽기 · ${clip(cmd, 80)}`, `Read secrets · ${clip(cmd, 80)}`), does: 'read', once: true }
    const never = neverBypass(cmd)
    if (never) return neverVerdict(never)
    // 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git 도 허락으로 풀지 않는다 (12/1: 안내문과 같게, centralGuide.ts). 앱 저장소 없이 도는 앱에는 없다
    const tree = ctx.appRoot ? appTreeGit(ctx.appRoot, ctx.repo, cmd) : undefined
    if (tree) return appTreeVerdict(tree, ctx.appRoot ?? '', cmd)
    // 파일 쓰기는 허락으로도 풀지 않는다 (11/24: 중앙이 우회로 앱 코드를 heredoc으로 쓰며 명령마다 허락을 물었다). 임시 폴더는 된다
    if (writesFiles(cmd)) return centralWrites
    if (cmd.trim()) return appCallMark(ctx, cmd, bypassAsk(ctx, cmd, str(input.description)))
  }
  const writes = name ? isResearchWrite(name) || [APP_SUBMIT, APP_CHECKS, APP_SYNC, APP_MERGE, FEEDBACK_ANSWER].includes(name) : tool === 'Bash' || (FILE_WRITE_TOOLS as readonly string[]).includes(tool)
  if (!writes) return name ? { kind: 'allow' } : undefined
  return {
    kind: 'deny',
    reason: t('중앙 대화는 파일을 고치거나 명령을 돌리지 않고 하위 대화에 맡깁니다 (상태 보기와 정리 도구는 됩니다)', 'The central conversation does not edit files or run commands; it hands work to a sub-conversation (looking at state and the tidy tools are fine)'),
    message: centralDenied(MCP),
  }
}

const centralWrites: Verdict = {
  kind: 'deny',
  reason: t('중앙 대화는 파일을 쓰지 않습니다. 고칠 일은 앱 고치기 · 프로젝트 대화에 맡깁니다', 'The central conversation does not write files; it hands edits to an app or project conversation'),
  message: centralNoWrites(MCP),
}

const appTreeVerdict = (sub: string, appRoot: string, cmd: string): Verdict => ({ kind: 'deny', reason: t(`허락으로도 풀 수 없는 명령입니다: 도는 앱의 폴더를 바꾸는 git (${sub})`, `Not allowed even with permission: git that changes the running app's folder (${sub})`), message: appTreeDenied(sub, appRoot, MCP, cmd) })

/** 우회 묻기: 명령 · 까닭(Bash의 description) · 폴더를 보인다. 「늘」은 이 대화에서 바로 그 명령만 */
function bypassAsk(ctx: PolicyCtx, cmd: string, reason: string): Verdict {
  const summary = [cmd, `${t('까닭', 'Why')}: ${clip(reason.trim() || t('(적지 않음)', '(not given)'), 600)}`, `${t('폴더', 'Folder')}: ${ctx.repo}`].join('\n')
  const label = t(`우회 · ${clip(cmd, 80)}`, `Bypass · ${clip(cmd, 80)}`) // PR 합치기는 「늘」 없이 크리티컬로 (12/1, highRisk.ts mergeAsk)
  return mergeAsk<Extract<Verdict, { kind: 'ask' }>>({ kind: 'ask', summary, key: `bypass:${cmd}`, label, bypass: cmd })
}

/** 막힌 앱 문서 PR의 다시 시도는 이 앱을 고치는 대화와 중앙만 한다. 서버도 부르는 대화를 확인한다 (agentChatsAppPr.ts docRetry) */
const DOC_RETRY = 'doc_pr_retry'
const notDocRetry = (): Verdict => ({ kind: 'deny', reason: t('이 대화에서는 앱 문서 PR을 다시 시도하지 않습니다', 'This conversation does not retry app document pull requests'), message: 'App document pull requests cannot be retried from this conversation. Tell the user which one is blocked.' })
/** PR 닫기와 댓글: 어느 권한에서나 카드로 묻는다. 카드에 보일 것을 읽지 못했으면 막는다 (prClose.ts · prComment.ts) */
const judgePr = (ctx: PolicyCtx, name: string): Verdict => (name === PR_CLOSE ? closeVerdict(ctx.prClose?.()) : commentVerdict(ctx.prComment?.()))

/** 앱 고치기 대화의 도구 판정 (judge가 부른다) */
function judgeApp(ctx: PolicyCtx, tool: string, input: Record<string, unknown>): Verdict {
  const gated = ctx.mode === 'plan' && !ctx.planOk
  const readOnly: Verdict = { kind: 'deny', reason: t('읽기만 하는 대화라 고치지 않습니다', 'This conversation is read-only'), message: 'This conversation is read-only: do not change files. Tell the user what you would change instead.' }
  const notYet: Verdict = { kind: 'deny', reason: t('계획을 승인하기 전이라 고치지 않습니다', 'Not changed before the plan is approved'), message: `Plan first: do not change anything yet. Call ${PLAN_TOOL} with the plan; the user approves it in the app, then you can make the changes.` }
  if ((FILE_WRITE_TOOLS as readonly string[]).includes(tool)) {
    if (ctx.write === 'read') return readOnly
    if (gated) return notYet
    // 적힌 글자가 아니라 실제로 써질 자리로 본다 (할 일 103): 링크 · 대소문자 · 하위 .git
    const at = writePlace(ctx.repo, writePaths(input))
    if (!at) {
      const p = pathOf(input), lent = judgeLent(ctx, writePaths(input)) ?? judgeAdded(ctx, writePaths(input)); if (lent) return lent
      return { kind: 'deny', reason: t(`작업 폴더 밖이거나 git 내부라 고치지 않습니다: ${p}`, `Outside the work folder or inside git's own folder: ${p}`), message: `${p} is outside this conversation's work folder (${ctx.repo}) once links are followed, or inside a .git folder. Change files only inside the work folder, and never git's own files.` }
    }
    const rel = at.file, other = at.all.map((f) => ctx.claimedBy(f)).find(Boolean)
    // 격리가 실제로 걸린 대화는 막지 않고 알린다 (12/25 명세 134)
    if (other && !(ctx.sandboxed?.() && ctx.sandboxUp?.())) return { kind: 'deny', ...sharedDeny(other, rel) }
    const v: Verdict = protectedAsk(ctx, at) ?? (ctx.mode === 'ask' ? { kind: 'ask', summary: t(`파일 고치기: ${rel}`, `Edit file: ${rel}`), key: `edit:${rel}`, label: t(`파일 고치기 · ${rel}`, `Edit file · ${rel}`), claim: rel } : { kind: 'allow', claim: rel })
    return other ? withSharedNote(v, other, rel) : v
  }
  if (tool === 'Bash') {
    const cmd = str(input.command)
    // cat 이 받는 확실한 히어독의 본문(메모에 든 글)은 명령이 아니다 (11/26): 빼고 본다. python 본문은 빼지 않는다 (코드가 그 글을 돌릴 수 있다)
    // 격리와 읽기 벽이 선 대화(맥)는 그 낱말을 말하기만 하는 것이 분명한 줄을 막지 않는다 (12/26, agentOnlyMentions.ts)
    if (APP_OWNED.test(heredocBodiesRemoved(cmd)) && !(ctx.sandboxed?.() && ctx.sandboxUp?.() && ctx.wall?.() && onlyMentions(cmd))) {
      return {
        kind: 'deny',
        reason: t('올리기 · PR · 합치기와 앱 서비스는 앱이 맡습니다', 'Pushing, PRs, merging and the app service are left to the app'),
        message: `The app does this, not you: call ${MCP}${APP_SUBMIT} to commit, push and open or update the pull request, ${MCP}${APP_CHECKS} for CI, and ${MCP}${APP_MERGE} to squash-merge your own pull request once CI is green. Do not touch the running app service or other worktrees.`,
      }
    }
    if (ctx.write === 'read') return readOnly
    if (gated) return notYet
    const boxed = boxedBash(ctx, cmd) ?? (ctx.mode === 'auto' ? judgeAuto(ctx, cmd, clip(cmd)) : undefined); if (boxed) return boxed // 격리가 걸렸으면 벽은 격리다 (명세 58)
    if (ctx.mode === 'ask') return appCallAsk(ctx, cmd, clip(cmd), { kind: 'ask', summary: clip(cmd), key: `Bash:${cmd}`, label: t(`명령 · ${clip(cmd, 80)}`, `Command · ${clip(cmd, 80)}`) })
    // 편집 자동 수락 · 승인한 계획 (11/26 "편집 자동 수락도 명령 판정을 거치게"): 전에는 APP_OWNED만 막고 나머지는 읽지 않고 허락했다. 자동과 같은 판정을 거친다.
    // 읽기 명령과 작업 폴더 안의 실행은 이 권한이 맡은 일이라 토글과 상관없이 묻지 않는다 (앱 고치기 대화에는 토글 표가 없다)
    return judgeAuto(ctx, cmd, clip(cmd), { read: true, run: true })
  }
  if (tool.startsWith(MCP)) {
    const name = tool.slice(MCP.length)
    if (name === APP_CHECKS) return { kind: 'allow' }
    if (name === APP_SUBMIT || name === APP_SYNC || name === DOC_RETRY) {
      if (name === DOC_RETRY && ctx.scope.kind === 'app' && ctx.scope.app) return notDocRetry()
      if (ctx.write === 'read') return readOnly
      if (gated) return notYet
      if (ctx.mode === 'ask' && name === APP_SUBMIT) return { kind: 'ask', summary: t(`PR 올리기: ${clip(str(input.title), 120)}`, `Open PR: ${clip(str(input.title), 120)}`), key: APP_SUBMIT, label: t('PR 올리기', 'Open PR') }
      return { kind: 'allow' }
    }
    if (name === APP_MERGE) {
      if (ctx.write === 'read') return readOnly
      if (gated) return notYet
      const risk = ctx.mergeRisk?.(), card = risk && riskCard(risk, ctx.mode); if (card) return card // 고위험 PR: 사용자만 답하는 카드 (12/1, highRisk.ts)
      if (ctx.mode === 'ask') return { kind: 'ask', summary: t('PR 합치기 (squash)', 'Merge PR (squash)'), key: APP_MERGE, label: t('PR 합치기', 'Merge PR') }
      return { kind: 'allow' }
    }
    if (name === PR_CLOSE || name === PR_COMMENT) return ctx.write === 'read' ? readOnly : gated ? notYet : judgePr(ctx, name)
    if (!isResearchWrite(name)) return { kind: 'allow' }
    return { kind: 'deny', reason: t('앱 고치기 대화는 연구 프로젝트를 고치지 않습니다', 'App conversations do not change research projects'), message: 'This conversation fixes the app itself; it does not change research notes, records, tasks or flows. Tell the user what should change there instead.' }
  }
  if (tool === 'WebFetch' || tool === 'WebSearch') return judgeWeb(ctx, tool, describeStep(ctx, tool, input).summary, str(input.url))
  return otherAsk(tool, describeStep(ctx, tool, input).summary)
}

/** 앱이 무엇인지 모르는 호출에 이음쇠가 붙인 이름 (agentAcp.ts): 서로 다른 일이 한 이름으로 온다 */
const UNNAMED = /^(?:tool|Unnamed command|Unknown file \(\w+\))$/
/** 앞의 규칙에 없는 도구: 이름마다 묻는다. 이름이 한 가지 일을 뜻하지 않으면 「늘」 없이 한 번씩 묻는다 */
const otherAsk = (tool: string, summary: string): Verdict => ({ kind: 'ask', summary: `${tool} · ${summary}`, key: tool, label: tool, ...((isRepoHooks(tool) || UNNAMED.test(tool)) && { once: true }) })

/** 지금 자동 허용 값 (하나씩 바꾼 것 또는 권한 이름의 기본값) */
const autoNow = (ctx: PolicyCtx) => ctx.auto?.() ?? autoOf({ write: ctx.write, mode: ctx.mode })

/** 웹 검색 · 페이지 읽기: 「웹 보기」가 켜져 있으면 묻지 않는다 (자동 모드는 켜져 있다). 이 컴퓨터 · 내부 네트워크의 페이지는 매번 묻는다 (12/27 검토) */
function judgeWeb(ctx: PolicyCtx, tool: string, summary: string, url: string): Verdict {
  const closed = tool === 'WebFetch' && siteClosed(ctx, url); if (closed) return closed
  const near = tool === 'WebFetch' ? nearHost(url) : undefined
  if (near) return { kind: 'ask', summary: `${tool} · ${summary}`, key: `net:${near}`, label: t(`내부 네트워크 · ${near}`, `Local network · ${near}`), does: 'outside', once: true }
  if (autoNow(ctx).web) return { kind: 'allow' }
  return { kind: 'ask', summary: `${tool} · ${summary}`, key: tool, label: t('웹 보기', 'Web'), does: 'web', turnOn: 'web' }
}

/**
 * 격리 안의 명령이 새 호스트로 나가려 할 때 (11/27, agentSandbox.ts): 「웹 보기」 토글을 따르고, 꺼져 있으면 호스트마다 묻는다(「늘」은 그 토글을 켠다, 12/27. 전에 호스트만 허락한 net: 열쇠도 듣는다).
 * 명령은 판정이 이미 허락했다: 어디로 나가는지만 본다. 이 컴퓨터는 거절(12/1, 한 번 허락하면 모든 포트가 열림), 내부 네트워크의 다른 기기는 매번 묻는다
 */
function judgeNet(ctx: PolicyCtx, raw: string): Verdict {
  const host = raw.toLowerCase(), key = `net:${host}`
  if (ownComputer(host)) return ownComputerDenied(host)
  if (LOCAL_HOST.test(host)) return { kind: 'ask', summary: t(`명령이 이 컴퓨터 · 내부 네트워크에 접속 · ${host}`, `A command connects to this computer or the local network · ${host}`), key, label: t(`내부 네트워크 · ${host}`, `Local network · ${host}`), does: 'outside', once: true }
  const closed = siteClosed(ctx, host); if (closed) return closed
  if (autoNow(ctx).web || ctx.always?.(key) || ctx.ownSite?.(host)) return { kind: 'allow' }
  return { kind: 'ask', summary: t(`명령이 인터넷에 접속 · ${host}`, `A command connects to the internet · ${host}`), key, label: t(`인터넷 · ${host}`, `Internet · ${host}`), does: 'web', turnOn: 'web' }
}
/** 도구 한 번을 허락할지: allow · ask(허락 카드) · deny(막고 이유). 임시 폴더 꼴의 경로는 링크를 따라간 실제 자리로도 본다 (12/1, agentTemp.ts) */
/** 옛 도구 이름은 먼저 지금 이름으로 바꾼다 (12/27): 아래 판정은 지금 이름만 안다. 바꾸지 않으면 옛 이름의 노트 고치기가 범위 · 잡은 파일 판정을 지나친다 */
export function judge(ctx: PolicyCtx, called: string, input: Record<string, unknown>): Verdict {
  const tool = currentTool(called)
  return withRealPlaces(() => { const v = judgeTool(ctx, tool, input); return tool === 'Bash' ? settingsAsk(ctx, str(input.command), unreadUserOnly(ctx, str(input.command), v)) : v })
}
function judgeTool(ctx: PolicyCtx, tool: string, input: Record<string, unknown>): Verdict {
  if (FREE_TOOLS.has(tool)) return { kind: 'allow' }
  if (tool === SANDBOX_NET_TOOL) return judgeNet(ctx, str(input.host))
  if (tool === PLAN_TOOL) {
    if (ctx.mode !== 'plan' || ctx.planOk) return { kind: 'allow', ...(ctx.mode !== 'plan' && { note: PLAN_NOT_SHOWN }) }
    return { kind: 'ask', summary: t('계획', 'Plan'), plan: clip(str(input.plan), 6000), key: `${PLAN_TOOL}:${crypto.randomBytes(4).toString('hex')}`, label: t('계획', 'Plan') }
  }
  if (READ_TOOLS.has(tool)) {
    // 읽는 도구는 ~ 를 홈으로 푼다: 풀지 않고 보면 ~/.zshrc 가 프로젝트 안의 「~」 폴더로 읽혀 묻지 않았다 (11/25 검토)
    const p = pathOf(input).replace(/^~(?=\/|$)/, os.homedir())
    const base = p ? path.resolve(ctx.repo, p) : ctx.repo
    // 링크를 따라간 실제 자리로 본다 (11/27 보안 검토: 프로젝트 안의 링크가 ~/.ssh 를 가리키면 묻지 않고 읽혔다)
    const wall = ctx.wall?.(), inRoots = placer(readRoots(ctx.repo, ctx.readable, wall?.open)), lent = lentRead(ctx)
    const rawBase = p ? (path.isAbsolute(p) ? p : `${ctx.repo}/${p}`) : ctx.repo
    const ok = (at: string) => [inRoots, lent].some((f) => f(at, at === base ? rawBase : undefined))
    // Glob의 무늬가 폴더를 벗어나면(/etc/** · ../../**) 그 자리를 본다: 별표 앞까지가 찾는 폴더다
    const pat = tool === 'Glob' ? str(input.pattern).replace(/^~(?=\/|$)/, os.homedir()) : ''
    const wild = pat.split('/').findIndex((seg) => /[*?[{]/.test(seg))
    const fixed = wild < 0 ? pat : pat.split('/').slice(0, wild).join('/') || (path.isAbsolute(pat) ? '/' : '')
    const abs = ok(base) && fixed && !ok(path.resolve(base, fixed)) ? path.resolve(base, fixed) : base
    if (wall && !(ok(abs) && wallGlob(pat)) && !(abs === base && ctx.own?.path(rawBase, pat))) return wallDenied(abs)
    // 자동 모드 (11/23): 어디든 읽되, 비밀이 든 곳(열쇠 · 앱 개인 설정 · 대화 기록)은 한 번 묻는다. 이 대화 자신의 도구 출력은 빼고 (12/2, agentOwnOutput.ts)
    if (ctx.mode === 'auto' && ctx.write !== 'read') {
      if ((touchesSecret(abs) && !(abs === base && ctx.own?.path(rawBase, pat))) || touchesSecret(pat)) return { kind: 'ask', summary: t(`비밀이 든 곳 읽기: ${abs}`, `Read a place that holds secrets: ${abs}`), key: `${tool}:${abs}`, label: t(`읽기 · ${abs}`, `Read · ${abs}`), once: true }
      if (autoNow(ctx).read) return { kind: 'allow' }
    }
    if (ok(abs)) return { kind: 'allow' }
    return { kind: 'ask', summary: outsideRead(ctx.scope.kind === 'app', abs), key: `${tool}:${abs}`, label: t(`읽기 · ${abs}`, `Read · ${abs}`) }
  }
  if (ctx.scope.kind === 'app') return judgeApp(ctx, tool, input)
  if (tool === `${MCP}${DOC_RETRY}` && ctx.rid !== CENTRAL_RID) return notDocRetry()
  const held = ctx.rid === CENTRAL_RID ? judgeOutside(!!ctx.outside?.(), tool, input, (n) => mcpToolKinds().get(n) === 'read') : undefined; if (held) return held // 앱 밖 에이전트의 말이 온 뒤 (명세 195)
  if (tool === `${MCP}${PR_CLOSE}` || tool === `${MCP}${PR_COMMENT}`) return judgePr(ctx, tool.slice(MCP.length)) // 중앙 대화의 PR 닫기와 댓글. 프로젝트 대화는 PR을 받지 못해 막힌다
  const boxed = tool === 'Bash' ? boxedBash(ctx, str(input.command)) : undefined; if (boxed) return boxed // 격리가 걸린 대화의 명령 (12/2)
  if (ctx.rid === CENTRAL_RID) { const v = centralBoxed(ctx, tool, input) ?? judgeCentral(ctx, tool, input); if (v) return v }
  // 격리가 걸린 프로젝트 대화는 폴더 안의 코드와 자료를 고친다. 그 밖은 전처럼 막는다 (명세 136, agentResearchWrite.ts)
  if ((FILE_WRITE_TOOLS as readonly string[]).includes(tool)) return judgeResearchWrite(ctx, writePaths(input), PLAN_TOOL, { tool, input })
  if (tool.startsWith(MCP)) {
    const name = tool.slice(MCP.length)
    if (!isResearchWrite(name)) return { kind: 'allow' }
    if (ctx.write === 'read') {
      return { kind: 'deny', reason: t('읽기만 하는 대화라 고치지 않습니다', 'This conversation is read-only'), message: 'This conversation is read-only: do not change notes, records or problems. Tell the user what you would change instead.' }
    }
    if (ctx.mode === 'plan' && !ctx.planOk) {
      return {
        kind: 'deny',
        reason: t('계획을 승인하기 전이라 고치지 않습니다', 'Not changed before the plan is approved'),
        message: `Plan first: do not change anything yet. When your plan is ready, call ${PLAN_TOOL} with the plan; the user approves it in the app, then you can make the changes.`,
      }
    }
    if (isPlaceTool(name)) return judgeNoteMove(ctx, name, input, { projects: changeable(ctx), dir: scopeDir(ctx.scope), holds: (f) => inScope(ctx.scope, f) }) // 떠나는 곳과 옮길 곳을 모두 본다 (12/28, agentNoteMove.ts)
    const project = str(input.project)
    const other = !!project && project !== ctx.rid
    // 지식 라이브러리의 대화(개념노트 기록에서 연 대화)는 개념노트가 제 범위다. 새로 만들기 concept_new(12/25)도 concept_edit와 같다
    if ((/^concept_(edit|new)$/.test(name) && ctx.rid !== LIBRARY_RID) || (other && !canChange(ctx, project))) {
      // 전체 범위(중앙 대화 · 옛 대화): 이 대화의 프로젝트 밖을 고칠 때마다 묻는다 (고친 것은 여전히 수정 검토를 거친다)
      if (ctx.scope.kind === 'all') {
        const where = /^concept_(edit|new)$/.test(name) ? t('개념노트', 'Concept note') : project
        const what = describeStep(ctx, tool, input).summary
        return { kind: 'ask', summary: t(`다른 곳 고치기 · ${where} · ${what}`, `Change elsewhere · ${where} · ${what}`), key: `${name}:${project}:${what}`, label: t(`${where} 고치기`, `Change ${where}`), once: true }
      }
      return {
        kind: 'deny',
        reason: t('이 대화가 고치는 프로젝트 밖이라 읽기만 합니다', 'Outside the projects this conversation changes: read only'),
        message: `That is outside the projects this conversation may change (${changeable(ctx).join(', ')}); other projects and concept notes are read-only here. Do not change it. If the work needs it, call ${HELP_TOOL} so the central conversation can hand it to the right conversation, or tell the user what should change and where.`,
      }
    }
    if (name === 'note_edit') {
      const file = str(input.file)
      if (!other && !inScope(ctx.scope, file)) {
        return {
          kind: 'deny',
          reason: t(`범위 밖 노트라 고치지 않습니다: ${file}`, `Note outside this conversation's scope: ${file}`),
          message: `${file} is outside this conversation's scope (${scopeDir(ctx.scope)}). Do not change it; tell the user what should change there and why.`,
        }
      }
      const by = other ? ctx.claimedBy(file, project) : ctx.claimedBy(file)
      if (by) {
        return {
          kind: 'deny',
          reason: t(`다른 대화(「${by}」)가 고치는 중인 파일입니다: ${file}`, `Another conversation ("${by}") is changing ${file}`),
          message: `Another conversation ("${by}") is changing ${file} right now. Do not change it; finish what you can and tell the user.`,
        }
      }
      const claim = other ? `${project}:${file}` : file
      const at = other ? `${project} · ${file}` : file
      if (ctx.mode === 'ask') return { kind: 'ask', summary: t(`노트 고치기: ${at}`, `Edit note: ${at}`), key: `note_edit:${claim}`, label: t(`노트 고치기 · ${at}`, `Edit note · ${at}`), claim }
      return { kind: 'allow', claim }
    }
    if (ctx.mode === 'ask') return { kind: 'ask', summary: `${name} · ${describeStep(ctx, tool, input).summary}`, key: name, label: name }
    return { kind: 'allow' }
  }
  const step = describeStep(ctx, tool, input)
  if (tool === 'Bash') return judgeCommand(ctx, str(input.command), step.summary)
  if (tool === 'WebFetch' || tool === 'WebSearch') return judgeWeb(ctx, tool, step.summary, str(input.url))
  return otherAsk(tool, step.summary)
}

/**
 * 명령 한 줄 (10/28 사용자 결정 "권한을 명령 대신 하는 일로"): 하는 일로 나눠 토글대로.
 * 읽기 · 실행은 토글이 켜져 있으면 묻지 않고, 편집은 맡기는 정도(편집 자동 수락)가, 삭제 · 외부는 늘 한 번씩 묻는다
 */
function judgeCommand(ctx: PolicyCtx, cmd: string, summary: string): Verdict {
  return lockedWrite(ctx.repo, cmd) ?? loopbackFirst(ctx, cmd, summary, (c) => readFully(ctx, c, summary, commandCore(ctx, c, summary)))
}
/** 방금 쓴 임시 파일을 치우는 rm 을 빼고 볼지 (chat-cleanup.ts): 읽기 전용 대화에서는 빼지 않는다. 빼면 줄이 「실행」이 되어 편집 · 삭제 막기를 지나간다 (12/1 검토) */
const fresh = (ctx: PolicyCtx) => (ctx.write === 'read' ? {} : { exists })
const readOnlyDeny = (more = ''): Verdict => ({ kind: 'deny', reason: t('읽기만 하는 대화라 고치지 않습니다', 'This conversation is read-only'), message: 'This conversation is read-only: do not change, move or delete files. Tell the user what you would change instead.' + more })
/** 임시 파일의 실제 자리. 대화의 폴더 안이면 null (폴더의 경로가 디스크와 다른 대소문자로 적혔어도, 12/28 검토) */
function tempPlace(ctx: PolicyCtx, file: string): string | null {
  const at = realPlace(file.replace(/^\$\{?TMPDIR\}?/, process.env.TMPDIR ?? ''))
  return at && [ctx.repo, ...ctx.readable].some((r) => within(at, realPlace(path.resolve(r)) ?? r)) ? null : at
}
function commandCore(ctx: PolicyCtx, cmd: string, summary: string): Verdict {
  const gated = ctx.mode === 'plan' && !ctx.planOk
  const where = { cwd: ctx.repo, home: os.homedir(), inside: placer([ctx.repo, ...ctx.readable]), slashes: true, keepEdit: ctx.write === 'read' || gated, ...fresh(ctx) } // keepEdit: 막던 편집이 묻기로 풀리지 않게 (명세 127(.agents/specs/archive/127-shell-reading-rest.md))
  const kind = commandKind(cmd, where)
  // 읽기 전용: 읽기 줄의 출력을 임시 파일에 받는 것은 읽기다 (12/28): 거절 글과 소개가 그렇게 하라고 안내한다. 다른 편집이 하나라도 있으면 전처럼 막는다
  const does = ctx.write === 'read' && !gated && kind === 'edit' && readsToTemp(cmd, where, (f) => tempPlace(ctx, f)) ? 'read' : kind, auto = ctx.auto?.() ?? autoOf({ write: ctx.write, mode: ctx.mode }), what = clip(cmd, 80)
  if (ctx.mode === 'auto' && ctx.write !== 'read') return autoCore(ctx, cmd, summary)
  // 읽기 전용: 새 자리와 주고받는 git 가운데 저장소를 바꾸는 것(설정 쓰기 · 원격 정하기 · 받기)은 그 git 때문에 밖이 되어도 전처럼 막는다 (11/27 검토)
  if (ctx.write === 'read' && does === 'outside' && GIT_REPO_WRITE.test(cmd) && commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true }) === 'outside') return readOnlyDeny()
  if (ctx.write === 'read' && does !== 'read' && holdsEdit(cmd, where)) return readOnlyDeny(' This line changes files or git: run the rest without that part. To keep its output, write it to a path spelled out under /tmp.')
  if (does === 'read') {
    if (auto.read) return { kind: 'allow' }
    return { kind: 'ask', summary, key: 'read', label: t('읽기', 'Read'), does, turnOn: 'read' }
  }
  if (does === 'edit' || does === 'delete') {
    if (ctx.write === 'read') return readOnlyDeny()
    if (gated) return { kind: 'deny', reason: t('계획을 승인하기 전이라 고치지 않습니다', 'Not changed before the plan is approved'), message: `Plan first: do not change anything yet. When your plan is ready, call ${PLAN_TOOL} with the plan; the user approves it in the app, then you can make the changes.` }
    if (does === 'delete') return { kind: 'ask', summary, key: `delete:${cmd}`, label: t(`삭제 · ${what}`, `Delete · ${what}`), does, once: true }
    // 편집 자동 수락이 묻지 않고 맡는 편집은 git 내부(.git: 훅 · 설정은 git이 실행한다) 밖만 (11/27 보안 검토). 링크로 밖을 가리키는 곳은 위의 does 가 이미 밖이다
    if (ctx.mode === 'edit') return touchesGit(ctx, cmd) ? gitAsk(ctx, summary, cmd, what) : { kind: 'allow' }
    return { kind: 'ask', summary, key: 'edit', label: t('편집', 'Edit'), does, turnOn: 'edit' }
  }
  if (does === 'run') {
    // 「늘」은 줄 안의 실행 프로그램이 모두 허락됐을 때만 (pnpm test 늘이 `pnpm test && ./deploy.sh`를 묻지 않고 돌리지 않게)
    const progs = runPrograms(cmd)
    const missing = progs.filter((p) => !ctx.always?.(`run:${p}`))
    // 묻지 않고 돌리는 실행도 git 내부(훅 · 설정)를 건드리면 한 번 묻는다 (11/27 검토)
    if (auto.run || (progs.length > 0 && !missing.length)) return touchesGit(ctx, cmd) ? gitAsk(ctx, summary, cmd, what) : { kind: 'allow' }
    const prog = missing[0] ?? runProgram(cmd)
    return { kind: 'ask', summary, key: `run:${prog}`, label: t(`실행 · ${prog}`, `Run · ${prog}`), does }
  }
  // gh 로 읽기만 하는 명령 (11/26): 웹 검색 · 페이지 읽기와 같이 「웹 보기」 토글을 따른다. 그 줄의 나머지는 읽기뿐이라(commandKind) 읽기도 켜져 있어야 묻지 않는다
  if (does === 'web') {
    if (!auto.web) return { kind: 'ask', summary, key: 'web', label: t('웹 보기', 'Web'), does, turnOn: 'web' }
    return auto.read ? { kind: 'allow' } : { kind: 'ask', summary, key: 'read', label: t('읽기', 'Read'), does: 'read', turnOn: 'read' }
  }
  return { kind: 'ask', summary, key: `${does}:${cmd}`, label: t(`외부 · ${what}`, `Outside · ${what}`), does: 'outside', once: true, critical: outsideCritical(ctx, cmd) }
}

/**
 * 명령이 git 내부(.git)를 건드리는지 (11/27 보안 검토): / 가 든 낱말까지 실제 자리로(링크를 따라, 그 자리에 .git 이 있을 때) 본다.
 * cd "$(git rev-parse --git-dir)" 처럼 git 폴더로 옮겨 가는 치환도 그렇게 본다. 무늬 · 셸의 다른 꼴로 비켜 가는 것은 OS 격리가 막을 몫이다
 */
const touchesGit = (ctx: PolicyCtx, cmd: string) => leaves(ctx, cmd, [ctx.repo, ...ctx.readable])
/** roots 밖이나 git 내부를 건드리는지 (자동 모드는 roots = 작업 폴더만: 함께 읽는 폴더도 고치지 않는다) */
const leaves = (ctx: PolicyCtx, cmd: string, roots: string[]) => GIT_DIR_CD.test(cmd) || commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: placer(roots, { noGit: true }), slashes: true }) === 'outside'
const GIT_REPO_WRITE = /\bgit\b[^;&|\n]*\s(config|fetch|pull)\b|\bgit\b[^;&|\n]*\sremote\s+(add|set-url)\b/
// 편집 · 실행 갈래에서 touchesGit 이 걸리면 작업 폴더 안이니 git 내부다: 까닭을 모르게 나와도(none) git 으로 (11/30 검토)
function gitAsk(ctx: PolicyCtx, summary: string, cmd: string, what: string): Verdict {
  const c = outsideCritical(ctx, cmd)
  return { kind: 'ask', summary, key: `outside:${cmd}`, label: t(`git 내부 · ${what}`, `Git internals · ${what}`), does: 'outside', once: true, critical: c === 'none' ? 'git' : c }
}

/** pnpm install --frozen-lockfile: 잠금 파일 그대로 까는 것이라 새 꾸러미를 받지 않는다 (작업 폴더를 처음 열 때) */
// (--옵션\s*)* 꼴은 맞지 않는 긴 줄에서 되짚기가 폭발한다(옵션 28개에 6초): 옵션 사이 빈칸을 꼭 하나 이상으로
const FROZEN_INSTALL = /^\s*pnpm\s+(install|i)(\s+--[\w-]+)*\s*$/

/**
 * 자동 모드의 명령 (11/23 사용자 "클로드 자동 모드처럼"): 읽기는 어디든, 작업 폴더 안의 편집 · 실행은 묻지 않는다.
 * 크리티컬한 일(지우기 · 외부로 내보내기 · 합치기 · 앱 다시 시작 · 돈 · 계정)과 비밀이 든 곳, 폴더 밖을 바꾸거나 돌리는 것만 한 번 묻는다.
 * 읽기 전용 · 계획 승인 전은 부르기 전에 걸렀다. on = 읽기 · 실행을 묻지 않을지 (기본은 이 대화의 토글, 앱 고치기의 편집 자동 수락은 늘 켬)
 */
function judgeAuto(ctx: PolicyCtx, cmd: string, summary: string, on: Pick<ChatAutoValues, 'read' | 'run'> = autoNow(ctx)): Verdict {
  return loopbackFirst(ctx, cmd, summary, (c) => readFully(ctx, c, summary, autoCore(ctx, c, summary, on)))
}
function autoCore(ctx: PolicyCtx, cmd: string, summary: string, on: Pick<ChatAutoValues, 'read' | 'run'> = autoNow(ctx)): Verdict {
  const what = clip(cmd, 80)
  const once = (does: ChatKind, label: string, critical?: AskCritical): Verdict => ({ kind: 'ask', summary, key: `${does}:${cmd}`, label: `${label} · ${what}`, does, once: true, ...(critical && { critical }) })
  // 폴더 밖 카드의 이름은 까닭대로 (git 내부 · 폴더 밖)
  const leftAsk = (critical: AskCritical) => once('outside', critical === 'none' ? t('폴더 밖', 'Outside the folder') : critical === 'git' ? t('git 내부', 'Git internals') : t('외부', 'Outside'), critical)
  // cat 이 받는 확실한 히어독의 본문에 든 글 (11/26)로는 묻지 않는다: 비밀 · 크리티컬 모두 그 본문만 빼고 본다 (python 코드는 파일을 읽고 프로그램을 돌린다)
  const bare = heredocBodiesRemoved(cmd)
  // 비밀 카드에는 does 가 없어 중앙은 줄인 요약(summary)에서만 비밀을 알아본다 (11/30): 요약에 비밀이 보이면 전처럼 비밀 카드로 묻고,
  // 줄이 길어 요약에서 비밀이 잘리면 지우기 · 크리티컬 · 외부 · 폴더 밖 고치기 카드를 먼저 준다 (중앙이 크리티컬로 알아보게). 모두 「늘」 없이 한 번
  const secret = touchesSecret(bare)
  const secretAsk: Verdict = { kind: 'ask', summary, key: `secret:${cmd}`, label: t(`비밀 · ${what}`, `Secret · ${what}`), once: true }
  if (secret && touchesSecret(summary)) return secretAsk
  const anywhere = commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true, ...fresh(ctx) })
  if (anywhere === 'delete') return !secret && ctx.mode === 'auto' && ctx.restorable?.(cmd) === true ? { kind: 'allow' } : once('delete', t('삭제', 'Delete'))
  const crit = lineCritical(bare, !secret && (anywhere === 'read' || anywhere === 'web'))
  if (crit) return once('outside', t(crit.ko, crit.en), crit.key)
  if (!secret && ctx.scope.kind === 'app' && FROZEN_INSTALL.test(cmd) && cmd.includes('--frozen-lockfile')) return { kind: 'allow' }
  if (anywhere === 'outside') return once('outside', t('외부', 'Outside'), outsideCritical(ctx, cmd))
  if (secret) {
    // 비밀이 든 줄이라 요약에서 비밀이 잘려도 중앙이 답하지 않게 돈 · 계정으로 (11/30)
    if (anywhere !== 'read' && anywhere !== 'web' && leaves(ctx, cmd, [ctx.repo])) return once('outside', t('폴더 밖 · git 내부', 'Outside the folder · git internals'), 'money')
    return secretAsk
  }
  // gh 로 읽기만 하는 명령 (11/26): 「웹 보기」 토글을 따른다 (자동 모드는 켜져 있다)
  if (anywhere === 'web') {
    if (!autoNow(ctx).web) return { kind: 'ask', summary, key: 'web', label: t('웹 보기', 'Web'), does: 'web', turnOn: 'web' }
    return on.read ? { kind: 'allow' } : { kind: 'ask', summary, key: 'read', label: t('읽기', 'Read'), does: 'read', turnOn: 'read' }
  }
  if (anywhere === 'read') return on.read ? { kind: 'allow' } : { kind: 'ask', summary, key: 'read', label: t('읽기', 'Read'), does: 'read', turnOn: 'read' }
  // 편집 · 실행이 작업 폴더 밖 경로를 건드리면 묻는다 (고치기는 이 대화의 작업 폴더 안에서만, 함께 읽는 폴더도 고치지 않는다)
  if (leaves(ctx, cmd, [ctx.repo])) return leftAsk(outsideCritical(ctx, cmd))
  if (anywhere === 'edit') return { kind: 'allow' }
  const progs = runPrograms(cmd)
  if (on.run || (progs.length > 0 && progs.every((p) => ctx.always?.(`run:${p}`)))) return { kind: 'allow' }
  const prog = progs.find((p) => !ctx.always?.(`run:${p}`)) ?? runProgram(cmd)
  return { kind: 'ask', summary, key: `run:${prog}`, label: t(`실행 · ${prog}`, `Run · ${prog}`), does: 'run' }
}

/**
 * 끝까지 읽은 명령만 묻지 않고 지나가기 (11/26 사용자 결정, 설계 .agents/notes/designs/2026-11-26-command-verdict-read-fully.md):
 * 판정이 허락한 Bash 명령도 줄을 끝까지 읽지 못했으면(unreadWhy) 한 번 묻는다. 묻거나 막는 판정은 그대로 둔다 (이 검사로 가벼워지는 줄은 없다).
 * 모르는 프로그램은 지금의 실행 묻기와 같다(「늘」 있음, 열쇠 run:<프로그램>). 그 밖은 「읽지 못한 명령 · 까닭」으로 「늘」 없이 묻는다
 */
function readFully(ctx: PolicyCtx, cmd: string, summary: string, v: Verdict): Verdict {
  if (v.kind !== 'allow') return v
  const why = unreadWhy(cmd, { known: (p) => !!ctx.always?.(`run:${p}`) })
  if (!why) return v
  if (why.why === 'prog') return { kind: 'ask', summary, key: `run:${why.name}`, label: t(`실행 · ${why.name}`, `Run · ${why.name}`), does: 'run' }
  const [ko, en] = unreadLabel(why)
  return { kind: 'ask', summary, key: `unread:${cmd}`, label: t(`읽지 못한 명령 · ${ko}`, `Unread command · ${en}`), does: 'run', once: true }
}
/**
 * 읽지 못한 명령의 카드는 사용자만 답한다 (12/2 사용자 결정 C2, 넓힘): Bash의 묻기는 어느 갈래에서 나왔든(실행 토글이 꺼진 「실행」 카드 · 앱 고치기 수동의
 * 「명령」 카드 포함) 줄을 끝까지 읽지 못했으면 「읽지 못한 명령」 카드(「늘」 없음)로 바꾸고 크리티컬 까닭을 단다: 중앙의 chat_answer가 409로 거절된다.
 * 이미 크리티컬인 카드 · 지우기 · 비밀 · 우회 카드는 그대로(이름과 장치를 지킨다), 모르는 프로그램만 못 읽은 줄은 그대로다. 묻기만 바뀌고 허락 · 거절은 그대로다
 */
function unreadUserOnly(ctx: PolicyCtx, cmd: string, v: Verdict): Verdict {
  if (v.kind !== 'ask' || v.does === 'delete' || v.bypass || v.plan || v.key.startsWith('secret:')) return v
  const outsideOnly = varOutside(ctx, cmd, v)
  if (v.critical && v.critical !== 'none' && !outsideOnly) return v
  if (v.key.startsWith('unread:')) return { ...v, critical: 'outside' }
  const why = unreadWhy(cmd, { known: (p) => !!ctx.always?.(`run:${p}`), ...(outsideOnly && { vars: false }) })
  if (!why || why.why === 'prog') return v
  const [ko, en] = unreadLabel(why)
  return { kind: 'ask', summary: v.summary, key: `unread:${cmd}`, label: t(`읽지 못한 명령 · ${ko}`, `Unread command · ${en}`), does: 'run', once: true, critical: 'outside' }
}
/** 변수 때문에만 「외부」인 카드인가 (할 일 82): 다른 까닭으로도 못 읽은 줄이면 「읽지 못한 명령」으로. 크리티컬 목록 · 앱 서버 부르기 카드는 이름을 지킨다 */
function varOutside(ctx: PolicyCtx, cmd: string, v: Verdict): boolean {
  if (v.kind !== 'ask' || v.does !== 'outside' || v.critical !== 'outside' || v.key.startsWith('unread:')) return false
  if (commandCritical(heredocBodiesRemoved(cmd)) || appCallOf(ctx, cmd)) return false
  return varOnlyOutside(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true, ...fresh(ctx) })
}
