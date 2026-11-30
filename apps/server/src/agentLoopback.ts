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
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { loopbackReadsReplaced, touchesSecret, type LoopbackUrl } from '@rw/core'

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
