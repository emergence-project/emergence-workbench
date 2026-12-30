// 시안 「업데이트 간격」을 만든다: 예제 모드 앱(pnpm dev)의 설정 › 동기화 화면을 그대로 떠서 새 줄만 넣는다.
// 쓰는 법: node build.cjs [나올 파일] (앱이 localhost:5173에서 도는 동안)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } })
  await p.goto('http://localhost:5173/#/settings/sync'); await p.waitForSelector('[data-ui="업데이트 주기"]')
  await p.waitForTimeout(2500); await p.waitForSelector('[data-ui="업데이트 주기"]')
  const got = await p.evaluate(() => {
    const rows = document.querySelector('[data-ui="동기화"]')
    // 실제로 쓰는 앱의 모습: 예제 모드라서 붙은 말과 막힘을 뺀다
    rows.querySelectorAll('.set-desc.muted').forEach((e) => e.remove())
    rows.querySelectorAll('[disabled]').forEach((e) => e.removeAttribute('disabled'))
    rows.querySelectorAll('.off').forEach((e) => e.classList.remove('off'))
    // 바꾸는 때는 아래의 새 줄이 말한다
    rows.querySelector('[data-ui="업데이트 주기"] .set-desc').textContent = '자동이면 새 버전을 받아 둡니다. 끄면 알리기만 합니다.'
    document.querySelectorAll('script, iframe, vite-error-overlay').forEach((e) => e.remove())
    const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].filter((r) => !(r instanceof CSSFontFaceRule)).map((r) => r.cssText).join('\n') } catch { return '' } }).join('\n')
    const root = [...document.documentElement.attributes].map((a) => `${a.name}="${a.value}"`).join(' ')
    const strip = [...document.querySelectorAll('body *')].filter((e) => /^개발용 예제 모드/.test(e.textContent.trim()) && !e.querySelector('[data-ui="동기화"]')).sort((x, y) => y.textContent.length - x.textContent.length)[0]; strip?.remove()
    return { css, root, body: document.body.innerHTML, cls: document.body.className }
  })
  await b.close()
  const row = `<div class="set-row" data-ui="다시 켜기 간격" id="gap"><div><div class="set-name">일하는 중에 새 버전으로 바꾸기</div><div class="set-desc">쉬고 있으면 바로, 일하는 중이면 고른 간격마다 바꿉니다.</div><div class="sync-warn" id="gapwarn" hidden>대화가 계속 돌면 새 버전이 오래 늦어질 수 있습니다.</div></div><select class="rs-select set-select" id="gappick" aria-label="일하는 중에 새 버전으로 바꾸기"><option>준비되면 바로</option><option>30분마다</option><option selected>45분마다</option><option>1시간마다</option><option>3시간마다</option><option>쉴 때만</option></select></div>`
  const at = got.body.indexOf('data-ui="업데이트 주기"'); let i = got.body.lastIndexOf('<div', at), d = 0
  const re = /<\/?div\b[^>]*>/g; re.lastIndex = i
  for (let m; (m = re.exec(got.body));) { d += m[0][1] === '/' ? -1 : 1; if (!d) { i = re.lastIndex; break } }
  const html = `<!DOCTYPE html>
<html ${got.root}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>업데이트 간격 시안</title>
<meta name="claude:search" content="앱의 설정 › 동기화 화면 시안입니다. 「앱 업데이트 확인」 줄 아래에 일하는 중에 새 버전으로 바꾸는 간격을 고르는 줄을 더했습니다. 간격을 고르고 자동 스위치를 끄고 켜 볼 수 있습니다.">
<style>${got.css}</style><style>[hidden]{display:none!important}#gap.dim{opacity:.5}@media(max-width:700px){aside.side{display:none!important}}</style></head><body class="${got.cls}">${got.body.slice(0, i)}${row}${got.body.slice(i)}
<script>
const pick = document.getElementById('gappick'), gap = document.getElementById('gap')
pick.onchange = () => { document.getElementById('gapwarn').hidden = pick.value !== '쉴 때만' }
document.querySelectorAll('[data-ui="동기화"] .set-row').forEach((r) => {
  const sw = r.querySelector('[role=switch]'), bs = r.querySelectorAll('[role=radio]')
  if (sw) sw.onclick = () => { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', on); r.querySelector('.segmented').classList.toggle('off', !on); bs.forEach((x) => { x.disabled = !on }); if (r.dataset.ui === '업데이트 주기') { gap.classList.toggle('dim', !on); pick.disabled = !on } }
  bs.forEach((x) => { x.onclick = () => bs.forEach((y) => { y.classList.toggle('on', x === y); y.setAttribute('aria-checked', x === y) }) })
})
</script></body></html>`
  fs.writeFileSync(process.argv[2] ?? path.join(__dirname, 'index.html'), html); console.log(html.length)
})()
