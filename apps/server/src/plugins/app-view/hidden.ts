/**
 * 읽는 요청(GET)이지만 보기 전용 입구가 막는 것. 2027-01-01에 GET 주소 281개의 처리 코드를 훑어 골랐다.
 * 막지 않고 남긴 것: 사용자가 화면을 열 때와 정한 시각에 앱이 스스로 하는 정돈이다. 밖에서 고친 작업물을 새 판으로 담기(outputs), 개인 저장소 받기(feedback/all, 1분에 한 번),
 * 그림의 미리보기 만들기(figures/file), 옛 형식 옮기기. 막으면 프로젝트 · 피드백 화면이 비고, 막아도 사용자가 다음에 열 때 똑같이 일어난다
 */
const HIDDEN: readonly RegExp[] = [
  // 비밀 · 로그인 · 기기 · 터미널
  /^\/__open(\/|$)/,
  /^\/api\/(app-view|app-key|app-password|account|claude-accounts|codex-accounts|next-accounts|terminal|phone|devices|multi-device|google|mcp-servers|backup|events|dictation|app-box|setup|latex-setup)(\/|$)/,
  /^\/api\/settings\/(agents|ai-key|codex)(\/|$)/,
  // 화면은 부르지 않고 에이전트의 도구만 부르는 것. settings/now의 주소와 열쇠는 그 도구가 빼므로, 이 입구로는 그대로 보인다
  /^\/api\/(settings\/(now|made-note)|app\/server)(\/|$)/,
  // 중앙 대화의 도구만 읽는 설정 목록 (#2155)
  /^\/api\/agent-central\/settings(\/|$)/,
  /^\/api\/agent-chats\/(agents|[^/]+\/(terminal-read|cloud-send))(\/|$)/,
  // 읽으면 바뀐다: 시안 답을 전한 것으로 적기, 검토 치우기, 끝난 검사로 앱 문서를 올리기, 오래된 휴지통 비우기
  /^\/api\/agent-chats\/[^/]+\/mockup\//,
  /^\/api\/agent-edits\/review$/,
  /^\/api\/app-docs$/, /^\/api\/app-docs\/bundle$/,
  /^\/api\/agent-guide\/protected\/edit$/,
  /^\/api\/(library\/study-trash|storage\/trash|researches\/[^/]+\/(notes|docs)\/trash)$/,
  // 부를 때마다 바깥(GitHub · 논문 서비스)에 묻는다
  /^\/api\/(agent-central\/(gh|repos)|feedback\/wait|researches\/github-repos|network\/s2|network\/people\/[^/]+\/new-papers|papers\/(search|recommend|peek)|agent-chats\/[^/]+\/(app\/checks|prs))(\/|$)/,
]
/** 저장소의 파일 가운데 열쇠가 들었을 이름 */
const SECRET_FILE = /(^|\/)(\.env|\.netrc|\.npmrc|\.pypirc|\.git\/|id_(rsa|ed25519|ecdsa)|credentials)|\.(pem|key|p12|pfx)$/i

/** 이름이 비밀 · 계정 · 설정처럼 보이는 주소(:칸은 빼고 본다). 막지 않은 것은 READ_OK에 있어야 한다 (appView.test.ts) */
export const SENSITIVE = /key|secret|token|password|account|login|auth|terminal|phone|device|google|settings|setup|server|personal|backup|trash/i

/** SENSITIVE에 걸리지만 보아도 되는 주소: 화면이 부르고, 답 자체에 비밀이 없고, 읽기만 하는 것을 코드에서 확인했다. 「도구가 거른다」는 까닭이 되지 않는다 */
export const READ_OK: readonly string[] = [
  '/api/feedback/personal', // 개인 저장소의 이름과 받은 때
  '/api/settings', // 화면 설정 (ui)
  '/api/settings/common-rules', // 공통 규칙의 글
  '/api/settings/env-folders', // 환경마다 읽고 쓰는 폴더
  '/api/settings/sync', // 동기화 간격
]

/** 설정 › 에이전트에서 볼 수 있는 하위 쪽. 나머지(처음 쪽과 모르는 이름)는 계정 쪽이 열린다 (화면의 router.ts) */
const AGENT_PAGES = new Set(['conversation', 'environments', 'permissions', 'tools', 'connect', 'auto', 'rules', 'guides'])

/**
 * 찍지 않는 화면(# 뒤의 주소): 계정과 기기 · 폰 연결.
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
  const { pathname, searchParams } = new URL(url.replace(/^\/+/, '/'), 'http://view')
  const p = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1').toLowerCase()
  // fetch=1은 git으로 바깥에서 받아 오게 한다
  if (HIDDEN.some((x) => x.test(p)) || searchParams.has('fetch')) return true
  return p.startsWith('/api/') && [p, ...searchParams.values()].some((v) => { try { return SECRET_FILE.test(decodeURIComponent(v)) } catch { return true } }) && /\/(file|files|image|export|asset|materials|docs)(\/|$)/.test(p)
}

/** 앱에 넘길 주소. 논문 PDF는 「연 논문」으로 적지 않게 미리보기로 부른다 */
export function viewUrl(url: string): string {
  const [p = '', q = ''] = url.split('?')
  if (!/^\/api\/papers\/[^/]+\/pdf$/.test(p)) return url
  const qs = new URLSearchParams(q)
  qs.set('peek', '1')
  return `${p}?${qs}`
}
