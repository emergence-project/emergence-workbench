// 앱 비밀번호를 묻는 일의 표와 그 문 (명세 140 D1). 묻는 일은 이 표 하나로 정한다.
// 문은 라우트보다 먼저 서고, 라우트에 있던 확인(사용자의 화면인가 등)은 그대로 뒤에 남는다.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import type { AccountKind } from '@rw/core/contract/claudeAccounts'
import type { AppPassword } from './appPassword.js'
import { t } from './i18n.js'
import { fromScreen } from './routes/claudeAccounts.js'
import { WorkbenchError } from './workbench.js'

/** 에이전트에게 알리는 설정 화면 */
export const ACCOUNTS_PAGE = '#/settings/agents/accounts'

type Body = Record<string, unknown>
const isBody = (v: unknown): v is Body => typeof v === 'object' && v !== null && !Array.isArray(v) && !Buffer.isBuffer(v)

interface Guarded {
  /** 요청에 따라 묻는 일 (없으면 늘). 몸에서 비밀번호는 이미 뺐다 */
  when?: (body: Body, req: FastifyRequest, password: AppPassword) => boolean | Promise<boolean>
  /** 서버를 쓰는 컴퓨터가 넘기는 일: 누른 컴퓨터가 제 비밀번호로 이미 확인했으므로, 맞는 기기 열쇠로 온 요청에는 다시 묻지 않는다 (D2) */
  relayed?: true
}

/** 기본 계정 · 중앙이 쓸 계정: 고른 계정이 쓴 만큼 돈을 낼 수 있을 때만 */
const role = (kind: AccountKind): Guarded => ({ relayed: true, when: (b, req, p) => p.costly.get(kind)?.(req, b.id) ?? true })

/** 앱 비밀번호를 묻는 일. 로그인 · 키 · 돈이 드는 계정을 바꾸는 라우트를 더하면 여기에 적는다 */
export const PASSWORD_ROUTES: Readonly<Record<string, Guarded>> = {
  'PUT /api/settings/ai-key': {},
  'DELETE /api/settings/ai-key/:provider': {},
  // 쓴 만큼 돈을 내는 키를 고를 때만. 요금제 안에서 답하는 것(ChatGPT · 이 컴퓨터의 Claude)으로 바꾸는 데는 묻지 않는다
  'PUT /api/settings/ai-key/use': { when: (b) => b.provider !== 'chatgpt' && b.provider !== null },
  // Claude · Codex 계정: 더하기 · 로그인 · 로그아웃 · 제거 · 콘솔의 월 한도 · 기본 계정
  'POST /api/claude-accounts': {},
  'POST /api/claude-accounts/:id/login': {},
  'POST /api/claude-accounts/:id/logout': {},
  'POST /api/claude-accounts/:id/limit': {},
  'DELETE /api/claude-accounts/:id': {},
  'POST /api/claude-accounts/roles': role('claude'),
  'POST /api/codex-accounts': {},
  'POST /api/codex-accounts/:id/login': {},
  'POST /api/codex-accounts/:id/logout': {},
  'POST /api/codex-accounts/:id/limit': {},
  'DELETE /api/codex-accounts/:id': {},
  'POST /api/codex-accounts/roles': role('codex'),
  // Codex의 기기 기본 로그인 (ChatGPT로 연결 · 다른 계정으로)
  'POST /api/settings/codex/login': {},
  'POST /api/settings/codex/switch': {},
  // 「터미널에서 로그인」: 화면이 터미널에 명령을 넣기 전에 여기서 확인한다
  'POST /api/app-password/check': {},
  // 이어서 할 계정과 「여기까지 쓰기」
  'PUT /api/next-accounts': { relayed: true },
  // GitHub
  'POST /api/account/login': {},
  'POST /api/account/logout': {},
  // 구글 로그인과 비공개 달력 주소
  'PUT /api/google/client': {},
  'DELETE /api/google/client': {},
  'POST /api/google/connect': {},
  'POST /api/google/disconnect': {},
  'POST /api/google/calendars': {},
  'DELETE /api/google/calendars/:id': {},
  // 여러 기기: 서버의 새 기기 열쇠, 다른 기기의 로그아웃 · 계정 더하기 · 로그인 · 제거
  'POST /api/devices/server': {},
  'POST /api/devices/:name/logout': {},
  'DELETE /api/devices/:name/accounts/:kind/:id': {},
  // 폰의 지문 등록 (명세 187): 등록한 지문은 앱을 연다. 열쇠를 가진 것만으로는 더하지 못한다
  'POST /api/phone/passkeys/options': {},
  'POST /api/devices/:name/account-jobs': { when: (b) => b.op !== 'code' },
}

const IN_CHAT = '2026-12-26 사용자: 대화에서 고를 때는 비밀번호를 묻지 않는다'
/** 계정 · 키 · 로그인과 닿지만 묻지 않는 라우트와 그 까닭. 새 라우트는 위의 표나 여기 가운데 한 곳에 적는다 (appPasswordGuard.test.ts) */
export const NOT_ASKED: Readonly<Record<string, string>> = {
  // 대화를 시작하거나 대화 안에서 계정을 고르는 곳. 에이전트가 돈이 드는 계정을 고르면 거절한다 (routes/claudeAccounts.ts pickOk · startOk)
  'POST /api/agent-chats': IN_CHAT,
  'POST /api/agent-chats/:id/settings': IN_CHAT,
  'POST /api/agent-central/messages': IN_CHAT,
  'POST /api/agent-work/specs/take': IN_CHAT,
  'POST /api/researches/:rid/tasks': IN_CHAT,
  'POST /api/researches/:rid/tasks/:id/next': IN_CHAT,
  'POST /api/researches/:rid/tasks/:id/runs/:run/check': IN_CHAT,
  'POST /api/researches/:rid/task-converts': IN_CHAT,
  'POST /api/researches/:rid/tasks/:id/review': IN_CHAT,
  'POST /api/researches/:rid/verification/promote': IN_CHAT,
  'POST /api/researches/:rid/verification/meaning/start': IN_CHAT,
  'POST /api/researches/:rid/verification/hand-over': IN_CHAT,
  // 「수정 검토」의 댓글을 새 대화로 보낼 때 (routes/noteComments.ts)
  'POST /api/agent-edits/discuss': IN_CHAT,
  'POST /api/agent-edits/suggestions/opinion': IN_CHAT,
  // 돈이 드는 계정을 제안하는 카드 (agentAccountCard.ts)
  'POST /api/agent-chats/:id/account-ask': '카드만 연다. 계정은 바꾸지 않는다',
  'POST /api/agent-central/account-ask': '카드만 연다. 계정은 바꾸지 않는다',
  'POST /api/agent-chats/:id/account-card': `${IN_CHAT}. 카드의 답은 사용자의 화면에서만 받는다`,
  // 검토나 토론을 제안하는 카드 (agentProposeCard.ts)
  'POST /api/agent-chats/:id/review-ask': '카드만 연다. 다른 에이전트를 부르지 않는다',
  'POST /api/agent-central/review-ask': '카드만 연다. 다른 에이전트를 부르지 않는다',
  'POST /api/agent-chats/:id/review-card': `${IN_CHAT}. 카드의 답은 사용자의 화면에서만 받는다`,
  // 앱 밖 에이전트의 말로 시작하는 일의 허락 카드 (outsideCard.ts)
  'POST /api/agent-chats/:id/outside-card': `${IN_CHAT}. 카드의 답은 사용자의 화면에서만 받는다`,
  'POST /api/agent-central/move': '한도를 기다리는 대화를 사용자가 정해 둔 다음 계정으로 옮긴다. 돈이 드는지는 서버가 다시 본다',
  'POST /api/app-password': '비밀번호를 처음 정하는 곳. 앱이 도는 컴퓨터의 화면에서만',
  'PUT /api/app-password': '지금 비밀번호를 함께 받아 확인한다',
  'POST /api/app-password/forget': '잊었을 때의 길. 저장한 로그인과 키를 먼저 지우고, 앱이 도는 컴퓨터의 화면에서만',
  'POST /api/account/cancel': '로그인 취소에는 묻지 않는다 (D1)',
  'DELETE /api/devices/:name/logout': '걸어 둔 로그아웃의 취소',
  'DELETE /api/devices/:name': '꺼진 기기의 줄을 숨기기만 한다. 로그인은 그대로이고 되돌릴 수 있다. 사용자의 화면에서만',
  'POST /api/devices/:name/restore': '숨긴 기기의 줄을 다시 보인다. 사용자의 화면에서만',
  'POST /api/claude-accounts/:id/code': '비밀번호를 넣고 시작한 로그인의 마지막 걸음',
  'POST /api/codex-accounts/:id/code': '비밀번호를 넣고 시작한 로그인의 마지막 걸음',
  'PATCH /api/claude-accounts/:id': '화면에 보이는 이름만 바꾼다. 로그인은 그대로',
  'PATCH /api/codex-accounts/:id': '화면에 보이는 이름만 바꾼다. 로그인은 그대로',
  'POST /api/settings/codex/install': '프로그램을 받기만 한다. 로그인은 따로 묻는다',
  'POST /api/account/sync': '이미 로그인한 계정과 맞추기만 한다',
  'PATCH /api/google/calendars/:id': '화면에 보이는 이름만 바꾼다. 주소는 그대로',
  'POST /api/google/calendars/sync': '이미 연결한 구글과 달력 주소를 맞추기만 한다. 넣고 빼는 것은 따로 묻는다',
  'POST /api/google/sync/push': '이미 연결한 구글에 설정을 올리기만 한다',
  'POST /api/google/sync/restore': '이미 연결한 구글에서 설정을 받기만 한다. 로그인과 키는 들어 있지 않다',
  'POST /api/devices/:name/update': '그 기기의 앱을 업데이트만 한다',
  'POST /api/devices/beat': '다른 컴퓨터가 기기 열쇠로 보내는 알림',
  'POST /api/devices/terminal': '서버가 물은 터미널 출력을 다른 컴퓨터가 기기 열쇠로 답한다',
  'POST /api/devices/remote-update': '누른 컴퓨터가 기기 열쇠로 넘긴다',
  'POST /api/devices/remote-logout': '누른 컴퓨터가 비밀번호를 확인하고 기기 열쇠로 넘긴다 (D2)',
  'POST /api/devices/remote-account': '누른 컴퓨터가 비밀번호를 확인하고 기기 열쇠로 넘긴다 (D2)',
  'POST /api/devices/remote-remove': '누른 컴퓨터가 비밀번호를 확인하고 기기 열쇠로 넘긴다 (D2)',
  'POST /api/devices/remote-logout-cancel': '걸어 둔 로그아웃의 취소를 기기 열쇠로 넘긴다',
  // 설정 화면의 접속 · 저장소 · 도구: 로그인이나 앱에 저장한 키를 바꾸지 않는다
  'PUT /api/multi-device': '여러 기기로 쓰기의 화면을 켜고 끈다',
  'POST /api/phone/on': '이 컴퓨터의 Tailscale 주소를 켠다. 로그인은 Tailscale의 것',
  'POST /api/phone/off': '이 컴퓨터의 Tailscale 주소를 끈다',
  'POST /api/phone/passkeys': '비밀번호를 넣고 시작한 지문 등록의 마지막 걸음',
  'DELETE /api/phone/links/:id': '폰 하나의 연결을 끊는다. 사용자의 화면에서만',
  'DELETE /api/phone/passkeys/:id': '등록한 지문을 제거한다. 사용자의 화면에서만',
  'DELETE /api/phone/server/links/:id': '서버에 이어진 폰 하나의 연결을 끊는다. 사용자의 화면에서만',
  'DELETE /api/phone/server/passkeys/:id': '서버에 등록한 지문을 제거한다. 사용자의 화면에서만',
  'POST /api/chat-place/go': '이미 연결한 서버의 화면을 연다',
  'PUT /api/chat-place/open': '서버 화면을 저절로 열지 고른다',
  'PUT /api/setup/personal': '개인 저장소의 주소를 적는다. 로그인은 따로 묻는다',
  'POST /api/setup/personal/create': '이미 로그인한 GitHub에 개인 저장소를 만든다',
  'POST /api/setup/agents/:key/register': '에이전트에 이 앱의 도구를 연결한다',
  'POST /api/mcp-servers': '에이전트 도구의 연결. 사용자의 화면에서만',
  'PUT /api/mcp-servers/:name': '에이전트 도구의 연결. 사용자의 화면에서만',
  'DELETE /api/mcp-servers/:name': '에이전트 도구의 연결. 사용자의 화면에서만',
  'POST /api/agent-mcp/:key': '대화가 앱의 도구를 부르는 입구',
  'DELETE /api/agent-mcp/:key': '대화가 앱의 도구를 부르는 입구',
  'POST /api/acp-agents': '이 컴퓨터에 깐 에이전트를 목록에 더한다. 로그인은 그 도구의 것',
  'DELETE /api/acp-agents/:id': '목록에서 뺀다. 그 도구의 로그인은 그대로',
  'POST /api/acp-agents/:id/check': '설치와 연결을 다시 본다',
}

/** 요청 몸에서 비밀번호를 꺼내고 지운다: 라우트 · 넘기는 요청 · 오류 글이 비밀번호를 보지 못한다 */
function takePassword(req: FastifyRequest): string | undefined {
  const b = req.body
  if (!isBody(b) || !(PASSWORD_FIELD in b)) return undefined
  const v = b[PASSWORD_FIELD]
  delete b[PASSWORD_FIELD]
  return typeof v === 'string' ? v : undefined
}

export function guardWithPassword(app: FastifyInstance, password: AppPassword, device: (headers: FastifyRequest['headers']) => boolean): void {
  app.addHook('preHandler', async (req) => {
    const given = takePassword(req)
    const rule = PASSWORD_ROUTES[`${req.method} ${req.routeOptions.url ?? ''}`]
    if (!rule || (rule.when && !await rule.when(isBody(req.body) ? req.body : {}, req, password))) return
    if (rule.relayed && req.headers['x-rw-agent'] === undefined && device(req.headers)) return
    if (!fromScreen(req)) throw new WorkbenchError(403, t(`로그인 · 키 · 돈이 드는 계정은 사용자가 설정 화면에서 앱 비밀번호를 넣어 바꿉니다: ${ACCOUNTS_PAGE} 사용자에게 이 링크를 알리고, 이 일만 남긴 채 나머지 일을 계속하세요`, `The user changes sign-ins, keys and accounts that cost money on the settings screen, with the app password: ${ACCOUNTS_PAGE} Give the user this link, leave only this step, and continue with the rest`))
    await password.check(given)
  })
}
