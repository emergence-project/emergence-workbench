/**
 * 이 앱 서버를 curl 로 읽기만 하는 명령 (2026-11-30 피드백 「허락 판정」): 「외부로 내보내기」로 묻지 않는다.
 * 줄의 모양은 core chat-loopback.ts 가 보고(맞는 꼴만), 여기서는 어느 포트 · 길을 허락할지를 정한다. 허락 목록이라 적지 않은 길은 전처럼 묻는다.
 * - 포트: 이 서버가 듣는 포트와 저장소의 실사용 서비스(5174) · 예제 화면(5173). 다른 로컬 서비스는 아니다
 * - 길: API 목록(/api), 앱 상태 · 버전, Claude · Codex 계정 목록(11/30 사용자 「넓혀도 돼」: 이름 · 이메일 · 요금제 · 한도만이고 토큰은 없다),
 *   그 대화의 프로젝트(/api/researches/<그 대화의 rid>/…)를 읽는 길 몇. 다른 프로젝트 · 계정 로그인 · 더하기 · 빼기 · 대화 기록 ·
 *   설정 비밀 · 바깥을 부르는 길(fetch=1 · 새 논문 · 추천 · Google)은 목록에 없다
 * - 읽기 전용 대화와 중앙 대화는 쓰지 않는다 (전처럼 묻는다). 비밀이 든 곳을 가리키는 줄도 쓰지 않는다
 * 격리 안의 연구 대화는 명령이 지나가도 격리의 네트워크 묻기(agentPolicy judgeNet: 이 컴퓨터로의 접속은 늘 묻는다)가 따로 묻는다
 */
import os from 'node:os'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { appCall, commandKind, loopbackReadsReplaced, touchesSecret, type AppCall, type LoopbackUrl } from '@rw/core'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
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

let appHosts: string[] = []
/** 이 컴퓨터를 가리키는 바깥 이름 (「폰에서 보기」의 Tailscale 이름, app.ts 가 알게 될 때 적는다) */
export function setAppHosts(hosts: string[]): void { appHosts = hosts }

/**
 * 격리 밖에서 도는 대화의 명령이 이 앱 서버를 부를 수 있어 보이면 그 까닭 (12/1 사용자 결정 「판정에서 묻기」, core chat-appcall.ts 가 글을 본다).
 * - 격리 밖: 앱 고치기 · 중앙 대화(agentSandbox.ts 가 넣지 않는다)와, 실행기가 OS 격리를 걸었다고 알리지 않은 대화(ctx.sandboxed: Codex · Gemini 엔진,
 *   RW_AGENT_SANDBOX=0). 격리 안의 대화는 격리의 네트워크 묻기(judgeNet)가 이 컴퓨터로의 접속을 늘 묻는다. 격리를 쓸 수 없는 컴퓨터에서 라이브러리가
 *   조용히 격리 없이 돌리는 경우(failIfUnavailable: false)는 실행기도 알지 못해 여기서도 모른다
 * - 읽기 · 고치기뿐인 줄(grep '/api/' · git commit -m '… /api/…' · echo … > 파일)은 프로그램을 돌리지 않아 보지 않는다
 * - 앱 포트: 이 서버가 듣는 포트와 실사용 서비스(5174), 예제 모드로 도는 서버면 그 화면(5173)까지
 */
export function appCallOf(ctx: Pick<PolicyCtx, 'rid' | 'scope' | 'repo' | 'sandboxed'>, cmd: string): AppCall | undefined {
  const confined = ctx.scope.kind !== 'app' && ctx.rid !== CENTRAL_RID && (ctx.sandboxed ? ctx.sandboxed() : process.env.RW_AGENT_SANDBOX !== '0')
  if (confined) return undefined
  const kind = commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true })
  if (kind === 'read' || kind === 'web' || kind === 'edit') return undefined
  return appCall(cmd, { ports: [5174, ...(appPort ? [appPort] : []), ...(process.env.RW_SANDBOX === '1' ? [5173] : [])], names: appHosts })
}

/** 이미 사용자에게 남는 물음인가: 중앙의 chat_answer 거르기와 같은 함수(critical.ts criticalCard)로 본다. 비밀 카드는 요약에서 비밀이 잘려도 사용자 몫이다 */
const userOnly = (ctx: Pick<PolicyCtx, 'rid'>, v: Extract<Verdict, { kind: 'ask' }>): boolean =>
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
 */
export function loopbackFirst(ctx: PolicyCtx, cmd: string, summary: string, run: (c: string) => Verdict): Verdict {
  const judged = (c: string) => appCallAsk(ctx, c, summary, run(c))
  const c = loopbackReplaced(ctx, cmd)
  const v = c === null ? undefined : judged(c)
  return v?.kind === 'allow' ? v : judged(cmd)
}
