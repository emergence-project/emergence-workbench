/**
 * 이 서버는 맥 안(127.0.0.1)에서만 쓰는 로컬 서버다. 브라우저에 열린 아무 웹 페이지가
 * 이 서버로 요청을 보내거나(본문 없는 POST: 앱 업데이트·백업·피드백 올리기 등),
 * DNS를 이 맥으로 돌려 API를 읽고 쓰는 것(DNS rebinding)을 막는다.
 *
 * - Host: localhost · 127.0.0.1 · [::1]과 extra(RW_ALLOWED_HOSTS, 쉼표로)만 받는다.
 * - Origin이 있으면(다른 사이트의 fetch·form·WebSocket은 늘 보낸다) 호스트와 포트까지 Host와 같아야 한다.
 *   같은 컴퓨터의 다른 포트(다른 개발 서버, Jupyter 등)에서 연 페이지도 다른 출처다.
 *   같은 화면에서 보낸 요청과 주소창·img로 연 GET은 그대로 지나간다.
 */
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase()
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1)
  return h.split(':')[0]!
}

export function allowedRequest(headers: { host?: string; origin?: string; site?: string; mode?: string }, extra: string[] = []): boolean {
  const ok = (name: string) => LOCAL.has(name) || extra.includes(name)
  if (!headers.host || !ok(hostnameOf(headers.host))) return false
  // 다른 사이트·다른 포트의 <img>·fetch(Origin 없는 GET 포함)는 막고, 링크를 눌러 여는 것(navigate)만 받는다
  if ((headers.site === 'cross-site' || headers.site === 'same-site') && headers.mode !== 'navigate') return false
  if (headers.origin === undefined) return true
  if (headers.origin === 'null') return false
  try {
    const origin = new URL(headers.origin)
    return origin.host === new URL(`${origin.protocol}//${headers.host.trim()}`).host
  } catch { return false }
}

/**
 * 이 컴퓨터의 화면에서 바로 온 요청인지 (터미널처럼 셸을 여는 곳만 쓴다, terminal.ts).
 * 주소가 localhost · 127.0.0.1 · [::1]이고(RW_ALLOWED_HOSTS는 다른 기기의 이름이라 아니다), 연결이 이 컴퓨터에서 왔고,
 * 앞에서 전해 준 프록시가 없어야 한다. Tailscale serve도 이 컴퓨터에서 이어 오므로 그 머리(tailscale-user-login · x-forwarded-for)로 가린다
 */
export function sameComputer(req: { headers: Record<string, string | string[] | undefined>; remoteAddress?: string }): boolean {
  const host = req.headers.host
  if (typeof host !== 'string' || !LOCAL.has(hostnameOf(host))) return false
  if (req.headers['tailscale-user-login'] !== undefined || req.headers['x-forwarded-for'] !== undefined || req.headers.forwarded !== undefined) return false
  const a = req.remoteAddress ?? ''
  return a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.')
}

/**
 * 라우터와 문이 다르게 읽는 주소인가 (12/22 독립 검토). 라우터는 `/%61pi/x`(퍼센트로 적은 보통 글자)와 `http://곳/api/x`(통째로 적은 주소)를 `/api/x`로 풀고 `#` 뒤를 버리지만,
 * 열쇠 · 계약 · 대화 자리의 문과 파일 머리는 적힌 글자를 본다. 그래서 그렇게 적은 주소는 맨 앞에서 거절한다.
 * `%00`은 파일을 여는 곳에서 500이 되므로 함께 거절한다.
 * 브라우저와 encodeURIComponent는 영문 · 숫자 · `-._~`를 퍼센트로 적지 않으므로 보통 요청은 걸리지 않는다
 */
export function oddPath(url: string): boolean {
  const p = url.split('?')[0]!
  return !p.startsWith('/') || p.includes('#') || /%(00|2[DE]|3[0-9]|[46][1-9A-F]|[57][0-9A]|5F|7E)/i.test(p)
}

export const extraHosts =(env = process.env.RW_ALLOWED_HOSTS): string[] =>
  (env ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

/**
 * API가 내보내는 파일 응답에 붙이는 머리. 모두 nosniff, 스크립트를 품을 수 있는 종류(SVG·XML)는 스크립트를 막고, HTML은 출처 없는 sandbox로 연다.
 * 라우트가 스스로 적은 CSP(own)가 있으면 그것을 그대로 둔다: 작업물 파일처럼 더 막는 곳을 여기서 풀지 않게 (12/22).
 * 받은(clone) 저장소의 SVG를 새 탭에서 열면 앱 주소에서 돌아 API를 모두 쓸 수 있기 때문이다. PDF·그림·JSON은 그대로 둔다.
 */
export function fileResponseHeaders(contentType: unknown, own?: unknown): Record<string, string> {
  if (typeof own === 'string' && own) return { 'x-content-type-options': 'nosniff' }
  const type = String(contentType ?? '').toLowerCase()
  // HTML(발표자료 · 강의 슬라이드)은 스크립트가 돌아야 넘기기 · 크기 맞춤이 되므로, 스크립트는 두고 출처를 없앤다(sandbox).
  // 출처가 없는 페이지의 요청은 Origin이 null이라 allowedRequest가 막고, 앱의 저장소 · 쿠키도 읽지 못한다
  if (/html/.test(type)) return { 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox allow-scripts allow-popups' }
  const scriptable = /svg|xml/.test(type)
  return { 'x-content-type-options': 'nosniff', ...(scriptable && { 'content-security-policy': "script-src 'none'" }) }
}
