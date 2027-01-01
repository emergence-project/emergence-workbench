/** 읽는 요청(GET)이지만 보기 전용 입구가 막는 주소: 비밀 · 로그인 · 터미널을 주거나, 읽으면서 무언가를 적거나, 바깥 계정을 부른다 */
const HIDDEN: readonly RegExp[] = [
  /^\/__open(\/|$)/,
  /^\/api\/(app-view|app-key|app-password|account|terminal|phone|devices|multi-device|google|mcp-servers|backup|events|dictation|app-box)(\/|$)/,
  /^\/api\/settings\/(agents|ai-key|codex)(\/|$)/,
  /^\/api\/agent-chats\/[^/]+\/terminal-read(\/|$)/,
]

/** 이름이 비밀 · 계정 · 설정처럼 보이는 주소(:칸은 빼고 본다). 막지 않은 것은 READ_OK에 있어야 한다 (appView.test.ts) */
export const SENSITIVE = /key|secret|token|password|account|login|auth|terminal|phone|device|google|settings|setup|server|personal|backup/i

/** SENSITIVE에 걸리지만 보아도 되는 주소: 읽기만 하고 비밀을 주지 않는 것을 코드에서 확인했다 */
export const READ_OK: readonly string[] = [
  '/api/app/server', // 켜진 때와 프로세스 번호
  '/api/feedback/personal', // 개인 저장소의 이름과 받은 때
  '/api/latex-setup', '/api/latex-setup/download/:file',
  '/api/settings', // 화면 설정 (ui)
  '/api/settings/common-rules', '/api/settings/env-folders', '/api/settings/made-note', '/api/settings/sync',
  '/api/settings/now', // 중앙이 이미 도구 settings_read로 읽는다. 주소와 열쇠는 그 길이 뺀다
  '/api/setup',
]

/** 설정 › 에이전트에서 볼 수 있는 하위 쪽. 나머지(처음 쪽과 모르는 이름)는 계정 쪽이 열린다 (화면의 router.ts) */
const AGENT_PAGES = new Set(['conversation', 'environments', 'permissions', 'tools', 'connect', 'auto', 'rules', 'guides'])

/**
 * 찍지 않는 화면(# 뒤의 주소): 계정과 기기 · 폰 연결. 계정의 이름 · 이메일은 대화 입력란도 쓰는 주소에서 오므로 주소로는 막을 수 없어 화면으로 막는다.
 * 화면의 라우터처럼 %로 적은 글자를 풀어서 본다. 풀 수 없으면 막는다
 */
export function hiddenScreen(hash: string): boolean {
  let parts: string[]
  try { parts = hash.replace(/^#\/?/, '').split(/[?#]/)[0]!.split('/').filter(Boolean).map((p) => decodeURIComponent(p).toLowerCase()) } catch { return true }
  const [a, b, c] = parts
  if (a === 'account' || a === 'server') return true
  if (a !== 'settings') return false
  return b === 'agents' ? !AGENT_PAGES.has(c ?? '') : ['google', 'server', 'devices', 'phone', 'elsewhere', 'account', 'accounts'].includes(b ?? '')
}

export function hiddenFromView(url: string): boolean {
  const p = url.split('?')[0]!.replace(/\/{2,}/g, '/').toLowerCase()
  return HIDDEN.some((x) => x.test(p))
}
