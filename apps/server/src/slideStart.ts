// 앱에서 새로 만드는 HTML 슬라이드의 첫 파일 (12/28 시안 A). 에이전트가 건네는 슬라이드와 같은 주소 구조(data-text-path)라 같은 화면에서 고친다.
// - 장은 1280×720 고정이고 쪽의 스크립트가 창에 맞춰 줄인다. 상자는 장 안에 절대 자리로 두어 끌어 옮길 수 있다.
// - 빈 글은 비어 있고, 「눌러서 제목 입력」은 data-placeholder로만 적는다: 고치는 틀(slideFrame.ts)에서만 보인다
import { t } from './i18n.js'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** 장을 넘기는 스크립트: 주소의 #번호, 화살표 · Page 키. 인쇄하면 모든 장이 한 쪽씩 나온다 */
const SCRIPT = String.raw`(() => {
  const all = () => [...document.querySelectorAll('.slide')]
  let at = 0
  const show = (n) => { const list = all(); at = Math.max(0, Math.min(list.length - 1, n)); list.forEach((s, i) => s.classList.toggle('on', i === at)) }
  const fit = () => document.documentElement.style.setProperty('--fit', Math.min(innerWidth / 1280, innerHeight / 720) * 0.96)
  const read = () => show((parseInt(location.hash.slice(1), 10) || 1) - 1)
  addEventListener('hashchange', read)
  addEventListener('resize', fit)
  addEventListener('keydown', (e) => {
    const d = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0
    if (!d || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault(); show(at + d)
  })
  fit(); read()
})()`

export function startSlides(title: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="hz:slide-selector" content=".slide">
<meta name="hz:colors" content="#25364f #4b5563 #c8372d">
<title>${esc(title)}</title>
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #e9eaec; }
.slide { display: none; position: absolute; left: 50%; top: 50%; width: 1280px; height: 720px; margin: -360px 0 0 -640px; transform: scale(var(--fit, 1)); overflow: hidden; background: #ffffff; font-family: "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif; line-height: 1.4; }
.slide.on { display: block; }
.slide > * { box-sizing: border-box; margin: 0; }
@page { size: 1280px 720px; margin: 0; }
@media print { html, body { height: auto; overflow: visible; } .slide { display: block; position: relative; left: 0; top: 0; margin: 0; transform: none; break-after: page; } }
</style>
</head>
<body>
<section class="slide" id="slide-1">
<div data-text-path="title" data-placeholder="${t('눌러서 제목 입력', 'Click to add a title')}" style="position: absolute; left: 8%; top: 36%; width: 84%; font-size: 54px; font-weight: 700; color: #25364f"></div>
<div data-text-path="subtitle" data-placeholder="${t('눌러서 부제목 입력', 'Click to add a subtitle')}" style="position: absolute; left: 8%; top: 52%; width: 84%; font-size: 28px; color: #4b5563"></div>
</section>
<script>${SCRIPT}</script>
</body>
</html>
`
}
