/**
 * 폰의 잠김 화면 (명세 187): 폰의 주소(ts.net)로 열었는데 그 폰의 열쇠가 없을 때 받는 쪽 (appKey.ts, 401). 지문이나 앱 비밀번호로 연다.
 * 격리 안의 명령도 이 쪽을 받을 수 있다: 열쇠 · 번호 · 이름을 넣지 않고, 요청에서 온 글도 넣지 않는다. 등록한 지문과 정한 비밀번호가 있는지만 안다.
 * 스크립트는 아래의 정해진 글 하나뿐이다: 머리(LOCK_CSP)가 그 해시만 허락한다.
 * 화면 그림(scripts/shots)이 이 파일을 따로 읽으므로 서버의 다른 파일을 불러오지 않는다
 */
import { createHash } from 'node:crypto'
import type { PageLang, PageWhy } from './appKeyPage.js'

export interface LockWays { passkey: boolean; password: boolean }

/** 앱 로고 (apps/web/public/icon.svg와 같은 그림) */
const LOGO = '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect x="100" y="100" width="824" height="824" rx="185" fill="#111111"/><g transform="translate(512 512) scale(0.8046875) translate(-512 -512)"><path d="M352 332 V692" stroke="#ffffff" stroke-width="44" fill="none" stroke-linecap="round"/><path d="M352 404 C352 508, 486 512, 660 512" stroke="#ffffff" stroke-width="44" fill="none" stroke-linecap="round"/><circle cx="352" cy="312" r="68" fill="#ffffff"/><circle cx="352" cy="712" r="68" fill="#ffffff"/><circle cx="712" cy="512" r="68" fill="#e0a340"/></g></svg>'

/** 글은 몸의 data-*에서 읽는다: 스크립트가 늘 같아야 해시 하나로 막을 수 있다 */
const SCRIPT = `
const d = document.body.dataset, $ = (id) => document.getElementById(id)
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const text = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')
const finger = $('finger'), word = $('word'), field = $('field'), go = $('go'), err = $('err')
const canFinger = !!finger && !!window.PublicKeyCredential
let busy = false, until = 0, timer = 0
const say = (s) => { err.textContent = s; err.hidden = !s }
const draw = () => {
  const left = until - Date.now()
  if (go) { field.disabled = left > 0; go.disabled = busy || left > 0 || !field.value }
  for (const b of document.querySelectorAll('[data-finger]')) { b.hidden = !canFinger; b.disabled = busy }
  if (left > 0) say(d.wait.replace('#', Math.max(1, Math.ceil(left / 60000))))
  else if (until) { until = 0; clearInterval(timer); say('') }
}
const show = (name) => { if (finger) finger.hidden = name !== 'finger'; if (word) word.hidden = name !== 'word'; if (name === 'word' && word) go.before(err); else document.querySelector('main').append(err); $('title').textContent = name === 'word' && canFinger ? d.word : d.title; say(''); draw(); if (name === 'word' && word) field.focus() }
const post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': document.documentElement.lang }, body: JSON.stringify(body) })
  const v = await r.json().catch(() => ({}))
  if (r.ok) return v
  if (v.password && v.password.until) { until = Date.parse(v.password.until); clearInterval(timer); timer = setInterval(draw, 1000) }
  throw new Error(v.error || d.fail)
}
const run = async (job) => {
  if (busy) return
  busy = true; say(''); draw()
  try { await job(); location.reload(); return } catch (e) { say(e.name === 'NotAllowedError' ? d.cancel : e instanceof TypeError ? d.net : e.message || d.fail) }
  busy = false; draw()
}
const byFinger = () => run(async () => {
  const { options } = await post('/__unlock/options', {})
  const c = await navigator.credentials.get({ publicKey: { challenge: bytes(options.challenge), rpId: options.rpId, timeout: options.timeout, userVerification: 'required' } })
  const r = c.response
  await post('/__unlock/passkey', { answer: { id: c.id, rawId: text(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature), ...(r.userHandle && { userHandle: text(r.userHandle) }) } } })
})
for (const b of document.querySelectorAll('[data-finger]')) b.addEventListener('click', byFinger)
for (const b of document.querySelectorAll('[data-word]')) b.addEventListener('click', () => show('word'))
if (word) {
  field.addEventListener('input', () => { say(''); draw() })
  word.addEventListener('submit', (e) => { e.preventDefault(); if (!go.disabled) run(() => { const password = field.value; field.value = ''; return post('/__unlock/password', { password }) }) })
}
show(canFinger ? 'finger' : 'word')
`
export const LOCK_CSP = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`

export function lockPage(lang: PageLang, ways: LockWays, why: PageWhy = 'none'): string {
  const t = (ko: string, en: string) => (lang === 'ko' ? ko : en)
  const title = t('이 폰을 앱과 연결하세요', 'Connect this phone to the app')
  const byWord = t('앱 비밀번호로 열기', 'Open with the app password')
  const byFinger = t('지문으로 열기', 'Open with fingerprint')
  const lead = why === 'used' ? t('이미 썼거나 10분이 지난 주소입니다.', 'This address was already used or is older than 10 minutes.') : ''
  const say = {
    title, word: byWord,
    wait: t('여러 번 틀렸습니다. #분 뒤에 다시 넣을 수 있습니다.', 'Too many wrong tries. You can try again in # min.'),
    cancel: t('지문을 확인하지 못했습니다. 다시 누르거나 다른 방법으로 여세요.', 'The fingerprint was not confirmed. Try again or open another way.'),
    net: t('컴퓨터에 연결할 수 없습니다. 잠시 뒤 다시 해 보세요.', 'Cannot reach your computer. Try again in a moment.'),
    fail: t('열지 못했습니다. 다시 해 보세요.', 'Could not open it. Try again.'),
  }
  const data = Object.entries(say).map(([k, v]) => ` data-${k}="${v}"`).join('')
  const qr = ways.passkey || ways.password ? t('컴퓨터의 설정에 있는 QR로도 열 수 있습니다.', 'The QR code in the computer’s settings opens it too.')
    : t('앱이 도는 컴퓨터의 설정 › 여러 기기로 쓰기의 「폰에서 보기」에서 QR을 찍으세요.', 'Scan the QR code in Settings › Use on several devices › On your phone on the computer the app runs on.')
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
<title>${title}</title>
<style>
:root { color-scheme: light dark; --bg: #ffffff; --text: #0d0d0d; --soft: #6b6b69; --line: #d9d9d6; --on: #ffffff; --bad: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --bg: #2b2b2a; --text: #ececea; --soft: #a8a8a4; --line: #4a4a48; --on: #111111; --bad: #ff8a80; } }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { display: flex; flex-direction: column; align-items: center; min-height: 100dvh; margin: 0; padding: 24px 24px calc(24px + env(safe-area-inset-bottom)); background: var(--bg); color: var(--text); font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif; word-break: keep-all; overflow-wrap: anywhere; text-align: center; }
main { display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 1; width: 100%; max-width: 320px; }
svg { width: 64px; height: 64px; }
h1 { margin: 20px 0 24px; font-size: 20px; line-height: 1.4; }
p { margin: 0; }
.soft { color: var(--soft); font-size: 14px; }
#finger, #word { display: flex; flex-direction: column; gap: 8px; width: 100%; }
label { display: flex; flex-direction: column; gap: 6px; margin-bottom: 4px; color: var(--soft); font-size: 14px; text-align: left; }
input { width: 100%; height: 48px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 16px; }
button { min-height: 48px; padding: 0 16px; border: 0; border-radius: 8px; background: transparent; color: var(--text); font: inherit; }
button.main { background: var(--text); color: var(--on); font-weight: 600; }
button:disabled, input:disabled { opacity: .5; }
:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
#err { color: var(--bad); font-size: 14px; }
#word #err { margin-bottom: 4px; text-align: left; }
main > #err { margin-top: 12px; }
</style>
</head>
<body data-ui="폰 잠김 화면"${data}>
<main>
${LOGO}
<h1 id="title">${title}</h1>${lead ? `
<p class="soft" style="margin-bottom:16px">${lead}</p>` : ''}${ways.passkey ? `
<div id="finger"><button type="button" class="main" data-finger>${byFinger}</button>${ways.password ? `<button type="button" data-word>${byWord}</button>` : ''}</div>` : ''}${ways.password ? `
<form id="word"${ways.passkey ? ' hidden' : ''}>
<label><span>${t('앱 비밀번호 · 잊었으면 컴퓨터에서 새로 정합니다', 'App password · if forgotten, set a new one on the computer')}</span><input id="field" type="password" autocomplete="off" spellcheck="false"></label>
<button id="go" class="main" disabled>${t('열기', 'Open')}</button>${ways.passkey ? `
<button type="button" data-finger>${byFinger}</button>` : ''}
</form>` : ''}
<p id="err" role="alert" hidden></p>
</main>
<p class="soft">${qr}</p>
<script>${SCRIPT}</script>
</body>
</html>
`
}
