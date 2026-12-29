// 작업물 탭의 웹 쪽 (12/22): 에이전트가 만든 html을 스크립트까지 돌려 실제 모양으로 보되, 앱과 바깥에 닿지 못하게 가둔다.
// - 화면은 이 응답을 <iframe sandbox="allow-scripts">로 연다. 응답의 CSP에도 같은 sandbox를 적어, 주소를 바로 열어도 출처가 없다:
//   앱의 저장소(열쇠)와 쿠키를 읽지 못하고, 앱 API로 보낸 요청은 Origin이 null이라 hostGuard.ts가 거절한다.
// - CSP는 default-src 'none'에 인라인 스크립트 · 스타일과 data: · blob: 그림만 더한다. 바깥은 물론 이 서버의 주소도 받지 못한다.
// - 원래 쪽을 그대로 주지 않고 한 번 감싸 srcdoc으로 넣는다. CSP는 문서가 스스로 다른 주소로 옮겨 가는 것(location = 바깥?자료)을 막지 못하지만,
//   감싼 쪽의 frame-src 'none'은 안쪽 틀의 이동을 막는다. 안쪽 문서는 감싼 쪽의 CSP를 물려받는다.
// - CSP의 connect-src는 WebRTC를 막지 못한다(크로미움에서 STUN이 나가는 것을 재 봄, 12/22). 그래서 쪽의 글보다 먼저 도는 스크립트가 RTCPeerConnection을 없앤다.
//   남은 틈: 쪽이 일부러 srcdoc 틀을 하나 더 만들면 그 안에는 다시 있다. 보통의 쪽을 가두는 것이지, 작정한 쪽까지 막는 벽은 아니다.

/** 쪽 안의 장들을 찾는 스크립트 조각: 머리에 적은 선택자, 없으면 흔한 이름(.slide · reveal의 .slides > section). 없으면 [] (명세 169) */
export const SLIDES_IN = String.raw`(() => { const m = document.querySelector('meta[name="hz:slide-selector"]'); try { return [...document.querySelectorAll(m ? m.content : '.slide, .slides > section')] } catch { return [] } })`

export const OUTPUT_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  'sandbox allow-scripts',
].join('; ')

/** 쪽의 글보다 먼저 도는 줄 (슬라이드를 고치는 틀 slideFrame.ts도 쓴다) */
export const FRAME_HEAD = '<base href="about:srcdoc"><script>delete window.RTCPeerConnection;delete window.webkitRTCPeerConnection;document.currentScript.remove()</script>'

/** doctype까지 (그 앞의 빈칸과 주석도) */
export const DOCTYPE = /^\uFEFF?(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/**
 * 감싼 쪽. 안쪽에 넣는 <base>는 쪽 안의 #링크가 감싼 쪽의 주소로 풀려 막히지 않게 한다.
 * doctype 바로 뒤에 넣는다: 앞에 두면 옛 방식(quirks)으로 그려진다. first = 쪽의 글보다 먼저 도는 앱의 줄 (슬라이드의 지금 장, slideFrame.ts)
 */
export function outputFrame(html: string, first = '', sandbox = 'allow-scripts', head = ''): string {
  const doctype = DOCTYPE.exec(html)?.[0] ?? ''
  const page = `${doctype}${FRAME_HEAD}${first}${html.slice(doctype.length)}`
  return `<!doctype html><meta charset="utf-8">${head}<style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style><iframe sandbox="${sandbox}" srcdoc="${attr(page)}"></iframe>`
}
