// 폰에서 연 앱이 서버에 닿지 않을 때 보이는 쪽 (등록은 src/phoneStart.ts).
// 앱의 첫 쪽(/)을 열 때 서버에 닿지 않으면 아래의 쪽을 준다. 아무것도 저장하지 않고, 다른 요청은 건드리지 않는다.
// 그래서 옛 화면이 남지 않고, 새 버전은 전과 같이 바로 온다.
// 또 앱이 닫혀 있어도 서버(apps/server/src/phoneAlerts.ts)가 보낸 알림을 받아 띄우고, 띄운 알림(src/osNotify.ts의 것도)을 누르면 그 화면을 연다.
/** 이만큼 답이 없으면 닿지 않는 것으로 본다. 잠자는 컴퓨터는 거절도 하지 않아, 브라우저는 1분 넘게 빈 화면으로 기다린다 */
const WAIT_MS = 10_000
/** 컴퓨터는 켜졌는데 앱이 꺼지면 Tailscale이 502를 준다 */
const DOWN = new Set([502, 503, 504])

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET' || new URL(e.request.url).pathname !== '/') return
  const late = new Promise((resolve) => setTimeout(resolve, WAIT_MS))
  e.respondWith(Promise.race([fetch(e.request), late]).then((res) => (res && !DOWN.has(res.status) ? res : offline()), offline))
})
self.addEventListener('push', (e) => {
  let note
  try { note = e.data.json() } catch { return }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    // 앱을 보고 있으면 화면의 배너가 알린다. 시험 알림은 그때도 띄운다
    if (note.tag === 'phone-alert' && all.some((c) => c.visibilityState === 'visible' && new URL(c.url).pathname === '/')) return
    // 같은 표(tag)라 앞의 알림을 바꾼다. 바꿀 때도 다시 울린다
    return self.registration.showNotification(note.title, { body: note.body, tag: note.tag, renotify: true, icon: '/icon-192.png', data: note.to })
  }))
})
self.addEventListener('notificationclick', (e) => {
  const hash = e.notification.data
  e.notification.close()
  if (typeof hash !== 'string' || !hash.startsWith('#/')) return
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (all) => {
    // 시안이나 그림(/api/…)을 연 창은 앱이 아니다
    const app = all.find((c) => new URL(c.url).pathname === '/')
    if (!app) return self.clients.openWindow(`/${hash}`)
    app.postMessage({ openNotice: hash })
    return app.focus()
  }))
})

function offline() {
  const ko = /^ko\b/i.test(self.navigator.language)
  const title = ko ? '컴퓨터에 연결할 수 없습니다' : 'Cannot reach your computer'
  const lines = ko
    ? ['앱이 도는 컴퓨터가 켜져 있는지, 이 기기의 Tailscale이 켜져 있는지 확인하세요.', '연결되면 이 화면이 저절로 앱으로 바뀝니다.']
    : ['Check that the computer the app runs on is awake and that Tailscale is on on this device.', 'This screen turns into the app by itself once it connects.']
  return new Response(`<!doctype html>
<html lang="${ko ? 'ko' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
:root { color-scheme: light dark; --bg: #ffffff; --text: #0d0d0d; --on: #ffffff; }
@media (prefers-color-scheme: dark) { :root { --bg: #2b2b2a; --text: #ececea; --on: #111111; } }
body { box-sizing: border-box; max-width: 560px; margin: 0 auto; padding: 20vh 20px 40px; background: var(--bg); color: var(--text); font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", sans-serif; word-break: keep-all; overflow-wrap: anywhere; }
h1 { font-size: 20px; margin: 0 0 12px; }
p { margin: 0 0 8px; }
button { height: 48px; margin-top: 16px; padding: 0 20px; border: 0; border-radius: 8px; background: var(--text); color: var(--on); font: inherit; font-weight: 600; }
button:disabled { opacity: .5; }
</style>
</head>
<body data-ui="연결 기다리는 쪽">
<h1>${title}</h1>
${lines.map((x) => `<p>${x}</p>`).join('\n')}
<button type="button">${ko ? '다시 연결' : 'Reconnect'}</button>
<script>
const button = document.querySelector('button')
let busy = false
async function look() {
  if (busy || document.visibilityState !== 'visible') return
  busy = button.disabled = true
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ${WAIT_MS})
  try {
    const r = await fetch('/icon.svg', { cache: 'no-store', signal: stop.signal })
    if (![${[...DOWN]}].includes(r.status)) return location.reload()
  } catch {} finally { clearTimeout(timer) }
  busy = button.disabled = false
}
button.addEventListener('click', look)
document.addEventListener('visibilitychange', look)
addEventListener('online', look)
setInterval(look, 5000)
</script>
</body>
</html>
`, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}
