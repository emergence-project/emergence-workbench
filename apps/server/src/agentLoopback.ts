/**
 * 이 앱 서버를 curl 로 읽기만 하는 명령 (2026-11-30 피드백 「허락 판정」): 「외부로 내보내기」로 묻지 않는다.
 * 줄의 모양은 core chat-loopback.ts 가 보고(맞는 꼴만), 여기서는 어느 포트 · 길을 허락할지를 정한다. 허락 목록이라 적지 않은 길은 전처럼 묻는다.
 * - 포트: 이 서버가 듣는 포트와 저장소의 실사용 서비스(5174) · 예제 화면(5173). 다른 로컬 서비스는 아니다
 * - 길: API 목록(/api), 앱 상태 · 버전, Claude · Codex 계정 목록(11/30 사용자 「넓혀도 돼」: 이름 · 이메일 · 요금제 · 한도만이고 토큰은 없다),
 *   그 대화의 프로젝트(/api/researches/<그 대화의 rid>/…)를 읽는 길 몇. 다른 프로젝트 · 계정 로그인 · 더하기 · 빼기 · 대화 기록 ·
 *   설정 비밀 · 바깥을 부르는 길(fetch=1 · 새 논문 · 추천 · Google)은 목록에 없다
 * - 읽기 전용 대화와 중앙 대화는 쓰지 않는다 (전처럼 묻는다). 비밀이 든 곳을 가리키는 줄도 쓰지 않는다
 * OS 격리 안의 대화(연구 · 지식)에서는 쓰지 않는다 (12/1): 격리가 루프백을 통째로 막아(프록시 없이 붙는 연결은 EPERM, 프록시 길은 거절 목록 —
 * agentSandbox.ts LOOPBACK_DENIED) 판정을 지나가도 반드시 실패한다. 그래서 curl 이 루프백에 붙는 줄은 돌리기 전에 거절하고, 까닭 · 대신 쓸 앱 MCP 도구 ·
 * 「다시 시도하지 말 것」을 에이전트에게 돌려준다 (boxedDenied, 헛된 시도로 토큰을 쓰지 않게). 묻지 않는 길은 격리 밖 대화(앱 고치기 · 격리를 걸지 못한 대화)의 것이다
 */
import os from 'node:os'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { appCall, commandKind, curlsLoopback, loopbackReadsReplaced, stateOnlyCommand, touchesSecret, type AppCall, type LoopbackUrl } from '@rw/core'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { GH_TOOL, PULL_TOOL } from './centralGuide.js'
import { criticalCard } from './critical.js'
import { t } from './i18n.js'

let appPort: number | undefined
/** 이 서버가 듣는 포트 (app.ts가 켤 때 적는다) */
export function setAppPort(port: number | undefined): void { appPort = port }
const ports = () => new Set([5173, 5174, ...(appPort ? [appPort] : [])])

/** 앱 전체의 읽는 길: 물음표 뒤 없이 (/api 만 ?all=1). /api/app/status?fetch=1 · /api/app/info?pr= 는 바깥을 부른다.
 *  계정 목록의 GET 은 파일을 읽고(claudeAccounts.ts state) Claude 쪽은 버전 확인(claude --version)을 10분에 한 번 띄울 수 있다. 쓰기 · 바깥 호출은 없다:
 *  비었거나 오래된 한도를 뒤에서 채우는 물음(바깥 호출, refreshLimits)은 화면이 붙이는 머리(routes/claudeAccounts.ts SCREEN_HEADER)가 있을 때만 돌고,
 *  여기서 묻지 않고 지나가는 curl 은 그 머리를 붙일 수 없다(core chat-loopback.ts HEADER 는 accept · cache-control 같은 것만. agentLoopback.test.ts 가 잡는다).
 *  응답 칸은 contract/claudeAccounts.ts 이고 토큰이 없다(칸이 늘면 agentLoopback.test.ts 가 잡는다). 그 아래 길(로그인 · 코드 · 역할)은 POST 라 넣지 않는다 */
const APP_PATHS = new Set(['/api', '/api/app/status', '/api/app/version', '/api/app/info', '/api/claude-accounts', '/api/codex-accounts'])
/** 프로젝트 안의 읽는 길 (/api/researches/<rid> 뒤). export · 그림 · PDF · 올리기 상태 같은 것은 넣지 않았다 */
const PROJECT_SUB = /^(|\/(agent-rules|agent-status|changes|changes\/count|comments|comments\/[\w.-]+|file|files|history|journal|notes|notes\/links|project|records|tasks|tasks\/[\w.-]+|topics|topics\/overview|manuscripts|materials|statements\/[\w.-]+|sync|repo))$/

/** 그 대화(rid)가 묻지 않고 읽어도 되는 주소인지 */
export function loopbackAllowed(rid: string, u: LoopbackUrl): boolean {
  if (!ports().has(u.port)) return false
  if (APP_PATHS.has(u.path)) return u.query === '' || (u.path === '/api' && u.query === 'all=1')
  const m = /^\/api\/researches\/([^/]+)(.*)$/.exec(u.path)
  if (!m || m[1] !== rid || rid.startsWith('_') || !PROJECT_SUB.test(m[2]!)) return false
  return !u.query.split('&').some((kv) => kv.startsWith('fetch='))
}

/** 루프백 읽기 curl 조각을 true 로 바꾼 명령 (판정이 이 글로 묻지 않고 지나갈 때만 쓴다). 쓸 수 없으면 null */
export function loopbackReplaced(ctx: { rid: string; write: string }, cmd: string): string | null {
  if (ctx.write === 'read' || ctx.rid === CENTRAL_RID || touchesSecret(cmd)) return null
  return loopbackReadsReplaced(cmd, (u) => loopbackAllowed(ctx.rid, u))
}

/** 이 대화의 명령이 OS 격리 안에서 도는가: 앱 고치기 · 중앙이 아니고, 실행기가 격리를 걸었다고 알렸다 (알림이 없는 시험은 대화 종류와 RW_AGENT_SANDBOX 로).
 *  중앙도 12/2부터 격리 안에서 돌지만 여기서는 전처럼 밖으로 본다: 중앙의 물음에 붙는 크리티컬 표시(appCallMark)를 가볍게 하지 않으려고. 중앙의 격리는 centralBoxed 가 본다 */
const confined = (ctx: Pick<PolicyCtx, 'rid' | 'scope' | 'sandboxed'>): boolean =>
  ctx.scope.kind !== 'app' && ctx.rid !== CENTRAL_RID && (ctx.sandboxed ? ctx.sandboxed() : process.env.RW_AGENT_SANDBOX !== '0')

let appHosts: string[] = []
/** 이 컴퓨터를 가리키는 바깥 이름 (「폰에서 보기」의 Tailscale 이름, app.ts 가 알게 될 때 적는다) */
export function setAppHosts(hosts: string[]): void { appHosts = hosts }
export const appHostNames = (): string[] => appHosts

/**
 * 격리 밖에서 도는 대화의 명령이 이 앱 서버를 부를 수 있어 보이면 그 까닭 (12/1 사용자 결정 「판정에서 묻기」, core chat-appcall.ts 가 글을 본다).
 * - 격리 밖: 앱 고치기 대화(agentSandbox.ts 가 넣지 않는다) · 중앙 대화(12/2부터 격리 안이지만 이 물음은 전처럼 둔다: confined)와, 실행기가 OS 격리를 걸었다고 알리지 않은 대화(ctx.sandboxed: Codex · Gemini 엔진,
 *   RW_AGENT_SANDBOX=0). 격리 안의 대화는 격리가 이 컴퓨터로의 접속을 묻지 않고 막는다(12/1, agentSandbox.ts). 격리를 쓸 수 없는 컴퓨터에서 라이브러리가
 *   조용히 격리 없이 돌리는 경우(failIfUnavailable: false)는 실행기도 알지 못해 여기서도 모른다
 * - 읽기 · 고치기뿐인 줄(grep '/api/' · git commit -m '… /api/…' · echo … > 파일)은 프로그램을 돌리지 않아 보지 않는다
 * - 앱 포트: 이 서버가 듣는 포트와 실사용 서비스(5174), 예제 모드로 도는 서버면 그 화면(5173)까지
 */
export function appCallOf(ctx: Pick<PolicyCtx, 'rid' | 'scope' | 'repo' | 'sandboxed'>, cmd: string): AppCall | undefined {
  if (confined(ctx)) return undefined
  const kind = commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true })
  if (kind === 'read' || kind === 'web' || kind === 'edit') return undefined
  return appCall(cmd, { ports: [5174, ...(appPort ? [appPort] : []), ...(process.env.RW_SANDBOX === '1' ? [5173] : [])], names: appHosts })
}

/** 이미 사용자에게 남는 물음인가: 중앙의 chat_answer 거르기와 같은 함수(critical.ts criticalCard)로 본다. 비밀 카드는 요약에서 비밀이 잘려도 사용자 몫이다 */
export const userOnly = (ctx: Pick<PolicyCtx, 'rid'>, v: Extract<Verdict, { kind: 'ask' }>): boolean =>
  v.key.startsWith('secret:') || !!criticalCard({ tool: 'Bash', summary: v.summary, does: v.does, critical: v.critical }, ctx.rid)

const WHY: Record<AppCall, [string, string]> = {
  address: ['이 앱 서버 부르기', "Calls this app's server"], api: ['이 앱 서버 부르기', "Calls this app's server"], client: ['네트워크 프로그램', 'Network program'],
  code: ['한 줄 코드의 네트워크 · 프로그램 호출', 'Network or program call from one-line code'], long: ['읽지 못한 긴 명령', 'Command too long to read'],
}

/**
 * 이 앱 서버를 부를 수 있어 보이는 명령의 판정 (12/1): 판정 v 가 허락이거나 중앙이 답할 수 있는 물음이면 curl 처럼 「외부」로 한 번 묻고
 * 크리티컬(외부로 내보내기)이라 중앙의 chat_answer 가 거절된다. 막는 판정과 이미 사용자에게 남는 물음(지우기 · 비밀 · 크리티컬한 외부)은 그대로 둔다:
 * 이 길로는 무거워지기만 한다
 */
export function appCallAsk(ctx: PolicyCtx, cmd: string, summary: string, v: Verdict): Verdict {
  if (v.kind === 'deny' || (v.kind === 'ask' && userOnly(ctx, v))) return v
  const why = appCallOf(ctx, cmd)
  if (!why) return v
  const what = cmd.length > 80 ? `${cmd.slice(0, 80)}…` : cmd
  return { kind: 'ask', summary, key: `outside:${cmd}`, label: t(`${WHY[why][0]} · ${what}`, `${WHY[why][1]} · ${what}`), does: 'outside', once: true, critical: 'outside' }
}
/** 중앙의 우회 물음: 모양(명령 · 까닭 · 폴더, 「늘」)은 curl 과 같이 그대로 두고, 크리티컬 까닭이 없던 카드에만 까닭을 적는다 (중앙의 물음은 전부터 사용자가 답한다) */
export function appCallMark(ctx: PolicyCtx, cmd: string, v: Verdict): Verdict {
  return v.kind === 'ask' && !userOnly(ctx, v) && appCallOf(ctx, cmd) ? { ...v, critical: 'outside' } : v
}

/**
 * 명령 판정(run)을 이 앱 서버를 부르는 줄에 맞춰 돌린다 (agentPolicy 의 judgeCommand · judgeAuto 가 쓴다).
 * - 허락한 길을 curl 로 읽기만 하는 줄 (11/30): 그 curl 조각을 true 로 바꾼 글이 묻지 않고 지나가면 그대로 지나간다. 그 밖(묻거나 막는 판정)은
 *   원래 줄로 전처럼 판정한다: 이 길로는 묻지 않음으로만 바뀌고, 묻는 카드의 모양 · 크리티컬 판정은 그대로다
 * - 그 밖에 이 앱 서버를 부를 수 있어 보이는 줄 (12/1): appCallAsk
 * - OS 격리 안의 대화 (12/1): curl 이 루프백에 붙는 줄(core chat-loopback.ts curlsLoopback)은 묻지도 지나가지도 않고 거절한다. 다른 까닭으로 이미 막는
 *   판정은 그대로 둔다. 그 밖의 줄은 전과 같다 (묻지 않는 길은 그런 줄에만 있었으니, 이 길로는 거절로만 바뀐다)
 */
export function loopbackFirst(ctx: PolicyCtx, cmd: string, summary: string, run: (c: string) => Verdict): Verdict {
  const judged = (c: string) => appCallAsk(ctx, c, summary, run(c))
  if (confined(ctx)) {
    const v = judged(cmd)
    return v.kind !== 'deny' && curlsLoopback(cmd) ? boxedDenied() : v
  }
  const c = loopbackReplaced(ctx, cmd)
  const v = c === null ? undefined : judged(c)
  return v?.kind === 'allow' ? v : judged(cmd)
}

/** 격리 안의 대화가 가진 앱 MCP 도구 가운데 curl 로 읽던 것을 읽는 도구 (실제로 있는 이름만: agentLoopback.test.ts 가 등록 표와 견준다) */
export const BOXED_TOOLS = ['project_status', 'note_list', 'note_read', 'record_list', 'record_read', 'task_list', 'task_read', 'rules', 'app_version']
/** 격리 안의 대화에서 루프백에 붙는 curl 의 거절: 까닭 · 대신 쓸 것 · 다시 하지 말 것 (Bash 거절 글은 도구 결과로 에이전트에게 그대로 간다) */
export function boxedDenied(): Verdict {
  return {
    kind: 'deny',
    reason: t('격리 안의 명령은 이 컴퓨터(localhost)에 접속하지 못합니다. 앱의 자료는 앱 도구로 읽습니다', 'Commands in the sandbox cannot connect to this computer (localhost). App data is read with the app tools'),
    message: `Not run: this line makes curl connect to this computer (localhost, 127.0.0.1, [::1] or 0.0.0.0), and that always fails here. Shell commands in this conversation run inside an OS sandbox that cannot reach this computer on any port, with or without a proxy, and the user cannot allow it. Do not retry it in any other form (another address or name for this computer, another client, port or proxy). If the line has other steps, run them without the curl. To read what the app knows, use the workbench MCP tools instead: ${BOXED_TOOLS.map((n) => `mcp__workbench__${n}`).join(', ')}. If none of them gives what you need, tell the user what you need instead.`,
  }
}

/** 명령 자리에 선 gh (줄 처음 · 이음표 · 괄호 뒤). grep gh 처럼 인자로 선 낱말은 아니다 */
const RUNS_GH = /(?:^|[\n;&|(`{])\s*(?:command\s+|env\s+)?gh(?:\s|$)/
const boxed = (ko: string, en: string, message: string): Verdict => ({ kind: 'deny', reason: t(ko, en), message })

/**
 * OS 격리 안의 중앙 대화에서 반드시 실패하는 줄 (12/2): 돌리기 전에 거절하고 대신 쓸 도구를 알린다. 벽은 격리이고, 이것은 헛된 시도 · 허락해도 실패하는 물음을 줄이는 알림이다.
 * gh(로그인 파일을 읽지 못한다) · 이 컴퓨터에 붙는 curl(boxedDenied) · git fetch(저장소에 쓰지 못한다: 격리 밖에서는 묻지 않고 돌던 것) 셋뿐이다
 * 중앙의 판정(agentPolicy.ts judgeCentral)보다 먼저 본다. 실행기가 격리를 걸었다고 알린 대화(ctx.sandboxed)의 Bash 에만 듣는다
 */
export function centralBoxed(ctx: Pick<PolicyCtx, 'sandboxed'>, tool: string, input: Record<string, unknown>): Verdict | undefined {
  const cmd = tool === 'Bash' && ctx.sandboxed?.() && typeof input.command === 'string' ? input.command : ''
  if (!cmd) return undefined
  if (RUNS_GH.test(cmd)) return boxed('중앙의 셸은 OS 격리 안이라 gh가 돌지 않습니다. 읽기는 github_read, PR 댓글은 pr_comment 도구로, 그 밖에 바꾸는 일은 하위 대화가 합니다', 'gh does not run in the central shell (OS sandbox). Reading goes through the github_read tool and pull request comments through pr_comment; other changes are done by a sub-conversation',
    `Not run: gh cannot run in your shell (it runs inside an OS sandbox that cannot read the gh login, and the user cannot allow it). Read pull requests, their comments, checks, workflow runs and their failed logs with mcp__workbench__${GH_TOOL}. Comment on a pull request of the app repository with mcp__workbench__pr_comment (the user allows the text on a card). Another gh command that changes something (merge, edit, create) is not yours: send it to the sub-conversation that owns the pull request. Do not retry gh in another form.`)
  if (curlsLoopback(cmd)) return boxedDenied()
  if (stateOnlyCommand(cmd) === 'no' && stateOnlyCommand(cmd, { fetch: true }) !== 'no') return boxed('중앙의 셸은 OS 격리 안이라 저장소에 쓰는 git fetch가 돌지 않습니다. 작업 폴더의 main 받기는 repo_pull 도구로 합니다', 'git fetch does not run in the central shell (OS sandbox: it cannot write a repository). Pull main of the work folder with the repo_pull tool',
    `Not run: git fetch cannot write a repository from your shell (OS sandbox; the user cannot allow it). Run the other steps of the line without it. To bring the work folder's main up to date call mcp__workbench__${PULL_TOOL}; pull requests and CI on GitHub are read with mcp__workbench__${GH_TOOL}. Do not retry the fetch in another form.`)
  return undefined
}
