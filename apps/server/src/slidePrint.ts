// HTML 슬라이드를 PDF로 내보내기 (명세 169): 장마다 한 쪽으로 펼쳐 인쇄 창을 연다. 브라우저의 「PDF로 저장」이 파일을 만든다.
// - 벽은 작업물 탭의 틀(outputFrame.ts)과 같고 인쇄 창(allow-modals)만 더 연다. 그래서 쪽의 alert · confirm · prompt는 먼저 없앤다.
// - 화면은 이 쪽을 보이지 않는 틀로 연다. 맥 앱 창은 스스로 인쇄하지 못해 서버가 이 쪽을 기본 브라우저로 연다: 머리(응답의 CSP)가 없으므로 같은 것을 meta로도 적는다
import { OUTPUT_FRAME_CSP, outputFrame, SLIDES_IN } from './outputFrame.js'

const SANDBOX = 'allow-scripts allow-modals'
export const SLIDE_PRINT_CSP = OUTPUT_FRAME_CSP.replace(/sandbox [^;]*$/, `sandbox ${SANDBOX}`)
/** meta에 적을 수 없는 둘(frame-ancestors · sandbox)을 뺀 것 */
const META = `<meta http-equiv="content-security-policy" content="${OUTPUT_FRAME_CSP.split('; ').filter((x) => !/^(?:frame-ancestors|sandbox)\b/.test(x)).join('; ')}">`

const PRINT = String.raw`
document.currentScript.remove()
const rwPrint = window.print.bind(window)
window.alert = window.confirm = window.prompt = window.print = () => undefined
const put = (e, o) => { for (const [k, v] of Object.entries(o)) e.style.setProperty(k, v, 'important') }
addEventListener('load', () => setTimeout(() => {
  const all = (${SLIDES_IN})()
  const slides = all.filter((s) => !all.some((x) => x !== s && x.contains(s)))
  // 한 장만 보이는 슬라이드가 많다: 보이는 장의 크기와 display를 숨은 장에도 쓴다
  const shown = slides.find((s) => s.offsetWidth && s.offsetHeight)
  if (shown) {
    const w = shown.offsetWidth, how = getComputedStyle(shown).display, tall = shown.offsetHeight
    const size = slides.map((s) => [s.offsetWidth || w, s.offsetHeight || tall])
    const W = Math.max(...size.map((x) => x[0])), H = Math.max(...size.map((x) => x[1]))
    const up = new Set()
    for (const s of slides) for (let e = s.parentElement; e; e = e.parentElement) up.add(e)
    for (const e of up) {
      put(e, { display: 'block', position: 'static', transform: 'none', width: 'auto', height: 'auto', 'min-height': '0', 'max-width': 'none', 'max-height': 'none', margin: '0', padding: '0', overflow: 'visible', opacity: '1', visibility: 'visible', float: 'none' })
      if (e !== document.documentElement) for (const c of e.children) if (!up.has(c) && !slides.includes(c)) put(c, { display: 'none' })
    }
    slides.forEach((s, i) => put(s, { display: getComputedStyle(s).display === 'none' ? how : getComputedStyle(s).display, position: 'relative', left: '0', top: '0', right: 'auto', bottom: 'auto', transform: 'none', margin: '0', opacity: '1', visibility: 'visible', width: size[i][0] + 'px', height: size[i][1] + 'px', 'box-sizing': 'border-box', overflow: 'hidden', 'break-after': i < slides.length - 1 ? 'page' : 'auto', 'break-inside': 'avoid' }))
    const css = document.createElement('style')
    css.textContent = '@page{size:' + W + 'px ' + H + 'px;margin:0}*{print-color-adjust:exact!important;-webkit-print-color-adjust:exact!important;animation:none!important;transition:none!important}'
    document.head.append(css)
  }
  // 화면 밖의 틀에서는 requestAnimationFrame이 돌지 않는다
  setTimeout(rwPrint, 100)
}, 300))
`

export const printPage = (html: string): string => outputFrame(html, `<script>(() => {${PRINT}})()</script>`, SANDBOX, META)
